import { HttpStatus, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { fitRidge, predictRidge } from "../../common/math/linalg";
import type { ListingPriceEstimateSummaryDto, PriceVerdict } from "../catalog/dto/listing-card.dto";
import { ALMATY_CENTER, findDistrictByCode } from "../catalog/geo/districts";
import { distanceKm } from "../catalog/geo/haversine";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingAmenity } from "../listings/enums/listing-amenity.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import { ListingsService } from "../listings/listings.service";
import type {
  EstimatePriceDto,
  PriceEstimateResponseDto,
  RetrainPriceModelResponseDto,
} from "./dto/price-estimate.dto";
import { PriceModel } from "./entities/price-model.entity";

export const PRICE_MODEL_TYPES: readonly ListingType[] = [
  ListingType.GARAGE,
  ListingType.BOX,
  ListingType.PANTRY,
  ListingType.CONTAINER,
  ListingType.ROOM,
  ListingType.BASEMENT,
];

export const PRICE_MODEL_AMENITIES: readonly ListingAmenity[] = [
  ListingAmenity.HEAT,
  ListingAmenity.H24,
  ListingAmenity.VIDEO,
  ListingAmenity.LIFT,
  ListingAmenity.SECURITY,
  ListingAmenity.POWER,
  ListingAmenity.DRY,
  ListingAmenity.CAR,
];

export const FEATURE_NAMES: readonly string[] = [
  "area",
  "sqrt_area",
  "log_area",
  ...PRICE_MODEL_TYPES.map((type) => `type_${type}`),
  ...PRICE_MODEL_AMENITIES.map((amenity) => `amen_${amenity}`),
  "distance_center_km",
  "verified",
];

export interface PriceFeatureInput {
  type: ListingType;
  area: number;
  amenities: readonly string[];
  km: number;
  verified: boolean;
}

export interface TrainedPriceModelMetrics {
  weights: number[];
  scalerMean: number[];
  scalerStd: number[];
  mae: number;
  r2: number;
  lambda: number;
  sampleSize: number;
}

const DEFAULT_LAMBDA = 2;
const MIN_TRAINING_SAMPLES = 30;
const FINGERPRINT_CHECK_INTERVAL_MS = 60_000;

export function buildPriceFeatures(input: PriceFeatureInput): number[] {
  const area = Math.max(1, Number(input.area) || 1);
  return [
    area,
    Math.sqrt(area),
    Math.log(area),
    ...PRICE_MODEL_TYPES.map((type) => (type === input.type ? 1 : 0)),
    ...PRICE_MODEL_AMENITIES.map((amenity) => (input.amenities.includes(amenity) ? 1 : 0)),
    Number.isFinite(input.km) ? input.km : 4,
    input.verified ? 1 : 0,
  ];
}

export function roundPriceStep(value: number, step = 500): number {
  return Math.max(step, Math.round(value / step) * step);
}

/** Pure training + 5-fold cross-validation helper, exported for golden-test verification. */
export function trainRidgePriceModel(
  samples: readonly (PriceFeatureInput & { priceMonthly: number })[],
  lambda = DEFAULT_LAMBDA,
): TrainedPriceModelMetrics {
  const X = samples.map((sample) => buildPriceFeatures(sample));
  const y = samples.map((sample) => sample.priceMonthly);

  const model = fitRidge(X, y, lambda);

  // 5-fold cross-validation MAE
  const folds = 5;
  const errors: number[] = [];
  for (let fold = 0; fold < folds; fold++) {
    const trainX: number[][] = [];
    const trainY: number[] = [];
    const testIndices: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      if (i % folds === fold) {
        testIndices.push(i);
      } else {
        trainX.push(X[i]!);
        trainY.push(y[i]!);
      }
    }
    const foldModel = fitRidge(trainX, trainY, lambda);
    for (const idx of testIndices) {
      const predicted = foldModel.predict(X[idx]!);
      errors.push(Math.abs(predicted - y[idx]!));
    }
  }
  const mae = errors.reduce((acc, err) => acc + err, 0) / Math.max(1, errors.length);

  const meanY = y.reduce((acc, val) => acc + val, 0) / Math.max(1, y.length);
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < y.length; i++) {
    const actual = y[i]!;
    const pred = model.predict(X[i]!);
    ssTot += (actual - meanY) ** 2;
    ssRes += (actual - pred) ** 2;
  }
  const r2 = ssTot > 0 ? +(1 - ssRes / ssTot).toFixed(2) : 0;

  return {
    weights: model.weights,
    scalerMean: model.mean,
    scalerStd: model.std,
    mae,
    r2,
    lambda,
    sampleSize: samples.length,
  };
}

@Injectable()
export class PricingService implements OnModuleInit {
  private readonly logger = new Logger(PricingService.name);
  private cachedModel: PriceModel | null = null;
  private lastFingerprintCheckAt = 0;

  constructor(
    @InjectRepository(PriceModel)
    private readonly priceModelsRepo: Repository<PriceModel>,
    private readonly listingsService: ListingsService,
    private readonly dataSource: DataSource,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.getActiveModel(false);
    } catch (error) {
      this.logger.warn(
        `Initial price model warmup skipped: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async estimateFromInput(dto: EstimatePriceDto): Promise<PriceEstimateResponseDto> {
    const model = await this.getActiveModel(false);
    if (!model) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.PRICE_MODEL_NOT_READY,
        "Price estimation model is not ready yet",
      );
    }

    const km = this.resolveDistanceFromCenter(dto);
    const features = buildPriceFeatures({
      type: dto.type,
      area: dto.area,
      amenities: dto.amenities ?? [],
      km,
      verified: dto.verified ?? true,
    });

    const raw = predictRidge(model.weights, model.scalerMean, model.scalerStd, features);
    const price = roundPriceStep(raw, 1000);
    const roundedMae = Math.round(model.mae / 100) * 100;

    return {
      price,
      low: roundPriceStep(price - model.mae, 1000),
      high: roundPriceStep(price + model.mae, 1000),
      modelVersion: model.version,
      mae: roundedMae,
      r2: model.r2,
      sampleSize: model.sampleSize,
    };
  }

  async estimateForListings(
    listings: readonly Listing[],
  ): Promise<Map<string, ListingPriceEstimateSummaryDto>> {
    const result = new Map<string, ListingPriceEstimateSummaryDto>();
    if (listings.length === 0) {
      return result;
    }

    const model = await this.getActiveModel(false);
    if (!model) {
      return result;
    }

    const roundedMae = Math.round(model.mae / 100) * 100;
    for (const listing of listings) {
      const summary = this.scoreListingWithModel(listing, model, roundedMae);
      result.set(listing.id, summary);
    }
    return result;
  }

  async estimateForListing(listing: Listing): Promise<ListingPriceEstimateSummaryDto | null> {
    const model = await this.getActiveModel(false);
    if (!model) {
      return null;
    }
    const roundedMae = Math.round(model.mae / 100) * 100;
    return this.scoreListingWithModel(listing, model, roundedMae);
  }

  async retrainNow(): Promise<RetrainPriceModelResponseDto> {
    const model = await this.getActiveModel(true);
    if (!model) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.PRICE_MODEL_NOT_READY,
        `At least ${MIN_TRAINING_SAMPLES} published listings are required to train the price model`,
      );
    }

    return {
      version: model.version,
      sampleSize: model.sampleSize,
      mae: Math.round(model.mae / 100) * 100,
      r2: model.r2,
      sampleFingerprint: model.sampleFingerprint,
    };
  }

  async getActiveModel(forceRetrain: boolean): Promise<PriceModel | null> {
    const now = Date.now();

    if (!this.cachedModel) {
      this.cachedModel = await this.priceModelsRepo.findOne({ where: { isActive: true } });
    }

    const shouldCheckFingerprint =
      forceRetrain ||
      !this.cachedModel ||
      now - this.lastFingerprintCheckAt >= FINGERPRINT_CHECK_INTERVAL_MS;

    if (!shouldCheckFingerprint) {
      return this.cachedModel;
    }

    this.lastFingerprintCheckAt = now;
    const { count, fingerprint } = await this.listingsService.getPublishedFingerprint();

    if (count < MIN_TRAINING_SAMPLES) {
      return this.cachedModel;
    }

    if (!forceRetrain && this.cachedModel && this.cachedModel.sampleFingerprint === fingerprint) {
      return this.cachedModel;
    }

    const published = await this.listingsService.findAllPublished();
    if (published.length < MIN_TRAINING_SAMPLES) {
      return this.cachedModel;
    }

    const samples = published.map((listing) => ({
      type: listing.type,
      area: listing.area,
      amenities: listing.amenities,
      km: distanceKm({ lat: listing.lat, lng: listing.lng }, ALMATY_CENTER),
      verified: listing.verified,
      priceMonthly: listing.priceMonthly,
    }));

    const trained = trainRidgePriceModel(samples, DEFAULT_LAMBDA);

    const saved = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(PriceModel);
      const maxRow = await repo
        .createQueryBuilder("pm")
        .select("MAX(pm.version)", "maxVersion")
        .getRawOne<{ maxVersion?: string | number | null }>();
      const nextVersion = Number(maxRow?.maxVersion ?? 0) + 1;

      await repo
        .createQueryBuilder()
        .update(PriceModel)
        .set({ isActive: false })
        .where("is_active = true")
        .execute();

      const entity = repo.create({
        version: nextVersion,
        lambda: trained.lambda,
        featureNames: [...FEATURE_NAMES],
        weights: trained.weights,
        scalerMean: trained.scalerMean,
        scalerStd: trained.scalerStd,
        sampleSize: trained.sampleSize,
        sampleFingerprint: fingerprint,
        mae: trained.mae,
        r2: trained.r2,
        isActive: true,
      });

      return repo.save(entity);
    });

    this.cachedModel = saved;
    return saved;
  }

  private scoreListingWithModel(
    listing: Listing,
    model: PriceModel,
    roundedMae: number,
  ): ListingPriceEstimateSummaryDto {
    const km = distanceKm({ lat: listing.lat, lng: listing.lng }, ALMATY_CENTER);
    const features = buildPriceFeatures({
      type: listing.type,
      area: listing.area,
      amenities: listing.amenities,
      km,
      verified: listing.verified,
    });
    const raw = predictRidge(model.weights, model.scalerMean, model.scalerStd, features);
    const predicted = roundPriceStep(raw, 500);
    const ratio = +(listing.priceMonthly / predicted).toFixed(3);
    const verdict: PriceVerdict = ratio <= 0.8 ? "good" : ratio >= 1.25 ? "high" : "market";

    return {
      predicted,
      ratio,
      verdict,
      modelVersion: model.version,
      sampleSize: model.sampleSize,
      mae: roundedMae,
    };
  }

  private resolveDistanceFromCenter(dto: EstimatePriceDto): number {
    if (dto.lat !== undefined && dto.lng !== undefined) {
      return distanceKm({ lat: dto.lat, lng: dto.lng }, ALMATY_CENTER);
    }
    if (dto.district) {
      const district = findDistrictByCode(dto.district);
      if (district) {
        return distanceKm(district, ALMATY_CENTER);
      }
    }
    return 4;
  }
}
