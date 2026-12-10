import { Column, Entity, OneToMany } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { RefreshToken } from "../../auth/entities/refresh-token.entity";
import { UserRole } from "../enums/user-role.enum";
import { UserStatus } from "../enums/user-status.enum";

/** A single account can both rent and list storage spaces; "owner" is not a separate role. */
@Entity("users")
export class User extends BaseEntity {
  @Column({ type: "varchar", length: 254, unique: true })
  email!: string;

  @Column({ name: "password_hash", type: "varchar" })
  passwordHash!: string;

  @Column({ name: "first_name", type: "varchar", length: 50 })
  firstName!: string;

  @Column({ name: "last_name", type: "varchar", length: 50 })
  lastName!: string;

  @Column({ type: "varchar", length: 20, unique: true, nullable: true })
  phone!: string | null;

  @Column({ name: "phone_verified", type: "boolean", default: false })
  phoneVerified!: boolean;

  @Column({ type: "varchar", length: 80, default: "Almaty" })
  city!: string;

  @Column({ name: "avatar_url", type: "varchar", nullable: true })
  avatarUrl!: string | null;

  @Column({ type: "enum", enum: UserRole, enumName: "user_role", default: UserRole.USER })
  role!: UserRole;

  @Column({ type: "enum", enum: UserStatus, enumName: "user_status", default: UserStatus.ACTIVE })
  status!: UserStatus;

  @Column({ name: "terms_accepted_at", type: "timestamptz", nullable: true })
  termsAcceptedAt!: Date | null;

  @Column({ name: "last_seen_at", type: "timestamptz", nullable: true })
  lastSeenAt!: Date | null;

  @Column({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt!: Date | null;

  @OneToMany(() => RefreshToken, (token) => token.user)
  refreshTokens!: RefreshToken[];
}
