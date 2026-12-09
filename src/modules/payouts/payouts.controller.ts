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
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import {
  CreatePayoutMethodDto,
  type PayoutMethodResponseDto,
  type PayoutResponseDto,
} from "./dto/payout.dto";
import { PayoutsService } from "./payouts.service";

@Controller()
export class PayoutsController {
  constructor(private readonly payoutsService: PayoutsService) {}

  @Get("me/payout-methods")
  listMethods(@CurrentUser() user: AuthUser): Promise<PayoutMethodResponseDto[]> {
    return this.payoutsService.listMethods(user.id);
  }

  @Post("me/payout-methods")
  addMethod(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePayoutMethodDto,
  ): Promise<PayoutMethodResponseDto> {
    return this.payoutsService.addMethod(user.id, dto);
  }

  @Patch("me/payout-methods/:id/default")
  setDefaultMethod(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PayoutMethodResponseDto> {
    return this.payoutsService.setDefaultMethod(user.id, id);
  }

  @Delete("me/payout-methods/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteMethod(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.payoutsService.deleteMethod(user.id, id);
  }

  @Get("me/payouts")
  listPayouts(@CurrentUser() user: AuthUser): Promise<PayoutResponseDto[]> {
    return this.payoutsService.listOwnerPayouts(user.id);
  }

  @Post("rentals/:id/release-payout")
  releasePayout(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PayoutResponseDto> {
    return this.payoutsService.releasePayoutForRental(user.id, id);
  }
}
