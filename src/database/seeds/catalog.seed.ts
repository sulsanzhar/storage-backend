import * as argon2 from "argon2";
import { ListingStats } from "../../modules/catalog/entities/listing-stats.entity";
import { Listing } from "../../modules/listings/entities/listing.entity";
import { ListingStatus } from "../../modules/listings/enums/listing-status.enum";
import { User } from "../../modules/users/entities/user.entity";
import { UserRole } from "../../modules/users/enums/user-role.enum";
import dataSource from "../data-source";
import { DEMO_OWNERS, generateDemoCatalog } from "./catalog-data";

// Local development / demo catalog seed. Idempotent via deterministic UUIDs.
async function main(): Promise<void> {
  await dataSource.initialize();

  const usersRepo = dataSource.getRepository(User);
  const listingsRepo = dataSource.getRepository(Listing);
  const statsRepo = dataSource.getRepository(ListingStats);

  const passwordHash = await argon2.hash("Password123!");
  const ownerIds: string[] = [];

  for (const owner of DEMO_OWNERS) {
    let existing = await usersRepo.findOne({ where: { email: owner.email } });
    if (!existing) {
      existing = await usersRepo.save(
        usersRepo.create({
          id: owner.id,
          email: owner.email,
          firstName: owner.firstName,
          lastName: owner.lastName,
          passwordHash,
          role: UserRole.USER,
        }),
      );
    }
    ownerIds.push(existing.id);
  }

  const items = generateDemoCatalog();
  const basePublishedAt = new Date("2026-10-14T00:00:00.000Z").getTime();

  for (const item of items) {
    const ownerId = ownerIds[item.ownerIndex]!;
    const publishedAt = new Date(basePublishedAt - item.index * 3600_000);

    await listingsRepo.upsert(
      {
        id: item.id,
        ownerId,
        status: ListingStatus.PUBLISHED,
        type: item.type,
        title: item.title,
        description: item.description,
        city: item.city,
        district: item.district,
        address: item.address,
        lat: item.lat,
        lng: item.lng,
        area: item.area,
        ceilingHeight: item.ceilingHeight,
        priceMonthly: item.priceMonthly,
        minTermMonths: item.minTermMonths,
        amenities: item.amenities,
        accessType: item.accessType,
        instantBooking: item.instantBooking,
        verified: item.verified,
        coverUrl: item.coverUrl,
        photoUrls: item.photoUrls,
        room3d: null,
        publishedAt,
      },
      ["id"],
    );

    await statsRepo.upsert(
      {
        listingId: item.id,
        viewsCount: 25 + ((item.index * 13) % 180),
        favoritesCount: 2 + ((item.index * 5) % 24),
        reviewsCount: item.demoReviewsCount,
        ratingSum: +(item.demoRating * item.demoReviewsCount).toFixed(2),
        isDemo: true,
      },
      ["listingId"],
    );
  }

  console.log(`Seeded ${items.length} demo listings and ${ownerIds.length} demo owners.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void dataSource.destroy());
