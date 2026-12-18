import { Test } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { getRepositoryToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { PaymentsService } from "./payments.service";
import { Payment } from "./entities/payment.entity";
import { Booking } from "../bookings/entities/booking.entity";
import { PaymentMethod } from "./enums/payment.enum";

describe("Payment authorization", () => {
  const query = {
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };
  const manager = {
    createQueryBuilder: jest.fn(() => query),
    query: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn((fn: (m: typeof manager) => Promise<unknown>) => fn(manager)),
  };
  const config = { get: jest.fn() };
  let service: PaymentsService;
  beforeEach(async () => {
    jest.clearAllMocks();
    config.get.mockImplementation((key: string) =>
      key === "DEMO_PAYMENTS_ENABLED" ? true : "test",
    );
    const module = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: getRepositoryToken(Payment), useValue: {} },
        { provide: DataSource, useValue: dataSource },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    service = module.get(PaymentsService);
  });
  const dto = { bookingId: "booking-B", idempotencyKey: "shared", method: PaymentMethod.CARD_3DS };
  it("rejects payments without an explicitly enabled demo provider", async () => {
    config.get.mockReturnValue(false);
    await expect(service.processPayment("B", dto)).rejects.toMatchObject({
      response: { code: "PAYMENT_PROVIDER_UNAVAILABLE" },
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
  it("rejects demo payments in production even with the flag enabled", async () => {
    config.get.mockImplementation((key: string) => (key === "NODE_ENV" ? "production" : true));
    await expect(service.processPayment("B", dto)).rejects.toMatchObject({
      response: { code: "PAYMENT_PROVIDER_UNAVAILABLE" },
    });
  });
  it("never returns or changes another user's payment for a reused key", async () => {
    const booking = { id: "booking-B", tenantId: "B", listingId: "listing", totalAmount: 20000 };
    query.getOne.mockResolvedValue(booking);
    manager.findOne.mockImplementation((entity: unknown) =>
      Promise.resolve(
        entity === Booking
          ? booking
          : {
              id: "payment-A",
              bookingId: "booking-A",
              userId: "A",
              amount: 20000,
              status: "PAID",
            },
      ),
    );
    await expect(service.processPayment("B", dto)).rejects.toMatchObject({
      response: { code: "PAYMENT_IDEMPOTENCY_CONFLICT" },
    });
    expect(manager.save).not.toHaveBeenCalled();
  });
});
