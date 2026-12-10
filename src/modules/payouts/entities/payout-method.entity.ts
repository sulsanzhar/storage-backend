import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { User } from "../../users/entities/user.entity";

@Entity("payout_methods")
@Index("IDX_payout_methods_user", ["userId"])
export class PayoutMethod extends BaseEntity {
  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user!: User;

  @Column({ type: "varchar", length: 34 })
  iban!: string;

  @Column({ name: "bank_name", type: "varchar", length: 120 })
  bankName!: string;

  @Column({ name: "recipient_name", type: "varchar", length: 120 })
  recipientName!: string;

  @Column({ name: "is_default", type: "boolean", default: false })
  isDefault!: boolean;
}
