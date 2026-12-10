import { Test } from "@nestjs/testing";
import * as argon2 from "argon2";
import { ErrorCode } from "../../common/errors/error-code";
import type { User } from "../users/entities/user.entity";
import { UserRole } from "../users/enums/user-role.enum";
import { UserStatus } from "../users/enums/user-status.enum";
import { UsersService } from "../users/users.service";
import { AuthService } from "./auth.service";
import type { RefreshToken } from "./entities/refresh-token.entity";
import { TokensService } from "./tokens.service";

const tokens = { accessToken: "access", refreshToken: "refresh", expiresIn: 900 };

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    email: "renter@example.com",
    passwordHash: "",
    firstName: "Aigerim",
    lastName: "Nurlanova",
    phone: null,
    phoneVerified: false,
    city: "Almaty",
    avatarUrl: null,
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    termsAcceptedAt: null,
    lastSeenAt: null,
    deletedAt: null,
    refreshTokens: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeRefreshToken(overrides: Partial<RefreshToken> = {}): RefreshToken {
  const user = makeUser();
  return {
    id: "token-1",
    userId: user.id,
    user,
    tokenHash: "hash",
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    userAgent: null,
    ipAddress: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("AuthService", () => {
  let service: AuthService;
  const usersService = { findByEmail: jest.fn(), create: jest.fn() };
  const tokensService = {
    issue: jest.fn(),
    findByToken: jest.fn(),
    revoke: jest.fn(),
    revokeAllForUser: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    tokensService.issue.mockResolvedValue(tokens);

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: TokensService, useValue: tokensService },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe("register", () => {
    const dto = {
      email: "renter@example.com",
      password: "Password123!",
      firstName: "A",
      lastName: "B",
    };

    it("rejects an email that is already registered", async () => {
      usersService.findByEmail.mockResolvedValue(makeUser());

      await expect(service.register(dto, {})).rejects.toMatchObject({
        response: { code: ErrorCode.AUTH_EMAIL_TAKEN },
      });
    });

    it("stores a hashed password and returns tokens without the hash", async () => {
      usersService.findByEmail.mockResolvedValue(null);
      usersService.create.mockImplementation((data: Partial<User>) =>
        Promise.resolve(makeUser(data)),
      );

      const result = await service.register(dto, {});

      const [[data]] = usersService.create.mock.calls as [[User]];
      expect(await argon2.verify(data.passwordHash, "Password123!")).toBe(true);
      expect(result).toMatchObject(tokens);
      expect(result.user).not.toHaveProperty("passwordHash");
    });
  });

  describe("login", () => {
    it("rejects a wrong password", async () => {
      usersService.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: await argon2.hash("correct-password") }),
      );

      await expect(
        service.login({ email: "renter@example.com", password: "wrong-password" }, {}),
      ).rejects.toMatchObject({ response: { code: ErrorCode.AUTH_INVALID_CREDENTIALS } });
    });

    it("rejects a blocked account", async () => {
      usersService.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: await argon2.hash("Password123!"), status: UserStatus.BLOCKED }),
      );

      await expect(
        service.login({ email: "renter@example.com", password: "Password123!" }, {}),
      ).rejects.toMatchObject({ response: { code: ErrorCode.AUTH_ACCOUNT_BLOCKED } });
    });
  });

  describe("refresh", () => {
    it("revokes every session when a revoked token is reused", async () => {
      tokensService.findByToken.mockResolvedValue(makeRefreshToken({ revokedAt: new Date() }));

      await expect(service.refresh("stolen", {})).rejects.toMatchObject({
        response: { code: ErrorCode.AUTH_INVALID_REFRESH_TOKEN },
      });
      expect(tokensService.revokeAllForUser).toHaveBeenCalledWith("user-1");
      expect(tokensService.issue).not.toHaveBeenCalled();
    });

    it("rejects a token that a concurrent request already rotated", async () => {
      tokensService.findByToken.mockResolvedValue(makeRefreshToken());
      tokensService.revoke.mockResolvedValue(false);

      await expect(service.refresh("valid", {})).rejects.toMatchObject({
        response: { code: ErrorCode.AUTH_INVALID_REFRESH_TOKEN },
      });
      expect(tokensService.issue).not.toHaveBeenCalled();
    });

    it("rotates a valid token", async () => {
      tokensService.findByToken.mockResolvedValue(makeRefreshToken());
      tokensService.revoke.mockResolvedValue(true);

      const result = await service.refresh("valid", {});

      expect(tokensService.revoke).toHaveBeenCalledWith("token-1");
      expect(result).toMatchObject(tokens);
    });
  });
});
