import { generateDemoCatalog } from "../../database/seeds/catalog-data";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import type { ListingsService } from "../listings/listings.service";
import { RecommendationsService, toMatchPct } from "./recommendations.service";

describe("RecommendationsService", () => {
  const demoListings: Listing[] = generateDemoCatalog().map(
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
        createdAt: new Date(),
        updatedAt: new Date(),
      }) as unknown as Listing,
  );

  function createService() {
    const listingsService = {
      getPublishedFingerprint: jest.fn().mockResolvedValue({ count: 187, fingerprint: "187:v1" }),
      findAllPublished: jest.fn().mockResolvedValue(demoListings),
    } as unknown as ListingsService;
    return { service: new RecommendationsService(listingsService), listingsService };
  }

  it("returns 4 similar listings excluding the source listing itself", async () => {
    const { service } = createService();
    const target = demoListings[0]!;
    const similar = await service.findSimilar(target.id, 4);

    expect(similar).toHaveLength(4);
    expect(similar.every((item) => item.listing.id !== target.id)).toBe(true);
    expect(similar[0]!.score).toBeGreaterThanOrEqual(similar[1]!.score);
    expect(similar.every((item) => item.matchPct >= 0 && item.matchPct <= 100)).toBe(true);
  });

  it("changes ranking when user favorites change", async () => {
    const { service } = createService();
    const garage = demoListings.find((l) => l.type === ListingType.GARAGE)!;
    const container = demoListings.find((l) => l.type === ListingType.CONTAINER)!;
    const candidateIds = demoListings.slice(0, 30).map((l) => l.id);

    const garageScores = await service.scoreListingsForFavorites([garage.id], candidateIds);
    const containerScores = await service.scoreListingsForFavorites([container.id], candidateIds);

    expect(garageScores).not.toBeNull();
    expect(containerScores).not.toBeNull();

    const topForGarage = [...garageScores!.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const topForContainer = [...containerScores!.entries()].sort((a, b) => b[1] - a[1])[0]![0];

    expect(topForGarage).not.toBe(topForContainer);
  });

  it("bounds matchPct between 0 and 100", () => {
    expect(toMatchPct(1)).toBe(100);
    expect(toMatchPct(0)).toBe(50);
    expect(toMatchPct(-1)).toBe(0);
    expect(toMatchPct(2)).toBe(100);
    expect(toMatchPct(-2)).toBe(0);
  });
});
