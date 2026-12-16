import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ErrorCode } from "../../common/errors/error-code";
import { ListingsService } from "../listings/listings.service";
import { MediaService } from "../media/media.service";
import { NotificationsService } from "../notifications/notifications.service";
import { RealtimeService } from "../realtime/realtime.service";
import { UsersService } from "../users/users.service";
import { UserRole } from "../users/enums/user-role.enum";
import { ChatsService } from "./chats.service";
import { Chat } from "./entities/chat.entity";
import { ChatMessage } from "./entities/chat-message.entity";
import { ChatParticipant } from "./entities/chat-participant.entity";
import { ChatReport } from "./entities/chat-report.entity";
import { ChatKind, ParticipantRole } from "./enums/chat.enum";

describe("ChatsService", () => {
  let service: ChatsService;
  const chatsRepo = {
    existsBy: jest.fn(),
    update: jest.fn(),
    create: jest.fn((v: unknown) => v),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const participantsRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    create: jest.fn((v: unknown) => v),
    save: jest.fn(),
  };
  const messagesRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    create: jest.fn((v: unknown) => v),
    save: jest.fn(),
  };
  const reportsRepo = { create: jest.fn((v: unknown) => v), save: jest.fn() };
  const usersService = { getById: jest.fn(), findByRole: jest.fn() };
  const listingsService = { findPublishedById: jest.fn() };
  const mediaService = { saveFile: jest.fn(), getOwnedMedia: jest.fn(), attachToChat: jest.fn() };
  const notificationsService = {
    registerSystemMessageHandler: jest.fn(),
    emitDomainEvent: jest.fn(),
  };
  const realtimeService = {
    isUserOnline: jest.fn(() => false),
    emitToUser: jest.fn(),
    emitToUsers: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const mod = await Test.createTestingModule({
      providers: [
        ChatsService,
        { provide: getRepositoryToken(Chat), useValue: chatsRepo },
        { provide: getRepositoryToken(ChatParticipant), useValue: participantsRepo },
        { provide: getRepositoryToken(ChatMessage), useValue: messagesRepo },
        { provide: getRepositoryToken(ChatReport), useValue: reportsRepo },
        { provide: UsersService, useValue: usersService },
        { provide: ListingsService, useValue: listingsService },
        { provide: MediaService, useValue: mediaService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: RealtimeService, useValue: realtimeService },
      ],
    }).compile();

    service = mod.get(ChatsService);
  });

  it("rejects starting a listing chat with yourself", async () => {
    listingsService.findPublishedById.mockResolvedValue({
      id: "listing-1",
      ownerId: "user-1",
      title: "Garage",
      address: "Abay 1",
      priceMonthly: 45000,
      coverUrl: null,
    });

    await expect(
      service.openChat("user-1", { kind: ChatKind.LISTING, listingId: "listing-1" }),
    ).rejects.toMatchObject({ response: { code: ErrorCode.BAD_REQUEST } });
  });

  it("omits trailing dot in peerName when peer lastName is empty", async () => {
    chatsRepo.existsBy.mockResolvedValue(true);
    const selfPart = {
      chatId: "chat-1",
      userId: "user-1",
      archived: false,
      draft: "",
      lastReadAt: null,
      chat: {
        id: "chat-1",
        kind: ChatKind.LISTING,
        listingId: "listing-1",
        bookingId: null,
        listingSnapshot: null,
        updatedAt: new Date(),
      },
    };
    participantsRepo.findOne
      .mockResolvedValueOnce(selfPart)
      .mockResolvedValueOnce(selfPart)
      .mockResolvedValueOnce({
        chatId: "chat-1",
        userId: "user-2",
        lastReadAt: null,
        user: {
          id: "user-2",
          firstName: "Amina",
          lastName: "",
          avatarUrl: null,
          lastSeenAt: null,
        },
      });
    messagesRepo.find.mockResolvedValue([]);

    const chat = await service.getChat("chat-1", "user-1");
    expect(chat.peerName).toBe("Amina");
  });

  it("preserves existing draft on file-only message and clears draft on text message", async () => {
    chatsRepo.existsBy.mockResolvedValue(true);
    participantsRepo.findOne.mockResolvedValue({
      chatId: "chat-1",
      userId: "user-1",
      participantRole: ParticipantRole.RENTER,
    });
    participantsRepo.find.mockResolvedValue([]);
    usersService.getById.mockResolvedValue({ id: "user-1", firstName: "Daniyar" });
    mediaService.saveFile.mockResolvedValue({
      mediaId: "m-1",
      name: "photo.jpg",
      mimeType: "image/jpeg",
      size: 123,
    });
    messagesRepo.save.mockResolvedValue({
      id: "msg-1",
      chatId: "chat-1",
      senderUserId: "user-1",
      senderType: "USER",
      systemKind: null,
      body: "",
      attachmentMediaId: "m-1",
      attachmentName: "photo.jpg",
      attachmentMime: "image/jpeg",
      attachmentSize: "123",
      createdAt: new Date(),
    });

    await service.sendMessage(
      "chat-1",
      "user-1",
      { text: "" },
      { originalname: "photo.jpg", mimetype: "image/jpeg", size: 123, buffer: Buffer.from("x") },
    );
    expect(participantsRepo.update).toHaveBeenNthCalledWith(
      2,
      { chatId: "chat-1", userId: "user-1" },
      expect.not.objectContaining({ draft: "" }),
    );

    await service.sendMessage("chat-1", "user-1", { text: "Hello" });
    expect(participantsRepo.update).toHaveBeenNthCalledWith(
      4,
      { chatId: "chat-1", userId: "user-1" },
      expect.objectContaining({ draft: "" }),
    );
  });

  it("assigns MODERATOR for support chats and falls back to ADMIN when none exists", async () => {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    chatsRepo.createQueryBuilder.mockReturnValue(qb);
    chatsRepo.save.mockResolvedValue({ id: "chat-sup-1" });
    chatsRepo.existsBy.mockResolvedValue(true);
    messagesRepo.save.mockResolvedValue({});
    messagesRepo.find.mockResolvedValue([]);

    const supportChatMeta = {
      id: "chat-sup-1",
      kind: ChatKind.SUPPORT,
      listingId: null,
      bookingId: null,
      listingSnapshot: null,
      updatedAt: new Date(),
    };
    const makeSelfPart = (userId: string) => ({
      chatId: "chat-sup-1",
      userId,
      archived: false,
      draft: "",
      lastReadAt: null,
      chat: supportChatMeta,
    });

    // 1) Picks MODERATOR when available (skipping caller if needed)
    usersService.findByRole.mockResolvedValueOnce([
      { id: "mod-1", firstName: "Dana", lastName: "O" },
    ]);
    participantsRepo.findOne.mockResolvedValueOnce(makeSelfPart("user-1")).mockResolvedValueOnce({
      chatId: "chat-sup-1",
      userId: "mod-1",
      lastReadAt: null,
      user: { id: "mod-1", firstName: "Dana", lastName: "O", avatarUrl: null, lastSeenAt: null },
    });

    const withMod = await service.openChat("user-1", { kind: ChatKind.SUPPORT });
    expect(usersService.findByRole).toHaveBeenCalledWith(UserRole.MODERATOR);
    expect(withMod.peerUserId).toBe("mod-1");
    expect(participantsRepo.create).toHaveBeenCalledWith({
      chatId: "chat-sup-1",
      userId: "mod-1",
      participantRole: ParticipantRole.SUPPORT,
    });

    // 2) Falls back to ADMIN when no other MODERATOR exists
    jest.clearAllMocks();
    chatsRepo.createQueryBuilder.mockReturnValue(qb);
    chatsRepo.save.mockResolvedValue({ id: "chat-sup-1" });
    chatsRepo.existsBy.mockResolvedValue(true);
    messagesRepo.save.mockResolvedValue({});
    messagesRepo.find.mockResolvedValue([]);
    usersService.findByRole
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "admin-1", firstName: "Admin", lastName: "Storage" }]);
    participantsRepo.findOne.mockResolvedValueOnce(makeSelfPart("user-1")).mockResolvedValueOnce({
      chatId: "chat-sup-1",
      userId: "admin-1",
      lastReadAt: null,
      user: {
        id: "admin-1",
        firstName: "Admin",
        lastName: "Storage",
        avatarUrl: null,
        lastSeenAt: null,
      },
    });

    const withAdmin = await service.openChat("user-1", { kind: ChatKind.SUPPORT });
    expect(usersService.findByRole).toHaveBeenNthCalledWith(1, UserRole.MODERATOR);
    expect(usersService.findByRole).toHaveBeenNthCalledWith(2, UserRole.ADMIN);
    expect(withAdmin.peerUserId).toBe("admin-1");
  });
});
