import { IsBoolean, IsEnum, IsOptional, IsPhoneNumber } from "class-validator";
import { OtpPurpose } from "../enums/otp-purpose.enum";

export class SmsRequestDto {
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsOptional()
  @IsEnum(OtpPurpose)
  purpose?: OtpPurpose;

  @IsOptional()
  @IsBoolean()
  simulateError?: boolean;
}

export class SmsRequestResponseDto {
  ok!: boolean;
  phone!: string;
  purpose!: OtpPurpose;
  retryAfterSec!: number;
  expiresInSec!: number;
  maxAttempts!: number;
  providerMode!: "sandbox" | "production";
  demoCode?: string;
}
