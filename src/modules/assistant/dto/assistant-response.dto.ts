import { ListingCardDto } from "../../catalog/dto/listing-card.dto";
import type { SpaceFitRow } from "../../catalog/space-fit";
import type { ListingAmenity } from "../../listings/enums/listing-amenity.enum";
import type { ListingType } from "../../listings/enums/listing-type.enum";

export type AssistantNoteCode =
  | "AI_NO_PROVIDER"
  | "AI_UNAVAILABLE"
  | "AI_TIMEOUT"
  | "GEOCODE_NOT_FOUND"
  | "RADIUS_WIDENED"
  | "PHOTOS_NOT_ANALYZED"
  | "GEO_OUTSIDE_ALMATY";

export interface NormalizedAiItem {
  name: string;
  count: number;
  volumeM3: number;
}

export interface NormalizedAiResult {
  language: "ru" | "kk" | "en";
  items: NormalizedAiItem[];
  types: ListingType[];
  maxPrice: number;
  minArea: number;
  amenities: ListingAmenity[];
  location: string;
  radiusKm: number;
  summary: string;
  tip: string;
  hasExplicitSize: boolean;
  clarificationQuestion: string;
}

export interface AssistantFitDto {
  rows: SpaceFitRow[];
  aisleVolume: number;
  volume: number;
  low: number;
  high: number;
  recommendedTypes: ListingType[];
}

export interface AssistantOriginDto {
  lat: number;
  lng: number;
  districtCode?: string;
  label?: string;
  fromGeo: boolean;
}

export class AssistantFoundListingDto extends ListingCardDto {
  match!: number;
}

export class AssistantResponseDto {
  source!: "ai" | "local";
  model!: string | null;
  aiError!: AssistantNoteCode | null;
  ai!: NormalizedAiResult | null;
  fit!: AssistantFitDto | null;
  origin!: AssistantOriginDto;
  radius!: number;
  found!: AssistantFoundListingDto[];
  notes!: AssistantNoteCode[];
  needsClarification!: boolean;
  clarificationQuestion!: string | null;
  clarificationItems!: string[];
}
