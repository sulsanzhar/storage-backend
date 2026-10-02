import { UserResponseDto } from "../../users/dto/user-response.dto";

export class AuthTokensDto {
  accessToken!: string;
  refreshToken!: string;
  /** Access token lifetime in seconds. */
  expiresIn!: number;
}

export class AuthResponseDto extends AuthTokensDto {
  user!: UserResponseDto;
}
