import { Body, Controller, Headers, HttpCode, HttpStatus, Ip, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { AccountAuthService } from "./account-auth.service";
import { AuthService } from "./auth.service";
import type { SessionContext } from "./auth.types";
import { AuthResponseDto } from "./dto/auth-response.dto";
import { LoginPhoneDto } from "./dto/login-phone.dto";
import { LoginDto } from "./dto/login.dto";
import { PasswordResetConfirmDto } from "./dto/password-reset-confirm.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { RegisterPhoneDto } from "./dto/register-phone.dto";
import { RegisterDto } from "./dto/register.dto";
import { SmsRequestDto, SmsRequestResponseDto } from "./dto/sms-request.dto";
import { SmsVerifyDto } from "./dto/sms-verify.dto";
import { SocialLoginDto } from "./dto/social-login.dto";
import { SocialProvider } from "./enums/social-provider.enum";
import { TokensService } from "./tokens.service";

@ApiTags("Auth")
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly accountAuthService: AccountAuthService,
    private readonly tokensService: TokensService,
  ) {}

  @Public()
  @Post("register")
  register(
    @Body() dto: RegisterDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.authService.register(dto, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("register-phone")
  registerPhone(
    @Body() dto: RegisterPhoneDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.registerByPhone(dto, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  login(
    @Body() dto: LoginDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.authService.login(dto, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("login-phone")
  @HttpCode(HttpStatus.OK)
  loginPhone(
    @Body() dto: LoginPhoneDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.loginByPhone(dto, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("sms/request")
  @HttpCode(HttpStatus.OK)
  requestSms(@Body() dto: SmsRequestDto): Promise<SmsRequestResponseDto> {
    return this.accountAuthService.requestSms(dto);
  }

  @Public()
  @Post("sms/verify")
  @HttpCode(HttpStatus.OK)
  verifySms(
    @Body() dto: SmsVerifyDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.verifySms(dto, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("password/reset-confirm")
  @HttpCode(HttpStatus.OK)
  resetPasswordConfirm(
    @Body() dto: PasswordResetConfirmDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.resetPasswordConfirm(dto, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("social/google")
  @HttpCode(HttpStatus.OK)
  socialGoogle(
    @Body() dto: SocialLoginDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.socialLogin(
      SocialProvider.GOOGLE,
      dto,
      toSession(userAgent, ipAddress),
    );
  }

  @Public()
  @Post("social/apple")
  @HttpCode(HttpStatus.OK)
  socialApple(
    @Body() dto: SocialLoginDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.socialLogin(
      SocialProvider.APPLE,
      dto,
      toSession(userAgent, ipAddress),
    );
  }

  @Public()
  @Post("social/telegram")
  @HttpCode(HttpStatus.OK)
  socialTelegram(
    @Body() dto: SocialLoginDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.accountAuthService.socialLogin(
      SocialProvider.TELEGRAM,
      dto,
      toSession(userAgent, ipAddress),
    );
  }

  @Public()
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body() dto: RefreshTokenDto,
    @Headers("user-agent") userAgent?: string,
    @Ip() ipAddress?: string,
  ): Promise<AuthResponseDto> {
    return this.authService.refresh(dto.refreshToken, toSession(userAgent, ipAddress));
  }

  @Public()
  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Body() dto: RefreshTokenDto): Promise<void> {
    return this.authService.logout(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Post("logout-all")
  @HttpCode(HttpStatus.NO_CONTENT)
  logoutAll(@CurrentUser() user: AuthUser): Promise<void> {
    return this.tokensService.revokeAllForUser(user.id);
  }
}

function toSession(userAgent?: string, ipAddress?: string): SessionContext {
  return { userAgent: userAgent?.slice(0, 512), ipAddress };
}
