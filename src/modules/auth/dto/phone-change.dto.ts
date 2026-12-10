import { IsBoolean, IsOptional, IsPhoneNumber, IsString, Length } from "class-validator";

export class RequestPhoneChangeDto {
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsOptional()
  @IsBoolean()
  simulateError?: boolean;
}

export class ConfirmPhoneChangeDto {
  @IsPhoneNumber("KZ")
  phone!: string;

  @IsString()
  @Length(4, 4)
  code!: string;
}
