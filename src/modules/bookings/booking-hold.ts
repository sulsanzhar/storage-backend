import { BookingStatus } from "./enums/booking-status.enum";
import type { Booking } from "./entities/booking.entity";

export const PAYMENT_HOLD_MS = 15 * 60 * 1000;
export const OWNER_HOLD_MS = 24 * 60 * 60 * 1000;

export function holdExpired(booking: Booking, now = Date.now()): boolean {
  if (booking.status === BookingStatus.PENDING) {
    return booking.createdAt.getTime() + OWNER_HOLD_MS <= now;
  }
  if (booking.status === BookingStatus.AWAITING_PAYMENT) {
    return (booking.decisionAt ?? booking.createdAt).getTime() + PAYMENT_HOLD_MS <= now;
  }
  return false;
}

export const LIVE_BOOKING_SQL = `(b.status = 'CONFIRMED' OR
  (b.status = 'PENDING' AND b.created_at > :ownerCutoff) OR
  (b.status = 'AWAITING_PAYMENT' AND COALESCE(b.decision_at, b.created_at) > :paymentCutoff))`;

export function holdCutoffs(now = Date.now()): { ownerCutoff: Date; paymentCutoff: Date } {
  return {
    ownerCutoff: new Date(now - OWNER_HOLD_MS),
    paymentCutoff: new Date(now - PAYMENT_HOLD_MS),
  };
}
