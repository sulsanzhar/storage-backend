import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { RealtimeService } from "../realtime/realtime.service";
import { PublicUserResponseDto } from "./dto/public-user-response.dto";
import type { UpdateProfileDto } from "./dto/update-profile.dto";
import { User } from "./entities/user.entity";
import { UserRole } from "./enums/user-role.enum";
import { ACCOUNT_RENTALS_PORT, type AccountRentalsPort } from "./ports/account-rentals.port";

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  phoneVerified?: boolean;
  city?: string;
  role?: UserRole;
  termsAcceptedAt?: Date | null;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    @Inject(ACCOUNT_RENTALS_PORT) private readonly rentalsPort: AccountRentalsPort,
    private readonly realtimeService: RealtimeService,
  ) {}

  async getById(id: string): Promise<User> {
    const user = await this.usersRepository.findOneBy({ id, deletedAt: IsNull() });
    if (!user) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, "User not found");
    }
    return user;
  }

  findByIdOrNull(id: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ id, deletedAt: IsNull() });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ email: email.toLowerCase(), deletedAt: IsNull() });
  }

  findByPhone(phone: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ phone, deletedAt: IsNull() });
  }

  findByRole(role: UserRole): Promise<User[]> {
    return this.usersRepository.find({ where: { role, deletedAt: IsNull() } });
  }

  create(data: CreateUserInput): Promise<User> {
    return this.usersRepository.save(
      this.usersRepository.create({
        ...data,
        email: data.email.toLowerCase(),
      }),
    );
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<User> {
    const user = await this.getById(id);

    if (dto.email && dto.email.toLowerCase() !== user.email.toLowerCase()) {
      const emailTaken = await this.usersRepository.existsBy({
        email: dto.email.toLowerCase(),
        deletedAt: IsNull(),
      });
      if (emailTaken) {
        throw AppException.conflict(ErrorCode.AUTH_EMAIL_TAKEN, "Email is already registered");
      }
    }

    if (dto.phone && dto.phone !== user.phone) {
      const phoneTaken = await this.usersRepository.existsBy({
        phone: dto.phone,
        deletedAt: IsNull(),
      });
      if (phoneTaken) {
        throw AppException.conflict(ErrorCode.USER_PHONE_TAKEN, "Phone number is already in use");
      }
    }

    this.usersRepository.merge(user, {
      ...dto,
      ...(dto.email ? { email: dto.email.toLowerCase() } : {}),
    });
    return this.usersRepository.save(user);
  }

  async updateAvatar(id: string, avatarUrl: string | null): Promise<User> {
    const user = await this.getById(id);
    user.avatarUrl = avatarUrl;
    return this.usersRepository.save(user);
  }

  async updatePhoneVerified(id: string, phone: string): Promise<User> {
    const user = await this.getById(id);
    if (phone !== user.phone) {
      const taken = await this.usersRepository.existsBy({ phone, deletedAt: IsNull() });
      if (taken) {
        throw AppException.conflict(ErrorCode.USER_PHONE_TAKEN, "Phone number is already in use");
      }
    }
    user.phone = phone;
    user.phoneVerified = true;
    return this.usersRepository.save(user);
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.usersRepository.update({ id }, { passwordHash });
  }

  async touchLastSeen(id: string): Promise<void> {
    await this.usersRepository.update({ id }, { lastSeenAt: new Date() });
  }

  async getPublicProfile(id: string): Promise<PublicUserResponseDto> {
    const user = await this.getById(id);
    return PublicUserResponseDto.fromEntity(user, this.realtimeService.isUserOnline(user.id));
  }

  async deleteAccount(id: string): Promise<void> {
    const user = await this.getById(id);
    const activeCount = await this.rentalsPort.countActiveOrFutureRentals(id);
    if (activeCount > 0) {
      throw AppException.conflict(
        ErrorCode.USER_ACTIVE_RENTALS_EXIST,
        "Cannot delete account while active or upcoming rentals exist",
      );
    }

    user.deletedAt = new Date();
    user.email = `deleted_${user.id}@deleted.local`;
    user.phone = null;
    user.avatarUrl = null;
    await this.usersRepository.save(user);
    this.realtimeService.disconnectUser(id);
  }
}
