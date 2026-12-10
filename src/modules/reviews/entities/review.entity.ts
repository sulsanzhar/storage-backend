import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Listing } from "../../listings/entities/listing.entity";
import { User } from "../../users/entities/user.entity";

@Entity("reviews")
@Check("CHK_reviews_rating_range", `"rating" >= 1 AND "rating" <= 5`)
@Index("IDX_reviews_listing_created", ["listingId", "createdAt"])
export class Review extends BaseEntity {
  @Column({ name: "rental_id", type: "uuid", unique: true })
  rentalId!: string;

  @Column({ name: "listing_id", type: "uuid" })
  listingId!: string;

  @ManyToOne(() => Listing, { onDelete: "CASCADE" })
  @JoinColumn({ name: "listing_id" })
  listing!: Listing;

  @Column({ name: "author_id", type: "uuid" })
  authorId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "author_id" })
  author!: User;

  @Column({ type: "smallint" })
  rating!: number;

  @Column({ type: "text", array: true, default: () => "'{}'" })
  tags!: string[];

  @Column({ type: "varchar", length: 1000, nullable: true })
  text!: string | null;

  @Column({ name: "photo_media_ids", type: "uuid", array: true, default: () => "'{}'" })
  photoMediaIds!: string[];
}
