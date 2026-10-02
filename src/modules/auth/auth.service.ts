import { Injectable } from "@nestjs/common";
import * as argon2 from "argon2";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { UserResponseDto } from "../users/dto/user-response.dto";
import type { User } from "../users/entities/user.entity";
import { UserStatus } from "../users/enums/user-status.enum";
import { UsersService } from "../users/users.service";
import type { SessionContext } from "./auth.types";
import type { AuthResponseDto } from "./dto/auth-response.dto";
import type { LoginDto } from "./dto/login.dto";
import type { RegisterDto } from "./dto/register.dto";
import { TokensService } from "./tokens.service";

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly tokensService: TokensService,
  ) {}

  async register(dto: RegisterDto, session: SessionContext): Promise<AuthResponseDto> {
    if (await this.usersService.findByEmail(dto.email)) {
      throw AppException.conflict(ErrorCode.AUTH_EMAIL_TAKEN, "Email is already registered");
    }

    const user = await this.usersService.create({
      email: dto.email,
      passwordHash: await argon2.hash(dto.password),
      firstName: dto.firstName,
      lastName: dto.lastName,
    });

    return this.buildResponse(user, session);
  }

  async login(dto: LoginDto, session: SessionContext): Promise<AuthResponseDto> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw AppException.unauthorized(
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        "Invalid email or password",
      );
    }
    this.assertActive(user);

    return this.buildResponse(user, session);
  }

  /** Rotates the refresh token: the presented token is revoked and a new pair is issued. */
  async refresh(refreshToken: string, session: SessionContext): Promise<AuthResponseDto> {
    const stored = await this.tokensService.findByToken(refreshToken);

    if (!stored || stored.expiresAt <= new Date()) {
      throw this.invalidRefreshToken();
    }

    // A revoked token being reused means it was likely stolen, so end every session of that user.
    if (stored.revokedAt) {
      await this.tokensService.revokeAllForUser(stored.userId);
      throw this.invalidRefreshToken();
    }

    this.assertActive(stored.user);

    if (!(await this.tokensService.revoke(stored.id))) {
      throw this.invalidRefreshToken();
    }

    return this.buildResponse(stored.user, session);
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokensService.revokeByToken(refreshToken);
  }

  private assertActive(user: User): void {
    if (user.status === UserStatus.BLOCKED) {
      throw AppException.forbidden(ErrorCode.AUTH_ACCOUNT_BLOCKED, "Account is blocked");
    }
  }

  private invalidRefreshToken(): AppException {
    return AppException.unauthorized(
      ErrorCode.AUTH_INVALID_REFRESH_TOKEN,
      "Refresh token is invalid or expired",
    );
  }

  private async buildResponse(user: User, session: SessionContext): Promise<AuthResponseDto> {
    const tokens = await this.tokensService.issue(user, session);
    return { ...tokens, user: UserResponseDto.fromEntity(user) };
  }
}
