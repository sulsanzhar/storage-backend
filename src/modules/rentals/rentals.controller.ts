import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { UserRole } from "../users/enums/user-role.enum";
import type { BookingResponseDto } from "../bookings/dto/booking.dto";
import type { AuthUser } from "../../common/types/auth-user";
import {
  ExtendRentalDto,
  type ReceiptResponseDto,
  type RentalResponseDto,
  ToggleAutoRenewDto,
} from "./dto/rental.dto";
import { RentalsService } from "./rentals.service";

@Controller()
export class RentalsController {
  constructor(private readonly rentalsService: RentalsService) {}

  @Get("me/rentals")
  getMyRentals(@CurrentUser() user: AuthUser): Promise<RentalResponseDto[]> {
    return this.rentalsService.getMyRentals(user.id);
  }

  @Get("rentals/:id")
  getRentalById(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<RentalResponseDto> {
    return this.rentalsService.getRentalById(user.id, id);
  }

  @Get("rentals/:id/receipt")
  getReceipt(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReceiptResponseDto> {
    return this.rentalsService.getReceipt(user.id, id);
  }

  @Patch("rentals/:id/auto-renew")
  toggleAutoRenew(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ToggleAutoRenewDto,
  ): Promise<RentalResponseDto> {
    return this.rentalsService.toggleAutoRenew(user.id, id, dto.autoRenew);
  }

  @Post("rentals/:id/extend")
  extendRental(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ExtendRentalDto,
  ): Promise<BookingResponseDto> {
    return this.rentalsService.extendRental(user.id, id, dto);
  }

  @Post("rentals/lifecycle/tick")
  @Roles(UserRole.ADMIN)
  runLifecycleSweep(): Promise<{
    completedCount: number;
    remindedCount: number;
    reviewInvitedCount: number;
    autoRenewedCount: number;
  }> {
    return this.rentalsService.runLifecycleSweep();
  }
}
