import type { PaginationMeta } from "../../../common/dto/pagination.dto";
import type { ListingRoom3dPayload } from "../../listings/entities/listing.entity";
import type { ListingAccessType } from "../../listings/enums/listing-access-type.enum";
import type { ListingType } from "../../listings/enums/listing-type.enum";
import { ListingCardDto, type ListingPriceEstimateSummaryDto } from "./listing-card.dto";

export class SearchNeedRangeDto {
  low!: number;
  high!: number;
}

export class SearchSuggestionDto {
  code!: string;
  patch!: Record<string, unknown>;
  count!: number;
}

export class SearchListingsResponseDto {
  items!: ListingCardDto[];
  meta!: PaginationMeta;
  need!: SearchNeedRangeDto | null;
  suggestions!: SearchSuggestionDto[];
  forYouAvailable?: boolean;
}

export class MapPinDto {
  id!: string;
  lat!: number;
  lng!: number;
  price!: number;
  type!: ListingType;
  title!: string;
  area!: number;
  district!: string;
  coverUrl!: string | null;
}

export class CatalogFacetsResponseDto {
  city!: string;
  total!: number;
  byType!: Record<ListingType, number>;
}

export class PublicOwnerDto {
  id!: string;
  firstName!: string;
  lastNameInitial!: string;
  avatarUrl!: string | null;
  memberSince!: Date;
  phoneVerified!: boolean;
  rating!: number | null;
  reviewsCount!: number;
}

export class ListingDetailStatsDto {
  viewsCount!: number;
  favoritesCount!: number;
  reviewsCount!: number;
  rating!: number | null;
  isDemo!: boolean;
}

export class ListingDetailDto {
  id!: string;
  title!: string;
  description!: string;
  type!: ListingType;
  area!: number;
  ceilingHeight!: number | null;
  city!: string;
  district!: string;
  address!: string;
  lat!: number;
  lng!: number;
  price!: number;
  minTermMonths!: number;
  amenities!: string[];
  access!: ListingAccessType;
  verified!: boolean;
  instant!: boolean;
  coverUrl!: string | null;
  photoUrls!: string[];
  room3d!: ListingRoom3dPayload | null;
  publishedAt!: Date | null;
  owner!: PublicOwnerDto;
  stats!: ListingDetailStatsDto;
  priceEstimate!: ListingPriceEstimateSummaryDto | null;
  availableFrom!: string | null;
  isFavorite?: boolean;
}

export class SimilarListingDto extends ListingCardDto {
  matchPct!: number;
}
