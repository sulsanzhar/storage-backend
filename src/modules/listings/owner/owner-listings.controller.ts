import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../../common/types/auth-user";
import {
  CreateOwnerListingDto,
  Room3dRequestDto,
  SubmitOwnerListingDto,
  UpdateOwnerListingDto,
} from "./dto/owner-listing.dto";
import { OwnerListingsService } from "./owner-listings.service";

/** Owner wizard & «Мои объявления». Only the owner can see or edit a listing here. */
@ApiTags("owner-listings")
@ApiBearerAuth()
@Controller("owner/listings")
export class OwnerListingsController {
  constructor(private readonly service: OwnerListingsService) {}

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateOwnerListingDto) {
    return { listing: await this.service.create(user, dto) };
  }

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return { listings: await this.service.listMine(user) };
  }

  @Get(":id")
  async get(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return { listing: await this.service.getMine(user, id) };
  }

  @Get(":id/preview")
  preview(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.service.preview(user, id, false);
  }

  @Patch(":id")
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateOwnerListingDto,
  ) {
    return { listing: await this.service.update(user, id, dto) };
  }

  @Post(":id/submit")
  @HttpCode(HttpStatus.OK)
  async submit(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SubmitOwnerListingDto,
  ) {
    return { listing: await this.service.submit(user, id, dto.confirmRights) };
  }

  @Post(":id/hide")
  @HttpCode(HttpStatus.OK)
  async hide(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return { listing: await this.service.hide(user, id) };
  }

  @Post(":id/publish")
  @HttpCode(HttpStatus.OK)
  async republish(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return { listing: await this.service.republish(user, id) };
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.service.remove(user, id);
  }
}

/** POST /room3d — builds and stores a new 3D model version (moved from the Vite plugin). */
@ApiTags("room3d")
@ApiBearerAuth()
@Controller("room3d")
export class Room3dController {
  constructor(private readonly service: OwnerListingsService) {}

  @Post()
  generate(@CurrentUser() user: AuthUser, @Body() dto: Room3dRequestDto) {
    return this.service.generateModel(user, dto);
  }
}
