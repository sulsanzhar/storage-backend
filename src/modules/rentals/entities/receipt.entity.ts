import { Column, Entity, JoinColumn, OneToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Rental } from "./rental.entity";

@Entity("receipts")
export class Receipt extends BaseEntity {
  @Column({ name: "rental_id", type: "uuid", unique: true })
  rentalId!: string;

  @OneToOne(() => Rental, { onDelete: "CASCADE" })
  @JoinColumn({ name: "rental_id" })
  rental!: Rental;

  @Column({ name: "receipt_number", type: "varchar", length: 32, unique: true })
  receiptNumber!: string;

  @Column({ type: "integer" })
  amount!: number;

  @Column({ type: "varchar", length: 8, default: "KZT" })
  currency!: string;

  @Column({ name: "payment_method_mask", type: "varchar", length: 80 })
  paymentMethodMask!: string;

  @Column({ name: "issued_at", type: "timestamptz" })
  issuedAt!: Date;

  @Column({ name: "tenant_address_snapshot", type: "varchar", length: 250, nullable: true })
  tenantAddressSnapshot!: string | null;

  @Column({ name: "payload_json", type: "jsonb" })
  payloadJson!: Record<string, unknown>;
}
