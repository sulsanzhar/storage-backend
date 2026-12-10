import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { ChatKind } from "../enums/chat.enum";

export interface ListingSnapshot {
  title?: string;
  address?: string;
  price?: string;
  img?: string;
  booking?: {
    label: string;
    period?: string;
    done?: boolean;
  } | null;
}

@Entity("chats")
export class Chat extends BaseEntity {
  @Column({ type: "enum", enum: ChatKind, enumName: "chat_kind", default: ChatKind.LISTING })
  kind!: ChatKind;

  @Index()
  @Column({ name: "listing_id", type: "varchar", length: 64, nullable: true })
  listingId!: string | null;

  @Index()
  @Column({ name: "booking_id", type: "varchar", length: 64, nullable: true })
  bookingId!: string | null;

  @Column({ name: "listing_snapshot", type: "jsonb", nullable: true })
  listingSnapshot!: ListingSnapshot | null;
}
