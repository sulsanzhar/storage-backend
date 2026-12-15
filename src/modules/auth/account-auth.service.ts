import { createHash, randomInt } from "node:crypto";
import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import * as argon2 from "argon2";
import { IsNull, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { MediaScope, MediaVisibility } from "../media/entities/media-file.entity";
import { MediaService, type UploadedFileLike } from "../media/media.service";
import { UserResponseDto } from "../users/dto/user-response.dto";
import type { User } from "../users/entities/user.entity";
import { UserStatus } from "../users/enums/user-status.enum";
import { UsersService } from "../users/users.service";
import type { SessionContext } from "./auth.types";
import type { AuthResponseDto } from "./dto/auth-response.dto";
import type { ChangePasswordDto } from "./dto/change-password.dto";
import type { LoginPhoneDto } from "./dto/login-phone.dto";
import type { PasswordResetConfirmDto } from "./dto/password-reset-confirm.dto";
import type { ConfirmPhoneChangeDto, RequestPhoneChangeDto } from "./dto/phone-change.dto";
import type { RegisterPhoneDto } from "./dto/register-phone.dto";
import type { SmsRequestDto, SmsRequestResponseDto } from "./dto/sms-request.dto";
import type { SmsVerifyDto } from "./dto/sms-verify.dto";
import type { SocialLoginDto } from "./dto/social-login.dto";
import { OtpCode } from "./entities/otp-code.entity";
import { SocialIdentity } from "./entities/social-identity.entity";
import { OtpPurpose } from "./enums/otp-purpose.enum";
import { SocialProvider } from "./enums/social-provider.enum";
import { SandboxProvidersService } from "./sandbox-providers.service";
import { TokensService } from "./tokens.service";

const OTP_COOLDOWN_SEC = 30;
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class AccountAuthService {
  constructor(
    @InjectRepository(OtpCode)
    private readonly otpRepository: Repository<OtpCode>,
    @InjectRepository(SocialIdentity)
    private readonly socialRepository: Repository<SocialIdentity>,
    private readonly usersService: UsersService,
    private readonly tokensService: TokensService,
    private readonly providers: SandboxProvidersService,
    private readonly mediaService: MediaService,
  ) {}

  async registerByPhone(dto: RegisterPhoneDto, session: SessionContext): Promise<AuthResponseDto> {
    if (!dto.termsAccepted) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AUTH_TERMS_REQUIRED,
        "Terms and privacy consent is required",
      );
    }

    if (await this.usersService.findByPhone(dto.phone)) {
      throw AppException.conflict(ErrorCode.AUTH_PHONE_TAKEN, "Phone number is already registered");
    }

    const digits = dto.phone.replace(/\D/g, "");
    const user = await this.usersService.create({
      email: `phone_${digits}@users.storage.local`,
      passwordHash: await argon2.hash(dto.password),
      firstName: dto.firstName.trim(),
      lastName: dto.lastName.trim(),
      phone: dto.phone,
      phoneVerified: true,
      city: dto.city ?? "Almaty",
      termsAcceptedAt: new Date(),
    });

    return this.buildAuthResponse(user, session);
  }

  async loginByPhone(dto: LoginPhoneDto, session: SessionContext): Promise<AuthResponseDto> {
    const user = await this.usersService.findByPhone(dto.phone);
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw AppException.unauthorized(
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        "Invalid phone or password",
      );
    }
    this.assertActive(user);
    return this.buildAuthResponse(user, session);
  }

  async requestSms(dto: SmsRequestDto): Promise<SmsRequestResponseDto> {
    const purpose = dto.purpose ?? OtpPurpose.LOGIN;
    if (purpose === OtpPurpose.PASSWORD_RESET) {
      const exists = await this.usersService.findByPhone(dto.phone);
      if (!exists) {
        throw AppException.notFound(ErrorCode.USER_NOT_FOUND, "Account with this phone not found");
      }
    }

    await this.enforceOtpCooldown(dto.phone, purpose);
    const code = String(randomInt(1000, 10000));
    const delivery = this.providers.sendSms(dto.phone, code, dto.simulateError);

    await this.otpRepository.save(
      this.otpRepository.create({
        phone: dto.phone,
        purpose,
        userId: null,
        codeHash: this.hashCode(code),
        demoCode: delivery.demoCode ?? null,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        consumedAt: null,
      }),
    );

    return {
      ok: true,
      phone: dto.phone,
      purpose,
      retryAfterSec: OTP_COOLDOWN_SEC,
      expiresInSec: OTP_TTL_MS / 1000,
      maxAttempts: OTP_MAX_ATTEMPTS,
      providerMode: delivery.providerMode,
      ...(delivery.demoCode ? { demoCode: delivery.demoCode } : {}),
    };
  }

  async verifySms(dto: SmsVerifyDto, session: SessionContext): Promise<AuthResponseDto> {
    const otp = await this.consumeOtp(dto.phone, OtpPurpose.LOGIN, dto.code, null);
    let user = await this.usersService.findByPhone(otp.phone);
    if (!user) {
      const digits = otp.phone.replace(/\D/g, "");
      user = await this.usersService.create({
        email: `phone_${digits}@users.storage.local`,
        passwordHash: await argon2.hash(randomInt(100000, 999999).toString() + digits),
        firstName: "User",
        lastName: digits.slice(-4),
        phone: otp.phone,
        phoneVerified: true,
        termsAcceptedAt: new Date(),
      });
    }
    this.assertActive(user);
    return this.buildAuthResponse(user, session);
  }

  async resetPasswordConfirm(
    dto: PasswordResetConfirmDto,
    session: SessionContext,
  ): Promise<AuthResponseDto> {
    await this.consumeOtp(dto.phone, OtpPurpose.PASSWORD_RESET, dto.code, null);
    const user = await this.usersService.findByPhone(dto.phone);
    if (!user) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, "User not found");
    }
    this.assertActive(user);

    const newHash = await argon2.hash(dto.newPassword);
    await this.usersService.updatePasswordHash(user.id, newHash);
    await this.tokensService.revokeAllForUser(user.id);
    return this.buildAuthResponse(user, session);
  }

  async socialLogin(
    provider: SocialProvider,
    dto: SocialLoginDto,
    session: SessionContext,
  ): Promise<
    AuthResponseDto & { provider: SocialProvider; providerMode: "sandbox" | "production" }
  > {
    const profile = this.providers.authenticateSocial(provider, dto);

    const existingIdentity = await this.socialRepository.findOne({
      where: { provider, providerUserId: profile.providerUserId },
      relations: { user: true },
    });

    let user: User | null = existingIdentity?.user ?? null;
    if (!user && profile.phone) {
      user = await this.usersService.findByPhone(profile.phone);
    }
    if (!user && profile.email) {
      user = await this.usersService.findByEmail(profile.email);
    }
    if (!user) {
      user = await this.usersService.create({
        email: profile.email,
        passwordHash: await argon2.hash(`${provider}:${profile.providerUserId}:${Date.now()}`),
        firstName: profile.firstName,
        lastName: profile.lastName,
        phone: profile.phone,
        phoneVerified: true,
        termsAcceptedAt: new Date(),
      });
    }

    this.assertActive(user);

    if (!existingIdentity) {
      await this.socialRepository.save(
        this.socialRepository.create({
          userId: user.id,
          provider,
          providerUserId: profile.providerUserId,
          username: profile.username,
          email: profile.email,
        }),
      );
    }

    const auth = await this.buildAuthResponse(user, session);
    return { ...auth, provider, providerMode: profile.providerMode };
  }

  async requestPhoneChange(
    userId: string,
    dto: RequestPhoneChangeDto,
  ): Promise<SmsRequestResponseDto> {
    const user = await this.usersService.getById(userId);
    if (user.phone === dto.phone) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BAD_REQUEST,
        "New phone matches current phone",
      );
    }
    if (await this.usersService.findByPhone(dto.phone)) {
      throw AppException.conflict(ErrorCode.USER_PHONE_TAKEN, "Phone number is already in use");
    }

    await this.enforceOtpCooldown(dto.phone, OtpPurpose.PHONE_CHANGE);

    const code = String(randomInt(1000, 10000));
    const delivery = this.providers.sendSms(dto.phone, code, dto.simulateError);

    await this.otpRepository.save(
      this.otpRepository.create({
        phone: dto.phone,
        purpose: OtpPurpose.PHONE_CHANGE,
        userId,
        codeHash: this.hashCode(code),
        demoCode: delivery.demoCode ?? null,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        consumedAt: null,
      }),
    );

    return {
      ok: true,
      phone: dto.phone,
      purpose: OtpPurpose.PHONE_CHANGE,
      retryAfterSec: OTP_COOLDOWN_SEC,
      expiresInSec: OTP_TTL_MS / 1000,
      maxAttempts: OTP_MAX_ATTEMPTS,
      providerMode: delivery.providerMode,
      ...(delivery.demoCode ? { demoCode: delivery.demoCode } : {}),
    };
  }

  async confirmPhoneChange(userId: string, dto: ConfirmPhoneChangeDto): Promise<UserResponseDto> {
    await this.consumeOtp(dto.phone, OtpPurpose.PHONE_CHANGE, dto.code, userId);
    const updated = await this.usersService.updatePhoneVerified(userId, dto.phone);
    return UserResponseDto.fromEntity(updated);
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.usersService.getById(userId);
    const valid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!valid) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AUTH_CURRENT_PASSWORD_INVALID,
        "Current password is incorrect",
      );
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AUTH_SAME_PASSWORD,
        "New password must differ from current password",
      );
    }
    await this.usersService.updatePasswordHash(userId, await argon2.hash(dto.newPassword));
  }

  async uploadAvatar(userId: string, file: UploadedFileLike | undefined): Promise<UserResponseDto> {
    const media = await this.mediaService.saveFile({
      ownerUserId: userId,
      scope: MediaScope.AVATAR,
      visibility: MediaVisibility.PUBLIC,
      file,
    });
    const updated = await this.usersService.updateAvatar(userId, media.url);
    return UserResponseDto.fromEntity(updated);
  }

  async deleteAvatar(userId: string): Promise<UserResponseDto> {
    const updated = await this.usersService.updateAvatar(userId, null);
    return UserResponseDto.fromEntity(updated);
  }

  async deleteAccount(userId: string): Promise<void> {
    await this.usersService.deleteAccount(userId);
    await this.tokensService.revokeAllForUser(userId);
  }

  private async enforceOtpCooldown(phone: string, purpose: OtpPurpose): Promise<void> {
    const latest = await this.otpRepository.findOne({
      where: { phone, purpose, consumedAt: IsNull() },
      order: { createdAt: "DESC" },
    });
    if (!latest) return;

    const elapsedSec = Math.floor((Date.now() - latest.createdAt.getTime()) / 1000);
    if (elapsedSec < OTP_COOLDOWN_SEC) {
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCode.AUTH_OTP_COOLDOWN,
        "Please wait before requesting another SMS code",
        { retryAfterSec: OTP_COOLDOWN_SEC - elapsedSec },
      );
    }
  }

  private async consumeOtp(
    phone: string,
    purpose: OtpPurpose,
    code: string,
    userId: string | null,
  ): Promise<OtpCode> {
    const otp = await this.otpRepository.findOne({
      where: {
        phone,
        purpose,
        consumedAt: IsNull(),
        ...(userId ? { userId } : {}),
      },
      order: { createdAt: "DESC" },
    });

    if (!otp) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AUTH_OTP_INVALID,
        "SMS verification code not found",
      );
    }
    if (otp.expiresAt <= new Date()) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AUTH_OTP_EXPIRED,
        "SMS verification code has expired",
      );
    }
    if (otp.attempts >= otp.maxAttempts) {
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCode.AUTH_OTP_ATTEMPTS_EXCEEDED,
        "Maximum SMS verification attempts exceeded",
      );
    }

    if (this.hashCode(code) !== otp.codeHash) {
      otp.attempts += 1;
      await this.otpRepository.save(otp);
      const attemptsLeft = Math.max(0, otp.maxAttempts - otp.attempts);
      throw new AppException(
        attemptsLeft === 0 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_REQUEST,
        attemptsLeft === 0 ? ErrorCode.AUTH_OTP_ATTEMPTS_EXCEEDED : ErrorCode.AUTH_OTP_INVALID,
        attemptsLeft === 0 ? "Maximum SMS verification attempts exceeded" : "Invalid SMS code",
        { attemptsLeft },
      );
    }

    otp.consumedAt = new Date();
    otp.demoCode = null;
    await this.otpRepository.save(otp);
    return otp;
  }

  private assertActive(user: User): void {
    if (user.status === UserStatus.BLOCKED) {
      throw AppException.forbidden(ErrorCode.AUTH_ACCOUNT_BLOCKED, "Account is blocked");
    }
  }

  private async buildAuthResponse(user: User, session: SessionContext): Promise<AuthResponseDto> {
    const tokens = await this.tokensService.issue(user, session);
    return { ...tokens, user: UserResponseDto.fromEntity(user) };
  }

  private hashCode(code: string): string {
    return createHash("sha256").update(code.trim()).digest("hex");
  }
}
