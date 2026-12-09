/**
 * Integration port for «Мои объявления» (Adylzhan's bookings/rentals module).
 * Default: no requests, no tenant, deletion always allowed. Adylzhan binds his implementation
 * to OWNER_RENTALS_PORT in OwnerListingsModule (same pattern as Sanzhar's AVAILABILITY_PORT).
 */
export const OWNER_RENTALS_PORT = Symbol("OWNER_RENTALS_PORT");

export interface OwnerListingRequest {
  id: string;
  name: string;
  text: string;
  note: string;
}

export interface OwnerListingRentals {
  requests: OwnerListingRequest[];
  tenant: { userId: string; name: string; until: string | null } | null;
}

export interface OwnerRentalsPort {
  getOwnerListingRentals(listingIds: readonly string[]): Promise<Map<string, OwnerListingRentals>>;
  /** A listing with a current or upcoming rental cannot be deleted. */
  hasActiveRental(listingId: string): Promise<boolean>;
}

export class DefaultOwnerRentalsPort implements OwnerRentalsPort {
  getOwnerListingRentals(): Promise<Map<string, OwnerListingRentals>> {
    return Promise.resolve(new Map<string, OwnerListingRentals>());
  }

  hasActiveRental(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
