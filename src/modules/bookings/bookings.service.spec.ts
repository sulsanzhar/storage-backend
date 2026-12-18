import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { addMonthsIso } from "./bookings.service";
import { holdExpired } from "./booking-hold";
import { AvailabilityQueryDto } from "./dto/booking.dto";
import type { Booking } from "./entities/booking.entity";
import { BookingStatus } from "./enums/booking-status.enum";

describe("Booking dates and holds", () => {
  it.each([
    ["2027-01-31", 1, "2027-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2027-12-31", 2, "2028-02-29"],
    ["2027-03-15", 1, "2027-04-15"],
  ])("clamps %s plus %i months to %s", (start, months, expected) => {
    expect(addMonthsIso(start, months)).toBe(expected);
  });
  it("accepts numeric query strings and rejects fractional and zero terms", async () => {
    for (const [months, valid] of [
      ["3", true],
      ["0", false],
      ["1.5", false],
      ["no", false],
    ] as const) {
      const dto = plainToInstance(AvailabilityQueryDto, { months, startDate: "2027-01-01" });
      expect((await validate(dto)).length === 0).toBe(valid);
    }
  });
  it("expires unpaid holds but never paid bookings", () => {
    const row = {
      status: BookingStatus.AWAITING_PAYMENT,
      createdAt: new Date(0),
      decisionAt: null,
    } as Booking;
    expect(holdExpired(row, 15 * 60 * 1000)).toBe(true);
    row.status = BookingStatus.CONFIRMED;
    expect(holdExpired(row, 999999999)).toBe(false);
    row.status = BookingStatus.AWAITING_PAYMENT;
    row.decisionAt = new Date(15 * 60 * 1000);
    expect(holdExpired(row, 16 * 60 * 1000)).toBe(false);
  });
});
