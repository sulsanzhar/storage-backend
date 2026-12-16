import type { ConfigService } from "@nestjs/config";
import { ErrorCode } from "../../common/errors/error-code";
import type { Env } from "../../config/env";
import { generateDemoCatalog } from "../../database/seeds/catalog-data";
import type { MediaPort } from "../catalog/ports/integration.ports";
import type { StatsService } from "../catalog/stats.service";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingAmenity } from "../listings/enums/listing-amenity.enum";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import type { ListingsService } from "../listings/listings.service";
import type { PricingService } from "../pricing/pricing.service";
import { AssistantService } from "./assistant.service";
import { GeocoderService } from "./geocoder.service";
import { LlmProvidersService, normalizeAiPayload } from "./llm-providers.service";

describe("AssistantModule", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function makeConfig(values: Partial<Record<keyof Env, string>>): ConfigService<Env, true> {
    return {
      get: jest.fn((key: keyof Env) => values[key]),
    } as unknown as ConfigService<Env, true>;
  }

  const demoListings: Listing[] = generateDemoCatalog()
    .slice(0, 25)
    .map(
      (seed) =>
        ({
          id: seed.id,
          ownerId: "owner-1",
          status: ListingStatus.PUBLISHED,
          type: seed.type,
          title: seed.title,
          description: seed.description,
          city: seed.city,
          district: seed.district,
          address: seed.address,
          lat: seed.lat,
          lng: seed.lng,
          area: seed.area,
          ceilingHeight: seed.ceilingHeight,
          priceMonthly: seed.priceMonthly,
          minTermMonths: seed.minTermMonths,
          amenities: seed.amenities,
          accessType: seed.accessType,
          instantBooking: seed.instantBooking,
          verified: seed.verified,
          coverUrl: seed.coverUrl,
          photoUrls: seed.photoUrls,
          room3d: null,
          publishedAt: new Date(),
        }) as unknown as Listing,
    );

  describe("normalizeAiPayload", () => {
    it("sanitizes Russian types, invalid amenities, and bounds numbers", () => {
      const normalized = normalizeAiPayload({
        language: "ru",
        items: [
          { name: "Диван", count: 1, volume_m3: 2.5 },
          { name: "", count: 2, volume_m3: 1 },
          { name: "Коробки", count: 0, volume_m3: 1.5 },
        ],
        types: ["Гараж", "InvalidType", "BOX"],
        max_price: 35000,
        min_area: 999,
        amenities: ["heat", "unknown", "h24"],
        location: "  пр. Абая, Алматы  ",
        radius_km: 120,
        summary: "Ищем гараж или бокс",
        tip: "Сложите коробки вертикально",
      });

      expect(normalized.items).toEqual([
        { name: "Диван", count: 1, volumeM3: 2.5 },
        { name: "Коробки", count: 1, volumeM3: 1.5 },
      ]);
      expect(normalized.types).toEqual([ListingType.GARAGE, ListingType.BOX]);
      expect(normalized.amenities).toEqual([ListingAmenity.HEAT, ListingAmenity.H24]);
      expect(normalized.minArea).toBe(500);
      expect(normalized.radiusKm).toBe(50);
      expect(normalized.location).toBe("пр. Абая, Алматы");
    });
  });

  describe("GeocoderService", () => {
    it("caches Nominatim responses so repeated queries only call fetch once", async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve([
            { lat: "43.2397", lon: "76.9133", display_name: "Проспект Абая, Алматы, Казахстан" },
          ]),
      });
      global.fetch = fetchMock;

      const geocoder = new GeocoderService(makeConfig({}));
      const first = await geocoder.geocodeInAlmaty("пр. Абая");
      const second = await geocoder.geocodeInAlmaty("  ПР. АБАЯ ");

      expect(first).toEqual({
        lat: 43.2397,
        lng: 76.9133,
        label: "Проспект Абая, Алматы",
      });
      expect(second).toEqual(first);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("LlmProvidersService", () => {
    it("returns AI_NO_PROVIDER when no provider keys are configured", async () => {
      const llm = new LlmProvidersService(makeConfig({}));
      const outcome = await llm.parseRequest("диван и 10 коробок");
      expect(outcome).toEqual({ ai: null, model: null, errorCode: "AI_NO_PROVIDER" });
    });

    it("falls back to the next provider when the first provider fails", async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          json: () => Promise.resolve({ error: { message: "Overloaded" } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      language: "ru",
                      items: [{ name: "Диван", count: 1, volume_m3: 2.5 }],
                      types: ["Бокс"],
                      max_price: 40000,
                      min_area: 0,
                      amenities: ["heat"],
                      location: "",
                      radius_km: 0,
                      summary: "Ищем тёплый бокс",
                      tip: "Разберите диван",
                    }),
                  },
                },
              ],
            }),
        });
      global.fetch = fetchMock;

      const llm = new LlmProvidersService(
        makeConfig({
          GEMINI_API_KEY: "gemini-key",
          GROQ_API_KEY: "groq-key",
        }),
      );

      const outcome = await llm.parseRequest("диван, нужен тёплый бокс до 40000");
      expect(outcome.errorCode).toBeNull();
      expect(outcome.ai?.types).toEqual([ListingType.BOX]);
      expect(outcome.ai?.amenities).toEqual([ListingAmenity.HEAT]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("AssistantService", () => {
    function createAssistantService(env: Partial<Record<keyof Env, string>> = {}) {
      const config = makeConfig(env);
      const llm = new LlmProvidersService(config);
      const geocoder = new GeocoderService(config);
      const listingsService = {
        findAllPublished: jest.fn().mockResolvedValue(demoListings),
      } as unknown as ListingsService;
      const statsService = {
        getStatsMap: jest.fn().mockResolvedValue(new Map()),
      } as unknown as StatsService;
      const pricingService = {
        estimateForListings: jest.fn().mockResolvedValue(new Map()),
      } as unknown as PricingService;
      const mediaPort: MediaPort = {
        validateOwnedMedia: jest.fn().mockResolvedValue([]),
        readMediaBuffers: jest.fn().mockResolvedValue([]),
      };

      return new AssistantService(
        llm,
        geocoder,
        listingsService,
        statsService,
        pricingService,
        mediaPort,
      );
    }

    it("rejects empty text with ASSISTANT_TEXT_EMPTY", async () => {
      const service = createAssistantService();
      await expect(service.ask("user-1", { text: "   " })).rejects.toMatchObject({
        response: { code: ErrorCode.ASSISTANT_TEXT_EMPTY },
      });
    });

    it("falls back to local estimator and widens radius when needed", async () => {
      const service = createAssistantService();
      const response = await service.ask("user-1", {
        text: "диван и 10 коробок",
        district: "nauryzbay",
        radiusKm: 0.5,
      });

      expect(response.source).toBe("local");
      expect(response.aiError).toBe("AI_NO_PROVIDER");
      expect(response.notes).toContain("AI_NO_PROVIDER");
      expect(response.notes).toContain("RADIUS_WIDENED");
      expect(response.fit?.low).toBe(2);
      expect(response.fit?.high).toBe(4);
      expect(response.found.length).toBeGreaterThan(0);
    });

    it("asks for size clarification on initial request without explicit dimensions", async () => {
      const service = createAssistantService();
      const response = await service.ask("user-1", {
        text: "диван и 10 коробок",
      });

      expect(response.needsClarification).toBe(true);
      expect(response.clarificationQuestion).toBeTruthy();
      expect(response.clarificationItems).toEqual(["Диван", "10 коробок"]);
    });

    it("skips clarification when user already specified dimensions or floor area", async () => {
      const service = createAssistantService();
      const withBoxDims = await service.ask("user-1", {
        text: "10 коробок 40x40x60 см и диван 2.2 м",
      });
      const withArea = await service.ask("user-1", {
        text: "диван и 10 коробок, нужно 6 м²",
      });

      expect(withBoxDims.needsClarification).toBe(false);
      expect(withBoxDims.clarificationQuestion).toBeNull();
      expect(withBoxDims.clarificationItems).toEqual([]);
      expect(withArea.needsClarification).toBe(false);
      expect(withArea.clarificationQuestion).toBeNull();
    });

    it("completes without clarification when clarification text is provided", async () => {
      const service = createAssistantService();
      const response = await service.ask("user-1", {
        text: "10 коробок и диван",
        clarification: "коробки примерно 50x40x40 см, диван длина 2 м",
      });

      expect(response.needsClarification).toBe(false);
      expect(response.clarificationQuestion).toBeNull();
      expect(response.clarificationItems).toEqual([]);
    });
  });
});
