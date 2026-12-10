import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { TypeOrmModule } from "@nestjs/typeorm";
import type { Env } from "../../config/env";
import { MediaModule } from "../media/media.module";
import { UsersModule } from "../users/users.module";
import { AccountAuthService } from "./account-auth.service";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { OtpCode } from "./entities/otp-code.entity";
import { RefreshToken } from "./entities/refresh-token.entity";
import { SocialIdentity } from "./entities/social-identity.entity";
import { MeController } from "./me.controller";
import { SandboxProvidersService } from "./sandbox-providers.service";
import { JwtStrategy } from "./strategies/jwt.strategy";
import { TokensService } from "./tokens.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([RefreshToken, OtpCode, SocialIdentity]),
    UsersModule,
    MediaModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get("JWT_ACCESS_SECRET", { infer: true }),
        signOptions: { expiresIn: config.get("JWT_ACCESS_TTL_SECONDS", { infer: true }) },
      }),
    }),
  ],
  controllers: [AuthController, MeController],
  providers: [AuthService, AccountAuthService, TokensService, SandboxProvidersService, JwtStrategy],
  exports: [TokensService, SandboxProvidersService],
})
export class AuthModule {}
