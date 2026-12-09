import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../../database/base.entity";
import { User } from "../../../users/entities/user.entity";
import { Listing } from "../../entities/listing.entity";

@Entity("listing_moderation_log")
@Check("CHK_listing_moderation_decision", `"decision" IN ('approved', 'rejected')`)
@Index("IDX_listing_moderation_listing", ["listingId", "createdAt"])
export class ListingModerationLog extends BaseEntity {
  @Column({ name: "listing_id", type: "uuid" })
  listingId!: string;

  @ManyToOne(() => Listing, { onDelete: "CASCADE" })
  @JoinColumn({ name: "listing_id", foreignKeyConstraintName: "FK_listing_moderation_listing_id" })
  listing!: Listing;

  @Column({ name: "moderator_id", type: "uuid", nullable: true })
  moderatorId!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({
    name: "moderator_id",
    foreignKeyConstraintName: "FK_listing_moderation_moderator_id",
  })
  moderator!: User | null;

  @Column({ type: "varchar", length: 16 })
  decision!: "approved" | "rejected";

  @Column({ type: "text", array: true, default: () => "'{}'" })
  reasons!: string[];

  @Column({ type: "text", default: "" })
  comment!: string;

  @Column({ name: "model_version", type: "integer", nullable: true })
  modelVersion!: number | null;
}
