import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { RealtimeService } from "../realtime/realtime.service";
import { DomainEvent } from "./entities/domain-event.entity";
import { Notification } from "./entities/notification.entity";
import { NotificationSetting } from "./entities/notification-setting.entity";
import { NotificationCategory, NotificationKind } from "./enums/notification.enum";
import { NotificationsService } from "./notifications.service";

describe("NotificationsService", () => {
  let service: NotificationsService;
  const notifRepo = {
    create: jest.fn((v: unknown) => ({ id: "notif-1", createdAt: new Date(), ...(v as object) })),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    countBy: jest.fn().mockResolvedValue(1),
  };
  const settingsRepo = { findOneBy: jest.fn().mockResolvedValue(null) };
  const executeMock = jest.fn();
  const eventsRepo = {
    createQueryBuilder: jest.fn(() => ({
      insert: () => ({
        into: () => ({
          values: () => ({
            orIgnore: () => ({
              returning: () => ({ execute: executeMock }),
            }),
          }),
        }),
      }),
    })),
  };
  const realtimeService = { emitToUser: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const mod = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getRepositoryToken(Notification), useValue: notifRepo },
        { provide: getRepositoryToken(NotificationSetting), useValue: settingsRepo },
        { provide: getRepositoryToken(DomainEvent), useValue: eventsRepo },
        { provide: RealtimeService, useValue: realtimeService },
        { provide: ConfigService, useValue: { get: () => "sandbox" } },
      ],
    }).compile();
    service = mod.get(NotificationsService);
  });

  it("deduplicates domain events strictly by eventId", async () => {
    executeMock.mockResolvedValueOnce({ raw: [{ event_id: "ev-1" }] });
    executeMock.mockResolvedValueOnce({ raw: [] });

    const payload = {
      eventId: "ev-1",
      eventType: "booking.approved",
      sourceModule: "adylzhan",
      targetUserIds: ["11111111-1111-4111-8111-111111111111"],
      notification: {
        kind: NotificationKind.REQUEST,
        category: NotificationCategory.RENTALS,
        title: "Booking approved",
        body: "Ready for payment",
      },
    };

    const first = await service.emitDomainEvent(payload);
    expect(first.deduplicated).toBe(false);
    expect(first.notificationsCount).toBe(1);
    expect(realtimeService.emitToUser).toHaveBeenCalledTimes(1);

    const second = await service.emitDomainEvent(payload);
    expect(second.deduplicated).toBe(true);
    expect(second.notificationsCount).toBe(0);
    expect(realtimeService.emitToUser).toHaveBeenCalledTimes(1);
  });
});
