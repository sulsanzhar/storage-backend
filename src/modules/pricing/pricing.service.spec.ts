import type { DataSource, Repository } from "typeorm";
import { ErrorCode } from "../../common/errors/error-code";
import { predictRidge, ridge } from "../../common/math/linalg";
import { generateDemoCatalog } from "../../database/seeds/catalog-data";
import { ListingAccessType } from "../listings/enums/listing-access-type.enum";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import type { Listing } from "../listings/entities/listing.entity";
import type { ListingsService } from "../listings/listings.service";
import type { PriceModel } from "./entities/price-model.entity";
import {
  buildPriceFeatures,
  PricingService,
  roundPriceStep,
  trainRidgePriceModel,
} from "./pricing.service";

describe("PricingService", () => {
  describe("golden test against frontend priceModel.js", () => {
    it("matches browser ridge predictions within 1 KZT on all 187 demo listings", () => {
      const demo = generateDemoCatalog();
      const samples = demo.map((item) => ({
        type: item.type,
        area: item.area,
        amenities: item.amenities,
        km: item.legacyKm,
        verified: item.verified,
        priceMonthly: item.priceMonthly,
      }));

      const serverModel = trainRidgePriceModel(samples, 2);
      const refPredict = ridge(
        samples.map((s) => buildPriceFeatures(s)),
        samples.map((s) => s.priceMonthly),
        2,
      );

      for (const sample of samples) {
        const feat = buildPriceFeatures(sample);
        const serverPred = predictRidge(
          serverModel.weights,
          serverModel.scalerMean,
          serverModel.scalerStd,
          feat,
        );
        const browserPred = refPredict(feat);
        expect(Math.abs(serverPred - browserPred)).toBeLessThanOrEqual(1);
        expect(roundPriceStep(serverPred, 500)).toBe(roundPriceStep(browserPred, 500));
      }

      expect(serverModel.sampleSize).toBe(187);
      expect(serverModel.r2).toBeGreaterThan(0.5);
      expect(serverModel.mae).toBeGreaterThan(0);
    });
  });

  describe("fingerprint retraining & validation", () => {
    function makeListing(idx: number): Listing {
      return {
        id: `00000000-0000-4000-8000-${String(idx).padStart(12, "0")}`,
        ownerId: "owner-1",
        status: ListingStatus.PUBLISHED,
        type: idx % 2 === 0 ? ListingType.GARAGE : ListingType.BOX,
        title: `Space ${idx}`,
        description: "",
        city: "Almaty",
        district: "medeu",
        address: `Street ${idx}`,
        lat: 43.23 + (idx % 10) * 0.005,
        lng: 76.91 + (idx % 10) * 0.005,
        area: 5 + (idx % 20),
        ceilingHeight: 2.6,
        priceMonthly: 15000 + (idx % 20) * 2000,
        minTermMonths: 1,
        amenities: idx % 3 === 0 ? ["heat", "h24"] : ["video"],
        accessType: ListingAccessType.SELF,
        instantBooking: false,
        verified: true,
        coverUrl: null,
        photoUrls: [],
        room3d: null,
        publishedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      } as unknown as Listing;
    }

    it("throws PRICE_MODEL_NOT_READY when fewer than 30 published listings exist", async () => {
      const repo = {
        findOne: jest.fn().mockResolvedValue(null),
      } as unknown as Repository<PriceModel>;
      const listingsService = {
        getPublishedFingerprint: jest.fn().mockResolvedValue({ count: 10, fingerprint: "10:t1" }),
        findAllPublished: jest.fn().mockResolvedValue([]),
      } as unknown as ListingsService;
      const dataSource = {} as DataSource;

      const service = new PricingService(repo, listingsService, dataSource);

      await expect(
        service.estimateFromInput({ type: ListingType.BOX, area: 10 }),
      ).rejects.toMatchObject({
        response: { code: ErrorCode.PRICE_MODEL_NOT_READY },
      });
    });

    it("trains a new version when catalog fingerprint changes", async () => {
      const initialListings = Array.from({ length: 35 }, (_, i) => makeListing(i + 1));
      const updatedListings = [...initialListings, makeListing(36)];

      let storedVersion = 0;
      const savedModels: PriceModel[] = [];

      const txRepo = {
        createQueryBuilder: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          getRawOne: jest.fn().mockResolvedValue({ maxVersion: storedVersion }),
          update: jest.fn().mockReturnThis(),
          set: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          execute: jest.fn().mockResolvedValue(undefined),
        })),
        create: jest.fn((data: Partial<PriceModel>) => data as PriceModel),
        save: jest.fn((entity: PriceModel) => {
          storedVersion = entity.version;
          savedModels.push(entity);
          return Promise.resolve(entity);
        }),
      };

      const repo = {
        findOne: jest.fn().mockResolvedValue(null),
      } as unknown as Repository<PriceModel>;

      const getPublishedFingerprint = jest
        .fn()
        .mockResolvedValueOnce({ count: 35, fingerprint: "35:t1" })
        .mockResolvedValueOnce({ count: 36, fingerprint: "36:t2" });

      const findAllPublished = jest
        .fn()
        .mockResolvedValueOnce(initialListings)
        .mockResolvedValueOnce(updatedListings);

      const listingsService = {
        getPublishedFingerprint,
        findAllPublished,
      } as unknown as ListingsService;

      const dataSource = {
        transaction: jest.fn((cb: (m: { getRepository: () => typeof txRepo }) => unknown) =>
          cb({ getRepository: () => txRepo }),
        ),
      } as unknown as DataSource;

      const service = new PricingService(repo, listingsService, dataSource);

      const first = await service.estimateFromInput({ type: ListingType.BOX, area: 12 });
      expect(first.modelVersion).toBe(1);
      expect(first.sampleSize).toBe(35);

      const second = await service.retrainNow();
      expect(second.version).toBe(2);
      expect(second.sampleSize).toBe(36);
      expect(savedModels).toHaveLength(2);
    });
  });
});
