import { IsPhoneNumber, IsString, MaxLength } from "class-validator";

export class LoginPhoneDto {
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsString()
  @MaxLength(128)
  password!: string;
}
