import type { User } from "../entities/user.entity";
import { UserRole } from "../enums/user-role.enum";

/** Safe public user projection that never exposes phone, email, or passwordHash. */
export class PublicUserResponseDto {
  id!: string;
  firstName!: string;
  lastNameInitial!: string;
  city!: string;
  avatarUrl!: string | null;
  role!: UserRole;
  phoneVerified!: boolean;
  online!: boolean;
  lastSeenAt!: Date | null;
  memberSince!: Date;

  static fromEntity(user: User, online: boolean): PublicUserResponseDto {
    return {
      id: user.id,
      firstName: user.firstName,
      lastNameInitial: user.lastName ? `${user.lastName.charAt(0)}.` : "",
      city: user.city ?? "Almaty",
      avatarUrl: user.avatarUrl,
      role: user.role,
      phoneVerified: user.phoneVerified ?? false,
      online,
      lastSeenAt: user.lastSeenAt ?? null,
      memberSince: user.createdAt,
    };
  }
}
