import { Controller, Get, Ip, Param, ParseUUIDPipe, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { CatalogService } from "./catalog.service";
import type {
  CatalogFacetsResponseDto,
  ListingDetailDto,
  MapPinDto,
  SearchListingsResponseDto,
  SimilarListingDto,
} from "./dto/catalog-responses.dto";
import { CatalogFacetsQueryDto, SearchListingsQueryDto } from "./dto/search-listings-query.dto";
import { OptionalJwtGuard } from "./guards/optional-jwt.guard";

@ApiTags("catalog")
@Controller("listings")
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @Get()
  search(
    @Query() query: SearchListingsQueryDto,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<SearchListingsResponseDto> {
    return this.catalogService.search(query, user ?? null);
  }

  @Public()
  @Get("map")
  getMapPins(@Query() query: SearchListingsQueryDto): Promise<MapPinDto[]> {
    return this.catalogService.getMapPins(query);
  }

  @Public()
  @Get("facets")
  getFacets(@Query() query: CatalogFacetsQueryDto): Promise<CatalogFacetsResponseDto> {
    return this.catalogService.getFacets(query.city);
  }

  @Public()
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @Get(":id")
  getDetail(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser | undefined,
    @Ip() ip: string,
  ): Promise<ListingDetailDto> {
    return this.catalogService.getDetail(id, user ?? null, ip);
  }

  @Public()
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @Get(":id/similar")
  getSimilar(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser | undefined,
  ): Promise<SimilarListingDto[]> {
    return this.catalogService.getSimilar(id, user ?? null);
  }
}
