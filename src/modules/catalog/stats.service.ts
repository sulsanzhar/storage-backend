import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { type EntityManager, In, Repository } from "typeorm";
import { ListingStats } from "./entities/listing-stats.entity";

export interface ListingStatsSummary {
  viewsCount: number;
  favoritesCount: number;
  reviewsCount: number;
  rating: number | null;
  isDemo: boolean;
}

@Injectable()
export class StatsService {
  private readonly viewDedupe = new Map<string, number>();
  private static readonly VIEW_DEDUPE_MS = 30 * 60 * 1000;

  constructor(
    @InjectRepository(ListingStats)
    private readonly statsRepo: Repository<ListingStats>,
  ) {}

  async getStatsMap(listingIds: readonly string[]): Promise<Map<string, ListingStatsSummary>> {
    const result = new Map<string, ListingStatsSummary>();
    if (listingIds.length === 0) {
      return result;
    }

    const rows = await this.statsRepo.find({
      where: { listingId: In([...listingIds]) },
    });

    for (const row of rows) {
      result.set(row.listingId, this.toSummary(row));
    }
    return result;
  }

  async getStats(listingId: string): Promise<ListingStatsSummary> {
    const row = await this.statsRepo.findOne({ where: { listingId } });
    return row
      ? this.toSummary(row)
      : { viewsCount: 0, favoritesCount: 0, reviewsCount: 0, rating: null, isDemo: false };
  }

  async ensureRow(listingId: string, manager?: EntityManager): Promise<void> {
    const repo = manager ? manager.getRepository(ListingStats) : this.statsRepo;
    await repo
      .createQueryBuilder()
      .insert()
      .into(ListingStats)
      .values({ listingId })
      .orIgnore()
      .execute();
  }

  async recordView(listingId: string, viewerKey: string): Promise<boolean> {
    const now = Date.now();
    const dedupeKey = `${listingId}:${viewerKey}`;
    const lastSeen = this.viewDedupe.get(dedupeKey);
    if (lastSeen !== undefined && now - lastSeen < StatsService.VIEW_DEDUPE_MS) {
      return false;
    }

    // Bound in-memory map size to prevent unbounded growth.
    if (this.viewDedupe.size > 20_000) {
      for (const [key, ts] of this.viewDedupe.entries()) {
        if (now - ts >= StatsService.VIEW_DEDUPE_MS) {
          this.viewDedupe.delete(key);
        }
      }
    }
    this.viewDedupe.set(dedupeKey, now);
    while (this.viewDedupe.size > 20_000) {
      const oldest = this.viewDedupe.keys().next().value;
      if (oldest === undefined) break;
      this.viewDedupe.delete(oldest);
    }

    await this.ensureRow(listingId);
    await this.statsRepo
      .createQueryBuilder()
      .update(ListingStats)
      .set({ viewsCount: () => `"views_count" + 1` })
      .where("listing_id = :listingId", { listingId })
      .execute();
    return true;
  }

  async adjustFavoritesCount(
    listingId: string,
    delta: 1 | -1,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager ? manager.getRepository(ListingStats) : this.statsRepo;
    await this.ensureRow(listingId, manager);
    await repo
      .createQueryBuilder()
      .update(ListingStats)
      .set({
        favoritesCount: () =>
          delta > 0 ? `"favorites_count" + 1` : `GREATEST(0, "favorites_count" - 1)`,
      })
      .where("listing_id = :listingId", { listingId })
      .execute();
  }

  async recordReview(listingId: string, rating: number, manager?: EntityManager): Promise<void> {
    const repo = manager ? manager.getRepository(ListingStats) : this.statsRepo;
    await this.ensureRow(listingId, manager);
    await repo
      .createQueryBuilder()
      .update(ListingStats)
      .set({
        reviewsCount: () => `"reviews_count" + 1`,
        ratingSum: () => `"rating_sum" + :rating`,
        isDemo: false,
      })
      .where("listing_id = :listingId", { listingId })
      .setParameter("rating", rating)
      .execute();
  }

  async getOwnerAggregateRating(
    listingIds: readonly string[],
  ): Promise<{ rating: number | null; reviewsCount: number }> {
    if (listingIds.length === 0) {
      return { rating: null, reviewsCount: 0 };
    }
    const rows = await this.statsRepo.find({
      where: { listingId: In([...listingIds]) },
    });
    let totalReviews = 0;
    let totalSum = 0;
    for (const row of rows) {
      totalReviews += row.reviewsCount;
      totalSum += row.ratingSum;
    }
    if (totalReviews === 0) {
      return { rating: null, reviewsCount: 0 };
    }
    return {
      rating: +(totalSum / totalReviews).toFixed(2),
      reviewsCount: totalReviews,
    };
  }

  private toSummary(row: ListingStats): ListingStatsSummary {
    const rating = row.reviewsCount > 0 ? +(row.ratingSum / row.reviewsCount).toFixed(1) : null;
    return {
      viewsCount: row.viewsCount,
      favoritesCount: row.favoritesCount,
      reviewsCount: row.reviewsCount,
      rating,
      isDemo: row.isDemo,
    };
  }
}
