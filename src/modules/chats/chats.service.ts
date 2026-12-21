import { HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Not, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { ListingsService } from "../listings/listings.service";
import { MediaScope, MediaVisibility } from "../media/entities/media-file.entity";
import { MediaService, type UploadedFileLike } from "../media/media.service";
import { NotificationCategory, NotificationKind } from "../notifications/enums/notification.enum";
import { NotificationsService } from "../notifications/notifications.service";
import { RealtimeService } from "../realtime/realtime.service";
import { UserRole } from "../users/enums/user-role.enum";
import { UsersService } from "../users/users.service";
import type {
  ArchiveChatDto,
  ChatMessageResponseDto,
  ChatResponseDto,
  ListChatsQueryDto,
  OpenChatDto,
  ReportChatDto,
  SaveDraftDto,
  SendMessageDto,
} from "./dto/chats.dto";
import { Chat, type ListingSnapshot } from "./entities/chat.entity";
import { ChatMessage } from "./entities/chat-message.entity";
import { ChatParticipant } from "./entities/chat-participant.entity";
import { ChatReport } from "./entities/chat-report.entity";
import {
  ChatKind,
  ChatReportStatus,
  MessageSenderType,
  ParticipantRole,
  SystemMessageKind,
} from "./enums/chat.enum";

const SYSTEM_KIND_MAP: Record<string, SystemMessageKind> = {
  info: SystemMessageKind.INFO,
  ok: SystemMessageKind.OK,
  pay: SystemMessageKind.PAY,
  date: SystemMessageKind.DATE,
};

@Injectable()
export class ChatsService implements OnModuleInit {
  constructor(
    @InjectRepository(Chat)
    private readonly chatsRepository: Repository<Chat>,
    @InjectRepository(ChatParticipant)
    private readonly participantsRepository: Repository<ChatParticipant>,
    @InjectRepository(ChatMessage)
    private readonly messagesRepository: Repository<ChatMessage>,
    @InjectRepository(ChatReport)
    private readonly reportsRepository: Repository<ChatReport>,
    private readonly usersService: UsersService,
    private readonly listingsService: ListingsService,
    private readonly mediaService: MediaService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeService: RealtimeService,
  ) {}

  onModuleInit(): void {
    this.notificationsService.registerSystemMessageHandler((params) =>
      this.appendSystemMessage(params),
    );
  }

  async listForUser(
    userId: string,
    query: ListChatsQueryDto,
  ): Promise<{ items: ChatResponseDto[]; unreadTotal: number }> {
    const memberships = await this.participantsRepository.find({
      where: { userId, deletedForUserAt: IsNull() },
      relations: { chat: true },
      order: { chat: { updatedAt: "DESC" } },
    });

    const built: ChatResponseDto[] = [];
    for (const membership of memberships) {
      built.push(await this.buildChatDto(membership.chatId, userId));
    }

    const search = (query.q ?? "").trim().toLowerCase();
    const tab = query.tab ?? "all";

    const filtered = built.filter((c) => {
      if (tab === "archive" && !c.archived) return false;
      if (tab !== "archive" && tab !== "all_including_archive" && c.archived) return false;
      if (tab === "unread" && c.unread === 0) return false;
      if (!search) return true;
      const haystack = [
        c.peerName,
        c.listingSnapshot?.title ?? "",
        ...c.messages.map((m) => m.text),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(search);
    });

    const unreadTotal = built
      .filter((c) => !c.archived)
      .reduce((acc, chat) => acc + chat.unread, 0);

    return { items: filtered, unreadTotal };
  }

  async openChat(userId: string, dto: OpenChatDto): Promise<ChatResponseDto> {
    const kind = dto.kind ?? ChatKind.LISTING;

    if (kind === ChatKind.SUPPORT) {
      return this.openSupportChat(userId);
    }

    if (!dto.listingId) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BAD_REQUEST,
        "listingId is required for listing chats",
      );
    }

    let peerUserId: string | null = null;
    let snapshot: ListingSnapshot | null = dto.listingSnapshot ?? null;

    const listing = await this.listingsService.findPublishedById(dto.listingId);
    if (listing) {
      if (dto.ownerUserId && dto.ownerUserId !== listing.ownerId) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          ErrorCode.FORBIDDEN,
          "Provided ownerUserId does not match listing owner",
        );
      }
      peerUserId = listing.ownerId;
      snapshot = snapshot ?? {
        title: listing.title,
        address: listing.address,
        price: `${listing.priceMonthly.toLocaleString("ru-RU").replace(/\u00A0/g, " ")} ₸ / мес`,
        img: listing.coverUrl ?? undefined,
      };
    }

    if (!peerUserId) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, "Listing owner not found");
    }

    if (peerUserId === userId) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BAD_REQUEST,
        "Cannot start a chat with yourself",
      );
    }

    await this.usersService.getById(peerUserId);

    // Check if a listing chat between these two participants already exists
    const existing = await this.chatsRepository
      .createQueryBuilder("c")
      .innerJoin(ChatParticipant, "p1", "p1.chat_id = c.id AND p1.user_id = :u1", { u1: userId })
      .innerJoin(ChatParticipant, "p2", "p2.chat_id = c.id AND p2.user_id = :u2", {
        u2: peerUserId,
      })
      .where("c.kind = :kind AND c.listing_id = :listingId", {
        kind: ChatKind.LISTING,
        listingId: dto.listingId,
      })
      .orderBy("c.updated_at", "DESC")
      .getOne();

    if (existing) {
      await this.participantsRepository.update(
        { chatId: existing.id, userId },
        { deletedForUserAt: null },
      );
      if (dto.bookingId || snapshot) {
        existing.bookingId = dto.bookingId ?? existing.bookingId;
        existing.listingSnapshot = snapshot ?? existing.listingSnapshot;
        await this.chatsRepository.save(existing);
      }
      return this.buildChatDto(existing.id, userId);
    }

    const chat = await this.chatsRepository.save(
      this.chatsRepository.create({
        kind: ChatKind.LISTING,
        listingId: dto.listingId,
        bookingId: dto.bookingId ?? null,
        listingSnapshot: snapshot,
      }),
    );

    const participants = [
      this.participantsRepository.create({
        chatId: chat.id,
        userId,
        participantRole: ParticipantRole.RENTER,
      }),
    ];
    if (peerUserId !== userId) {
      participants.push(
        this.participantsRepository.create({
          chatId: chat.id,
          userId: peerUserId,
          participantRole: ParticipantRole.OWNER,
        }),
      );
    }
    await this.participantsRepository.save(participants);

    await this.messagesRepository.save(
      this.messagesRepository.create({
        chatId: chat.id,
        senderUserId: null,
        senderType: MessageSenderType.SYSTEM,
        systemKind: SystemMessageKind.INFO,
        body: snapshot?.title
          ? `Вы начали диалог по объявлению «${snapshot.title}»`
          : "Диалог начат",
      }),
    );

    return this.buildChatDto(chat.id, userId);
  }

  async getChat(chatId: string, userId: string): Promise<ChatResponseDto> {
    await this.assertParticipant(chatId, userId);
    return this.buildChatDto(chatId, userId);
  }

  async sendMessage(
    chatId: string,
    userId: string,
    dto: SendMessageDto,
    file?: UploadedFileLike,
  ): Promise<ChatMessageResponseDto> {
    await this.assertParticipant(chatId, userId);
    const text = (dto.text ?? "").trim();

    let attachment: {
      mediaId: string;
      name: string;
      mimeType: string;
      size: number;
    } | null = null;

    if (file) {
      const saved = await this.mediaService.saveFile({
        ownerUserId: userId,
        scope: MediaScope.CHAT_ATTACHMENT,
        visibility: MediaVisibility.PRIVATE,
        chatId,
        file,
      });
      attachment = {
        mediaId: saved.mediaId,
        name: saved.name,
        mimeType: saved.mimeType,
        size: saved.size,
      };
    } else if (dto.attachmentMediaId) {
      const media = await this.mediaService.getOwnedMedia(dto.attachmentMediaId, userId);
      await this.mediaService.attachToChat(media.id, chatId);
      attachment = {
        mediaId: media.id,
        name: media.originalName,
        mimeType: media.mimeType,
        size: Number(media.sizeBytes),
      };
    }

    if (!text && !attachment) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.CHAT_EMPTY_MESSAGE,
        "Message text or file attachment is required",
      );
    }

    const msg = await this.messagesRepository.save(
      this.messagesRepository.create({
        chatId,
        senderUserId: userId,
        senderType: MessageSenderType.USER,
        systemKind: null,
        body: text,
        attachmentMediaId: attachment?.mediaId ?? null,
        attachmentName: attachment?.name ?? null,
        attachmentMime: attachment?.mimeType ?? null,
        attachmentSize: attachment ? String(attachment.size) : null,
      }),
    );

    // Restore chat visibility for all participants; clear sender draft only when text was sent
    await this.participantsRepository.update({ chatId }, { deletedForUserAt: null });
    await this.participantsRepository.update(
      { chatId, userId },
      {
        ...(text.length > 0 ? { draft: "" } : {}),
        lastReadAt: new Date(),
        lastReadMessageId: msg.id,
      },
    );
    await this.chatsRepository.update({ id: chatId }, { updatedAt: new Date() });

    const sender = await this.usersService.getById(userId);
    const peers = await this.participantsRepository.find({
      where: { chatId, userId: Not(userId) },
    });

    const senderFormatted = this.formatMessage(msg, userId, null);
    this.realtimeService.emitToUser(userId, {
      type: "chat:message",
      chatId,
      message: senderFormatted,
    });

    const peerIds = peers.map((p) => p.userId);
    for (const peerId of peerIds) {
      this.realtimeService.emitToUser(peerId, {
        type: "chat:message",
        chatId,
        message: this.formatMessage(msg, peerId, null),
      });
    }

    if (peerIds.length > 0) {
      const preview =
        text ||
        (attachment?.mimeType.startsWith("image/") ? "Фото" : `Файл: ${attachment?.name ?? ""}`);
      await this.notificationsService.emitDomainEvent({
        eventId: `chat-msg:${msg.id}`,
        eventType: "chat.message.created",
        sourceModule: "chats",
        targetUserIds: peerIds,
        notification: {
          kind: NotificationKind.MESSAGE,
          category: NotificationCategory.MESSAGES,
          title: `Новое сообщение от ${sender.firstName}`,
          body: preview.slice(0, 140),
          actionLabel: "Открыть чат",
          actionTo: `/messages?chat=${chatId}`,
          actionPrimary: false,
        },
        payload: { chatId, messageId: msg.id, senderUserId: userId },
      });
    }

    return senderFormatted;
  }

  async markRead(chatId: string, userId: string): Promise<{ readAt: string }> {
    await this.assertParticipant(chatId, userId);
    const latest = await this.messagesRepository.findOne({
      where: { chatId },
      order: { createdAt: "DESC" },
    });
    const now = new Date();

    await this.participantsRepository.update(
      { chatId, userId },
      { lastReadAt: now, lastReadMessageId: latest?.id ?? null },
    );

    const peers = await this.participantsRepository.find({
      where: { chatId, userId: Not(userId) },
    });
    this.realtimeService.emitToUsers(
      peers.map((p) => p.userId),
      {
        type: "chat:read",
        chatId,
        readerUserId: userId,
        readAt: now.toISOString(),
      },
    );

    return { readAt: now.toISOString() };
  }

  async notifyTyping(chatId: string, userId: string, isTyping: boolean): Promise<void> {
    await this.assertParticipant(chatId, userId);
    const peers = await this.participantsRepository.find({
      where: { chatId, userId: Not(userId) },
    });
    this.realtimeService.emitToUsers(
      peers.map((p) => p.userId),
      {
        type: "chat:typing",
        chatId,
        userId,
        isTyping,
      },
    );
  }

  async saveDraft(chatId: string, userId: string, dto: SaveDraftDto): Promise<{ draft: string }> {
    await this.assertParticipant(chatId, userId);
    await this.participantsRepository.update({ chatId, userId }, { draft: dto.draft });
    return { draft: dto.draft };
  }

  async setArchived(
    chatId: string,
    userId: string,
    dto: ArchiveChatDto,
  ): Promise<{ archived: boolean }> {
    await this.assertParticipant(chatId, userId);
    await this.participantsRepository.update({ chatId, userId }, { archived: dto.archived });
    return { archived: dto.archived };
  }

  async deleteForUser(chatId: string, userId: string): Promise<void> {
    await this.assertParticipant(chatId, userId);
    await this.participantsRepository.update(
      { chatId, userId },
      { deletedForUserAt: new Date(), draft: "" },
    );
  }

  async reportChat(
    chatId: string,
    userId: string,
    dto: ReportChatDto,
  ): Promise<{ id: string; status: ChatReportStatus }> {
    await this.assertParticipant(chatId, userId);
    const report = await this.reportsRepository.save(
      this.reportsRepository.create({
        chatId,
        reporterUserId: userId,
        reason: dto.reason,
        details: dto.details ?? null,
        status: ChatReportStatus.OPEN,
      }),
    );

    const moderators = await this.usersService.findByRole(UserRole.MODERATOR);
    const recipients =
      moderators.length > 0 ? moderators : await this.usersService.findByRole(UserRole.ADMIN);
    if (recipients.length > 0) {
      await this.notificationsService.emitDomainEvent({
        eventId: `chat-report:${report.id}`,
        eventType: "chat.reported",
        sourceModule: "chats",
        targetUserIds: recipients.map((m) => m.id),
        notification: {
          kind: NotificationKind.SYSTEM,
          category: NotificationCategory.MESSAGES,
          title: "Новая жалоба в чате",
          body: dto.reason,
          actionLabel: "Открыть",
          actionTo: "/messages",
        },
      });
    }

    return { id: report.id, status: report.status };
  }

  async appendSystemMessage(params: {
    chatId: string;
    eventId: string;
    kind: "info" | "ok" | "pay" | "date";
    text: string;
  }): Promise<string | null> {
    const existing = await this.messagesRepository.findOneBy({ eventId: params.eventId });
    if (existing) return existing.id;

    const chatExists = await this.chatsRepository.existsBy({ id: params.chatId });
    if (!chatExists) return null;

    const saved = await this.messagesRepository.save(
      this.messagesRepository.create({
        chatId: params.chatId,
        senderUserId: null,
        senderType: MessageSenderType.SYSTEM,
        systemKind: SYSTEM_KIND_MAP[params.kind] ?? SystemMessageKind.INFO,
        eventId: params.eventId,
        body: params.text,
      }),
    );
    await this.chatsRepository.update({ id: params.chatId }, { updatedAt: new Date() });

    const participants = await this.participantsRepository.find({
      where: { chatId: params.chatId },
    });
    this.realtimeService.emitToUsers(
      participants.map((p) => p.userId),
      {
        type: "chat:message",
        chatId: params.chatId,
        message: this.formatMessage(saved, "", null),
      },
    );

    return saved.id;
  }

  private async openSupportChat(userId: string): Promise<ChatResponseDto> {
    const existing = await this.chatsRepository
      .createQueryBuilder("c")
      .innerJoin(ChatParticipant, "p", "p.chat_id = c.id AND p.user_id = :userId", { userId })
      .where("c.kind = :kind", { kind: ChatKind.SUPPORT })
      .getOne();

    if (existing) {
      await this.participantsRepository.update(
        { chatId: existing.id, userId },
        { deletedForUserAt: null, archived: false },
      );
      return this.buildChatDto(existing.id, userId);
    }

    const moderators = await this.usersService.findByRole(UserRole.MODERATOR);
    const supportUser =
      moderators.find((u) => u.id !== userId) ??
      (await this.usersService.findByRole(UserRole.ADMIN)).find((u) => u.id !== userId) ??
      null;

    const chat = await this.chatsRepository.save(
      this.chatsRepository.create({ kind: ChatKind.SUPPORT }),
    );

    const rows = [
      this.participantsRepository.create({
        chatId: chat.id,
        userId,
        participantRole: ParticipantRole.RENTER,
      }),
    ];
    if (supportUser && supportUser.id !== userId) {
      rows.push(
        this.participantsRepository.create({
          chatId: chat.id,
          userId: supportUser.id,
          participantRole: ParticipantRole.SUPPORT,
        }),
      );
    }
    await this.participantsRepository.save(rows);

    await this.messagesRepository.save(
      this.messagesRepository.create({
        chatId: chat.id,
        senderUserId: supportUser?.id ?? null,
        senderType: supportUser ? MessageSenderType.USER : MessageSenderType.SYSTEM,
        systemKind: supportUser ? null : SystemMessageKind.INFO,
        body: "Добро пожаловать в службу поддержки Storage Spaces. Чем мы можем вам помочь?",
      }),
    );

    return this.buildChatDto(chat.id, userId);
  }

  private async assertParticipant(chatId: string, userId: string): Promise<ChatParticipant> {
    const exists = await this.chatsRepository.existsBy({ id: chatId });
    if (!exists) {
      throw AppException.notFound(ErrorCode.CHAT_NOT_FOUND, "Chat not found");
    }
    const part = await this.participantsRepository.findOne({
      where: { chatId, userId },
      relations: { chat: true },
    });
    if (!part) {
      throw AppException.forbidden(
        ErrorCode.CHAT_FORBIDDEN,
        "You are not a participant of this chat",
      );
    }
    return part;
  }

  private async buildChatDto(chatId: string, viewerId: string): Promise<ChatResponseDto> {
    const selfPart = await this.assertParticipant(chatId, viewerId);
    const peerPart = await this.participantsRepository.findOne({
      where: { chatId, userId: Not(viewerId) },
      relations: { user: true },
    });

    const messages = await this.messagesRepository.find({
      where: { chatId },
      order: { createdAt: "ASC" },
    });

    const unread = messages.filter(
      (m) =>
        m.senderType === MessageSenderType.USER &&
        m.senderUserId !== viewerId &&
        (!selfPart.lastReadAt || m.createdAt > selfPart.lastReadAt),
    ).length;

    const peer = peerPart?.user ?? null;
    const isSupport = selfPart.chat.kind === ChatKind.SUPPORT;

    return {
      id: chatId,
      kind: selfPart.chat.kind,
      peerUserId: peer?.id ?? null,
      peerName: isSupport
        ? "Поддержка"
        : peer
          ? peer.lastName
            ? `${peer.firstName} ${peer.lastName.charAt(0)}.`
            : peer.firstName
          : "Пользователь",
      peerAvatarUrl: peer?.avatarUrl ?? null,
      peerOnline: isSupport ? true : peer ? this.realtimeService.isUserOnline(peer.id) : false,
      peerLastSeenAt: peer?.lastSeenAt ?? null,
      listingId: selfPart.chat.listingId,
      bookingId: selfPart.chat.bookingId,
      listingSnapshot: selfPart.chat.listingSnapshot,
      archived: selfPart.archived,
      draft: selfPart.draft,
      unread,
      updatedAt: selfPart.chat.updatedAt,
      messages: messages.map((m) => this.formatMessage(m, viewerId, peerPart?.lastReadAt ?? null)),
    };
  }

  private formatMessage(
    msg: ChatMessage,
    viewerId: string,
    peerLastReadAt: Date | null,
  ): ChatMessageResponseDto {
    if (msg.senderType === MessageSenderType.SYSTEM) {
      return {
        id: msg.id,
        from: "system",
        senderUserId: null,
        systemKind: msg.systemKind,
        text: msg.body,
        attachment: null,
        createdAt: msg.createdAt,
      };
    }

    const mine = msg.senderUserId === viewerId;
    const isRead = Boolean(mine && peerLastReadAt && msg.createdAt <= peerLastReadAt);
    const isImage = Boolean(msg.attachmentMediaId && msg.attachmentMime?.startsWith("image/"));

    return {
      id: msg.id,
      from: mine ? "me" : "them",
      senderUserId: msg.senderUserId,
      systemKind: null,
      text: msg.body,
      attachment: msg.attachmentMediaId
        ? {
            mediaId: msg.attachmentMediaId,
            url: `/api/v1/media/${msg.attachmentMediaId}`,
            name: msg.attachmentName ?? "file",
            mimeType: msg.attachmentMime ?? "application/octet-stream",
            size: Number(msg.attachmentSize ?? 0),
            isImage,
          }
        : null,
      ...(mine ? { status: isRead ? "read" : "sent" } : {}),
      createdAt: msg.createdAt,
    };
  }
}
