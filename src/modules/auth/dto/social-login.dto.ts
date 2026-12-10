import { IsBoolean, IsEmail, IsOptional, IsPhoneNumber, IsString, Length } from "class-validator";

export class SocialLoginDto {
  @IsOptional()
  @IsBoolean()
  simulateError?: boolean;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  providerUserId?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  firstName?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  lastName?: string;

  @IsOptional()
  @IsPhoneNumber("KZ")
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  username?: string;
}
