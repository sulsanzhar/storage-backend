import { Column, Entity, Index, Unique } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { NotificationCategory, NotificationKind } from "../enums/notification.enum";

export interface ChannelDeliveryRecord {
  channel: "push" | "tg" | "sms" | "email";
  status: "delivered" | "failed";
  providerMode: "sandbox" | "production";
}

@Entity("notifications")
@Unique(["userId", "eventId"])
@Index(["userId", "isRead"])
export class Notification extends BaseEntity {
  @Index()
  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @Column({ name: "event_id", type: "varchar", length: 160, nullable: true })
  eventId!: string | null;

  @Column({ type: "enum", enum: NotificationKind, enumName: "notification_kind" })
  kind!: NotificationKind;

  @Column({ type: "enum", enum: NotificationCategory, enumName: "notification_category" })
  category!: NotificationCategory;

  @Column({ type: "varchar", length: 200 })
  title!: string;

  @Column({ type: "text" })
  body!: string;

  @Column({ name: "action_label", type: "varchar", length: 80, nullable: true })
  actionLabel!: string | null;

  @Column({ name: "action_to", type: "varchar", length: 255, nullable: true })
  actionTo!: string | null;

  @Column({ name: "action_primary", type: "boolean", default: false })
  actionPrimary!: boolean;

  @Column({ name: "is_read", type: "boolean", default: false })
  isRead!: boolean;

  @Column({ name: "read_at", type: "timestamptz", nullable: true })
  readAt!: Date | null;

  @Column({ name: "delivery_channels", type: "jsonb", default: () => "'[]'::jsonb" })
  deliveryChannels!: ChannelDeliveryRecord[];
}
