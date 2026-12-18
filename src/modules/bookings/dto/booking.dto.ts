import { Type } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { BookingDecision, BookingStatus } from "../enums/booking-status.enum";

export class AvailabilityQueryDto {
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(36)
  months?: number;
}

export class CreateQuoteDto {
  @IsUUID()
  listingId!: string;

  @IsDateString()
  startDate!: string;

  @IsInt()
  @Min(1)
  @Max(36)
  months!: number;
}

export class CreateBookingDto {
  @IsUUID()
  listingId!: string;

  @IsDateString()
  startDate!: string;

  @IsInt()
  @Min(1)
  @Max(36)
  months!: number;

  @IsBoolean()
  agreeToContract!: boolean;

  @IsOptional()
  @IsBoolean()
  savePaymentMethod?: boolean;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  tenantFullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  tenantIin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  tenantPhone?: string;
}

export class BookingDecisionDto {
  @IsEnum(BookingDecision)
  decision!: BookingDecision;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export interface QuoteResponseDto {
  listingId: string;
  startDate: string;
  endDate: string;
  months: number;
  priceMonthly: number;
  baseAmount: number;
  discountRate: number;
  discountAmount: number;
  fee: number;
  totalAmount: number;
  instantBooking: boolean;
}

export interface AvailabilityResponseDto {
  listingId: string;
  minTermMonths: number;
  instantBooking: boolean;
  availableFrom: string;
  requestedRangeAvailable: boolean | null;
  busyRanges: Array<{ startDate: string; endDate: string }>;
}

export interface BookingResponseDto {
  id: string;
  listingId: string;
  listingTitle?: string;
  tenantId: string;
  tenantName?: string;
  ownerId: string;
  startDate: string;
  endDate: string;
  months: number;
  priceMonthly: number;
  discountRate: number;
  discountAmount: number;
  totalAmount: number;
  status: BookingStatus;
  instantBooking: boolean;
  requiresPayment: boolean;
  contractAcceptedAt: string | null;
  savePaymentMethod: boolean;
  autoRenew: boolean;
  decisionAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}
