import { IsOptional, IsPhoneNumber, IsString, Length } from "class-validator";

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(1, 50)
  firstName?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  lastName?: string;

  /** E.164 format, e.g. +77011234567 */
  @IsOptional()
  @IsPhoneNumber("KZ")
  phone?: string;
}
