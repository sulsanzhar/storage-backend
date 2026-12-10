import { ErrorCode } from "../../common/errors/error-code";
import type { FavoritesService } from "../favorites/favorites.service";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingAccessType } from "../listings/enums/listing-access-type.enum";
import { ListingAmenity } from "../listings/enums/listing-amenity.enum";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import type { ListingsService } from "../listings/listings.service";
import type { PricingService } from "../pricing/pricing.service";
import { UserRole } from "../users/enums/user-role.enum";
import type { UsersService } from "../users/users.service";
import { CatalogService, normalizeCity, parseBbox } from "./catalog.service";
import type { AvailabilityPort } from "./ports/integration.ports";
import type { RecommendationsService } from "./recommendations.service";
import type { StatsService } from "./stats.service";

describe("CatalogService", () => {
  function createMockQueryBuilder() {
    const whereCalls: Array<{ clause: string; params?: Record<string, unknown> }> = [];
    const qb: {
      andWhere: jest.Mock;
      select: jest.Mock;
      addSelect: jest.Mock;
      leftJoin: jest.Mock;
      setParameters: jest.Mock;
      orderBy: jest.Mock;
      addOrderBy: jest.Mock;
      skip: jest.Mock;
      take: jest.Mock;
      getCount: jest.Mock;
      getMany: jest.Mock;
      whereCalls: Array<{ clause: string; params?: Record<string, unknown> }>;
    } = {
      andWhere: jest.fn((clause: string, params?: Record<string, unknown>) => {
        whereCalls.push({ clause, params });
        return qb;
      }),
      select: jest.fn(),
      addSelect: jest.fn(),
      leftJoin: jest.fn(),
      setParameters: jest.fn(),
      orderBy: jest.fn(),
      addOrderBy: jest.fn(),
      skip: jest.fn(),
      take: jest.fn(),
      getCount: jest.fn().mockResolvedValue(0),
      getMany: jest.fn().mockResolvedValue([]),
      whereCalls,
    };
    qb.select.mockReturnValue(qb);
    qb.addSelect.mockReturnValue(qb);
    qb.leftJoin.mockReturnValue(qb);
    qb.setParameters.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.addOrderBy.mockReturnValue(qb);
    qb.skip.mockReturnValue(qb);
    qb.take.mockReturnValue(qb);
    return qb;
  }

  function createService(qb = createMockQueryBuilder()) {
    const listingsService = {
      createPublishedQuery: jest.fn().mockReturnValue(qb),
      findPublishedById: jest.fn().mockResolvedValue(null),
    } as unknown as ListingsService;

    const statsService = {
      getStatsMap: jest.fn().mockResolvedValue(new Map()),
      getStats: jest.fn().mockResolvedValue({
        viewsCount: 10,
        favoritesCount: 2,
        reviewsCount: 4,
        rating: 4.8,
        isDemo: false,
      }),
      recordView: jest.fn().mockResolvedValue(true),
      getOwnerAggregateRating: jest.fn().mockResolvedValue({ rating: 4.9, reviewsCount: 12 }),
    } as unknown as StatsService;

    const pricingService = {
      estimateForListings: jest.fn().mockResolvedValue(new Map()),
      estimateForListing: jest.fn().mockResolvedValue(null),
    } as unknown as PricingService;

    const favoritesService = {
      getFavoriteIds: jest.fn().mockResolvedValue([]),
      getFavoriteIdSet: jest.fn().mockResolvedValue(new Set()),
    } as unknown as FavoritesService;

    const recommendationsService = {
      findSimilar: jest.fn().mockResolvedValue([]),
      scoreListingsForFavorites: jest.fn().mockResolvedValue(null),
    } as unknown as RecommendationsService;

    const usersService = {
      getById: jest.fn().mockResolvedValue({
        id: "owner-1",
        email: "secret@example.com",
        passwordHash: "$argon2id$secret",
        phone: "+77001234567",
        firstName: "Erlan",
        lastName: "Akhmetov",
        avatarUrl: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      }),
    } as unknown as UsersService;

    const availabilityPort: AvailabilityPort = {
      getNextFreeDate: jest.fn().mockResolvedValue("2026-12-20"),
    };

    const service = new CatalogService(
      listingsService,
      statsService,
      pricingService,
      favoritesService,
      recommendationsService,
      usersService,
      availabilityPort,
    );

    return { service, qb, listingsService, statsService };
  }

  describe("helpers", () => {
    it("normalizes Russian and English Almaty city aliases", () => {
      expect(normalizeCity(undefined)).toBe("Almaty");
      expect(normalizeCity("Алматы")).toBe("Almaty");
      expect(normalizeCity("almaty")).toBe("Almaty");
      expect(normalizeCity("Астана")).toBe("Астана");
    });

    it("parses valid bounding boxes and rejects malformed ones", () => {
      expect(parseBbox("43.1,76.8,43.3,77.0")).toEqual({
        south: 43.1,
        west: 76.8,
        north: 43.3,
        east: 77.0,
      });
      expect(parseBbox("43.5,76.8,43.1,77.0")).toBeNull();
      expect(parseBbox("invalid")).toBeNull();
    });
  });

  describe("buildFilteredQuery", () => {
    it("applies SQL clauses for every filter parameter", () => {
      const { service, qb } = createService();

      service.buildFilteredQuery(
        {
          city: "Алматы",
          district: "medeu",
          types: [ListingType.GARAGE, ListingType.BOX],
          areaMin: 5,
          areaMax: 20,
          priceMax: 40_000,
          termMonths: 3,
          amenities: [ListingAmenity.HEAT, ListingAmenity.H24],
          access: ListingAccessType.SELF,
          verified: true,
          instant: true,
          bbox: "43.1,76.8,43.3,77.0",
        },
        8,
      );

      const clauses = qb.whereCalls.map((c) => c.clause);
      expect(clauses).toContain("l.city = :city");
      expect(clauses).toContain("l.district = :district");
      expect(clauses).toContain("l.type IN (:...types)");
      expect(clauses).toContain("l.area >= :areaMin");
      expect(clauses).toContain("l.area <= :areaMax");
      expect(clauses).toContain("l.price_monthly <= :priceMax");
      expect(clauses).toContain("l.min_term_months <= :termMonths");
      expect(clauses).toContain("l.amenities @> :amenities::text[]");
      expect(clauses).toContain("l.access_type = :access");
      expect(clauses).toContain("l.verified = true");
      expect(clauses).toContain("l.instant_booking = true");
      expect(clauses).toContain(
        "l.lat BETWEEN :south AND :north AND l.lng BETWEEN :west AND :east",
      );

      // needMinArea (8) overrides smaller areaMin (5)
      const areaMinCall = qb.whereCalls.find((c) => c.clause === "l.area >= :areaMin");
      expect(areaMinCall?.params).toEqual({ areaMin: 8 });
    });
  });

  describe("getDetail", () => {
    it("throws LISTING_NOT_FOUND when listing is missing or unpublished", async () => {
      const { service } = createService();
      await expect(service.getDetail("missing-id", null, "127.0.0.1")).rejects.toMatchObject({
        response: { code: ErrorCode.LISTING_NOT_FOUND },
      });
    });

    it("returns public owner info without sensitive fields and skips view count for the owner", async () => {
      const { service, listingsService, statsService } = createService();
      const listing = {
        id: "listing-1",
        ownerId: "owner-1",
        status: ListingStatus.PUBLISHED,
        type: ListingType.GARAGE,
        title: "Garage 18",
        description: "Dry garage",
        city: "Almaty",
        district: "medeu",
        address: "Dostyk 132",
        lat: 43.236,
        lng: 76.958,
        area: 18,
        ceilingHeight: 2.8,
        priceMonthly: 45000,
        minTermMonths: 1,
        amenities: ["h24"],
        accessType: ListingAccessType.SELF,
        instantBooking: true,
        verified: true,
        coverUrl: "/demo/place-1.jpg",
        photoUrls: ["/demo/place-1.jpg"],
        room3d: null,
        publishedAt: new Date("2026-10-01T00:00:00Z"),
      } as unknown as Listing;

      (listingsService.findPublishedById as jest.Mock).mockResolvedValue(listing);

      const detail = await service.getDetail(
        "listing-1",
        { id: "owner-1", role: UserRole.USER },
        "127.0.0.1",
      );

      expect(statsService.recordView).not.toHaveBeenCalled();
      expect(detail.owner).toEqual({
        id: "owner-1",
        firstName: "Erlan",
        lastNameInitial: "A",
        avatarUrl: null,
        memberSince: new Date("2026-01-01T00:00:00Z"),
        phoneVerified: true,
        rating: 4.9,
        reviewsCount: 12,
      });
      expect("email" in detail.owner).toBe(false);
      expect("phone" in detail.owner).toBe(false);
      expect("passwordHash" in detail.owner).toBe(false);
      expect(detail.availableFrom).toBe("2026-12-20");
    });
  });
});
