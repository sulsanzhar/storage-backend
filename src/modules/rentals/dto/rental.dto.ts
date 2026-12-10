import { IsBoolean, IsInt, IsOptional, Max, Min } from "class-validator";
import { RentalStatus } from "../enums/rental-status.enum";

export class ExtendRentalDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  months?: number;
}

export class ToggleAutoRenewDto {
  @IsBoolean()
  autoRenew!: boolean;
}

export interface RentalOwnerContactDto {
  id: string;
  name: string;
  phone: string | null;
}

export interface RentalResponseDto {
  id: string;
  bookingId: string;
  listingId: string;
  listingTitle: string;
  listingAddress: string;
  listingCoverUrl: string | null;
  tenantId: string;
  ownerId: string;
  startDate: string;
  endDate: string;
  months: number;
  paidAmount: number;
  paymentMethodMask: string;
  accessType: string;
  accessCode: string;
  ownerContact: RentalOwnerContactDto | null;
  status: RentalStatus;
  completed: boolean;
  autoRenew: boolean;
  savePaymentMethod: boolean;
  receiptNumber: string | null;
  review: { id: string; rating: number } | null;
  canReview: boolean;
  reminder3dSentAt: string | null;
  reviewInvitedAt: string | null;
  createdAt: string;
}

export interface ReceiptResponseDto {
  rentalId: string;
  receiptNumber: string;
  amount: number;
  currency: string;
  paymentMethodMask: string;
  issuedAt: string;
  tenantAddressSnapshot: string | null;
  textContent: string;
  payload: Record<string, unknown>;
}
