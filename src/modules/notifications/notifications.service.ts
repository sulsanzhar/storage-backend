import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { type Paginated, paginate } from "../../common/dto/pagination.dto";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { Env } from "../../config/env";
import { RealtimeService } from "../realtime/realtime.service";
import {
  type EmitDomainEventDto,
  NotificationResponseDto,
  type NotificationSettingsResponseDto,
  type NotificationsQueryDto,
  type UpdateNotificationSettingsDto,
} from "./dto/notifications.dto";
import { DomainEvent } from "./entities/domain-event.entity";
import { type ChannelDeliveryRecord, Notification } from "./entities/notification.entity";
import {
  DEFAULT_NOTIFICATION_MATRIX,
  type NotificationMatrix,
  NotificationSetting,
} from "./entities/notification-setting.entity";
import { NotificationCategory, NotificationKind } from "./enums/notification.enum";

export type SystemMessageHandler = (params: {
  chatId: string;
  eventId: string;
  kind: "info" | "ok" | "pay" | "date";
  text: string;
}) => Promise<string | null>;

const KIND_TO_MATRIX_KEY: Record<NotificationKind, keyof NotificationMatrix> = {
  [NotificationKind.MESSAGE]: "chat",
  [NotificationKind.REQUEST]: "status",
  [NotificationKind.PUBLISHED]: "status",
  [NotificationKind.REJECTED]: "status",
  [NotificationKind.RENT]: "remind",
  [NotificationKind.REVIEW]: "remind",
  [NotificationKind.SYSTEM]: "status",
};

@Injectable()
export class NotificationsService {
  private systemMessageHandler: SystemMessageHandler | null = null;

  constructor(
    @InjectRepository(Notification)
    private readonly notificationsRepository: Repository<Notification>,
    @InjectRepository(NotificationSetting)
    private readonly settingsRepository: Repository<NotificationSetting>,
    @InjectRepository(DomainEvent)
    private readonly eventsRepository: Repository<DomainEvent>,
    private readonly realtimeService: RealtimeService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  registerSystemMessageHandler(handler: SystemMessageHandler): void {
    this.systemMessageHandler = handler;
  }

  async listForUser(
    userId: string,
    query: NotificationsQueryDto,
  ): Promise<Paginated<NotificationResponseDto> & { unreadCount: number }> {
    const qb = this.notificationsRepository
      .createQueryBuilder("n")
      .where("n.user_id = :userId", { userId })
      .orderBy("n.created_at", "DESC");

    if (query.tab === "unread") {
      qb.andWhere("n.is_read = FALSE");
    } else if (query.tab === "rentals") {
      qb.andWhere("n.category = :cat", { cat: NotificationCategory.RENTALS });
    } else if (query.tab === "listings") {
      qb.andWhere("n.category = :cat", { cat: NotificationCategory.LISTINGS });
    } else if (query.tab === "messages") {
      qb.andWhere("n.category = :cat", { cat: NotificationCategory.MESSAGES });
    }

    const [rows, total] = await qb.skip(query.skip).take(query.limit).getManyAndCount();
    const unreadCount = await this.getUnreadCount(userId);
    const page = paginate(
      rows.map((row) => NotificationResponseDto.fromEntity(row)),
      total,
      query,
    );

    return { ...page, unreadCount };
  }

  getUnreadCount(userId: string): Promise<number> {
    return this.notificationsRepository.countBy({ userId, isRead: false });
  }

  async markRead(userId: string, notificationId: string): Promise<{ unreadCount: number }> {
    const existing = await this.notificationsRepository.findOneBy({ id: notificationId, userId });
    if (!existing) {
      throw AppException.notFound(ErrorCode.NOTIFICATION_NOT_FOUND, "Notification not found");
    }

    if (!existing.isRead) {
      existing.isRead = true;
      existing.readAt = new Date();
      await this.notificationsRepository.save(existing);
    }

    const unreadCount = await this.getUnreadCount(userId);
    this.realtimeService.emitToUser(userId, {
      type: "notification:read",
      id: notificationId,
      unreadCount,
    });
    return { unreadCount };
  }

  async markAllRead(userId: string): Promise<{ unreadCount: number }> {
    await this.notificationsRepository.update(
      { userId, isRead: false },
      { isRead: true, readAt: new Date() },
    );
    this.realtimeService.emitToUser(userId, {
      type: "notification:read_all",
      unreadCount: 0,
    });
    return { unreadCount: 0 };
  }

  async getSettings(userId: string): Promise<NotificationSettingsResponseDto> {
    const row = await this.settingsRepository.findOneBy({ userId });
    return {
      matrix: row?.matrix ?? DEFAULT_NOTIFICATION_MATRIX,
      telegramConnected: row?.telegramConnected ?? false,
      telegramUsername: row?.telegramUsername ?? null,
    };
  }

  async saveSettings(
    userId: string,
    dto: UpdateNotificationSettingsDto,
  ): Promise<NotificationSettingsResponseDto> {
    let row = await this.settingsRepository.findOneBy({ userId });
    const telegramUsername = dto.telegramConnected ? (dto.telegramUsername ?? null) : null;

    if (!row) {
      row = this.settingsRepository.create({
        userId,
        matrix: dto.matrix,
        telegramConnected: dto.telegramConnected,
        telegramUsername,
      });
    } else {
      row.matrix = dto.matrix;
      row.telegramConnected = dto.telegramConnected;
      row.telegramUsername = telegramUsername;
    }

    const saved = await this.settingsRepository.save(row);
    return {
      matrix: saved.matrix,
      telegramConnected: saved.telegramConnected,
      telegramUsername: saved.telegramUsername,
    };
  }

  /**
   * Idempotent domain event processor shared across all four backend modules.
   * Deduplicates strictly by `eventId`.
   */
  async emitDomainEvent(dto: EmitDomainEventDto): Promise<{
    deduplicated: boolean;
    notificationsCount: number;
    systemMessageId: string | null;
  }> {
    const insertResult = await this.eventsRepository
      .createQueryBuilder()
      .insert()
      .into(DomainEvent)
      .values({
        eventId: dto.eventId,
        eventType: dto.eventType,
        sourceModule: dto.sourceModule ?? "ramzat",
        payload: dto.payload ?? {},
      })
      .orIgnore()
      .returning("event_id")
      .execute();

    const insertedRows = insertResult.raw as Array<{ event_id?: string }>;
    if (insertedRows.length === 0) {
      return { deduplicated: true, notificationsCount: 0, systemMessageId: null };
    }

    let systemMessageId: string | null = null;
    if (dto.chatId && dto.systemMessage && this.systemMessageHandler) {
      systemMessageId = await this.systemMessageHandler({
        chatId: dto.chatId,
        eventId: dto.eventId,
        kind: dto.systemMessage.kind ?? "info",
        text: dto.systemMessage.text,
      });
    }

    let notificationsCount = 0;
    const providerMode = this.config.get("TEST_PROVIDERS_MODE", { infer: true });

    if (dto.notification && dto.targetUserIds && dto.targetUserIds.length > 0) {
      const matrixKey = KIND_TO_MATRIX_KEY[dto.notification.kind];
      const uniqueTargets = new Set(dto.targetUserIds);

      for (const userId of uniqueTargets) {
        const settings = await this.getSettings(userId);
        const prefs = settings.matrix[matrixKey];
        const deliveries: ChannelDeliveryRecord[] = [];
        for (const channel of ["push", "tg", "sms", "email"] as const) {
          if (!prefs[channel]) continue;
          if (channel === "tg" && !settings.telegramConnected) continue;
          deliveries.push({ channel, status: "delivered", providerMode });
        }

        const saved = await this.notificationsRepository.save(
          this.notificationsRepository.create({
            userId,
            eventId: dto.eventId,
            kind: dto.notification.kind,
            category: dto.notification.category,
            title: dto.notification.title,
            body: dto.notification.body,
            actionLabel: dto.notification.actionLabel ?? null,
            actionTo: dto.notification.actionTo ?? null,
            actionPrimary: dto.notification.actionPrimary ?? false,
            isRead: false,
            readAt: null,
            deliveryChannels: deliveries,
          }),
        );
        notificationsCount += 1;

        const unreadCount = await this.getUnreadCount(userId);
        this.realtimeService.emitToUser(userId, {
          type: "notification:new",
          notification: NotificationResponseDto.fromEntity(saved),
          unreadCount,
        });
      }
    }

    return { deduplicated: false, notificationsCount, systemMessageId };
  }
}
