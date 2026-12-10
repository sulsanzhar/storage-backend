import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateNested,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import type { Notification } from "../entities/notification.entity";
import type { NotificationMatrix } from "../entities/notification-setting.entity";
import { NotificationCategory, NotificationKind } from "../enums/notification.enum";

export class NotificationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  tab?: "all" | "unread" | "rentals" | "listings" | "messages";
}

export class NotificationResponseDto {
  id!: string;
  eventId!: string | null;
  kind!: NotificationKind;
  category!: NotificationCategory;
  title!: string;
  body!: string;
  action!: { label: string; to: string; primary: boolean } | null;
  unread!: boolean;
  createdAt!: Date;

  static fromEntity(n: Notification): NotificationResponseDto {
    return {
      id: n.id,
      eventId: n.eventId,
      kind: n.kind,
      category: n.category,
      title: n.title,
      body: n.body,
      action: n.actionTo
        ? { label: n.actionLabel ?? "Open", to: n.actionTo, primary: n.actionPrimary }
        : null,
      unread: !n.isRead,
      createdAt: n.createdAt,
    };
  }
}

export class ChannelPrefsDto {
  @IsBoolean()
  push!: boolean;

  @IsBoolean()
  tg!: boolean;

  @IsBoolean()
  sms!: boolean;

  @IsBoolean()
  email!: boolean;
}

export class NotificationMatrixDto implements NotificationMatrix {
  @ValidateNested()
  @Type(() => ChannelPrefsDto)
  chat!: ChannelPrefsDto;

  @ValidateNested()
  @Type(() => ChannelPrefsDto)
  status!: ChannelPrefsDto;

  @ValidateNested()
  @Type(() => ChannelPrefsDto)
  remind!: ChannelPrefsDto;

  @ValidateNested()
  @Type(() => ChannelPrefsDto)
  promo!: ChannelPrefsDto;
}

export class UpdateNotificationSettingsDto {
  @ValidateNested()
  @Type(() => NotificationMatrixDto)
  matrix!: NotificationMatrixDto;

  @IsBoolean()
  telegramConnected!: boolean;

  @IsOptional()
  @IsString()
  @Length(1, 64)
  telegramUsername?: string;
}

export class NotificationSettingsResponseDto {
  matrix!: NotificationMatrix;
  telegramConnected!: boolean;
  telegramUsername!: string | null;
}

export class EventSystemMessageDto {
  @IsOptional()
  @IsString()
  kind?: "info" | "ok" | "pay" | "date";

  @IsString()
  @Length(1, 1000)
  text!: string;
}

export class EventNotificationDto {
  @IsEnum(NotificationKind)
  kind!: NotificationKind;

  @IsEnum(NotificationCategory)
  category!: NotificationCategory;

  @IsString()
  @Length(1, 200)
  title!: string;

  @IsString()
  @Length(1, 2000)
  body!: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  actionLabel?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  actionTo?: string;

  @IsOptional()
  @IsBoolean()
  actionPrimary?: boolean;
}

export class EmitDomainEventDto {
  @IsString()
  @Length(1, 160)
  eventId!: string;

  @IsString()
  @Length(1, 100)
  eventType!: string;

  @IsOptional()
  @IsString()
  @Length(1, 60)
  sourceModule?: string;

  @IsOptional()
  @IsArray()
  @IsUUID("4", { each: true })
  targetUserIds?: string[];

  @IsOptional()
  @IsUUID("4")
  chatId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => EventSystemMessageDto)
  systemMessage?: EventSystemMessageDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => EventNotificationDto)
  notification?: EventNotificationDto;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
