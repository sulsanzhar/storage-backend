import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ErrorCode } from "../../common/errors/error-code";
import { RefreshToken } from "../auth/entities/refresh-token.entity";
import { TokensService } from "../auth/tokens.service";
import { Booking } from "../bookings/entities/booking.entity";
import { ChatReport } from "../chats/entities/chat-report.entity";
import { Listing } from "../listings/entities/listing.entity";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import { MediaService } from "../media/media.service";
import { Rental } from "../rentals/entities/rental.entity";
import type { User } from "../users/entities/user.entity";
import { User as UserEntity } from "../users/entities/user.entity";
import { UserRole } from "../users/enums/user-role.enum";
import { UserStatus } from "../users/enums/user-status.enum";
import { UsersService } from "../users/users.service";
import { AdminService } from "./admin.service";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    email: "user@storage.local",
    passwordHash: "hash",
    firstName: "Test",
    lastName: "User",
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

describe("AdminService", () => {
  let service: AdminService;
  const usersRepo = {
    countBy: jest.fn(),
    existsBy: jest.fn(),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    createQueryBuilder: jest.fn(),
  };
  const refreshTokensRepo = { countBy: jest.fn(), createQueryBuilder: jest.fn() };
  const listingsRepo = {
    countBy: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    createQueryBuilder: jest.fn(),
  };
  const bookingsRepo = { count: jest.fn() };
  const rentalsRepo = { count: jest.fn() };
  const reportsRepo = { countBy: jest.fn() };
  const usersService = { getById: jest.fn(), updateAvatar: jest.fn() };
  const tokensService = {
    listActiveSessions: jest.fn().mockResolvedValue([]),
    revokeSessionForUser: jest.fn(),
    revokeAllForUser: jest.fn(),
  };
  const mediaService = { saveFile: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const mod = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: getRepositoryToken(UserEntity), useValue: usersRepo },
        { provide: getRepositoryToken(RefreshToken), useValue: refreshTokensRepo },
        { provide: getRepositoryToken(Listing), useValue: listingsRepo },
        { provide: getRepositoryToken(Booking), useValue: bookingsRepo },
        { provide: getRepositoryToken(Rental), useValue: rentalsRepo },
        { provide: getRepositoryToken(ChatReport), useValue: reportsRepo },
        { provide: UsersService, useValue: usersService },
        { provide: TokensService, useValue: tokensService },
        { provide: MediaService, useValue: mediaService },
      ],
    }).compile();
    service = mod.get(AdminService);
  });

  it("prevents admin from blocking, demoting, or deleting their own account", async () => {
    usersService.getById.mockResolvedValue(makeUser({ id: "admin-1", role: UserRole.ADMIN }));

    await expect(
      service.updateUser("admin-1", "admin-1", { status: UserStatus.BLOCKED }),
    ).rejects.toMatchObject({ response: { code: ErrorCode.BAD_REQUEST } });

    await expect(
      service.updateUser("admin-1", "admin-1", { role: UserRole.USER }),
    ).rejects.toMatchObject({ response: { code: ErrorCode.BAD_REQUEST } });

    await expect(service.deleteUser("admin-1", "admin-1")).rejects.toMatchObject({
      response: { code: ErrorCode.BAD_REQUEST },
    });
  });

  it("revokes all user sessions when blocking a user or changing password", async () => {
    const user = makeUser({ id: "user-2" });
    usersService.getById.mockResolvedValue(user);
    usersRepo.existsBy.mockResolvedValue(false);
    listingsRepo.countBy.mockResolvedValue(0);

    const updated = await service.updateUser("admin-1", "user-2", {
      role: UserRole.MODERATOR,
      status: UserStatus.BLOCKED,
    });

    expect(updated.role).toBe(UserRole.MODERATOR);
    expect(updated.status).toBe(UserStatus.BLOCKED);
    expect(tokensService.revokeAllForUser).toHaveBeenCalledWith("user-2");
  });

  it("updates listing status to PUBLISHED and sets publishedAt", async () => {
    const listing = {
      id: "list-1",
      ownerId: "user-1",
      owner: makeUser(),
      status: ListingStatus.DRAFT,
      type: ListingType.GARAGE,
      title: "Old title",
      description: "",
      city: "Almaty",
      district: "medeu",
      address: "Abay 1",
      area: 18,
      priceMonthly: 45000,
      verified: false,
      instantBooking: false,
      coverUrl: null,
      publishedAt: null,
      hiddenAt: null,
      wasPublished: false,
      wizardForm: { title: "Old title", price: "45000" },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    listingsRepo.findOne.mockResolvedValue(listing);

    const res = await service.updateListing("list-1", {
      title: "New Garage",
      priceMonthly: 50000,
      status: ListingStatus.PUBLISHED,
      verified: true,
    });

    expect(res.title).toBe("New Garage");
    expect(res.priceMonthly).toBe(50000);
    expect(res.status).toBe(ListingStatus.PUBLISHED);
    expect(res.verified).toBe(true);
    expect(res.publishedAt).toBeInstanceOf(Date);
    expect(listing.wizardForm.title).toBe("New Garage");
    expect(listing.wizardForm.price).toBe("50000");
  });

  it("soft-deletes listing by setting deletedAt and status HIDDEN", async () => {
    const listing = {
      id: "list-2",
      status: ListingStatus.PUBLISHED,
      deletedAt: null,
      hiddenAt: null,
    };
    listingsRepo.findOneBy.mockResolvedValue(listing);

    await service.deleteListing("list-2");

    expect(listing.status).toBe(ListingStatus.HIDDEN);
    expect(listing.deletedAt).toBeInstanceOf(Date);
    expect(listing.hiddenAt).toBeInstanceOf(Date);
  });
});
