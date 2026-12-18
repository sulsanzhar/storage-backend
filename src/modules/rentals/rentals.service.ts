import { forwardRef, Inject, Injectable, Optional } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { BookingsService } from "../bookings/bookings.service";
import type { BookingResponseDto } from "../bookings/dto/booking.dto";
import type { RentalForReview, RentalsReviewPort } from "../catalog/ports/integration.ports";
import { Listing } from "../listings/entities/listing.entity";
import { ListingsService } from "../listings/listings.service";
import { ReviewsService } from "../reviews/reviews.service";
import { UsersService } from "../users/users.service";
import type { ExtendRentalDto, ReceiptResponseDto, RentalResponseDto } from "./dto/rental.dto";
import { Receipt } from "./entities/receipt.entity";
import { Rental } from "./entities/rental.entity";
import { RentalStatus } from "./enums/rental-status.enum";

function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function plusDaysIsoUtc(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function resolveLiveStatus(r: Rental): RentalStatus {
  if (r.status === RentalStatus.CANCELLED) return RentalStatus.CANCELLED;
  if (r.status === RentalStatus.COMPLETED) return RentalStatus.COMPLETED;
  const today = todayIsoUtc();
  const start = String(r.startDate).slice(0, 10);
  const end = String(r.endDate).slice(0, 10);
  if (end <= today) return RentalStatus.COMPLETED;
  if (start > today) return RentalStatus.UPCOMING;
  return RentalStatus.ACTIVE;
}

@Injectable()
export class RentalsService implements RentalsReviewPort {
  constructor(
    @InjectRepository(Rental)
    private readonly rentalsRepo: Repository<Rental>,
    @InjectRepository(Receipt)
    private readonly receiptsRepo: Repository<Receipt>,
    private readonly listingsService: ListingsService,
    private readonly usersService: UsersService,
    private readonly bookingsService: BookingsService,
    @Optional()
    @Inject(forwardRef(() => ReviewsService))
    private readonly reviewsService?: ReviewsService,
  ) {}

  async getRentalForReview(rentalId: string): Promise<RentalForReview | null> {
    const rental = await this.rentalsRepo.findOne({ where: { id: rentalId } });
    if (!rental) return null;

    const liveStatus = resolveLiveStatus(rental);
    return {
      id: rental.id,
      listingId: rental.listingId,
      tenantId: rental.tenantId,
      endDate: String(rental.endDate).slice(0, 10),
      completed: liveStatus === RentalStatus.COMPLETED,
    };
  }

  async getMyRentals(tenantId: string): Promise<RentalResponseDto[]> {
    const rows = await this.rentalsRepo.find({
      where: { tenantId },
      order: { startDate: "DESC", createdAt: "DESC" },
    });

    if (rows.length === 0) return [];

    const rentalIds = rows.map((r) => r.id);
    const receipts = await this.receiptsRepo.find({ where: { rentalId: In(rentalIds) } });
    const receiptMap = new Map(receipts.map((rc) => [rc.rentalId, rc.receiptNumber]));

    const reviewMap = this.reviewsService
      ? await this.reviewsService.findByRentalIds(rentalIds)
      : new Map<string, { id: string; rating: number }>();

    const listingIds = Array.from(new Set(rows.map((r) => r.listingId)));
    const listings = await this.listingsService.findPublishedByIds(listingIds);
    const listingMap = new Map(listings.map((l) => [l.id, l]));

    const ownerIds = Array.from(new Set(rows.map((r) => r.ownerId)));
    const owners = await Promise.all(ownerIds.map((id) => this.usersService.getById(id)));
    const ownerMap = new Map(
      owners.filter((u): u is NonNullable<typeof u> => u !== null).map((u) => [u.id, u]),
    );

    return rows.map((r) => {
      const listing = listingMap.get(r.listingId);
      const owner = ownerMap.get(r.ownerId);
      const review = reviewMap.get(r.id) ?? null;
      return this.toDto(r, listing ?? null, owner ?? null, receiptMap.get(r.id) ?? null, review);
    });
  }

  async getRentalById(userId: string, rentalId: string): Promise<RentalResponseDto> {
    const rental = await this.rentalsRepo.findOne({ where: { id: rentalId } });
    if (!rental) {
      throw AppException.notFound(ErrorCode.RENTAL_NOT_FOUND, "Rental not found");
    }
    if (rental.tenantId !== userId && rental.ownerId !== userId) {
      throw AppException.forbidden(
        ErrorCode.RENTAL_ACCESS_DENIED,
        "You do not have access to this rental",
      );
    }

    const receipt = await this.receiptsRepo.findOne({ where: { rentalId: rental.id } });
    const listing = await this.listingsService.findPublishedById(rental.listingId);
    const owner = await this.usersService.getById(rental.ownerId);
    const reviewMap = this.reviewsService
      ? await this.reviewsService.findByRentalIds([rental.id])
      : new Map<string, { id: string; rating: number }>();

    return this.toDto(
      rental,
      listing,
      owner,
      receipt?.receiptNumber ?? null,
      reviewMap.get(rental.id) ?? null,
    );
  }

  async getReceipt(userId: string, rentalId: string): Promise<ReceiptResponseDto> {
    const rental = await this.rentalsRepo.findOne({ where: { id: rentalId } });
    if (!rental) {
      throw AppException.notFound(ErrorCode.RENTAL_NOT_FOUND, "Rental not found");
    }
    if (rental.tenantId !== userId && rental.ownerId !== userId) {
      throw AppException.forbidden(
        ErrorCode.RENTAL_ACCESS_DENIED,
        "You do not have access to this receipt",
      );
    }

    const receipt = await this.receiptsRepo.findOne({ where: { rentalId: rental.id } });
    if (!receipt) {
      throw AppException.notFound(ErrorCode.RENTAL_NOT_FOUND, "Receipt not found");
    }

    const listing = await this.listingsService.findPublishedById(rental.listingId);
    const owner = await this.usersService.getById(rental.ownerId);
    const ownerName = owner ? `${owner.firstName} ${owner.lastName}` : "Owner";

    const textContent = [
      "STORAGE SPACES — ELECTRONIC RECEIPT",
      `Receipt #${receipt.receiptNumber}`,
      "",
      `Rental ID: ${rental.id}`,
      `Listing: ${listing?.title ?? "Storage Space"}`,
      `Address: ${receipt.tenantAddressSnapshot ?? listing?.address ?? "-"}`,
      `Owner: ${ownerName}`,
      `Period: ${String(rental.startDate).slice(0, 10)} – ${String(rental.endDate).slice(0, 10)}`,
      `Paid: ${receipt.amount} ${receipt.currency}`,
      `Payment Method: ${receipt.paymentMethodMask}`,
      `Issued At: ${receipt.issuedAt.toISOString()}`,
    ].join("\n");

    return {
      rentalId: rental.id,
      receiptNumber: receipt.receiptNumber,
      amount: receipt.amount,
      currency: receipt.currency,
      paymentMethodMask: receipt.paymentMethodMask,
      issuedAt: receipt.issuedAt.toISOString(),
      tenantAddressSnapshot: receipt.tenantAddressSnapshot,
      textContent,
      payload: receipt.payloadJson,
    };
  }

  async toggleAutoRenew(
    tenantId: string,
    rentalId: string,
    autoRenew: boolean,
  ): Promise<RentalResponseDto> {
    const rental = await this.rentalsRepo.findOne({ where: { id: rentalId } });
    if (!rental) {
      throw AppException.notFound(ErrorCode.RENTAL_NOT_FOUND, "Rental not found");
    }
    if (rental.tenantId !== tenantId) {
      throw AppException.forbidden(
        ErrorCode.RENTAL_ACCESS_DENIED,
        "Only the tenant can change auto-renew settings",
      );
    }
    if (autoRenew) {
      throw AppException.conflict(
        ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE,
        "Automatic charging is not configured",
      );
    }
    rental.autoRenew = false;
    await this.rentalsRepo.save(rental);
    return this.getRentalById(tenantId, rental.id);
  }

  async extendRental(
    tenantId: string,
    rentalId: string,
    dto: ExtendRentalDto,
  ): Promise<BookingResponseDto> {
    const rental = await this.rentalsRepo.findOne({ where: { id: rentalId, tenantId } });
    if (!rental) {
      throw AppException.notFound(ErrorCode.RENTAL_NOT_FOUND, "Rental not found");
    }
    if (
      resolveLiveStatus(rental) === RentalStatus.CANCELLED ||
      resolveLiveStatus(rental) === RentalStatus.COMPLETED
    ) {
      throw AppException.conflict(
        ErrorCode.RENTAL_NOT_EXTENDABLE,
        "Only current or upcoming rentals can be extended",
      );
    }
    // Renewal is a separate booking: the existing paid period never changes before payment.
    return this.bookingsService.createBooking(tenantId, {
      listingId: rental.listingId,
      startDate: String(rental.endDate).slice(0, 10),
      months: dto.months ?? 1,
      agreeToContract: true,
      autoRenew: false,
      savePaymentMethod: false,
    });
  }

  /**
   * Lifecycle sweep: marks ended rentals COMPLETED, emits 3-day-before-end reminder & review
   * invitation timestamps. Automatic charges require a payment provider.
   */
  async runLifecycleSweep(): Promise<{
    completedCount: number;
    remindedCount: number;
    reviewInvitedCount: number;
    autoRenewedCount: number;
  }> {
    const today = todayIsoUtc();
    const threeDaysAhead = plusDaysIsoUtc(3);
    const now = new Date();

    const activeOrUpcoming = await this.rentalsRepo.find({
      where: { status: In([RentalStatus.UPCOMING, RentalStatus.ACTIVE]) },
    });

    let completedCount = 0;
    let remindedCount = 0;
    let reviewInvitedCount = 0;
    const autoRenewedCount = 0;

    for (const r of activeOrUpcoming) {
      const end = String(r.endDate).slice(0, 10);
      const start = String(r.startDate).slice(0, 10);

      if (end <= today) {
        r.status = RentalStatus.COMPLETED;
        r.completedAt = r.completedAt ?? now;
        r.reviewInvitedAt = r.reviewInvitedAt ?? now;
        await this.rentalsRepo.save(r);
        completedCount += 1;
        reviewInvitedCount += 1;
        continue;
      }

      if (r.status === RentalStatus.UPCOMING && start <= today) {
        r.status = RentalStatus.ACTIVE;
      }

      if (!r.reminder3dSentAt && end <= threeDaysAhead) {
        r.reminder3dSentAt = now;
        remindedCount += 1;
      }

      await this.rentalsRepo.save(r);
    }

    return { completedCount, remindedCount, reviewInvitedCount, autoRenewedCount };
  }

  private toDto(
    r: Rental,
    listing: Listing | null,
    owner: { id: string; firstName: string; lastName: string; phone: string | null } | null,
    receiptNumber: string | null,
    review: { id: string; rating: number } | null,
  ): RentalResponseDto {
    const liveStatus = resolveLiveStatus(r);
    const completed = liveStatus === RentalStatus.COMPLETED;

    return {
      id: r.id,
      bookingId: r.bookingId,
      listingId: r.listingId,
      listingTitle: listing?.title ?? "Storage space",
      listingAddress: listing ? `${listing.city}, ${listing.address}` : "",
      listingCoverUrl: listing?.coverUrl ?? null,
      tenantId: r.tenantId,
      ownerId: r.ownerId,
      startDate: String(r.startDate).slice(0, 10),
      endDate: String(r.endDate).slice(0, 10),
      months: r.months,
      paidAmount: r.paidAmount,
      paymentMethodMask: r.paymentMethodMask,
      accessType: r.accessType,
      accessCode: r.accessCode,
      ownerContact: owner
        ? {
            id: owner.id,
            name: `${owner.firstName} ${owner.lastName}`,
            phone: owner.phone,
          }
        : null,
      status: liveStatus,
      completed,
      autoRenew: r.autoRenew,
      savePaymentMethod: r.savePaymentMethod,
      receiptNumber,
      review,
      canReview: completed && review === null,
      reminder3dSentAt: r.reminder3dSentAt ? r.reminder3dSentAt.toISOString() : null,
      reviewInvitedAt: r.reviewInvitedAt ? r.reviewInvitedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  }
}
