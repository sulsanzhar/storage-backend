import { IsPhoneNumber, IsString, Length, MaxLength, MinLength } from "class-validator";

export class PasswordResetConfirmDto {
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsString()
  @Length(4, 4)
  code!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}
