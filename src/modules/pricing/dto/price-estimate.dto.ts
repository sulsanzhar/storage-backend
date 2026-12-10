import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";
import { ListingAmenity } from "../../listings/enums/listing-amenity.enum";
import { ListingType } from "../../listings/enums/listing-type.enum";

export class EstimatePriceDto {
  @IsEnum(ListingType)
  type!: ListingType;

  @IsNumber()
  @Min(0.5)
  @Max(500)
  area!: number;

  @IsOptional()
  @IsArray()
  @IsEnum(ListingAmenity, { each: true })
  amenities?: ListingAmenity[];

  @IsOptional()
  @IsString()
  district?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @IsOptional()
  @IsBoolean()
  verified?: boolean;
}

export class PriceEstimateResponseDto {
  price!: number;
  low!: number;
  high!: number;
  modelVersion!: number;
  mae!: number;
  r2!: number;
  sampleSize!: number;
}

export class RetrainPriceModelResponseDto {
  version!: number;
  sampleSize!: number;
  mae!: number;
  r2!: number;
  sampleFingerprint!: string;
}
