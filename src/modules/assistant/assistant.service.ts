import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import {
  DISTRICTS,
  findDistrictByCode,
  findDistrictByLabel,
  inAlmaty,
} from "../catalog/geo/districts";
import { distanceKm } from "../catalog/geo/haversine";
import { MEDIA_PORT, type MediaPort } from "../catalog/ports/integration.ports";
import { estimateSpaceFit, type SpaceFitRow } from "../catalog/space-fit";
import { StatsService } from "../catalog/stats.service";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingType } from "../listings/enums/listing-type.enum";
import { ListingsService } from "../listings/listings.service";
import { PricingService } from "../pricing/pricing.service";
import type { AssistantRequestDto } from "./dto/assistant-request.dto";
import type {
  AssistantFitDto,
  AssistantFoundListingDto,
  AssistantNoteCode,
  AssistantOriginDto,
  AssistantResponseDto,
  NormalizedAiItem,
  NormalizedAiResult,
} from "./dto/assistant-response.dto";
import { GeocoderService } from "./geocoder.service";
import { LlmProvidersService } from "./llm-providers.service";

const CEILING = 2.2;
const AISLE = 0.415;
const DEFAULT_RADIUS_KM = 5;

@Injectable()
export class AssistantService {
  constructor(
    private readonly llmProviders: LlmProvidersService,
    private readonly geocoder: GeocoderService,
    private readonly listingsService: ListingsService,
    private readonly statsService: StatsService,
    private readonly pricingService: PricingService,
    @Inject(MEDIA_PORT)
    private readonly mediaPort: MediaPort,
  ) {}

  async ask(userId: string, dto: AssistantRequestDto): Promise<AssistantResponseDto> {
    const text = dto.text.trim();
    if (!text) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ASSISTANT_TEXT_EMPTY,
        "Assistant prompt text cannot be empty",
      );
    }

    const notes: AssistantNoteCode[] = [];
    const llmOutcome = await this.llmProviders.parseRequest(text);
    const ai: NormalizedAiResult | null = llmOutcome.ai;

    if (llmOutcome.errorCode) {
      notes.push(llmOutcome.errorCode);
    }

    // Optional photo vision analysis
    let photoItems: NormalizedAiItem[] = [];
    const photoIds = Array.from(new Set(dto.photoMediaIds ?? []));
    if (photoIds.length > 0) {
      try {
        await this.mediaPort.validateOwnedMedia(userId, photoIds, "assistant");
        const buffers = await this.mediaPort.readMediaBuffers(photoIds);
        const detected = await this.llmProviders.analyzeItemPhotos(buffers);
        if (detected && detected.length > 0) {
          photoItems = detected;
        } else {
          notes.push("PHOTOS_NOT_ANALYZED");
        }
      } catch {
        notes.push("PHOTOS_NOT_ANALYZED");
      }
    }

    if (ai && photoItems.length > 0) {
      ai.items = [...ai.items, ...photoItems].slice(0, 30);
    }

    const fit = this.buildFit(ai, text, photoItems);
    const origin = await this.resolveOrigin(dto, ai, notes);
    const baseRadius =
      dto.radiusKm ?? (ai?.radiusKm && ai.radiusKm > 0 ? ai.radiusKm : DEFAULT_RADIUS_KM);

    const allPublished = await this.listingsService.findAllPublished();
    const statsMap = await this.statsService.getStatsMap(allPublished.map((l) => l.id));

    const { selected, effectiveRadius, widened } = this.pickWithWidening({
      listings: allPublished,
      statsMap,
      fit,
      ai,
      origin,
      baseRadius,
    });

    if (widened) {
      notes.push("RADIUS_WIDENED");
    }

    const priceMap = await this.pricingService.estimateForListings(
      selected.map((entry) => entry.listing),
    );

    const found: AssistantFoundListingDto[] = selected.map(({ listing, km, match }) => {
      const stats = statsMap.get(listing.id);
      return {
        id: listing.id,
        title: listing.title,
        type: listing.type,
        area: listing.area,
        city: listing.city,
        district: listing.district,
        address: listing.address,
        lat: listing.lat,
        lng: listing.lng,
        distanceKm: +km.toFixed(1),
        price: listing.priceMonthly,
        minTermMonths: listing.minTermMonths,
        amenities: listing.amenities,
        access: listing.accessType,
        verified: listing.verified,
        instant: listing.instantBooking,
        coverUrl: listing.coverUrl ?? listing.photoUrls[0] ?? null,
        rating: stats?.rating ?? null,
        reviewsCount: stats?.reviewsCount ?? 0,
        priceEstimate: priceMap.get(listing.id) ?? null,
        match,
      };
    });

    return {
      source: ai ? "ai" : "local",
      model: llmOutcome.model,
      aiError: llmOutcome.errorCode,
      ai,
      fit,
      origin,
      radius: effectiveRadius,
      found,
      notes: Array.from(new Set(notes)),
    };
  }

  private buildFit(
    ai: NormalizedAiResult | null,
    text: string,
    photoItems: readonly NormalizedAiItem[],
  ): AssistantFitDto | null {
    if (ai) {
      return this.fitFromItems(ai.items, ai.minArea);
    }

    const localEstimate = estimateSpaceFit(text);
    if (localEstimate) {
      return {
        rows: localEstimate.rows,
        aisleVolume: localEstimate.aisleVolume,
        volume: localEstimate.volume,
        low: localEstimate.low,
        high: localEstimate.high,
        recommendedTypes: localEstimate.recommendedTypes,
      };
    }

    if (photoItems.length > 0) {
      return this.fitFromItems(photoItems, 0);
    }

    return null;
  }

  private fitFromItems(
    items: readonly NormalizedAiItem[],
    minArea: number,
  ): AssistantFitDto | null {
    const validItems = items
      .filter((item) => item.volumeM3 > 0)
      .map((item) => ({ label: item.name, volume: +item.volumeM3.toFixed(1) }));

    if (validItems.length === 0 && !(minArea > 0)) {
      return null;
    }

    const sum = validItems.reduce((acc, item) => acc + item.volume, 0);
    const aisleVolume = +(sum * AISLE).toFixed(1);
    const totalVolume = sum + aisleVolume;
    const low = minArea > 0 ? Math.round(minArea) : Math.max(1, Math.floor(totalVolume / CEILING));
    const high = low + 2;

    const rawRows: Array<{ label: string; volume: number; isAisle?: boolean }> =
      validItems.length > 0
        ? [...validItems, { label: "aisle_reserve", volume: aisleVolume, isAisle: true }]
        : [];

    const maxVolume = Math.max(1, ...rawRows.map((row) => row.volume));
    const rows: SpaceFitRow[] = rawRows.map((row) => ({
      ...row,
      share: row.volume / (maxVolume * 1.15),
    }));

    let recommendedTypes: ListingType[];
    if (high <= 4) {
      recommendedTypes = [ListingType.PANTRY, ListingType.BOX];
    } else if (high <= 10) {
      recommendedTypes = [ListingType.BOX, ListingType.GARAGE];
    } else if (high <= 20) {
      recommendedTypes = [ListingType.GARAGE, ListingType.BOX];
    } else {
      recommendedTypes = [ListingType.GARAGE, ListingType.CONTAINER];
    }

    return {
      rows,
      aisleVolume,
      volume: Math.round(totalVolume),
      low,
      high,
      recommendedTypes,
    };
  }

  private async resolveOrigin(
    dto: AssistantRequestDto,
    ai: NormalizedAiResult | null,
    notes: AssistantNoteCode[],
  ): Promise<AssistantOriginDto> {
    const districtFallback =
      (dto.district
        ? (findDistrictByCode(dto.district) ?? findDistrictByLabel(dto.district))
        : undefined) ?? DISTRICTS[0]!;

    if (dto.geo) {
      if (inAlmaty(dto.geo)) {
        return {
          lat: dto.geo.lat,
          lng: dto.geo.lng,
          fromGeo: true,
        };
      }
      notes.push("GEO_OUTSIDE_ALMATY");
      return {
        lat: districtFallback.lat,
        lng: districtFallback.lng,
        districtCode: districtFallback.code,
        fromGeo: false,
      };
    }

    const addressQuery = dto.address?.trim() || ai?.location?.trim() || "";
    if (addressQuery) {
      const geocoded = await this.geocoder.geocodeInAlmaty(addressQuery);
      if (geocoded) {
        return {
          lat: geocoded.lat,
          lng: geocoded.lng,
          label: geocoded.label,
          fromGeo: false,
        };
      }
      notes.push("GEOCODE_NOT_FOUND");
    }

    return {
      lat: districtFallback.lat,
      lng: districtFallback.lng,
      districtCode: districtFallback.code,
      fromGeo: false,
    };
  }

  private pickWithWidening(params: {
    listings: readonly Listing[];
    statsMap: Map<string, { rating: number | null }>;
    fit: AssistantFitDto | null;
    ai: NormalizedAiResult | null;
    origin: AssistantOriginDto;
    baseRadius: number;
  }): {
    selected: Array<{ listing: Listing; km: number; match: number }>;
    effectiveRadius: number;
    widened: boolean;
  } {
    const radii = Array.from(
      new Set(
        [params.baseRadius, params.baseRadius * 2, 15, 30].filter((r) => r >= params.baseRadius),
      ),
    );

    for (let i = 0; i < radii.length; i++) {
      const radius = radii[i]!;
      const picked = this.pickPlaces({ ...params, radiusKm: radius });
      if (picked.length > 0 || i === radii.length - 1) {
        return {
          selected: picked.slice(0, 12),
          effectiveRadius: radius,
          widened: i > 0 && picked.length > 0,
        };
      }
    }

    return { selected: [], effectiveRadius: params.baseRadius, widened: false };
  }

  private pickPlaces(params: {
    listings: readonly Listing[];
    statsMap: Map<string, { rating: number | null }>;
    fit: AssistantFitDto | null;
    ai: NormalizedAiResult | null;
    origin: AssistantOriginDto;
    radiusKm: number;
  }): Array<{ listing: Listing; km: number; match: number }> {
    const targetArea = params.fit ? (params.fit.low + params.fit.high) / 2 : null;
    const types = params.ai?.types ?? [];
    const amenities = params.ai?.amenities ?? [];
    const maxPrice = params.ai?.maxPrice && params.ai.maxPrice > 0 ? params.ai.maxPrice : Infinity;

    return params.listings
      .map((listing) => ({ listing, km: distanceKm(params.origin, listing) }))
      .filter(({ listing, km }) => {
        if (km > params.radiusKm) return false;
        if (
          params.fit &&
          (listing.area < params.fit.low ||
            listing.area > Math.max(params.fit.high * 3, params.fit.high + 10))
        ) {
          return false;
        }
        if (types.length > 0 && !types.includes(listing.type)) return false;
        if (listing.priceMonthly > maxPrice) return false;
        return amenities.every((amenity) => listing.amenities.includes(amenity));
      })
      .map(({ listing, km }) => {
        const rating = params.statsMap.get(listing.id)?.rating ?? 4.5;
        const areaPenalty = targetArea
          ? Math.min(25, (Math.abs(listing.area - targetArea) / targetArea) * 20)
          : 0;
        const distPenalty = Math.min(12, (km / Math.max(1, Math.min(params.radiusKm, 15))) * 12);
        const match = Math.round(
          Math.max(60, Math.min(99, 100 - areaPenalty - distPenalty + (rating - 4.5) * 8)),
        );
        return { listing, km, match };
      })
      .sort((a, b) => b.match - a.match || a.km - b.km);
  }
}
