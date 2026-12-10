import { ArrayMaxSize, IsArray, IsUUID } from "class-validator";

export class ImportFavoritesDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID("4", { each: true })
  listingIds!: string[];
}

export class FavoriteIdsResponseDto {
  ids!: string[];
}

export class ImportFavoritesResponseDto {
  imported!: number;
  ids!: string[];
}
