import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import * as argon2 from "argon2";
import { Brackets, IsNull, MoreThan, Repository } from "typeorm";
import { type Paginated, paginate } from "../../common/dto/pagination.dto";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { SessionResponseDto } from "../auth/dto/session-response.dto";
import { RefreshToken } from "../auth/entities/refresh-token.entity";
import { TokensService } from "../auth/tokens.service";
import { Booking } from "../bookings/entities/booking.entity";
import { ChatReport } from "../chats/entities/chat-report.entity";
import { ChatReportStatus } from "../chats/enums/chat.enum";
import { Listing } from "../listings/entities/listing.entity";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { MediaScope, MediaVisibility } from "../media/entities/media-file.entity";
import { MediaService, type UploadedFileLike } from "../media/media.service";
import { Rental } from "../rentals/entities/rental.entity";
import { User } from "../users/entities/user.entity";
import { UserRole } from "../users/enums/user-role.enum";
import { UserStatus } from "../users/enums/user-status.enum";
import { UsersService } from "../users/users.service";
import type {
  AdminListingsQueryDto,
  AdminUpdateListingDto,
  AdminUpdateUserDto,
  AdminUsersQueryDto,
} from "./dto/admin.dto";

export interface AdminUserItemDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  phoneVerified: boolean;
  city: string;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  lastSeenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  activeSessionsCount: number;
  listingsCount: number;
}

export interface AdminUserDetailDto extends AdminUserItemDto {
  sessions: SessionResponseDto[];
}

export interface AdminListingItemDto {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string | null;
  ownerEmail: string | null;
  status: ListingStatus;
  type: string;
  title: string;
  description: string;
  city: string;
  district: string;
  address: string;
  area: number;
  priceMonthly: number;
  verified: boolean;
  instantBooking: boolean;
  coverUrl: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminStatsDto {
  users: {
    total: number;
    active: number;
    blocked: number;
    admins: number;
    moderators: number;
  };
  activeSessions: number;
  listings: {
    total: number;
    published: number;
    moderation: number;
    draft: number;
    hidden: number;
    rejected: number;
  };
  bookings: number;
  rentals: number;
  openChatReports: number;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokensRepository: Repository<RefreshToken>,
    @InjectRepository(Listing)
    private readonly listingsRepository: Repository<Listing>,
    @InjectRepository(Booking)
    private readonly bookingsRepository: Repository<Booking>,
    @InjectRepository(Rental)
    private readonly rentalsRepository: Repository<Rental>,
    @InjectRepository(ChatReport)
    private readonly reportsRepository: Repository<ChatReport>,
    private readonly usersService: UsersService,
    private readonly tokensService: TokensService,
    private readonly mediaService: MediaService,
  ) {}

  async getStats(): Promise<AdminStatsDto> {
    const [
      totalUsers,
      activeUsers,
      blockedUsers,
      adminUsers,
      moderatorUsers,
      activeSessions,
      totalListings,
      publishedListings,
      moderationListings,
      draftListings,
      hiddenListings,
      rejectedListings,
      bookings,
      rentals,
      openChatReports,
    ] = await Promise.all([
      this.usersRepository.countBy({ deletedAt: IsNull() }),
      this.usersRepository.countBy({ deletedAt: IsNull(), status: UserStatus.ACTIVE }),
      this.usersRepository.countBy({ deletedAt: IsNull(), status: UserStatus.BLOCKED }),
      this.usersRepository.countBy({ deletedAt: IsNull(), role: UserRole.ADMIN }),
      this.usersRepository.countBy({ deletedAt: IsNull(), role: UserRole.MODERATOR }),
      this.refreshTokensRepository.countBy({
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      }),
      this.listingsRepository.countBy({ deletedAt: IsNull() }),
      this.listingsRepository.countBy({ deletedAt: IsNull(), status: ListingStatus.PUBLISHED }),
      this.listingsRepository.countBy({ deletedAt: IsNull(), status: ListingStatus.MODERATION }),
      this.listingsRepository.countBy({ deletedAt: IsNull(), status: ListingStatus.DRAFT }),
      this.listingsRepository.countBy({ deletedAt: IsNull(), status: ListingStatus.HIDDEN }),
      this.listingsRepository.countBy({ deletedAt: IsNull(), status: ListingStatus.REJECTED }),
      this.bookingsRepository.count(),
      this.rentalsRepository.count(),
      this.reportsRepository.countBy({ status: ChatReportStatus.OPEN }),
    ]);

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        blocked: blockedUsers,
        admins: adminUsers,
        moderators: moderatorUsers,
      },
      activeSessions,
      listings: {
        total: totalListings,
        published: publishedListings,
        moderation: moderationListings,
        draft: draftListings,
        hidden: hiddenListings,
        rejected: rejectedListings,
      },
      bookings,
      rentals,
      openChatReports,
    };
  }

  async listUsers(query: AdminUsersQueryDto): Promise<Paginated<AdminUserItemDto>> {
    const qb = this.usersRepository
      .createQueryBuilder("u")
      .where("u.deleted_at IS NULL")
      .orderBy("u.created_at", "DESC");

    if (query.role) {
      qb.andWhere("u.role = :role", { role: query.role });
    }
    if (query.status) {
      qb.andWhere("u.status = :status", { status: query.status });
    }
    const q = (query.q ?? "").trim();
    if (q) {
      const pattern = `%${q}%`;
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where("u.first_name ILIKE :pattern", { pattern })
            .orWhere("u.last_name ILIKE :pattern", { pattern })
            .orWhere("u.email ILIKE :pattern", { pattern })
            .orWhere("u.phone ILIKE :pattern", { pattern })
            .orWhere("u.city ILIKE :pattern", { pattern });
        }),
      );
    }

    const [rows, total] = await qb.skip(query.skip).take(query.limit).getManyAndCount();
    const userIds = rows.map((u) => u.id);

    const sessionCounts = new Map<string, number>();
    const listingCounts = new Map<string, number>();

    if (userIds.length > 0) {
      const [sessRows, listRows] = await Promise.all([
        this.refreshTokensRepository
          .createQueryBuilder("rt")
          .select("rt.user_id", "userId")
          .addSelect("COUNT(rt.id)", "cnt")
          .where("rt.user_id IN (:...userIds)", { userIds })
          .andWhere("rt.revoked_at IS NULL")
          .andWhere("rt.expires_at > NOW()")
          .groupBy("rt.user_id")
          .getRawMany<{ userId: string; cnt: string }>(),
        this.listingsRepository
          .createQueryBuilder("l")
          .select("l.owner_id", "ownerId")
          .addSelect("COUNT(l.id)", "cnt")
          .where("l.owner_id IN (:...userIds)", { userIds })
          .andWhere("l.deleted_at IS NULL")
          .groupBy("l.owner_id")
          .getRawMany<{ ownerId: string; cnt: string }>(),
      ]);

      for (const r of sessRows) sessionCounts.set(r.userId, Number(r.cnt));
      for (const r of listRows) listingCounts.set(r.ownerId, Number(r.cnt));
    }

    const items = rows.map((u) =>
      this.mapUserItem(u, sessionCounts.get(u.id) ?? 0, listingCounts.get(u.id) ?? 0),
    );
    return paginate(items, total, query);
  }

  async getUserDetail(id: string): Promise<AdminUserDetailDto> {
    const user = await this.usersService.getById(id);
    const [sessions, listingsCount] = await Promise.all([
      this.tokensService.listActiveSessions(id),
      this.listingsRepository.countBy({ ownerId: id, deletedAt: IsNull() }),
    ]);

    return {
      ...this.mapUserItem(user, sessions.length, listingsCount),
      sessions,
    };
  }

  async updateUser(
    adminId: string,
    id: string,
    dto: AdminUpdateUserDto,
  ): Promise<AdminUserDetailDto> {
    const user = await this.usersService.getById(id);

    if (id === adminId) {
      if (dto.status === UserStatus.BLOCKED) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.BAD_REQUEST,
          "Cannot block your own admin account",
        );
      }
      if (dto.role !== undefined && dto.role !== UserRole.ADMIN) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.BAD_REQUEST,
          "Cannot remove ADMIN role from your own account",
        );
      }
    }

    if (dto.email !== undefined && dto.email.toLowerCase() !== user.email.toLowerCase()) {
      const taken = await this.usersRepository.existsBy({
        email: dto.email.toLowerCase(),
        deletedAt: IsNull(),
      });
      if (taken) {
        throw AppException.conflict(ErrorCode.AUTH_EMAIL_TAKEN, "Email is already registered");
      }
      user.email = dto.email.toLowerCase();
    }

    if (dto.phone !== undefined && dto.phone !== user.phone) {
      if (dto.phone !== null) {
        const taken = await this.usersRepository.existsBy({
          phone: dto.phone,
          deletedAt: IsNull(),
        });
        if (taken) {
          throw AppException.conflict(ErrorCode.USER_PHONE_TAKEN, "Phone number is already in use");
        }
      }
      user.phone = dto.phone;
    }

    if (dto.firstName !== undefined) user.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) user.lastName = dto.lastName.trim();
    if (dto.phoneVerified !== undefined) user.phoneVerified = dto.phoneVerified;
    if (dto.city !== undefined) user.city = dto.city.trim();
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.status !== undefined) user.status = dto.status;

    let shouldRevokeAll = dto.status === UserStatus.BLOCKED;
    if (dto.newPassword) {
      user.passwordHash = await argon2.hash(dto.newPassword);
      shouldRevokeAll = true;
    }

    await this.usersRepository.save(user);

    if (shouldRevokeAll) {
      await this.tokensService.revokeAllForUser(id);
    }

    return this.getUserDetail(id);
  }

  async uploadUserAvatar(
    id: string,
    file: UploadedFileLike | undefined,
  ): Promise<AdminUserDetailDto> {
    await this.usersService.getById(id);
    const media = await this.mediaService.saveFile({
      ownerUserId: id,
      scope: MediaScope.AVATAR,
      visibility: MediaVisibility.PUBLIC,
      file,
    });
    await this.usersService.updateAvatar(id, media.url);
    return this.getUserDetail(id);
  }

  async deleteUserAvatar(id: string): Promise<AdminUserDetailDto> {
    await this.usersService.updateAvatar(id, null);
    return this.getUserDetail(id);
  }

  async listUserSessions(id: string): Promise<SessionResponseDto[]> {
    await this.usersService.getById(id);
    return this.tokensService.listActiveSessions(id);
  }

  async revokeUserSession(id: string, sessionId: string): Promise<void> {
    await this.usersService.getById(id);
    await this.tokensService.revokeSessionForUser(id, sessionId);
  }

  async revokeAllUserSessions(id: string): Promise<void> {
    await this.usersService.getById(id);
    await this.tokensService.revokeAllForUser(id);
  }

  async deleteUser(adminId: string, id: string): Promise<void> {
    if (id === adminId) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BAD_REQUEST,
        "Cannot delete your own admin account",
      );
    }
    const user = await this.usersService.getById(id);
    user.deletedAt = new Date();
    user.email = `deleted_${user.id}@deleted.local`;
    user.phone = null;
    user.avatarUrl = null;
    await this.usersRepository.save(user);
    await this.tokensService.revokeAllForUser(id);
  }

  async listListings(query: AdminListingsQueryDto): Promise<Paginated<AdminListingItemDto>> {
    const qb = this.listingsRepository
      .createQueryBuilder("l")
      .leftJoinAndSelect("l.owner", "o")
      .where("l.deleted_at IS NULL")
      .orderBy("l.updated_at", "DESC");

    if (query.status) {
      qb.andWhere("l.status = :status", { status: query.status });
    }
    if (query.type) {
      qb.andWhere("l.type = :type", { type: query.type });
    }
    if (query.city) {
      qb.andWhere("l.city = :city", { city: query.city });
    }
    const q = (query.q ?? "").trim();
    if (q) {
      const pattern = `%${q}%`;
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where("l.title ILIKE :pattern", { pattern })
            .orWhere("l.address ILIKE :pattern", { pattern })
            .orWhere("l.district ILIKE :pattern", { pattern })
            .orWhere("o.first_name ILIKE :pattern", { pattern })
            .orWhere("o.last_name ILIKE :pattern", { pattern })
            .orWhere("o.phone ILIKE :pattern", { pattern });
        }),
      );
    }

    const [rows, total] = await qb.skip(query.skip).take(query.limit).getManyAndCount();
    const items = rows.map((l) => this.mapListingItem(l));
    return paginate(items, total, query);
  }

  async updateListing(id: string, dto: AdminUpdateListingDto): Promise<AdminListingItemDto> {
    const listing = await this.listingsRepository.findOne({
      where: { id, deletedAt: IsNull() },
      relations: { owner: true },
    });
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    if (dto.title !== undefined) listing.title = dto.title.trim();
    if (dto.description !== undefined) listing.description = dto.description.trim();
    if (dto.priceMonthly !== undefined) listing.priceMonthly = dto.priceMonthly;
    if (dto.area !== undefined) listing.area = dto.area;
    if (dto.city !== undefined) listing.city = dto.city.trim();
    if (dto.district !== undefined) listing.district = dto.district.trim();
    if (dto.address !== undefined) listing.address = dto.address.trim();
    if (dto.verified !== undefined) listing.verified = dto.verified;
    if (dto.instantBooking !== undefined) listing.instantBooking = dto.instantBooking;

    if (dto.status !== undefined && dto.status !== listing.status) {
      listing.status = dto.status;
      if (dto.status === ListingStatus.PUBLISHED) {
        listing.publishedAt = listing.publishedAt ?? new Date();
        listing.wasPublished = true;
        listing.hiddenAt = null;
      } else if (dto.status === ListingStatus.HIDDEN) {
        listing.hiddenAt = new Date();
      }
    }

    // Keep wizardForm summary fields in sync if the listing was authored through the wizard
    if (listing.wizardForm && Object.keys(listing.wizardForm).length > 0) {
      listing.wizardForm = {
        ...listing.wizardForm,
        ...(dto.title !== undefined ? { title: listing.title } : {}),
        ...(dto.priceMonthly !== undefined ? { price: String(listing.priceMonthly) } : {}),
        ...(dto.area !== undefined ? { area: String(listing.area) } : {}),
        ...(dto.city !== undefined ? { city: listing.city } : {}),
        ...(dto.district !== undefined ? { district: listing.district } : {}),
        ...(dto.address !== undefined ? { address: listing.address } : {}),
      };
    }

    const saved = await this.listingsRepository.save(listing);
    return this.mapListingItem(saved);
  }

  async deleteListing(id: string): Promise<void> {
    const listing = await this.listingsRepository.findOneBy({ id, deletedAt: IsNull() });
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }
    const now = new Date();
    listing.deletedAt = now;
    listing.status = ListingStatus.HIDDEN;
    listing.hiddenAt = now;
    await this.listingsRepository.save(listing);
  }

  private mapUserItem(
    user: User,
    activeSessionsCount: number,
    listingsCount: number,
  ): AdminUserItemDto {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      phoneVerified: user.phoneVerified ?? false,
      city: user.city ?? "Almaty",
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
      lastSeenAt: user.lastSeenAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      activeSessionsCount,
      listingsCount,
    };
  }

  private mapListingItem(listing: Listing): AdminListingItemDto {
    const ownerName = listing.owner
      ? `${listing.owner.firstName} ${listing.owner.lastName}`.trim()
      : "Владелец";
    return {
      id: listing.id,
      ownerId: listing.ownerId,
      ownerName,
      ownerPhone: listing.owner?.phone ?? null,
      ownerEmail: listing.owner?.email ?? null,
      status: listing.status,
      type: listing.type,
      title: listing.title,
      description: listing.description,
      city: listing.city,
      district: listing.district,
      address: listing.address,
      area: listing.area,
      priceMonthly: listing.priceMonthly,
      verified: listing.verified,
      instantBooking: listing.instantBooking,
      coverUrl: listing.coverUrl,
      publishedAt: listing.publishedAt,
      createdAt: listing.createdAt,
      updatedAt: listing.updatedAt,
    };
  }
}
