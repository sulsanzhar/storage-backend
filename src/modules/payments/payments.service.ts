import { randomInt } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../../config/env";
import { holdExpired } from "../bookings/booking-hold";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { Booking } from "../bookings/entities/booking.entity";
import { BookingStatus } from "../bookings/enums/booking-status.enum";
import { Listing } from "../listings/entities/listing.entity";
import { PayoutMethod } from "../payouts/entities/payout-method.entity";
import { Payout } from "../payouts/entities/payout.entity";
import { PayoutStatus } from "../payouts/enums/payout-status.enum";
import { Receipt } from "../rentals/entities/receipt.entity";
import { Rental } from "../rentals/entities/rental.entity";
import { RentalStatus } from "../rentals/enums/rental-status.enum";
import { User } from "../users/entities/user.entity";
import type { PaymentResponseDto, ProcessPaymentDto } from "./dto/payment.dto";
import { Payment } from "./entities/payment.entity";
import { PaymentAction, PaymentMethod, PaymentStatus } from "./enums/payment.enum";

const QR_TTL_MS = 5 * 60 * 1000;

function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function methodLabel(method: PaymentMethod, cardMask: string | null): string {
  if (cardMask) return cardMask;
  switch (method) {
    case PaymentMethod.KASPI_QR:
      return "Kaspi QR";
    case PaymentMethod.HALYK_QR:
      return "Halyk QR";
    case PaymentMethod.KASPI_RED:
      return "Kaspi Red";
    default:
      return "Card";
  }
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentsRepo: Repository<Payment>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async processPayment(userId: string, dto: ProcessPaymentDto): Promise<PaymentResponseDto> {
    if (
      !this.config.get("DEMO_PAYMENTS_ENABLED", { infer: true }) ||
      this.config.get("NODE_ENV", { infer: true }) === "production"
    ) {
      throw AppException.conflict(
        ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE,
        "Payment provider is not configured",
      );
    }
    const action = dto.action ?? PaymentAction.CONFIRM;

    return this.dataSource.transaction(async (manager) => {
      const snapshot = await manager.findOne(Booking, {
        where: { id: dto.bookingId, tenantId: userId },
      });
      if (!snapshot) {
        throw AppException.notFound(ErrorCode.BOOKING_NOT_FOUND, "Booking not found");
      }
      await manager
        .createQueryBuilder(Listing, "l")
        .setLock("pessimistic_write")
        .where("l.id = :id", { id: snapshot.listingId })
        .getOne();
      const booking = await manager
        .createQueryBuilder(Booking, "b")
        .setLock("pessimistic_write")
        .where("b.id = :id", { id: dto.bookingId })
        .getOne();

      if (!booking) {
        throw AppException.notFound(ErrorCode.BOOKING_NOT_FOUND, "Booking not found");
      }

      if (booking.tenantId !== userId) {
        throw AppException.forbidden(
          ErrorCode.BOOKING_NOT_TENANT,
          "Only the booking tenant can pay for this booking",
        );
      }

      // Serialize the globally unique key as well as the listing before inserting a payment.
      await manager.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        dto.idempotencyKey,
      ]);
      const keyedPayment = await manager.findOne(Payment, {
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (
        keyedPayment &&
        (keyedPayment.bookingId !== booking.id ||
          keyedPayment.userId !== userId ||
          keyedPayment.amount !== booking.totalAmount)
      ) {
        throw AppException.conflict(
          ErrorCode.PAYMENT_IDEMPOTENCY_CONFLICT,
          "Payment key belongs to a different request",
        );
      }
      const existingPaid = await manager.findOne(Payment, {
        where: { bookingId: booking.id, userId, status: PaymentStatus.PAID },
      });

      if (existingPaid) {
        const rental = await manager.findOne(Rental, { where: { bookingId: booking.id } });
        const receipt = rental
          ? await manager.findOne(Receipt, { where: { rentalId: rental.id } })
          : null;
        return this.toDto(existingPaid, rental?.id ?? null, receipt?.receiptNumber ?? null);
      }

      if (booking.status !== BookingStatus.AWAITING_PAYMENT || holdExpired(booking)) {
        throw AppException.conflict(
          ErrorCode.BOOKING_INVALID_STATE,
          "Booking is not awaiting payment",
        );
      }

      let payment = dto.paymentId
        ? await manager.findOne(Payment, {
            where: { id: dto.paymentId, bookingId: booking.id, userId },
          })
        : keyedPayment;
      if (dto.paymentId && (!payment || payment.idempotencyKey !== dto.idempotencyKey)) {
        throw AppException.conflict(
          ErrorCode.PAYMENT_IDEMPOTENCY_CONFLICT,
          "Payment does not match the request",
        );
      }
      if (payment && payment.method !== dto.method && action !== PaymentAction.SWITCH_METHOD) {
        throw AppException.conflict(
          ErrorCode.PAYMENT_IDEMPOTENCY_CONFLICT,
          "Use switch_method to change payment method",
        );
      }

      if (!payment) {
        const isQr = dto.method === PaymentMethod.KASPI_QR || dto.method === PaymentMethod.HALYK_QR;
        const initialStatus =
          dto.method === PaymentMethod.CARD_3DS
            ? PaymentStatus.REQUIRES_3DS
            : PaymentStatus.PENDING;

        payment = manager.create(Payment, {
          bookingId: booking.id,
          userId,
          method: dto.method,
          status: initialStatus,
          amount: booking.totalAmount,
          currency: "KZT",
          idempotencyKey: dto.idempotencyKey,
          testToken: dto.testToken ?? null,
          cardMask: dto.cardMask ?? null,
          qrExpiresAt: isQr ? new Date(Date.now() + QR_TTL_MS) : null,
          failureReason: null,
          paidAt: null,
        });
        payment = await manager.save(Payment, payment);
      }

      if (action === PaymentAction.CANCEL) {
        booking.status = BookingStatus.CANCELLED;
        await manager.save(Booking, booking);
        payment.status = PaymentStatus.CANCELLED;
        payment.failureReason = "Cancelled by user";
        const saved = await manager.save(Payment, payment);
        return this.toDto(saved, null, null);
      }

      if (action === PaymentAction.SWITCH_METHOD || action === PaymentAction.RETRY) {
        const isQr = dto.method === PaymentMethod.KASPI_QR || dto.method === PaymentMethod.HALYK_QR;
        payment.method = dto.method;
        payment.status =
          dto.method === PaymentMethod.CARD_3DS
            ? PaymentStatus.REQUIRES_3DS
            : PaymentStatus.PENDING;
        payment.testToken = dto.testToken ?? payment.testToken;
        payment.cardMask = dto.cardMask ?? (isQr ? null : payment.cardMask);
        payment.failureReason = null;
        payment.qrExpiresAt = isQr ? new Date(Date.now() + QR_TTL_MS) : null;
        const saved = await manager.save(Payment, payment);
        if (action === PaymentAction.SWITCH_METHOD) {
          return this.toDto(saved, null, null);
        }
      }

      if (action === PaymentAction.INIT) {
        return this.toDto(payment, null, null);
      }

      // Check QR expiration before confirming.
      if (
        (payment.method === PaymentMethod.KASPI_QR || payment.method === PaymentMethod.HALYK_QR) &&
        (dto.simulateExpired ||
          dto.outcome === "expired" ||
          (payment.qrExpiresAt && payment.qrExpiresAt.getTime() < Date.now()))
      ) {
        payment.status = PaymentStatus.EXPIRED;
        payment.failureReason = "QR code expired";
        const saved = await manager.save(Payment, payment);
        return this.toDto(saved, null, null);
      }

      // Evaluate test failure scenarios.
      if (dto.outcome === "insufficient" || dto.testToken === "tok_insufficient") {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = "Insufficient funds";
        const saved = await manager.save(Payment, payment);
        return this.toDto(saved, null, null);
      }

      if (dto.outcome === "declined" || dto.testToken === "tok_declined") {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = "Card declined by issuer";
        const saved = await manager.save(Payment, payment);
        return this.toDto(saved, null, null);
      }

      if (dto.outcome === "otp_failed") {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = "3DS OTP verification failed";
        const saved = await manager.save(Payment, payment);
        return this.toDto(saved, null, null);
      }

      // Payment succeeded -> atomically confirm booking, create Rental, Receipt, and held Payout.
      const now = new Date();
      payment.status = PaymentStatus.PAID;
      payment.failureReason = null;
      payment.paidAt = now;
      await manager.save(Payment, payment);

      booking.status = BookingStatus.CONFIRMED;
      await manager.save(Booking, booking);

      const listing = await manager.findOne(Listing, { where: { id: booking.listingId } });
      const tenant = await manager.findOne(User, { where: { id: booking.tenantId } });

      const today = todayIsoUtc();
      const startIso = String(booking.startDate).slice(0, 10);
      const endIso = String(booking.endDate).slice(0, 10);
      const rentalStatus =
        endIso <= today
          ? RentalStatus.COMPLETED
          : startIso > today
            ? RentalStatus.UPCOMING
            : RentalStatus.ACTIVE;

      const accessCode = String(randomInt(1000, 9999));
      const mask = methodLabel(payment.method, payment.cardMask);

      const rental = await manager.save(
        Rental,
        manager.create(Rental, {
          bookingId: booking.id,
          listingId: booking.listingId,
          tenantId: booking.tenantId,
          ownerId: booking.ownerId,
          startDate: startIso,
          endDate: endIso,
          months: booking.months,
          paidAmount: payment.amount,
          paymentMethodMask: mask,
          accessType: listing?.accessType ?? "SELF",
          accessCode,
          status: rentalStatus,
          savePaymentMethod: booking.savePaymentMethod,
          autoRenew: booking.autoRenew,
          contractAcceptedAt: booking.contractAcceptedAt,
        }),
      );

      const receiptNumber = payment.id.replaceAll("-", "");
      const tenantAddress = listing ? `${listing.city}, ${listing.address}` : null;

      const receipt = await manager.save(
        Receipt,
        manager.create(Receipt, {
          rentalId: rental.id,
          receiptNumber,
          amount: payment.amount,
          currency: payment.currency,
          paymentMethodMask: mask,
          issuedAt: now,
          tenantAddressSnapshot: tenantAddress,
          payloadJson: {
            receiptNumber,
            bookingId: booking.id,
            rentalId: rental.id,
            listingId: booking.listingId,
            listingTitle: listing?.title ?? "Storage",
            listingAddress: tenantAddress,
            tenantId: booking.tenantId,
            tenantEmail: tenant?.email ?? null,
            tenantName:
              booking.tenantFullName ?? (tenant ? `${tenant.firstName} ${tenant.lastName}` : null),
            startDate: startIso,
            endDate: endIso,
            amount: payment.amount,
            currency: payment.currency,
            method: mask,
            issuedAt: now.toISOString(),
            notificationEvent: "RENTAL_PAID_RECEIPT",
          },
        }),
      );

      const defaultPayoutMethod = await manager.findOne(PayoutMethod, {
        where: { userId: booking.ownerId, isDefault: true },
      });

      await manager.save(
        Payout,
        manager.create(Payout, {
          rentalId: rental.id,
          ownerId: booking.ownerId,
          payoutMethodId: defaultPayoutMethod?.id ?? null,
          grossAmount: payment.amount,
          platformFee: 0,
          netAmount: payment.amount,
          status: PayoutStatus.HELD,
          heldAt: now,
          releasedAt: null,
        }),
      );

      return this.toDto(payment, rental.id, receipt.receiptNumber);
    });
  }

  private toDto(
    p: Payment,
    rentalId: string | null,
    receiptNumber: string | null,
  ): PaymentResponseDto {
    return {
      id: p.id,
      bookingId: p.bookingId,
      method: p.method,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      cardMask: p.cardMask,
      failureReason: p.failureReason,
      qrExpiresAt: p.qrExpiresAt ? p.qrExpiresAt.toISOString() : null,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      rentalId,
      receiptNumber,
    };
  }
}
