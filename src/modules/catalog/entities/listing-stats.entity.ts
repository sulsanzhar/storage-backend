import { Column, Entity, JoinColumn, OneToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { Listing } from "../../listings/entities/listing.entity";

@Entity("listing_stats")
export class ListingStats extends BaseEntity {
  @Column({ name: "listing_id", type: "uuid", unique: true })
  listingId!: string;

  @OneToOne(() => Listing, { onDelete: "CASCADE" })
  @JoinColumn({ name: "listing_id" })
  listing!: Listing;

  @Column({ name: "views_count", type: "integer", default: 0 })
  viewsCount!: number;

  @Column({ name: "favorites_count", type: "integer", default: 0 })
  favoritesCount!: number;

  @Column({ name: "reviews_count", type: "integer", default: 0 })
  reviewsCount!: number;

  @Column({ name: "rating_sum", type: "double precision", default: 0 })
  ratingSum!: number;

  @Column({ name: "is_demo", type: "boolean", default: false })
  isDemo!: boolean;
}
