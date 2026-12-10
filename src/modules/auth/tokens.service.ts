import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, MoreThan, Not, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { Env } from "../../config/env";
import { RealtimeService } from "../realtime/realtime.service";
import type { User } from "../users/entities/user.entity";
import type { JwtPayload, SessionContext } from "./auth.types";
import type { AuthTokensDto } from "./dto/auth-response.dto";
import { SessionResponseDto } from "./dto/session-response.dto";
import { RefreshToken } from "./entities/refresh-token.entity";

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class TokensService {
  constructor(
    @InjectRepository(RefreshToken)
    private readonly refreshTokensRepository: Repository<RefreshToken>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly realtimeService: RealtimeService,
  ) {}

  async issue(user: User, session: SessionContext): Promise<AuthTokensDto> {
    const refreshToken = randomBytes(48).toString("base64url");
    const ttlDays = this.config.get("REFRESH_TOKEN_TTL_DAYS", { infer: true });

    const saved = await this.refreshTokensRepository.save(
      this.refreshTokensRepository.create({
        userId: user.id,
        tokenHash: this.hash(refreshToken),
        expiresAt: new Date(Date.now() + ttlDays * DAY_MS),
        userAgent: session.userAgent ?? null,
        ipAddress: session.ipAddress ?? null,
      }),
    );

    const payload: JwtPayload = { sub: user.id, role: user.role, sid: saved.id };

    return {
      accessToken: await this.jwt.signAsync(payload),
      refreshToken,
      expiresIn: this.config.get("JWT_ACCESS_TTL_SECONDS", { infer: true }),
    };
  }

  async isSessionActive(sessionId: string): Promise<boolean> {
    return this.refreshTokensRepository.existsBy({
      id: sessionId,
      revokedAt: IsNull(),
      expiresAt: MoreThan(new Date()),
    });
  }

  findByToken(token: string): Promise<RefreshToken | null> {
    return this.refreshTokensRepository.findOne({
      where: { tokenHash: this.hash(token) },
      relations: { user: true },
    });
  }

  async listActiveSessions(
    userId: string,
    currentSessionId?: string,
  ): Promise<SessionResponseDto[]> {
    const rows = await this.refreshTokensRepository.find({
      where: {
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { updatedAt: "DESC" },
    });

    return rows
      .map((row) => SessionResponseDto.fromEntity(row, row.id === currentSessionId))
      .sort((a, b) => Number(b.current) - Number(a.current));
  }

  /** Returns false if the token was already revoked, e.g. by a concurrent refresh. */
  async revoke(id: string): Promise<boolean> {
    const result = await this.refreshTokensRepository.update(
      { id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return result.affected === 1;
  }

  async revokeSessionForUser(userId: string, sessionId: string): Promise<void> {
    const result = await this.refreshTokensRepository.update(
      { id: sessionId, userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (result.affected !== 1) {
      throw AppException.notFound(ErrorCode.SESSION_NOT_FOUND, "Session not found");
    }
    this.realtimeService.disconnectSession(userId, sessionId);
  }

  async revokeOtherSessions(userId: string, currentSessionId?: string): Promise<number> {
    const where = currentSessionId
      ? { userId, id: Not(currentSessionId), revokedAt: IsNull() }
      : { userId, revokedAt: IsNull() };

    const targets = await this.refreshTokensRepository.find({
      select: { id: true },
      where,
    });

    if (targets.length === 0) return 0;

    await this.refreshTokensRepository.update(where, { revokedAt: new Date() });
    for (const target of targets) {
      this.realtimeService.disconnectSession(userId, target.id);
    }
    return targets.length;
  }

  async revokeByToken(token: string): Promise<void> {
    const existing = await this.refreshTokensRepository.findOneBy({
      tokenHash: this.hash(token),
      revokedAt: IsNull(),
    });
    if (!existing) return;
    await this.refreshTokensRepository.update({ id: existing.id }, { revokedAt: new Date() });
    this.realtimeService.disconnectSession(existing.userId, existing.id);
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokensRepository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    this.realtimeService.disconnectUser(userId);
  }

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}
