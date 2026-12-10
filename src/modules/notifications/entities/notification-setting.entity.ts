import { Column, Entity, Unique } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";

export interface ChannelPrefs {
  push: boolean;
  tg: boolean;
  sms: boolean;
  email: boolean;
}

export interface NotificationMatrix {
  chat: ChannelPrefs;
  status: ChannelPrefs;
  remind: ChannelPrefs;
  promo: ChannelPrefs;
}

export const DEFAULT_NOTIFICATION_MATRIX: NotificationMatrix = {
  chat: { push: true, tg: true, sms: false, email: false },
  status: { push: true, tg: true, sms: true, email: true },
  remind: { push: true, tg: true, sms: true, email: false },
  promo: { push: false, tg: false, sms: false, email: true },
};

@Entity("notification_settings")
@Unique(["userId"])
export class NotificationSetting extends BaseEntity {
  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @Column({ type: "jsonb" })
  matrix!: NotificationMatrix;

  @Column({ name: "telegram_connected", type: "boolean", default: false })
  telegramConnected!: boolean;

  @Column({ name: "telegram_username", type: "varchar", length: 64, nullable: true })
  telegramUsername!: string | null;
}
