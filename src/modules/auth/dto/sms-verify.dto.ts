import { IsPhoneNumber, IsString, Length } from "class-validator";

export class SmsVerifyDto {
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsString()
  @Length(4, 4)
  code!: string;
}
