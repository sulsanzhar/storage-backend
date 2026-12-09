import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class CreateOwnerListingDto {
  /** Wizard form (keys of emptyForm() in src/create/listingForm.js). Unknown keys are ignored. */
  @IsOptional()
  @IsObject()
  form?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3)
  currentStep?: number;
}

export class UpdateOwnerListingDto extends CreateOwnerListingDto {
  /** Photo order (mediaIds, first = cover). Unlisted photos are kept at the end, never dropped. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsUUID("all", { each: true })
  photos?: string[];
}

export class SubmitOwnerListingDto {
  @IsBoolean()
  confirmRights!: boolean;
}

export class Room3dRequestDto {
  @IsUUID()
  listingId!: string;

  /** Up to 4 photos resized in the browser, base64 JPEG (for Gemini). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(1_500_000, { each: true })
  images?: string[];

  /** Local computer-vision summary from the browser (validated server-side). */
  @IsOptional()
  @IsObject()
  cv?: Record<string, unknown>;
}

export class ModerationDecisionDto {
  @IsIn(["approve", "reject"])
  decision!: "approve" | "reject";

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  reasons?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class ModerationQueueQueryDto {
  @IsOptional()
  @IsIn(["MODERATION", "PUBLISHED", "REJECTED"])
  status?: "MODERATION" | "PUBLISHED" | "REJECTED";
}

export class UploadMediaDto {
  @IsString()
  purpose!: string;

  @IsOptional()
  @IsUUID()
  listingId?: string;

  @IsOptional()
  @IsUUID()
  replaceMediaId?: string;
}

export class MediaAccessQueryDto {
  @IsOptional()
  @IsString()
  exp?: string;

  @IsOptional()
  @IsString()
  sig?: string;
}
