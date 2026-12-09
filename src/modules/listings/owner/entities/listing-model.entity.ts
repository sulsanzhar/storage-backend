import { Check, Column, Entity, JoinColumn, ManyToOne, Unique } from "typeorm";
import { BaseEntity } from "../../../../database/base.entity";
import { Listing } from "../../entities/listing.entity";
import type { Fixture, Room } from "../room-builder";

/** Every 3D generation is a new version tied to the inputs it was built from. */
@Entity("listing_models")
@Check("CHK_listing_models_source", `"source" IN ('ai', 'cv')`)
@Unique("UQ_listing_models_version", ["listingId", "version"])
export class ListingModel extends BaseEntity {
  @Column({ name: "listing_id", type: "uuid" })
  listingId!: string;

  @ManyToOne(() => Listing, { onDelete: "CASCADE" })
  @JoinColumn({ name: "listing_id", foreignKeyConstraintName: "FK_listing_models_listing_id" })
  listing!: Listing;

  @Column({ type: "integer" })
  version!: number;

  @Column({ name: "input_key", type: "varchar", length: 64 })
  inputKey!: string;

  @Column({ type: "jsonb" })
  inputs!: Record<string, unknown>;

  @Column({ type: "jsonb" })
  room!: Room;

  @Column({ type: "jsonb", default: () => "'[]'" })
  fixtures!: Fixture[];

  @Column({ type: "varchar", length: 8 })
  source!: "ai" | "cv";

  @Column({ name: "ai_model", type: "varchar", length: 120, nullable: true })
  aiModel!: string | null;

  @Column({ name: "ai_error", type: "text", nullable: true })
  aiError!: string | null;

  @Column({ type: "text", nullable: true })
  summary!: string | null;

  @Column({ type: "text", array: true, default: () => "'{}'" })
  seen!: string[];

  @Column({ name: "created_by", type: "uuid", nullable: true })
  createdBy!: string | null;
}
