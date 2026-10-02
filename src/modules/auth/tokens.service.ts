import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import type { Env } from "../../config/env";
import type { User } from "../users/entities/user.entity";
import type { JwtPayload, SessionContext } from "./auth.types";
import type { AuthTokensDto } from "./dto/auth-response.dto";
import { RefreshToken } from "./entities/refresh-token.entity";

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class TokensService {
  constructor(
    @InjectRepository(RefreshToken)
    private readonly refreshTokensRepository: Repository<RefreshToken>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async issue(user: User, session: SessionContext): Promise<AuthTokensDto> {
    const payload: JwtPayload = { sub: user.id, role: user.role };
    const refreshToken = randomBytes(48).toString("base64url");
    const ttlDays = this.config.get("REFRESH_TOKEN_TTL_DAYS", { infer: true });

    await this.refreshTokensRepository.insert({
      userId: user.id,
      tokenHash: this.hash(refreshToken),
      expiresAt: new Date(Date.now() + ttlDays * DAY_MS),
      userAgent: session.userAgent ?? null,
      ipAddress: session.ipAddress ?? null,
    });

    return {
      accessToken: await this.jwt.signAsync(payload),
      refreshToken,
      expiresIn: this.config.get("JWT_ACCESS_TTL_SECONDS", { infer: true }),
    };
  }

  findByToken(token: string): Promise<RefreshToken | null> {
    return this.refreshTokensRepository.findOne({
      where: { tokenHash: this.hash(token) },
      relations: { user: true },
    });
  }

  /** Returns false if the token was already revoked, e.g. by a concurrent refresh. */
  async revoke(id: string): Promise<boolean> {
    const result = await this.refreshTokensRepository.update(
      { id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return result.affected === 1;
  }

  async revokeByToken(token: string): Promise<void> {
    await this.refreshTokensRepository.update(
      { tokenHash: this.hash(token), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokensRepository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}
