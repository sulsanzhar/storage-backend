import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Listing } from "../../listings/entities/listing.entity";
import { User } from "../../users/entities/user.entity";
import { BookingStatus } from "../enums/booking-status.enum";

@Entity("bookings")
@Index("IDX_bookings_listing_dates", ["listingId", "startDate", "endDate"])
@Index("IDX_bookings_tenant", ["tenantId", "createdAt"])
@Index("IDX_bookings_owner", ["ownerId", "status"])
export class Booking extends BaseEntity {
  @Column({ name: "listing_id", type: "uuid" })
  listingId!: string;

  @ManyToOne(() => Listing, { onDelete: "CASCADE" })
  @JoinColumn({ name: "listing_id" })
  listing!: Listing;

  @Column({ name: "tenant_id", type: "uuid" })
  tenantId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id" })
  tenant!: User;

  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "owner_id" })
  owner!: User;

  @Column({ name: "start_date", type: "date" })
  startDate!: string;

  @Column({ name: "end_date", type: "date" })
  endDate!: string;

  @Column({ type: "smallint" })
  months!: number;

  @Column({ name: "price_monthly_snapshot", type: "integer" })
  priceMonthlySnapshot!: number;

  @Column({ name: "discount_rate", type: "double precision", default: 0 })
  discountRate!: number;

  @Column({ name: "discount_amount", type: "integer", default: 0 })
  discountAmount!: number;

  @Column({ name: "total_amount", type: "integer" })
  totalAmount!: number;

  @Column({
    type: "enum",
    enum: BookingStatus,
    enumName: "booking_status",
    default: BookingStatus.PENDING,
  })
  status!: BookingStatus;

  @Column({ name: "instant_booking", type: "boolean", default: false })
  instantBooking!: boolean;

  @Column({ name: "contract_accepted_at", type: "timestamptz", nullable: true })
  contractAcceptedAt!: Date | null;

  @Column({ name: "save_payment_method", type: "boolean", default: false })
  savePaymentMethod!: boolean;

  @Column({ name: "auto_renew", type: "boolean", default: false })
  autoRenew!: boolean;

  @Column({ name: "tenant_full_name", type: "varchar", length: 120, nullable: true })
  tenantFullName!: string | null;

  @Column({ name: "tenant_iin", type: "varchar", length: 12, nullable: true })
  tenantIin!: string | null;

  @Column({ name: "tenant_phone", type: "varchar", length: 32, nullable: true })
  tenantPhone!: string | null;

  @Column({ name: "decision_at", type: "timestamptz", nullable: true })
  decisionAt!: Date | null;

  @Column({ name: "decision_note", type: "varchar", length: 300, nullable: true })
  decisionNote!: string | null;
}
