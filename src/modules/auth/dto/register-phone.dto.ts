import {
  IsBoolean,
  IsOptional,
  IsPhoneNumber,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from "class-validator";

export class RegisterPhoneDto {
  /** E.164 format, e.g. +77012345678 */
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;

  @IsString()
  @Length(1, 50)
  firstName!: string;

  @IsString()
  @Length(1, 50)
  lastName!: string;

  @IsBoolean()
  termsAccepted!: boolean;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  city?: string;
}
