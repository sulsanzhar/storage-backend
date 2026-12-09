import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Listing } from "../../listings/entities/listing.entity";
import { User } from "../../users/entities/user.entity";

export enum MediaPurpose {
  LISTING = "listing",
  REVIEW = "review",
  ASSISTANT = "assistant",
  AVATAR = "avatar",
  CHAT = "chat",
}

/** One file module for the whole app: every upload gets a permanent id and URL. */
@Entity("media")
@Index("IDX_media_owner_id", ["ownerId"])
@Index("IDX_media_listing_id", ["listingId"])
export class Media extends BaseEntity {
  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "owner_id", foreignKeyConstraintName: "FK_media_owner_id" })
  owner!: User;

  @Column({ type: "enum", enum: MediaPurpose, enumName: "media_purpose" })
  purpose!: MediaPurpose;

  /** Set for listing photos; FK to listings (ON DELETE SET NULL). */
  @Column({ name: "listing_id", type: "uuid", nullable: true })
  listingId!: string | null;

  @ManyToOne(() => Listing, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "listing_id", foreignKeyConstraintName: "FK_media_listing_id" })
  listing!: Listing | null;

  @Column({ name: "mime_type", type: "varchar", length: 100 })
  mimeType!: string;

  @Column({ name: "size_bytes", type: "integer" })
  sizeBytes!: number;

  @Column({ name: "original_name", type: "varchar", length: 255 })
  originalName!: string;

  @Column({ name: "storage_key", type: "varchar", length: 255 })
  storageKey!: string;

  @Column({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt!: Date | null;
}
