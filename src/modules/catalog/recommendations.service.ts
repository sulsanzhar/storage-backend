import { Injectable } from "@nestjs/common";
import { cosine, standardize } from "../../common/math/linalg";
import type { Listing } from "../listings/entities/listing.entity";
import { ListingAmenity } from "../listings/enums/listing-amenity.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import { ListingsService } from "../listings/listings.service";

const REC_TYPES: readonly ListingType[] = [
  ListingType.GARAGE,
  ListingType.BOX,
  ListingType.PANTRY,
  ListingType.CONTAINER,
  ListingType.ROOM,
  ListingType.BASEMENT,
];

const REC_AMENITIES: readonly ListingAmenity[] = [
  ListingAmenity.HEAT,
  ListingAmenity.H24,
  ListingAmenity.VIDEO,
  ListingAmenity.LIFT,
  ListingAmenity.SECURITY,
  ListingAmenity.POWER,
];

const WEIGHTS = {
  type: 1.6,
  area: 1.2,
  ppm: 0.8,
  amen: 0.5,
  geo: 1.0,
} as const;

export interface SimilarListingMatch {
  listing: Listing;
  score: number;
  matchPct: number;
}

interface VectorCache {
  fingerprint: string;
  listings: Listing[];
  vectors: Map<string, number[]>;
}

export function toMatchPct(score: number): number {
  return Math.round(Math.max(0, Math.min(1, (score + 1) / 2)) * 100);
}

export function buildRecommendationVectors(listings: readonly Listing[]): Map<string, number[]> {
  const vectors = new Map<string, number[]>();
  if (listings.length === 0) {
    return vectors;
  }

  const rawRows = listings.map((listing) => {
    const safeArea = Math.max(1, listing.area);
    return [Math.log(safeArea), listing.priceMonthly / safeArea, listing.lat, listing.lng];
  });
  const scaler = standardize(rawRows);

  for (let i = 0; i < listings.length; i++) {
    const listing = listings[i]!;
    const scaled = scaler.apply(rawRows[i]!);
    const areaScaled = scaled[0] ?? 0;
    const ppmScaled = scaled[1] ?? 0;
    const latScaled = scaled[2] ?? 0;
    const lngScaled = scaled[3] ?? 0;

    const vec = [
      ...REC_TYPES.map((type) => (type === listing.type ? WEIGHTS.type : 0)),
      areaScaled * WEIGHTS.area,
      ppmScaled * WEIGHTS.ppm,
      latScaled * WEIGHTS.geo,
      lngScaled * WEIGHTS.geo,
      ...REC_AMENITIES.map((amenity) => (listing.amenities.includes(amenity) ? WEIGHTS.amen : 0)),
    ];

    vectors.set(listing.id, vec);
  }

  return vectors;
}

@Injectable()
export class RecommendationsService {
  private cache: VectorCache | null = null;

  constructor(private readonly listingsService: ListingsService) {}

  async findSimilar(listingId: string, limit = 4): Promise<SimilarListingMatch[]> {
    const { listings, vectors } = await this.getVectorCache();
    const targetVector = vectors.get(listingId);
    if (!targetVector) {
      return [];
    }

    return listings
      .filter((candidate) => candidate.id !== listingId)
      .map((candidate) => {
        const candidateVector = vectors.get(candidate.id) ?? [];
        const score = cosine(targetVector, candidateVector);
        return {
          listing: candidate,
          score,
          matchPct: toMatchPct(score),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  async scoreListingsForFavorites(
    favoriteIds: readonly string[],
    candidateIds: readonly string[],
  ): Promise<Map<string, number> | null> {
    if (favoriteIds.length === 0) {
      return null;
    }

    const { vectors } = await this.getVectorCache();
    const likedVectors = favoriteIds
      .map((id) => vectors.get(id))
      .filter((vec): vec is number[] => vec !== undefined);

    if (likedVectors.length === 0) {
      return null;
    }

    const dim = likedVectors[0]!.length;
    const profile: number[] = Array<number>(dim).fill(0);
    for (const vec of likedVectors) {
      for (let j = 0; j < dim; j++) {
        profile[j] = (profile[j] ?? 0) + (vec[j] ?? 0) / likedVectors.length;
      }
    }

    const scores = new Map<string, number>();
    for (const id of candidateIds) {
      const vec = vectors.get(id);
      scores.set(id, vec ? cosine(profile, vec) : 0);
    }
    return scores;
  }

  private async getVectorCache(): Promise<VectorCache> {
    const { fingerprint } = await this.listingsService.getPublishedFingerprint();
    if (this.cache && this.cache.fingerprint === fingerprint) {
      return this.cache;
    }

    const listings = await this.listingsService.findAllPublished();
    const vectors = buildRecommendationVectors(listings);
    this.cache = { fingerprint, listings, vectors };
    return this.cache;
  }
}
