import { Column, Entity, Index, JoinColumn, ManyToOne, OneToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Rental } from "../../rentals/entities/rental.entity";
import { User } from "../../users/entities/user.entity";
import { PayoutStatus } from "../enums/payout-status.enum";
import { PayoutMethod } from "./payout-method.entity";

@Entity("payouts")
@Index("IDX_payouts_owner_status", ["ownerId", "status"])
export class Payout extends BaseEntity {
  @Column({ name: "rental_id", type: "uuid", unique: true })
  rentalId!: string;

  @OneToOne(() => Rental, { onDelete: "CASCADE" })
  @JoinColumn({ name: "rental_id" })
  rental!: Rental;

  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "owner_id" })
  owner!: User;

  @Column({ name: "payout_method_id", type: "uuid", nullable: true })
  payoutMethodId!: string | null;

  @ManyToOne(() => PayoutMethod, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "payout_method_id" })
  payoutMethod!: PayoutMethod | null;

  @Column({ name: "gross_amount", type: "integer" })
  grossAmount!: number;

  @Column({ name: "platform_fee", type: "integer", default: 0 })
  platformFee!: number;

  @Column({ name: "net_amount", type: "integer" })
  netAmount!: number;

  @Column({
    type: "enum",
    enum: PayoutStatus,
    enumName: "payout_status",
    default: PayoutStatus.HELD,
  })
  status!: PayoutStatus;

  @Column({ name: "held_at", type: "timestamptz" })
  heldAt!: Date;

  @Column({ name: "released_at", type: "timestamptz", nullable: true })
  releasedAt!: Date | null;
}
