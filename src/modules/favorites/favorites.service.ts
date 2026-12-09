import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, In, Repository } from "typeorm";
import { type Paginated, paginate, type PaginationQueryDto } from "../../common/dto/pagination.dto";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { ListingCardDto } from "../catalog/dto/listing-card.dto";
import { StatsService } from "../catalog/stats.service";
import { ListingsService } from "../listings/listings.service";
import { PricingService } from "../pricing/pricing.service";
import { Favorite } from "./entities/favorite.entity";

@Injectable()
export class FavoritesService {
  constructor(
    @InjectRepository(Favorite)
    private readonly favoritesRepo: Repository<Favorite>,
    private readonly listingsService: ListingsService,
    private readonly statsService: StatsService,
    private readonly pricingService: PricingService,
    private readonly dataSource: DataSource,
  ) {}

  async getFavoriteIds(userId: string): Promise<string[]> {
    const rows = await this.favoritesRepo.find({
      where: { userId },
      select: { listingId: true },
      order: { createdAt: "DESC" },
    });
    return rows.map((row) => row.listingId);
  }

  async getFavoriteIdSet(userId: string, listingIds?: readonly string[]): Promise<Set<string>> {
    if (listingIds && listingIds.length === 0) {
      return new Set();
    }
    const rows = await this.favoritesRepo.find({
      where: listingIds ? { userId, listingId: In([...listingIds]) } : { userId },
      select: { listingId: true },
    });
    return new Set(rows.map((row) => row.listingId));
  }

  async listFavorites(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<ListingCardDto>> {
    const [rows, total] = await this.favoritesRepo.findAndCount({
      where: { userId },
      order: { createdAt: "DESC" },
      skip: query.skip,
      take: query.limit,
    });

    if (rows.length === 0) {
      return paginate([], total, query);
    }

    const orderedIds = rows.map((row) => row.listingId);
    const listings = await this.listingsService.findPublishedByIds(orderedIds);
    const listingById = new Map(listings.map((item) => [item.id, item]));
    const orderedListings = orderedIds
      .map((id) => listingById.get(id))
      .filter((item): item is NonNullable<typeof item> => item !== undefined);

    const [statsMap, priceMap] = await Promise.all([
      this.statsService.getStatsMap(orderedListings.map((l) => l.id)),
      this.pricingService.estimateForListings(orderedListings),
    ]);

    const cards: ListingCardDto[] = orderedListings.map((listing) => {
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
        distanceKm: null,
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
        isFavorite: true,
      };
    });

    return paginate(cards, total, query);
  }

  async addFavorite(userId: string, listingId: string): Promise<void> {
    const listing = await this.listingsService.findPublishedById(listingId);
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Favorite);
      const insertResult = await repo
        .createQueryBuilder()
        .insert()
        .into(Favorite)
        .values({ userId, listingId })
        .orIgnore()
        .returning("id")
        .execute();

      const insertedCount = Array.isArray(insertResult.raw) ? insertResult.raw.length : 0;
      if (insertedCount > 0) {
        await this.statsService.adjustFavoritesCount(listingId, 1, manager);
      }
    });
  }

  async removeFavorite(userId: string, listingId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Favorite);
      const deleteResult = await repo.delete({ userId, listingId });
      if ((deleteResult.affected ?? 0) > 0) {
        await this.statsService.adjustFavoritesCount(listingId, -1, manager);
      }
    });
  }

  async importFavorites(
    userId: string,
    listingIds: readonly string[],
  ): Promise<{ imported: number; ids: string[] }> {
    const uniqueInputIds = Array.from(new Set(listingIds));
    if (uniqueInputIds.length === 0) {
      return { imported: 0, ids: await this.getFavoriteIds(userId) };
    }

    const published = await this.listingsService.findPublishedByIds(uniqueInputIds);
    const validIds = published.map((listing) => listing.id);

    let imported = 0;
    if (validIds.length > 0) {
      await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(Favorite);
        for (const listingId of validIds) {
          const insertResult = await repo
            .createQueryBuilder()
            .insert()
            .into(Favorite)
            .values({ userId, listingId })
            .orIgnore()
            .returning("id")
            .execute();

          const inserted = Array.isArray(insertResult.raw) ? insertResult.raw.length : 0;
          if (inserted > 0) {
            imported += 1;
            await this.statsService.adjustFavoritesCount(listingId, 1, manager);
          }
        }
      });
    }

    return {
      imported,
      ids: await this.getFavoriteIds(userId),
    };
  }
}
