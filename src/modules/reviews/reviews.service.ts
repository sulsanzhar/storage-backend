import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, In, QueryFailedError, Repository } from "typeorm";
import { type Paginated, paginate, type PaginationQueryDto } from "../../common/dto/pagination.dto";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import {
  MEDIA_PORT,
  type MediaPort,
  RENTALS_REVIEW_PORT,
  type RentalsReviewPort,
} from "../catalog/ports/integration.ports";
import { StatsService } from "../catalog/stats.service";
import { ListingsService } from "../listings/listings.service";
import { UsersService } from "../users/users.service";
import type { CreateReviewDto } from "./dto/create-review.dto";
import type { ReviewAuthorDto, ReviewResponseDto } from "./dto/review-response.dto";
import { Review } from "./entities/review.entity";

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewsRepo: Repository<Review>,
    private readonly listingsService: ListingsService,
    private readonly statsService: StatsService,
    private readonly usersService: UsersService,
    private readonly dataSource: DataSource,
    @Inject(RENTALS_REVIEW_PORT)
    private readonly rentalsReviewPort: RentalsReviewPort,
    @Inject(MEDIA_PORT)
    private readonly mediaPort: MediaPort,
  ) {}

  async listByListing(
    listingId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<ReviewResponseDto>> {
    const listing = await this.listingsService.findPublishedById(listingId);
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    const [rows, total] = await this.reviewsRepo.findAndCount({
      where: { listingId },
      order: { createdAt: "DESC" },
      skip: query.skip,
      take: query.limit,
    });

    const authorMap = await this.loadAuthors(rows.map((r) => r.authorId));
    const items: ReviewResponseDto[] = rows.map((row) =>
      this.toResponseDto(row, authorMap.get(row.authorId)),
    );

    return paginate(items, total, query);
  }

  async create(userId: string, dto: CreateReviewDto): Promise<ReviewResponseDto> {
    const rental = await this.rentalsReviewPort.getRentalForReview(dto.rentalId);
    if (!rental) {
      throw AppException.notFound(ErrorCode.REVIEW_RENTAL_NOT_FOUND, "Rental not found for review");
    }

    if (rental.tenantId !== userId) {
      throw AppException.forbidden(
        ErrorCode.REVIEW_NOT_RENTAL_TENANT,
        "Only the tenant of this rental can leave a review",
      );
    }

    if (!rental.completed) {
      throw AppException.conflict(
        ErrorCode.REVIEW_RENTAL_NOT_COMPLETED,
        "Review can only be created after the rental is completed",
      );
    }

    const existing = await this.reviewsRepo.existsBy({ rentalId: dto.rentalId });
    if (existing) {
      throw AppException.conflict(
        ErrorCode.REVIEW_ALREADY_EXISTS,
        "A review has already been submitted for this rental",
      );
    }

    const photoMediaIds = Array.from(new Set(dto.photoMediaIds ?? []));
    if (photoMediaIds.length > 0) {
      try {
        const validated = await this.mediaPort.validateOwnedMedia(userId, photoMediaIds, "review");
        if (validated.length !== photoMediaIds.length) {
          throw new Error("Invalid media count");
        }
      } catch {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.REVIEW_PHOTO_INVALID,
          "One or more review photos are invalid or do not belong to the author",
        );
      }
    }

    const saved = await this.insertReviewAndUpdateStats({
      rentalId: rental.id,
      listingId: rental.listingId,
      authorId: userId,
      rating: dto.rating,
      tags: Array.from(new Set(dto.tags ?? [])),
      text: dto.text?.trim() || null,
      photoMediaIds,
    });

    const authorMap = await this.loadAuthors([userId]);
    return this.toResponseDto(saved, authorMap.get(userId));
  }

  async findByRentalIds(
    rentalIds: readonly string[],
  ): Promise<Map<string, { id: string; rating: number }>> {
    const map = new Map<string, { id: string; rating: number }>();
    if (rentalIds.length === 0) {
      return map;
    }
    const rows = await this.reviewsRepo.find({
      where: { rentalId: In([...rentalIds]) },
      select: { id: true, rentalId: true, rating: true },
    });
    for (const row of rows) {
      map.set(row.rentalId, { id: row.id, rating: row.rating });
    }
    return map;
  }

  private async insertReviewAndUpdateStats(input: {
    rentalId: string;
    listingId: string;
    authorId: string;
    rating: number;
    tags: string[];
    text: string | null;
    photoMediaIds: string[];
  }): Promise<Review> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(Review);
        const entity = repo.create(input);
        const saved = await repo.save(entity);
        await this.statsService.recordReview(input.listingId, input.rating, manager);
        return saved;
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverCode = (error.driverError as { code?: string } | undefined)?.code;
        if (driverCode === "23505") {
          throw AppException.conflict(
            ErrorCode.REVIEW_ALREADY_EXISTS,
            "A review has already been submitted for this rental",
          );
        }
      }
      throw error;
    }
  }

  private async loadAuthors(authorIds: readonly string[]): Promise<Map<string, ReviewAuthorDto>> {
    const uniqueIds = Array.from(new Set(authorIds));
    const map = new Map<string, ReviewAuthorDto>();

    await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          const user = await this.usersService.getById(id);
          map.set(id, {
            id: user.id,
            firstName: user.firstName,
            lastNameInitial: user.lastName.charAt(0).toUpperCase(),
            avatarUrl: user.avatarUrl,
          });
        } catch {
          map.set(id, {
            id,
            firstName: "User",
            lastNameInitial: "",
            avatarUrl: null,
          });
        }
      }),
    );

    return map;
  }

  private toResponseDto(review: Review, author?: ReviewAuthorDto): ReviewResponseDto {
    return {
      id: review.id,
      rentalId: review.rentalId,
      listingId: review.listingId,
      rating: review.rating,
      tags: review.tags,
      text: review.text,
      photoMediaIds: review.photoMediaIds,
      createdAt: review.createdAt,
      author: author ?? {
        id: review.authorId,
        firstName: "User",
        lastNameInitial: "",
        avatarUrl: null,
      },
    };
  }
}
