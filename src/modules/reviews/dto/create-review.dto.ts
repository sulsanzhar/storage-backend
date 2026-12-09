import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ReviewTag } from "../enums/review-tag.enum";

export class CreateReviewDto {
  @IsUUID("4")
  rentalId!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsArray()
  @IsEnum(ReviewTag, { each: true })
  tags?: ReviewTag[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  text?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsUUID("4", { each: true })
  photoMediaIds?: string[];
}
