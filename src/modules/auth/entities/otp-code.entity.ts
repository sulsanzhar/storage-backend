import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { OtpPurpose } from "../enums/otp-purpose.enum";

@Entity("otp_codes")
@Index(["phone", "purpose"])
export class OtpCode extends BaseEntity {
  @Column({ type: "varchar", length: 20 })
  phone!: string;

  @Column({ type: "enum", enum: OtpPurpose, enumName: "otp_purpose" })
  purpose!: OtpPurpose;

  @Column({ name: "user_id", type: "uuid", nullable: true })
  userId!: string | null;

  @Column({ name: "code_hash", type: "varchar", length: 64 })
  codeHash!: string;

  @Column({ name: "demo_code", type: "varchar", length: 10, nullable: true })
  demoCode!: string | null;

  @Column({ type: "int", default: 0 })
  attempts!: number;

  @Column({ name: "max_attempts", type: "int", default: 5 })
  maxAttempts!: number;

  @Column({ name: "expires_at", type: "timestamptz" })
  expiresAt!: Date;

  @Column({ name: "consumed_at", type: "timestamptz", nullable: true })
  consumedAt!: Date | null;
}
