import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { User } from "../../users/entities/user.entity";
import { ListingAccessType } from "../enums/listing-access-type.enum";
import { ListingStatus } from "../enums/listing-status.enum";
import { ListingType } from "../enums/listing-type.enum";

export interface ListingRoom3dPayload {
  room: Record<string, unknown>;
  fixtures: Array<Record<string, unknown>>;
  source?: string;
  version?: number;
  /** Hash of type/area/height/ordered photos the model was built from (Amirzhan's room3d). */
  inputKey?: string;
}

/**
 * Minimal shared Listing contract entity (see docs/contracts.md).
 * Owner wizard / moderation modules extend this table via additive migrations.
 */
@Entity("listings")
@Index("IDX_listings_status_city", ["status", "city"])
@Index("IDX_listings_lat_lng", ["lat", "lng"])
@Index("IDX_listings_owner_id", ["ownerId"])
@Index("IDX_listings_status_submitted", ["status", "submittedAt"])
export class Listing extends BaseEntity {
  @Column({ name: "owner_id", type: "uuid" })
  ownerId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "owner_id" })
  owner!: User;

  @Column({
    type: "enum",
    enum: ListingStatus,
    enumName: "listing_status",
    default: ListingStatus.DRAFT,
  })
  status!: ListingStatus;

  @Column({
    type: "enum",
    enum: ListingType,
    enumName: "listing_type",
  })
  type!: ListingType;

  @Column({ type: "varchar", length: 160 })
  title!: string;

  @Column({ type: "text", default: "" })
  description!: string;

  @Column({ type: "varchar", length: 80, default: "Almaty" })
  city!: string;

  @Column({ type: "varchar", length: 80 })
  district!: string;

  @Column({ type: "varchar", length: 200 })
  address!: string;

  @Column({ type: "double precision" })
  lat!: number;

  @Column({ type: "double precision" })
  lng!: number;

  @Column({ type: "double precision" })
  area!: number;

  @Column({ name: "ceiling_height", type: "double precision", nullable: true })
  ceilingHeight!: number | null;

  @Column({ name: "price_monthly", type: "integer" })
  priceMonthly!: number;

  @Column({ name: "min_term_months", type: "smallint", default: 1 })
  minTermMonths!: number;

  @Column({ type: "text", array: true, default: () => "'{}'" })
  amenities!: string[];

  @Column({
    name: "access_type",
    type: "enum",
    enum: ListingAccessType,
    enumName: "listing_access_type",
    default: ListingAccessType.SELF,
  })
  accessType!: ListingAccessType;

  @Column({ name: "instant_booking", type: "boolean", default: false })
  instantBooking!: boolean;

  @Column({ type: "boolean", default: false })
  verified!: boolean;

  @Column({ name: "cover_url", type: "varchar", length: 500, nullable: true })
  coverUrl!: string | null;

  @Column({ name: "photo_urls", type: "text", array: true, default: () => "'{}'" })
  photoUrls!: string[];

  @Column({ name: "room_3d", type: "jsonb", nullable: true })
  room3d!: ListingRoom3dPayload | null;

  @Column({ name: "published_at", type: "timestamptz", nullable: true })
  publishedAt!: Date | null;

  // ---- Owner wizard & moderation (Amirzhan, migration ExtendListingsForOwner) ----
  // Drafts keep the raw wizard input in `wizardForm`; the typed columns above hold validated values
  // (placeholders until submit). Catalog queries only ever read PUBLISHED rows.

  @Column({ name: "draft_step", type: "smallint", default: 0 })
  draftStep!: number;

  @Column({ name: "wizard_form", type: "jsonb", default: () => "'{}'" })
  wizardForm!: OwnerWizardForm;

  @Column({ name: "owner_contacts", type: "jsonb", default: () => "'{}'" })
  ownerContacts!: OwnerContacts;

  /** Ordered photo media ids; index 0 is the cover. `photoUrls`/`coverUrl` are derived from it. */
  @Column({ name: "media_ids", type: "uuid", array: true, default: () => "'{}'" })
  mediaIds!: string[];

  @Column({ name: "rejection_reasons", type: "text", array: true, default: () => "'{}'" })
  rejectionReasons!: string[];

  @Column({ name: "moderator_comment", type: "text", nullable: true })
  moderatorComment!: string | null;

  @Column({ name: "moderated_by", type: "uuid", nullable: true })
  moderatedBy!: string | null;

  @Column({ name: "moderated_at", type: "timestamptz", nullable: true })
  moderatedAt!: Date | null;

  @Column({ name: "submitted_at", type: "timestamptz", nullable: true })
  submittedAt!: Date | null;

  @Column({ name: "hidden_at", type: "timestamptz", nullable: true })
  hiddenAt!: Date | null;

  @Column({ name: "rights_confirmed_at", type: "timestamptz", nullable: true })
  rightsConfirmedAt!: Date | null;

  @Column({ name: "was_published", type: "boolean", default: false })
  wasPublished!: boolean;

  /** Soft delete: deleted listings are HIDDEN with `deletedAt` set, so catalog never sees them. */
  @Column({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt!: Date | null;
}

/** Raw wizard input exactly as typed (strings), so a draft reopens unchanged. */
export interface OwnerWizardForm {
  type?: string;
  title?: string;
  city?: string;
  district?: string;
  address?: string;
  area?: string;
  height?: string;
  price?: string;
  minTerm?: string;
  amen?: string[];
}

export interface OwnerContacts {
  owner?: string;
  phone?: string;
  email?: string;
  hours?: string;
  channels?: string[];
  access?: string;
  hidePhone?: boolean;
}
