import { Body, Controller, Headers, HttpCode, HttpStatus, Ip, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "../../common/decorators/public.decorator";
import { AuthService } from "./auth.service";
import type { SessionContext } from "./auth.types";
import { AuthResponseDto } from "./dto/auth-response.dto";
import { LoginDto } from "./dto/login.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { RegisterDto } from "./dto/register.dto";

@ApiTags("Auth")
@Public()
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  register(
    @Body() dto: RegisterDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.authService.register(dto, toSession(userAgent, ipAddress));
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  login(
    @Body() dto: LoginDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.authService.login(dto, toSession(userAgent, ipAddress));
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body() dto: RefreshTokenDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.authService.refresh(dto.refreshToken, toSession(userAgent, ipAddress));
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Body() dto: RefreshTokenDto): Promise<void> {
    return this.authService.logout(dto.refreshToken);
  }
}

function toSession(userAgent?: string, ipAddress?: string): SessionContext {
  return { userAgent: userAgent?.slice(0, 512), ipAddress };
}
