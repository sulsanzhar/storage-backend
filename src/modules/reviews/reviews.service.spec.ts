import type { DataSource, Repository } from "typeorm";
import { ErrorCode } from "../../common/errors/error-code";
import type { MediaPort, RentalsReviewPort } from "../catalog/ports/integration.ports";
import type { StatsService } from "../catalog/stats.service";
import type { ListingsService } from "../listings/listings.service";
import type { UsersService } from "../users/users.service";
import type { Review } from "./entities/review.entity";
import { ReviewTag } from "./enums/review-tag.enum";
import { ReviewsService } from "./reviews.service";

describe("ReviewsService", () => {
  const tenantId = "00000000-0000-4000-8000-000000000101";
  const otherUserId = "00000000-0000-4000-8000-000000000102";
  const rentalId = "00000000-0000-4000-8000-000000000201";
  const listingId = "00000000-0000-4000-8000-000000000001";

  function createService(overrides?: {
    rental?: {
      id: string;
      listingId: string;
      tenantId: string;
      endDate: string;
      completed: boolean;
    } | null;
    reviewExists?: boolean;
    mediaPort?: MediaPort;
  }) {
    const reviewsRepo = {
      existsBy: jest.fn().mockResolvedValue(overrides?.reviewExists ?? false),
      find: jest.fn().mockResolvedValue([]),
    } as unknown as Repository<Review>;

    const listingsService = {
      findPublishedById: jest.fn().mockResolvedValue({ id: listingId }),
    } as unknown as ListingsService;

    const statsService = {
      recordReview: jest.fn().mockResolvedValue(undefined),
    } as unknown as StatsService;

    const usersService = {
      getById: jest.fn().mockResolvedValue({
        id: tenantId,
        firstName: "Sanzhar",
        lastName: "Sultan",
        avatarUrl: null,
      }),
    } as unknown as UsersService;

    const txRepo = {
      create: jest.fn((data: Partial<Review>) => ({
        id: "00000000-0000-4000-8000-000000000999",
        createdAt: new Date("2026-11-01T00:00:00Z"),
        ...data,
      })),
      save: jest.fn((entity: Review) => Promise.resolve(entity)),
    };

    const dataSource = {
      transaction: jest.fn((cb: (m: { getRepository: () => typeof txRepo }) => unknown) =>
        cb({ getRepository: () => txRepo }),
      ),
    } as unknown as DataSource;

    const rentalsReviewPort: RentalsReviewPort = {
      getRentalForReview: jest.fn().mockResolvedValue(
        overrides?.rental === undefined
          ? {
              id: rentalId,
              listingId,
              tenantId,
              endDate: "2026-10-30",
              completed: true,
            }
          : overrides.rental,
      ),
    };

    const mediaPort: MediaPort = overrides?.mediaPort ?? {
      validateOwnedMedia: jest.fn((_uid, ids: readonly string[]) => Promise.resolve([...ids])),
      readMediaBuffers: jest.fn().mockResolvedValue([]),
    };

    const service = new ReviewsService(
      reviewsRepo,
      listingsService,
      statsService,
      usersService,
      dataSource,
      rentalsReviewPort,
      mediaPort,
    );

    return { service, statsService, txRepo };
  }

  it("rejects when rental is not found", async () => {
    const { service } = createService({ rental: null });
    await expect(service.create(tenantId, { rentalId, rating: 5 })).rejects.toMatchObject({
      response: { code: ErrorCode.REVIEW_RENTAL_NOT_FOUND },
    });
  });

  it("rejects when caller is not the rental tenant", async () => {
    const { service } = createService();
    await expect(service.create(otherUserId, { rentalId, rating: 5 })).rejects.toMatchObject({
      response: { code: ErrorCode.REVIEW_NOT_RENTAL_TENANT },
    });
  });

  it("rejects when rental is not yet completed", async () => {
    const { service } = createService({
      rental: { id: rentalId, listingId, tenantId, endDate: "2026-12-30", completed: false },
    });
    await expect(service.create(tenantId, { rentalId, rating: 5 })).rejects.toMatchObject({
      response: { code: ErrorCode.REVIEW_RENTAL_NOT_COMPLETED },
    });
  });

  it("rejects duplicate review for the same rental", async () => {
    const { service } = createService({ reviewExists: true });
    await expect(service.create(tenantId, { rentalId, rating: 5 })).rejects.toMatchObject({
      response: { code: ErrorCode.REVIEW_ALREADY_EXISTS },
    });
  });

  it("rejects invalid review photo ownership", async () => {
    const { service } = createService({
      mediaPort: {
        validateOwnedMedia: jest.fn().mockRejectedValue(new Error("Forbidden media")),
        readMediaBuffers: jest.fn().mockResolvedValue([]),
      },
    });
    await expect(
      service.create(tenantId, {
        rentalId,
        rating: 5,
        photoMediaIds: ["00000000-0000-4000-8000-000000000301"],
      }),
    ).rejects.toMatchObject({
      response: { code: ErrorCode.REVIEW_PHOTO_INVALID },
    });
  });

  it("creates review and updates listing_stats atomically", async () => {
    const { service, statsService } = createService();
    const result = await service.create(tenantId, {
      rentalId,
      rating: 5,
      tags: [ReviewTag.DRY, ReviewTag.CLEAN],
      text: "Great dry space!",
    });

    expect(result.rating).toBe(5);
    expect(result.author.firstName).toBe("Sanzhar");
    expect(result.author.lastNameInitial).toBe("S");
    expect(statsService.recordReview).toHaveBeenCalledWith(listingId, 5, expect.anything());
  });
});
