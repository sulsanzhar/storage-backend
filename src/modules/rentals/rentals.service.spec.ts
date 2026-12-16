import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { RentalsService } from "./rentals.service";
import { Rental } from "./entities/rental.entity";
import { Receipt } from "./entities/receipt.entity";
import { BookingsService } from "../bookings/bookings.service";
import { ListingsService } from "../listings/listings.service";
import { UsersService } from "../users/users.service";

describe("Rental renewal", () => {
  const rentals = { findOne: jest.fn(), save: jest.fn() };
  const bookings = { createBooking: jest.fn() };
  let service: RentalsService;
  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        RentalsService,
        { provide: getRepositoryToken(Rental), useValue: rentals },
        { provide: getRepositoryToken(Receipt), useValue: {} },
        { provide: BookingsService, useValue: bookings },
        { provide: ListingsService, useValue: {} },
        { provide: UsersService, useValue: {} },
      ],
    }).compile();
    service = module.get(RentalsService);
  });
  it("reserves renewal through bookings without changing the paid period", async () => {
    const row = {
      id: "r",
      tenantId: "u",
      listingId: "l",
      startDate: "2098-01-01",
      endDate: "2099-01-01",
      status: "UPCOMING",
      paidAmount: 10000,
    };
    rentals.findOne.mockResolvedValue(row);
    bookings.createBooking.mockResolvedValue({ id: "renewal", status: "AWAITING_PAYMENT" });
    await expect(service.extendRental("u", "r", { months: 1 })).resolves.toMatchObject({
      id: "renewal",
    });
    expect(bookings.createBooking).toHaveBeenCalledWith(
      "u",
      expect.objectContaining({ listingId: "l", startDate: "2099-01-01", months: 1 }),
    );
    expect(row.paidAmount).toBe(10000);
    expect(row.endDate).toBe("2099-01-01");
    expect(rentals.save).not.toHaveBeenCalled();
  });
  it("cannot renew another tenant's rental", async () => {
    rentals.findOne.mockResolvedValue(null);
    await expect(service.extendRental("other", "r", { months: 1 })).rejects.toMatchObject({
      response: { code: "RENTAL_NOT_FOUND" },
    });
    expect(rentals.findOne).toHaveBeenCalledWith({ where: { id: "r", tenantId: "other" } });
    expect(bookings.createBooking).not.toHaveBeenCalled();
  });
});
