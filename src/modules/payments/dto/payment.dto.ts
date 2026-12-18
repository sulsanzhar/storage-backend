import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from "class-validator";
import { PaymentAction, PaymentMethod, PaymentStatus } from "../enums/payment.enum";

export class ProcessPaymentDto {
  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @IsUUID()
  bookingId!: string;

  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @IsOptional()
  @IsEnum(PaymentAction)
  action?: PaymentAction;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  testToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  cardMask?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  @IsIn(["success", "declined", "insufficient", "otp_failed", "expired"])
  outcome?: "success" | "declined" | "insufficient" | "otp_failed" | "expired";

  @IsOptional()
  @IsBoolean()
  simulateExpired?: boolean;
}

export interface PaymentResponseDto {
  id: string;
  bookingId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  currency: string;
  cardMask: string | null;
  failureReason: string | null;
  qrExpiresAt: string | null;
  paidAt: string | null;
  rentalId: string | null;
  receiptNumber: string | null;
}
