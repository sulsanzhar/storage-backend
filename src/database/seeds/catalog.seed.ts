import * as argon2 from "argon2";
import { Booking } from "../../modules/bookings/entities/booking.entity";
import { BookingStatus } from "../../modules/bookings/enums/booking-status.enum";
import { ListingStats } from "../../modules/catalog/entities/listing-stats.entity";
import { Listing } from "../../modules/listings/entities/listing.entity";
import { ListingStatus } from "../../modules/listings/enums/listing-status.enum";
import { Rental } from "../../modules/rentals/entities/rental.entity";
import { RentalStatus } from "../../modules/rentals/enums/rental-status.enum";
import { Review } from "../../modules/reviews/entities/review.entity";
import { ReviewTag } from "../../modules/reviews/enums/review-tag.enum";
import { User } from "../../modules/users/entities/user.entity";
import { UserRole } from "../../modules/users/enums/user-role.enum";
import dataSource from "../data-source";
import { DEMO_OWNERS, generateDemoCatalog } from "./catalog-data";

const DEMO_REVIEW_TEMPLATES: ReadonlyArray<{
  rating: number;
  tags: ReviewTag[];
  text: string;
}> = [
  {
    rating: 5,
    tags: [ReviewTag.CLEAN, ReviewTag.DRY, ReviewTag.ACCESS],
    text: "Очень чистое и сухое помещение, удобно подъезжать на машине. Владелец встретил вовремя и всё показал.",
  },
  {
    rating: 5,
    tags: [ReviewTag.SECURITY, ReviewTag.OWNER, ReviewTag.LOCK],
    text: "Полностью соответствует фотографиям. Хранили мебель и коробки на время ремонта — всё осталось в идеальном состоянии.",
  },
  {
    rating: 4,
    tags: [ReviewTag.DRY, ReviewTag.ACCESS],
    text: "Хороший вариант по цене, удобный доступ в любое время. Всё прошло спокойно и без накладок.",
  },
  {
    rating: 5,
    tags: [ReviewTag.CLEAN, ReviewTag.SECURITY, ReviewTag.OWNER],
    text: "Отличный владелец, всегда на связи. Помещение тёплое, с охраной и видеонаблюдением — смело рекомендую.",
  },
];

function deterministicUuid(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(12, "0")}`;
}

// Local development / demo catalog seed. Idempotent via deterministic UUIDs.
async function main(): Promise<void> {
  await dataSource.initialize();

  const usersRepo = dataSource.getRepository(User);
  const listingsRepo = dataSource.getRepository(Listing);
  const statsRepo = dataSource.getRepository(ListingStats);
  const bookingsRepo = dataSource.getRepository(Booking);
  const rentalsRepo = dataSource.getRepository(Rental);
  const reviewsRepo = dataSource.getRepository(Review);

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

  let seededReviews = 0;
  const reviewListingCount = Math.min(25, items.length);
  for (let i = 0; i < reviewListingCount; i++) {
    const item = items[i]!;
    const ownerId = ownerIds[item.ownerIndex]!;
    const reviewerIds = ownerIds.filter((id) => id !== ownerId);
    const count = 2 + (i % 3); // 2..4 reviews per top listing
    let ratingSum = 0;

    for (let j = 0; j < count; j++) {
      const tpl = DEMO_REVIEW_TEMPLATES[(i + j) % DEMO_REVIEW_TEMPLATES.length]!;
      const authorId = reviewerIds[(i + j) % reviewerIds.length]!;
      const seq = i * 10 + j + 1;
      const bookingId = deterministicUuid("00000000-0000-4000-9200", seq);
      const rentalId = deterministicUuid("00000000-0000-4000-9100", seq);
      const reviewId = deterministicUuid("00000000-0000-4000-9000", seq);
      const completedAt = new Date(basePublishedAt - (seq + 5) * 86_400_000);
      ratingSum += tpl.rating;

      await bookingsRepo.upsert(
        {
          id: bookingId,
          listingId: item.id,
          tenantId: authorId,
          ownerId,
          startDate: "2026-06-01",
          endDate: "2026-09-01",
          months: 3,
          priceMonthlySnapshot: item.priceMonthly,
          discountRate: 0.05,
          discountAmount: Math.round(item.priceMonthly * 3 * 0.05),
          totalAmount: Math.round(item.priceMonthly * 3 * 0.95),
          status: BookingStatus.CONFIRMED,
          instantBooking: item.instantBooking,
          contractAcceptedAt: completedAt,
        },
        ["id"],
      );

      await rentalsRepo.upsert(
        {
          id: rentalId,
          bookingId,
          listingId: item.id,
          tenantId: authorId,
          ownerId,
          startDate: "2026-06-01",
          endDate: "2026-09-01",
          months: 3,
          paidAmount: Math.round(item.priceMonthly * 3 * 0.95),
          paymentMethodMask: "Kaspi •••• 4242",
          accessType: item.accessType,
          accessCode: `DEMO-${1000 + seq}`,
          status: RentalStatus.COMPLETED,
          contractAcceptedAt: completedAt,
          completedAt,
        },
        ["id"],
      );

      await reviewsRepo.upsert(
        {
          id: reviewId,
          rentalId,
          listingId: item.id,
          authorId,
          rating: tpl.rating,
          tags: tpl.tags,
          text: tpl.text,
          photoMediaIds: [],
        },
        ["id"],
      );
      seededReviews++;
    }

    await statsRepo.upsert(
      {
        listingId: item.id,
        viewsCount: 25 + ((item.index * 13) % 180),
        favoritesCount: 2 + ((item.index * 5) % 24),
        reviewsCount: count,
        ratingSum,
        isDemo: false,
      },
      ["listingId"],
    );
  }

  console.log(
    `Seeded ${items.length} demo listings, ${ownerIds.length} demo owners, and ${seededReviews} reviews.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void dataSource.destroy());
