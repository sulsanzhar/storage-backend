import type { User } from "../entities/user.entity";
import { UserRole } from "../enums/user-role.enum";

export class UserResponseDto {
  id!: string;
  email!: string;
  firstName!: string;
  lastName!: string;
  phone!: string | null;
  phoneVerified!: boolean;
  city!: string;
  avatarUrl!: string | null;
  role!: UserRole;
  createdAt!: Date;

  static fromEntity(user: User): UserResponseDto {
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
      createdAt: user.createdAt,
    };
  }
}
