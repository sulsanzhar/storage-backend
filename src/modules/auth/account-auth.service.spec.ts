import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ErrorCode } from "../../common/errors/error-code";
import { MediaService } from "../media/media.service";
import type { User } from "../users/entities/user.entity";
import { UserRole } from "../users/enums/user-role.enum";
import { UserStatus } from "../users/enums/user-status.enum";
import { UsersService } from "../users/users.service";
import { AccountAuthService } from "./account-auth.service";
import { OtpCode } from "./entities/otp-code.entity";
import { SocialIdentity } from "./entities/social-identity.entity";
import { OtpPurpose } from "./enums/otp-purpose.enum";
import { SocialProvider } from "./enums/social-provider.enum";
import { SandboxProvidersService } from "./sandbox-providers.service";
import { TokensService } from "./tokens.service";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    email: "user@storage.local",
    passwordHash: "hash",
    firstName: "Daniyar",
    lastName: "Saparov",
    phone: "+77012345678",
    phoneVerified: true,
    city: "Almaty",
    avatarUrl: null,
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    termsAcceptedAt: new Date(),
    lastSeenAt: null,
    deletedAt: null,
    refreshTokens: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("AccountAuthService", () => {
  let service: AccountAuthService;
  const otpRepo = { findOne: jest.fn(), create: jest.fn((v: unknown) => v), save: jest.fn() };
  const socialRepo = { findOne: jest.fn(), create: jest.fn((v: unknown) => v), save: jest.fn() };
  const usersService = {
    getById: jest.fn(),
    findByPhone: jest.fn(),
    findByEmail: jest.fn(),
    create: jest.fn(),
    updatePasswordHash: jest.fn(),
    updatePhoneVerified: jest.fn(),
    updateAvatar: jest.fn(),
    deleteAccount: jest.fn(),
  };
  const tokensService = { issue: jest.fn(), revokeAllForUser: jest.fn() };
  const mediaService = { saveFile: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    tokensService.issue.mockResolvedValue({
      accessToken: "acc",
      refreshToken: "ref",
      expiresIn: 900,
    });

    const mod = await Test.createTestingModule({
      providers: [
        AccountAuthService,
        SandboxProvidersService,
        {
          provide: ConfigService,
          useValue: { get: () => "sandbox" },
        },
        { provide: getRepositoryToken(OtpCode), useValue: otpRepo },
        { provide: getRepositoryToken(SocialIdentity), useValue: socialRepo },
        { provide: UsersService, useValue: usersService },
        { provide: TokensService, useValue: tokensService },
        { provide: MediaService, useValue: mediaService },
      ],
    }).compile();

    service = mod.get(AccountAuthService);
  });

  it("rejects phone registration without terms consent", async () => {
    await expect(
      service.registerByPhone(
        {
          phone: "+77012345678",
          password: "Password123!",
          firstName: "Daniyar",
          lastName: "Saparov",
          termsAccepted: false,
        },
        {},
      ),
    ).rejects.toMatchObject({ response: { code: ErrorCode.AUTH_TERMS_REQUIRED } });
  });

  it("returns sandbox demo code on SMS request and fails when simulateError is true", async () => {
    otpRepo.findOne.mockResolvedValue(null);
    otpRepo.save.mockResolvedValue({});

    const ok = await service.requestSms({ phone: "+77012345678", purpose: OtpPurpose.LOGIN });
    expect(ok.ok).toBe(true);
    expect(ok.providerMode).toBe("sandbox");
    expect(ok.demoCode).toMatch(/^\d{4}$/);

    await expect(
      service.requestSms({ phone: "+77012345678", simulateError: true }),
    ).rejects.toMatchObject({ response: { code: ErrorCode.AUTH_SMS_PROVIDER_ERROR } });
  });

  it("supports social login success and simulated provider failure", async () => {
    socialRepo.findOne.mockResolvedValue(null);
    usersService.findByPhone.mockResolvedValue(makeUser());

    const res = await service.socialLogin(SocialProvider.GOOGLE, {}, {});
    expect(res.provider).toBe(SocialProvider.GOOGLE);
    expect(res.accessToken).toBe("acc");

    await expect(
      service.socialLogin(SocialProvider.APPLE, { simulateError: true }, {}),
    ).rejects.toMatchObject({ response: { code: ErrorCode.AUTH_SOCIAL_PROVIDER_ERROR } });
  });

  it("enforces OTP cooldown on phone change requests", async () => {
    usersService.getById.mockResolvedValue(makeUser());
    usersService.findByPhone.mockResolvedValue(null);
    otpRepo.findOne.mockResolvedValue({ createdAt: new Date() });

    await expect(
      service.requestPhoneChange("user-1", { phone: "+77019998877" }),
    ).rejects.toMatchObject({ response: { code: ErrorCode.AUTH_OTP_COOLDOWN } });
  });
});
