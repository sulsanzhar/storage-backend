import { IsBoolean, IsOptional, IsString, MaxLength } from "class-validator";
import { PayoutStatus } from "../enums/payout-status.enum";

export class CreatePayoutMethodDto {
  @IsString()
  @MaxLength(34)
  iban!: string;

  @IsString()
  @MaxLength(120)
  bankName!: string;

  @IsString()
  @MaxLength(120)
  recipientName!: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export interface PayoutMethodResponseDto {
  id: string;
  iban: string;
  bankName: string;
  recipientName: string;
  isDefault: boolean;
  createdAt: string;
}

export interface PayoutResponseDto {
  id: string;
  rentalId: string;
  payoutMethodId: string | null;
  grossAmount: number;
  platformFee: number;
  netAmount: number;
  status: PayoutStatus;
  heldAt: string;
  releasedAt: string | null;
}
