import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { BookingsService } from "./bookings.service";
import {
  AvailabilityQueryDto,
  type AvailabilityResponseDto,
  BookingDecisionDto,
  type BookingResponseDto,
  CreateBookingDto,
  CreateQuoteDto,
  type QuoteResponseDto,
} from "./dto/booking.dto";

@Controller()
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Public()
  @Get("listings/:id/availability")
  getAvailability(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: AvailabilityQueryDto,
  ): Promise<AvailabilityResponseDto> {
    return this.bookingsService.getAvailability(id, query);
  }

  @Public()
  @Post("quotes")
  createQuote(@Body() dto: CreateQuoteDto): Promise<QuoteResponseDto> {
    return this.bookingsService.calculateQuote(dto);
  }

  @Post("bookings")
  createBooking(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBookingDto,
  ): Promise<BookingResponseDto> {
    return this.bookingsService.createBooking(user.id, dto);
  }

  @Post("bookings/:id/decision")
  decideBooking(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: BookingDecisionDto,
  ): Promise<BookingResponseDto> {
    return this.bookingsService.decideBooking(user.id, id, dto);
  }

  @Get("me/bookings")
  getMyBookings(@CurrentUser() user: AuthUser): Promise<BookingResponseDto[]> {
    return this.bookingsService.getMyBookings(user.id);
  }

  @Get("me/booking-requests")
  getOwnerRequests(@CurrentUser() user: AuthUser): Promise<BookingResponseDto[]> {
    return this.bookingsService.getOwnerRequests(user.id);
  }
}
