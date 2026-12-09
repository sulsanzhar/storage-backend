import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { Roles } from "../../../common/decorators/roles.decorator";
import type { AuthUser } from "../../../common/types/auth-user";
import { UserRole } from "../../users/enums/user-role.enum";
import { ModerationDecisionDto, ModerationQueueQueryDto } from "./dto/owner-listing.dto";
import { ModerationService } from "./moderation.service";
import { OwnerListingsService } from "./owner-listings.service";

/**
 * Protected moderation API. UserRole has no MODERATOR yet (Ramzat's users module) — ADMIN moderates.
 * When a MODERATOR role is added, extend MODERATION_ROLES only.
 */
export const MODERATION_ROLES = [UserRole.ADMIN];

@ApiTags("moderation")
@ApiBearerAuth()
@Roles(...MODERATION_ROLES)
@Controller("moderation")
export class ModerationController {
  constructor(
    private readonly moderation: ModerationService,
    private readonly owner: OwnerListingsService,
  ) {}

  @Get("queue")
  queue(@Query() query: ModerationQueueQueryDto) {
    return this.moderation.queue(query.status);
  }

  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.moderation.getOne(id);
  }

  @Get(":id/preview")
  preview(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.owner.preview(user, id, true);
  }

  @Post(":id/decision")
  @HttpCode(HttpStatus.OK)
  async decide(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ModerationDecisionDto,
  ) {
    return { listing: await this.moderation.decide(user, id, dto) };
  }
}
