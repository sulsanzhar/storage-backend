import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, In, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { AvailabilityPort } from "../catalog/ports/integration.ports";
import { Listing } from "../listings/entities/listing.entity";
import { ListingStatus } from "../listings/enums/listing-status.enum";
import { ListingsService } from "../listings/listings.service";
import { UsersService } from "../users/users.service";
import type {
  AvailabilityQueryDto,
  AvailabilityResponseDto,
  BookingDecisionDto,
  BookingResponseDto,
  CreateBookingDto,
  CreateQuoteDto,
  QuoteResponseDto,
} from "./dto/booking.dto";
import { Booking } from "./entities/booking.entity";
import { BookingDecision, BookingStatus } from "./enums/booking-status.enum";
import { holdCutoffs, holdExpired, LIVE_BOOKING_SQL } from "./booking-hold";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function toIsoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseIsoDate(iso: string): Date {
  const parts = iso.slice(0, 10).split("-").map(Number);
  const y = parts[0] ?? 1970;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return new Date(Date.UTC(y, m - 1, d));
}

export function addMonthsIso(iso: string, months: number): string {
  const d = parseIsoDate(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return toIsoDate(d);
}

export function tomorrowIsoDate(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return toIsoDate(d);
}

export function computeDiscountRate(months: number): number {
  if (months >= 6) return 0.1;
  if (months >= 3) return 0.05;
  return 0;
}

@Injectable()
export class BookingsService implements AvailabilityPort {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingsRepo: Repository<Booking>,
    private readonly listingsService: ListingsService,
    private readonly usersService: UsersService,
    private readonly dataSource: DataSource,
  ) {}

  async getNextFreeDate(listingId: string): Promise<string | null> {
    const listing = await this.listingsService.findPublishedById(listingId);
    if (!listing) return null;

    const busy = await this.findBlockingRanges(listingId);
    return this.computeNextFreeDate(busy);
  }

  async getAvailability(
    listingId: string,
    query: AvailabilityQueryDto,
  ): Promise<AvailabilityResponseDto> {
    const listing = await this.listingsService.findPublishedById(listingId);
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    const busyRanges = await this.findBlockingRanges(listingId);
    const availableFrom = this.computeNextFreeDate(busyRanges);

    let requestedRangeAvailable: boolean | null = null;
    if (query.startDate && query.months) {
      const startIso = query.startDate.slice(0, 10);
      const endIso = addMonthsIso(startIso, query.months);
      const termOk = query.months >= listing.minTermMonths;
      const dateOk =
        startIso >= tomorrowIsoDate() && !this.hasOverlap(busyRanges, startIso, endIso);
      requestedRangeAvailable = termOk && dateOk;
    }

    return {
      listingId: listing.id,
      minTermMonths: listing.minTermMonths,
      instantBooking: listing.instantBooking,
      availableFrom,
      requestedRangeAvailable,
      busyRanges,
    };
  }

  async calculateQuote(dto: CreateQuoteDto): Promise<QuoteResponseDto> {
    const listing = await this.listingsService.findPublishedById(dto.listingId);
    if (!listing) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
    }

    const startDate = dto.startDate.slice(0, 10);
    if (startDate < tomorrowIsoDate()) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BOOKING_DATES_UNAVAILABLE,
        "Start date must be tomorrow or later",
      );
    }

    if (dto.months < listing.minTermMonths) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BOOKING_TERM_TOO_SHORT,
        `Minimum rental term is ${listing.minTermMonths} month(s)`,
      );
    }

    const endDate = addMonthsIso(startDate, dto.months);
    const busyRanges = await this.findBlockingRanges(listing.id);
    if (this.hasOverlap(busyRanges, startDate, endDate)) {
      throw AppException.conflict(
        ErrorCode.BOOKING_DATES_UNAVAILABLE,
        "Selected dates overlap with an existing booking",
      );
    }

    const priceMonthly = listing.priceMonthly;
    const baseAmount = priceMonthly * dto.months;
    const discountRate = computeDiscountRate(dto.months);
    const discountAmount = Math.round(baseAmount * discountRate);
    const totalAmount = baseAmount - discountAmount;

    return {
      listingId: listing.id,
      startDate,
      endDate,
      months: dto.months,
      priceMonthly,
      baseAmount,
      discountRate,
      discountAmount,
      fee: 0,
      totalAmount,
      instantBooking: listing.instantBooking,
    };
  }

  async createBooking(tenantId: string, dto: CreateBookingDto): Promise<BookingResponseDto> {
    if (!dto.agreeToContract) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PAYMENT_CONTRACT_REQUIRED,
        "Contract agreement is required",
      );
    }

    const startDate = dto.startDate.slice(0, 10);
    if (startDate < tomorrowIsoDate()) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BOOKING_DATES_UNAVAILABLE,
        "Start date must be tomorrow or later",
      );
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      // Lock the listing row to serialize concurrent booking requests and prevent double-booking.
      const listing = await manager
        .createQueryBuilder(Listing, "l")
        .setLock("pessimistic_write")
        .where("l.id = :id", { id: dto.listingId })
        .getOne();

      if (!listing || listing.status !== ListingStatus.PUBLISHED) {
        throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Listing not found");
      }

      if (listing.ownerId === tenantId) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.BOOKING_OWN_LISTING,
          "You cannot book your own listing",
        );
      }

      if (dto.months < listing.minTermMonths) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.BOOKING_TERM_TOO_SHORT,
          `Minimum rental term is ${listing.minTermMonths} month(s)`,
        );
      }

      const endDate = addMonthsIso(startDate, dto.months);

      const overlapping = await manager
        .createQueryBuilder(Booking, "b")
        .where("b.listing_id = :listingId", { listingId: listing.id })
        .andWhere(LIVE_BOOKING_SQL, holdCutoffs())
        .andWhere("b.start_date < :endDate", { endDate })
        .andWhere("b.end_date > :startDate", { startDate })
        .getExists();

      if (overlapping) {
        throw AppException.conflict(
          ErrorCode.BOOKING_DATES_UNAVAILABLE,
          "Selected dates are no longer available",
        );
      }

      const baseAmount = listing.priceMonthly * dto.months;
      const discountRate = computeDiscountRate(dto.months);
      const discountAmount = Math.round(baseAmount * discountRate);
      const totalAmount = baseAmount - discountAmount;

      const status = listing.instantBooking
        ? BookingStatus.AWAITING_PAYMENT
        : BookingStatus.PENDING;

      const booking = manager.create(Booking, {
        listingId: listing.id,
        tenantId,
        ownerId: listing.ownerId,
        startDate,
        endDate,
        months: dto.months,
        priceMonthlySnapshot: listing.priceMonthly,
        discountRate,
        discountAmount,
        totalAmount,
        status,
        instantBooking: listing.instantBooking,
        contractAcceptedAt: new Date(),
        savePaymentMethod: false,
        autoRenew: false,
        tenantFullName: dto.tenantFullName?.trim() || null,
        tenantIin: dto.tenantIin?.trim() || null,
        tenantPhone: dto.tenantPhone?.trim() || null,
      });

      return manager.save(Booking, booking);
    });

    return this.toDto(saved);
  }

  async decideBooking(
    ownerId: string,
    bookingId: string,
    dto: BookingDecisionDto,
  ): Promise<BookingResponseDto> {
    const booking = await this.bookingsRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw AppException.notFound(ErrorCode.BOOKING_NOT_FOUND, "Booking not found");
    }

    if (booking.ownerId !== ownerId) {
      throw AppException.forbidden(
        ErrorCode.BOOKING_NOT_OWNER,
        "Only the listing owner can decide on this booking",
      );
    }

    if (booking.status !== BookingStatus.PENDING || holdExpired(booking)) {
      throw AppException.conflict(
        ErrorCode.BOOKING_INVALID_STATE,
        "Only pending bookings can be approved or rejected",
      );
    }

    booking.status =
      dto.decision === BookingDecision.APPROVE
        ? BookingStatus.AWAITING_PAYMENT
        : BookingStatus.REJECTED;
    booking.decisionAt = new Date();
    booking.decisionNote = dto.note?.trim() || null;

    const result = await this.bookingsRepo.update(
      { id: booking.id, status: BookingStatus.PENDING },
      {
        status: booking.status,
        decisionAt: booking.decisionAt,
        decisionNote: booking.decisionNote,
      },
    );
    if (result.affected !== 1) {
      throw AppException.conflict(ErrorCode.BOOKING_INVALID_STATE, "Booking was already decided");
    }
    return this.toDto(booking);
  }

  async getMyBookings(tenantId: string): Promise<BookingResponseDto[]> {
    const rows = await this.bookingsRepo.find({
      where: { tenantId },
      order: { createdAt: "DESC" },
    });
    return this.enrichWithListingTitles(rows);
  }

  async getOwnerRequests(ownerId: string): Promise<BookingResponseDto[]> {
    const rows = await this.bookingsRepo.find({
      where: { ownerId, status: In([BookingStatus.PENDING, BookingStatus.AWAITING_PAYMENT]) },
      order: { createdAt: "DESC" },
    });
    return this.enrichWithListingAndTenant(rows);
  }

  async findByIdOrThrow(id: string): Promise<Booking> {
    const booking = await this.bookingsRepo.findOne({ where: { id } });
    if (!booking) {
      throw AppException.notFound(ErrorCode.BOOKING_NOT_FOUND, "Booking not found");
    }
    return booking;
  }

  private async findBlockingRanges(
    listingId: string,
  ): Promise<Array<{ startDate: string; endDate: string }>> {
    const rows = await this.bookingsRepo
      .createQueryBuilder("b")
      .where("b.listing_id = :listingId", { listingId })
      .andWhere(LIVE_BOOKING_SQL, holdCutoffs())
      .orderBy("b.start_date", "ASC")
      .getMany();
    return rows.map((r) => ({
      startDate: String(r.startDate).slice(0, 10),
      endDate: String(r.endDate).slice(0, 10),
    }));
  }

  private hasOverlap(
    busyRanges: readonly { startDate: string; endDate: string }[],
    startDate: string,
    endDate: string,
  ): boolean {
    return busyRanges.some((r) => r.startDate < endDate && r.endDate > startDate);
  }

  private computeNextFreeDate(
    busyRanges: readonly { startDate: string; endDate: string }[],
  ): string {
    let candidate = tomorrowIsoDate();
    for (const r of busyRanges) {
      if (r.startDate <= candidate && r.endDate > candidate) {
        candidate = r.endDate;
      }
    }
    return candidate;
  }

  private async enrichWithListingTitles(rows: Booking[]): Promise<BookingResponseDto[]> {
    const listingIds = Array.from(new Set(rows.map((r) => r.listingId)));
    const listings = await this.listingsService.findPublishedByIds(listingIds);
    const titleMap = new Map(listings.map((l) => [l.id, l.title]));
    return rows.map((r) => this.toDto(r, titleMap.get(r.listingId)));
  }

  private async enrichWithListingAndTenant(rows: Booking[]): Promise<BookingResponseDto[]> {
    const listingIds = Array.from(new Set(rows.map((r) => r.listingId)));
    const listings = await this.listingsService.findPublishedByIds(listingIds);
    const titleMap = new Map(listings.map((l) => [l.id, l.title]));

    const tenantIds = Array.from(new Set(rows.map((r) => r.tenantId)));
    const tenants = await Promise.all(tenantIds.map((id) => this.usersService.getById(id)));
    const tenantMap = new Map(
      tenants
        .filter((u): u is NonNullable<typeof u> => u !== null)
        .map((u) => [u.id, `${u.firstName} ${u.lastName.charAt(0)}.`]),
    );

    return rows.map((r) => this.toDto(r, titleMap.get(r.listingId), tenantMap.get(r.tenantId)));
  }

  private toDto(b: Booking, listingTitle?: string, tenantName?: string): BookingResponseDto {
    return {
      id: b.id,
      listingId: b.listingId,
      listingTitle,
      tenantId: b.tenantId,
      tenantName: tenantName ?? b.tenantFullName ?? undefined,
      ownerId: b.ownerId,
      startDate: String(b.startDate).slice(0, 10),
      endDate: String(b.endDate).slice(0, 10),
      months: b.months,
      priceMonthly: b.priceMonthlySnapshot,
      discountRate: b.discountRate,
      discountAmount: b.discountAmount,
      totalAmount: b.totalAmount,
      status: b.status,
      instantBooking: b.instantBooking,
      requiresPayment: b.status === BookingStatus.AWAITING_PAYMENT,
      contractAcceptedAt: b.contractAcceptedAt ? b.contractAcceptedAt.toISOString() : null,
      savePaymentMethod: b.savePaymentMethod,
      autoRenew: b.autoRenew,
      decisionAt: b.decisionAt ? b.decisionAt.toISOString() : null,
      decisionNote: b.decisionNote,
      createdAt: b.createdAt.toISOString(),
    };
  }
}
