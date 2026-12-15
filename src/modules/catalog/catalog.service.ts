import { Inject, Injectable } from "@nestjs/common";
import type { SelectQueryBuilder } from "typeorm";
import { paginate } from "../../common/dto/pagination.dto";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { AuthUser } from "../../common/types/auth-user";
import { FavoritesService } from "../favorites/favorites.service";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingType } from "../listings/enums/listing-type.enum";
import { ListingsService } from "../listings/listings.service";
import { PricingService } from "../pricing/pricing.service";
import { UsersService } from "../users/users.service";
import type {
  CatalogFacetsResponseDto,
  ListingDetailDto,
  MapPinDto,
  PublicOwnerDto,
  SearchListingsResponseDto,
  SearchSuggestionDto,
  SimilarListingDto,
} from "./dto/catalog-responses.dto";
import type { ListingCardDto } from "./dto/listing-card.dto";
import { CatalogSort, type SearchListingsQueryDto } from "./dto/search-listings-query.dto";
import { ALMATY_CENTER, ALMATY_CITY, findDistrictByCode } from "./geo/districts";
import { distanceKm, type GeoPoint } from "./geo/haversine";
import { AVAILABILITY_PORT, type AvailabilityPort } from "./ports/integration.ports";
import { RecommendationsService } from "./recommendations.service";
import { estimateSpaceFit } from "./space-fit";
import { StatsService } from "./stats.service";

export interface ParsedBbox {
  south: number;
  west: number;
  north: number;
  east: number;
}

const CITY_ALIASES: Readonly<Record<string, string>> = {
  алматы: ALMATY_CITY,
  almaty: ALMATY_CITY,
};

const HAVERSINE_SQL =
  "6371 * ACOS(LEAST(1.0, GREATEST(-1.0, COS(RADIANS(:originLat)) * COS(RADIANS(l.lat)) * COS(RADIANS(l.lng) - RADIANS(:originLng)) + SIN(RADIANS(:originLat)) * SIN(RADIANS(l.lat)))))";

export function normalizeCity(city?: string): string {
  const trimmed = city?.trim();
  if (!trimmed) {
    return ALMATY_CITY;
  }
  return CITY_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function parseBbox(bbox?: string): ParsedBbox | null {
  if (!bbox) {
    return null;
  }
  const parts = bbox.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((num) => !Number.isFinite(num))) {
    return null;
  }
  const [south, west, north, east] = parts as [number, number, number, number];
  if (south > north || west > east) {
    return null;
  }
  return { south, west, north, east };
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly listingsService: ListingsService,
    private readonly statsService: StatsService,
    private readonly pricingService: PricingService,
    private readonly favoritesService: FavoritesService,
    private readonly recommendationsService: RecommendationsService,
    private readonly usersService: UsersService,
    @Inject(AVAILABILITY_PORT)
    private readonly availabilityPort: AvailabilityPort,
  ) {}

  async search(
    query: SearchListingsQueryDto,
    currentUser: AuthUser | null,
  ): Promise<SearchListingsResponseDto> {
    const needEstimate = query.need?.trim() ? estimateSpaceFit(query.need.trim()) : null;
    const need = needEstimate ? { low: needEstimate.low, high: needEstimate.high } : null;
    const origin = this.resolveOrigin(query);

    let effectiveSort = query.sort;
    let forYouAvailable: boolean | undefined;

    if (query.sort === CatalogSort.FOR_YOU) {
      if (currentUser) {
        const favoriteIds = await this.favoritesService.getFavoriteIds(currentUser.id);
        if (favoriteIds.length > 0) {
          forYouAvailable = true;
          return this.searchForYou(query, currentUser, favoriteIds, origin, need);
        }
      }
      forYouAvailable = false;
      effectiveSort = CatalogSort.RATING;
    }

    const qb = this.buildFilteredQuery(query, need?.low);
    const total = await qb.getCount();

    if (total === 0) {
      const suggestions = await this.computeSuggestions(query, need?.low);
      return {
        ...paginate<ListingCardDto>([], 0, query),
        need,
        suggestions,
        ...(forYouAvailable !== undefined ? { forYouAvailable } : {}),
      };
    }

    this.applySorting(qb, effectiveSort, origin);
    qb.skip(query.skip).take(query.limit);
    const listings = await qb.getMany();

    const cards = await this.mapListingsToCards(listings, origin, currentUser);
    return {
      ...paginate(cards, total, query),
      need,
      suggestions: [],
      ...(forYouAvailable !== undefined ? { forYouAvailable } : {}),
    };
  }

  async getMapPins(query: SearchListingsQueryDto): Promise<MapPinDto[]> {
    const needEstimate = query.need?.trim() ? estimateSpaceFit(query.need.trim()) : null;
    const qb = this.buildFilteredQuery(query, needEstimate?.low);
    const rows = await qb
      .select([
        "l.id",
        "l.lat",
        "l.lng",
        "l.priceMonthly",
        "l.type",
        "l.title",
        "l.area",
        "l.district",
        "l.coverUrl",
      ])
      .take(500)
      .getMany();

    return rows.map((row) => ({
      id: row.id,
      lat: row.lat,
      lng: row.lng,
      price: row.priceMonthly,
      type: row.type,
      title: row.title,
      area: row.area,
      district: row.district,
      coverUrl: row.coverUrl,
    }));
  }

  async getFacets(cityInput?: string): Promise<CatalogFacetsResponseDto> {
    const city = normalizeCity(cityInput);
    const rows = await this.listingsService
      .createPublishedQuery("l")
      .select("l.type", "type")
      .addSelect("COUNT(l.id)", "count")
      .andWhere("l.city = :city", { city })
      .groupBy("l.type")
      .getRawMany<{ type: ListingType; count: string }>();

    const byType: Record<ListingType, number> = {
      [ListingType.GARAGE]: 0,
      [ListingType.BOX]: 0,
      [ListingType.PANTRY]: 0,
      [ListingType.CONTAINER]: 0,
      [ListingType.ROOM]: 0,
      [ListingType.BASEMENT]: 0,
    };

    let total = 0;
    for (const row of rows) {
      const count = Number(row.count);
      if (row.type in byType) {
        byType[row.type] = count;
      }
      total += count;
    }

    return { city, total, byType };
  }

  async getDetail(
    id: string,
    currentUser: AuthUser | null,
    viewerIp: string,
  ): Promise<ListingDetailDto> {
    const listing = await this.listingsService.findPublishedById(id);
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    if (currentUser?.id !== listing.ownerId) {
      const viewerKey = currentUser ? `u:${currentUser.id}` : `ip:${viewerIp || "unknown"}`;
      await this.statsService.recordView(listing.id, viewerKey);
    }

    const [stats, priceEstimate, availableFrom, owner, favoriteSet] = await Promise.all([
      this.statsService.getStats(listing.id),
      this.pricingService.estimateForListing(listing),
      this.availabilityPort.getNextFreeDate(listing.id),
      this.buildPublicOwner(listing.ownerId),
      currentUser
        ? this.favoritesService.getFavoriteIdSet(currentUser.id, [listing.id])
        : Promise.resolve(null),
    ]);

    return {
      id: listing.id,
      title: listing.title,
      description: listing.description,
      type: listing.type,
      area: listing.area,
      ceilingHeight: listing.ceilingHeight,
      city: listing.city,
      district: listing.district,
      address: listing.address,
      lat: listing.lat,
      lng: listing.lng,
      price: listing.priceMonthly,
      minTermMonths: listing.minTermMonths,
      amenities: listing.amenities,
      access: listing.accessType,
      verified: listing.verified,
      instant: listing.instantBooking,
      coverUrl: listing.coverUrl ?? listing.photoUrls[0] ?? null,
      photoUrls: listing.photoUrls,
      room3d: listing.room3d,
      publishedAt: listing.publishedAt,
      owner,
      stats,
      priceEstimate,
      availableFrom,
      ...(favoriteSet ? { isFavorite: favoriteSet.has(listing.id) } : {}),
    };
  }

  async getSimilar(id: string, currentUser: AuthUser | null): Promise<SimilarListingDto[]> {
    const listing = await this.listingsService.findPublishedById(id);
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    const matches = await this.recommendationsService.findSimilar(id, 4);
    const origin: GeoPoint = { lat: listing.lat, lng: listing.lng };
    const cards = await this.mapListingsToCards(
      matches.map((m) => m.listing),
      origin,
      currentUser,
    );

    return cards.map((card, index) => ({
      ...card,
      matchPct: matches[index]?.matchPct ?? 0,
    }));
  }

  buildFilteredQuery(
    query: Partial<SearchListingsQueryDto>,
    needMinArea?: number,
  ): SelectQueryBuilder<Listing> {
    const qb = this.listingsService.createPublishedQuery("l");
    const city = normalizeCity(query.city);
    qb.andWhere("l.city = :city", { city });

    if (query.district?.trim()) {
      qb.andWhere("l.district = :district", { district: query.district.trim().toLowerCase() });
    }

    if (query.types && query.types.length > 0) {
      qb.andWhere("l.type IN (:...types)", { types: query.types });
    }

    const effectiveAreaMin =
      query.areaMin !== undefined && needMinArea !== undefined
        ? Math.max(query.areaMin, needMinArea)
        : (query.areaMin ?? needMinArea);

    if (effectiveAreaMin !== undefined) {
      qb.andWhere("l.area >= :areaMin", { areaMin: effectiveAreaMin });
    }

    if (query.areaMax !== undefined) {
      qb.andWhere("l.area <= :areaMax", { areaMax: query.areaMax });
    }

    if (query.priceMax !== undefined) {
      qb.andWhere("l.price_monthly <= :priceMax", { priceMax: query.priceMax });
    }

    if (query.termMonths !== undefined) {
      qb.andWhere("l.min_term_months <= :termMonths", { termMonths: query.termMonths });
    }

    if (query.amenities && query.amenities.length > 0) {
      qb.andWhere("l.amenities @> :amenities::text[]", { amenities: query.amenities });
    }

    if (query.access) {
      qb.andWhere("l.access_type = :access", { access: query.access });
    }

    if (query.verified === true) {
      qb.andWhere("l.verified = true");
    }

    if (query.instant === true) {
      qb.andWhere("l.instant_booking = true");
    }

    const bbox = parseBbox(query.bbox);
    if (bbox) {
      qb.andWhere("l.lat BETWEEN :south AND :north AND l.lng BETWEEN :west AND :east", bbox);
    }

    return qb;
  }

  private async searchForYou(
    query: SearchListingsQueryDto,
    currentUser: AuthUser,
    favoriteIds: readonly string[],
    origin: GeoPoint,
    need: { low: number; high: number } | null,
  ): Promise<SearchListingsResponseDto> {
    const qb = this.buildFilteredQuery(query, need?.low);
    const matchingListings = await qb.getMany();
    const total = matchingListings.length;

    if (total === 0) {
      const suggestions = await this.computeSuggestions(query, need?.low);
      return {
        ...paginate<ListingCardDto>([], 0, query),
        need,
        suggestions,
        forYouAvailable: true,
      };
    }

    const scores = await this.recommendationsService.scoreListingsForFavorites(
      favoriteIds,
      matchingListings.map((l) => l.id),
    );

    const sorted = [...matchingListings].sort((a, b) => {
      const diff = (scores?.get(b.id) ?? 0) - (scores?.get(a.id) ?? 0);
      if (Math.abs(diff) > 1e-6) return diff;
      return distanceKm(origin, a) - distanceKm(origin, b);
    });

    const pageSlice = sorted.slice(query.skip, query.skip + query.limit);
    const cards = await this.mapListingsToCards(pageSlice, origin, currentUser);

    return {
      ...paginate(cards, total, query),
      need,
      suggestions: [],
      forYouAvailable: true,
    };
  }

  private applySorting(qb: SelectQueryBuilder<Listing>, sort: CatalogSort, origin: GeoPoint): void {
    qb.leftJoin("listing_stats", "s", "s.listing_id = l.id")
      .addSelect(HAVERSINE_SQL, "distance_km")
      .setParameters({ originLat: origin.lat, originLng: origin.lng });

    switch (sort) {
      case CatalogSort.PRICE:
        qb.orderBy("l.price_monthly", "ASC").addOrderBy("distance_km", "ASC");
        break;
      case CatalogSort.RATING:
        qb.addSelect(
          "CASE WHEN COALESCE(s.reviews_count, 0) > 0 THEN s.rating_sum / s.reviews_count ELSE 0 END",
          "avg_rating",
        )
          .orderBy("avg_rating", "DESC")
          .addOrderBy("distance_km", "ASC");
        break;
      case CatalogSort.POPULAR:
        qb.addSelect(
          "(COALESCE(s.favorites_count, 0) * 5 + COALESCE(s.views_count, 0) + COALESCE(s.reviews_count, 0) * 3)",
          "popularity_score",
        )
          .orderBy("popularity_score", "DESC")
          .addOrderBy("distance_km", "ASC");
        break;
      case CatalogSort.DISTANCE:
      case CatalogSort.FOR_YOU:
      default:
        qb.orderBy("distance_km", "ASC");
        break;
    }
  }

  private async computeSuggestions(
    query: SearchListingsQueryDto,
    needMinArea?: number,
  ): Promise<SearchSuggestionDto[]> {
    interface Candidate {
      code: string;
      patch: Record<string, unknown>;
      relaxedQuery: Partial<SearchListingsQueryDto>;
    }

    const candidates: Candidate[] = [];

    if (query.priceMax !== undefined && query.priceMax < 50_000) {
      candidates.push({
        code: "RELAX_PRICE_50K",
        patch: { priceMax: 50_000 },
        relaxedQuery: { ...query, priceMax: 50_000 },
      });
    }

    if (query.areaMin !== undefined && query.areaMin >= 40) {
      candidates.push({
        code: "RELAX_AREA_20_40",
        patch: { areaMin: 20, areaMax: 40 },
        relaxedQuery: { ...query, areaMin: 20, areaMax: 40 },
      });
    } else if (query.areaMin !== undefined || query.areaMax !== undefined) {
      candidates.push({
        code: "RELAX_AREA_ANY",
        patch: { areaMin: null, areaMax: null },
        relaxedQuery: { ...query, areaMin: undefined, areaMax: undefined },
      });
    }

    if (query.types && query.types.length > 0) {
      candidates.push({
        code: "RELAX_TYPES_ANY",
        patch: { types: [] },
        relaxedQuery: { ...query, types: undefined },
      });
    }

    if (query.termMonths !== undefined) {
      candidates.push({
        code: "RELAX_TERM_ANY",
        patch: { termMonths: null },
        relaxedQuery: { ...query, termMonths: undefined },
      });
    }

    const hasAdvanced =
      (query.amenities && query.amenities.length > 0) ||
      query.access !== undefined ||
      query.verified === true ||
      query.instant === true;

    if (hasAdvanced) {
      candidates.push({
        code: "RELAX_ADVANCED",
        patch: { amenities: [], access: null, verified: false, instant: false },
        relaxedQuery: {
          ...query,
          amenities: undefined,
          access: undefined,
          verified: undefined,
          instant: undefined,
        },
      });
    }

    const useful: SearchSuggestionDto[] = [];
    for (const candidate of candidates) {
      if (useful.length >= 3) break;
      const count = await this.buildFilteredQuery(candidate.relaxedQuery, needMinArea).getCount();
      if (count > 0) {
        useful.push({ code: candidate.code, patch: candidate.patch, count });
      }
    }

    return useful;
  }

  private async mapListingsToCards(
    listings: readonly Listing[],
    origin: GeoPoint,
    currentUser: AuthUser | null,
  ): Promise<ListingCardDto[]> {
    if (listings.length === 0) {
      return [];
    }

    const ids = listings.map((l) => l.id);
    const [statsMap, priceMap, favoriteSet] = await Promise.all([
      this.statsService.getStatsMap(ids),
      this.pricingService.estimateForListings(listings),
      currentUser
        ? this.favoritesService.getFavoriteIdSet(currentUser.id, ids)
        : Promise.resolve(null),
    ]);

    return listings.map((listing) => {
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
        distanceKm: +distanceKm(origin, listing).toFixed(1),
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
        ...(favoriteSet ? { isFavorite: favoriteSet.has(listing.id) } : {}),
      };
    });
  }

  private async buildPublicOwner(ownerId: string): Promise<PublicOwnerDto> {
    const owner = await this.usersService.getById(ownerId);
    const ownerListings = await this.listingsService
      .createPublishedQuery("l")
      .select(["l.id"])
      .andWhere("l.owner_id = :ownerId", { ownerId })
      .getMany();
    const aggregate = await this.statsService.getOwnerAggregateRating(
      ownerListings.map((item) => item.id),
    );

    return {
      id: owner.id,
      firstName: owner.firstName,
      lastNameInitial: owner.lastName.charAt(0).toUpperCase(),
      avatarUrl: owner.avatarUrl,
      memberSince: owner.createdAt,
      phoneVerified: owner.phone !== null && owner.phone.length > 0,
      rating: aggregate.rating,
      reviewsCount: aggregate.reviewsCount,
    };
  }

  private resolveOrigin(query: SearchListingsQueryDto): GeoPoint {
    if (query.lat !== undefined && query.lng !== undefined) {
      return { lat: query.lat, lng: query.lng };
    }
    if (query.district) {
      const district = findDistrictByCode(query.district);
      if (district) {
        return { lat: district.lat, lng: district.lng };
      }
    }
    return ALMATY_CENTER;
  }
}
