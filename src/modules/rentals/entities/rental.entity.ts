import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Booking } from "../../bookings/entities/booking.entity";
import { Listing } from "../../listings/entities/listing.entity";
import { User } from "../../users/entities/user.entity";
import { RentalStatus } from "../enums/rental-status.enum";

@Entity("rentals")
@Index("IDX_rentals_tenant_dates", ["tenantId", "startDate", "endDate"])
@Index("IDX_rentals_owner_status", ["ownerId", "status"])
@Index("IDX_rentals_listing_dates", ["listingId", "startDate", "endDate"])
export class Rental extends BaseEntity {
  @Column({ name: "booking_id", type: "uuid", unique: true })
  bookingId!: string;

  @ManyToOne(() => Booking, { onDelete: "CASCADE" })
  @JoinColumn({ name: "booking_id" })
  booking!: Booking;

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

  @Column({ name: "paid_amount", type: "integer" })
  paidAmount!: number;

  @Column({ name: "payment_method_mask", type: "varchar", length: 80 })
  paymentMethodMask!: string;

  @Column({ name: "access_type", type: "varchar", length: 16 })
  accessType!: string;

  @Column({ name: "access_code", type: "varchar", length: 32 })
  accessCode!: string;

  @Column({
    type: "enum",
    enum: RentalStatus,
    enumName: "rental_status",
    default: RentalStatus.UPCOMING,
  })
  status!: RentalStatus;

  @Column({ name: "save_payment_method", type: "boolean", default: false })
  savePaymentMethod!: boolean;

  @Column({ name: "auto_renew", type: "boolean", default: false })
  autoRenew!: boolean;

  @Column({ name: "contract_accepted_at", type: "timestamptz", nullable: true })
  contractAcceptedAt!: Date | null;

  @Column({ name: "completed_at", type: "timestamptz", nullable: true })
  completedAt!: Date | null;

  @Column({ name: "reminder_3d_sent_at", type: "timestamptz", nullable: true })
  reminder3dSentAt!: Date | null;

  @Column({ name: "review_invited_at", type: "timestamptz", nullable: true })
  reviewInvitedAt!: Date | null;
}
