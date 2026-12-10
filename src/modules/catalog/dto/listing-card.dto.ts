import type { ListingAccessType } from "../../listings/enums/listing-access-type.enum";
import type { ListingType } from "../../listings/enums/listing-type.enum";

export type PriceVerdict = "good" | "market" | "high";

export class ListingPriceEstimateSummaryDto {
  predicted!: number;
  ratio!: number;
  verdict!: PriceVerdict;
  modelVersion!: number;
  sampleSize!: number;
  mae!: number;
}

export class ListingCardDto {
  id!: string;
  title!: string;
  type!: ListingType;
  area!: number;
  city!: string;
  district!: string;
  address!: string;
  lat!: number;
  lng!: number;
  distanceKm!: number | null;
  price!: number;
  minTermMonths!: number;
  amenities!: string[];
  access!: ListingAccessType;
  verified!: boolean;
  instant!: boolean;
  coverUrl!: string | null;
  rating!: number | null;
  reviewsCount!: number;
  priceEstimate!: ListingPriceEstimateSummaryDto | null;
  isFavorite?: boolean;
}
