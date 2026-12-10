import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { type Paginated, PaginationQueryDto } from "../../common/dto/pagination.dto";
import type { AuthUser } from "../../common/types/auth-user";
import type { ListingCardDto } from "../catalog/dto/listing-card.dto";
import {
  type FavoriteIdsResponseDto,
  ImportFavoritesDto,
  type ImportFavoritesResponseDto,
} from "./dto/import-favorites.dto";
import { FavoritesService } from "./favorites.service";

@ApiTags("favorites")
@ApiBearerAuth()
@Controller("me/favorites")
export class FavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<ListingCardDto>> {
    return this.favoritesService.listFavorites(user.id, query);
  }

  @Get("ids")
  async listIds(@CurrentUser() user: AuthUser): Promise<FavoriteIdsResponseDto> {
    const ids = await this.favoritesService.getFavoriteIds(user.id);
    return { ids };
  }

  @Put(":listingId")
  @HttpCode(HttpStatus.NO_CONTENT)
  add(
    @CurrentUser() user: AuthUser,
    @Param("listingId", ParseUUIDPipe) listingId: string,
  ): Promise<void> {
    return this.favoritesService.addFavorite(user.id, listingId);
  }

  @Delete(":listingId")
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthUser,
    @Param("listingId", ParseUUIDPipe) listingId: string,
  ): Promise<void> {
    return this.favoritesService.removeFavorite(user.id, listingId);
  }

  @Post("import")
  @HttpCode(HttpStatus.OK)
  importGuestFavorites(
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportFavoritesDto,
  ): Promise<ImportFavoritesResponseDto> {
    return this.favoritesService.importFavorites(user.id, dto.listingIds);
  }
}
