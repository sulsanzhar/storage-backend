import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Booking } from "../../bookings/entities/booking.entity";
import { User } from "../../users/entities/user.entity";
import { PaymentMethod, PaymentStatus } from "../enums/payment.enum";

@Entity("payments")
@Index("IDX_payments_booking", ["bookingId"])
@Index("IDX_payments_user", ["userId", "createdAt"])
export class Payment extends BaseEntity {
  @Column({ name: "booking_id", type: "uuid" })
  bookingId!: string;

  @ManyToOne(() => Booking, { onDelete: "CASCADE" })
  @JoinColumn({ name: "booking_id" })
  booking!: Booking;

  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user!: User;

  @Column({
    type: "enum",
    enum: PaymentMethod,
    enumName: "payment_method",
  })
  method!: PaymentMethod;

  @Column({
    type: "enum",
    enum: PaymentStatus,
    enumName: "payment_status",
    default: PaymentStatus.PENDING,
  })
  status!: PaymentStatus;

  @Column({ type: "integer" })
  amount!: number;

  @Column({ type: "varchar", length: 8, default: "KZT" })
  currency!: string;

  @Column({ name: "idempotency_key", type: "varchar", length: 120, unique: true })
  idempotencyKey!: string;

  @Column({ name: "test_token", type: "varchar", length: 120, nullable: true })
  testToken!: string | null;

  @Column({ name: "card_mask", type: "varchar", length: 80, nullable: true })
  cardMask!: string | null;

  @Column({ name: "failure_reason", type: "varchar", length: 160, nullable: true })
  failureReason!: string | null;

  @Column({ name: "qr_expires_at", type: "timestamptz", nullable: true })
  qrExpiresAt!: Date | null;

  @Column({ name: "paid_at", type: "timestamptz", nullable: true })
  paidAt!: Date | null;
}
