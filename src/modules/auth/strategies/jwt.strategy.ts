import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { AppException } from "../../../common/errors/app.exception";
import { ErrorCode } from "../../../common/errors/error-code";
import type { AuthUser } from "../../../common/types/auth-user";
import type { Env } from "../../../config/env";
import type { JwtPayload } from "../auth.types";
import { TokensService } from "../tokens.service";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService<Env, true>,
    private readonly tokensService: TokensService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get("JWT_ACCESS_SECRET", { infer: true }),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (payload.sid) {
      const active = await this.tokensService.isSessionActive(payload.sid);
      if (!active) {
        throw AppException.unauthorized(ErrorCode.AUTH_SESSION_REVOKED, "Session has been revoked");
      }
    }
    return { id: payload.sub, role: payload.role, sessionId: payload.sid };
  }
}
