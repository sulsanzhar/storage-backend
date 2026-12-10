import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { Env } from "../../config/env";
import { SocialProvider } from "./enums/social-provider.enum";

export interface SmsDeliveryResult {
  delivered: boolean;
  providerMode: "sandbox" | "production";
  demoCode?: string;
}

export interface SocialProfileResult {
  provider: SocialProvider;
  providerMode: "sandbox" | "production";
  providerUserId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  username: string | null;
}

const SOCIAL_PRESETS: Record<
  SocialProvider,
  Omit<SocialProfileResult, "provider" | "providerMode">
> = {
  [SocialProvider.GOOGLE]: {
    providerUserId: "google-sandbox-1001",
    firstName: "Daniyar",
    lastName: "Saparov",
    email: "daniyar.google@storage.local",
    phone: "+77012345678",
    username: null,
  },
  [SocialProvider.APPLE]: {
    providerUserId: "apple-sandbox-2001",
    firstName: "Aigerim",
    lastName: "Nurlanova",
    email: "aigerim.apple@storage.local",
    phone: "+77071112233",
    username: null,
  },
  [SocialProvider.TELEGRAM]: {
    providerUserId: "telegram-sandbox-3001",
    firstName: "Daniyar",
    lastName: "Saparov",
    email: "daniyar.tg@storage.local",
    phone: "+77012345678",
    username: "@daniyar_s",
  },
};

/**
 * Server-side sandbox adapters for SMS and social OAuth providers.
 * Supports explicit success and failure simulation and exposes `providerMode` to the client.
 */
@Injectable()
export class SandboxProvidersService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  getMode(): "sandbox" | "production" {
    return this.config.get("TEST_PROVIDERS_MODE", { infer: true });
  }

  sendSms(phone: string, code: string, simulateError = false): SmsDeliveryResult {
    const mode = this.getMode();
    if (simulateError || phone.endsWith("0000")) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.AUTH_SMS_PROVIDER_ERROR,
        "SMS provider is temporarily unavailable (sandbox error)",
        { provider: "sms", providerMode: mode },
      );
    }

    return {
      delivered: true,
      providerMode: mode,
      ...(mode === "sandbox" ? { demoCode: code } : {}),
    };
  }

  authenticateSocial(
    provider: SocialProvider,
    options?: {
      simulateError?: boolean;
      providerUserId?: string;
      email?: string;
      firstName?: string;
      lastName?: string;
      phone?: string;
      username?: string;
    },
  ): SocialProfileResult {
    const mode = this.getMode();
    if (options?.simulateError) {
      throw new AppException(
        HttpStatus.BAD_GATEWAY,
        ErrorCode.AUTH_SOCIAL_PROVIDER_ERROR,
        `Social authentication via ${provider} failed (sandbox error)`,
        { provider, providerMode: mode },
      );
    }

    const preset = SOCIAL_PRESETS[provider];
    return {
      provider,
      providerMode: mode,
      providerUserId: options?.providerUserId ?? preset.providerUserId,
      firstName: options?.firstName ?? preset.firstName,
      lastName: options?.lastName ?? preset.lastName,
      email: (options?.email ?? preset.email).toLowerCase(),
      phone: options?.phone ?? preset.phone,
      username: options?.username ?? preset.username,
    };
  }
}
