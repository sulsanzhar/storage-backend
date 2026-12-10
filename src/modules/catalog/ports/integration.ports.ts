export const MEDIA_PORT = Symbol("MEDIA_PORT");
export const AVAILABILITY_PORT = Symbol("AVAILABILITY_PORT");
export const RENTALS_REVIEW_PORT = Symbol("RENTALS_REVIEW_PORT");

export type MediaPurpose = "review" | "assistant";

export interface MediaBuffer {
  id: string;
  mimeType: string;
  data: Buffer;
}

export interface MediaPort {
  validateOwnedMedia(
    userId: string,
    mediaIds: readonly string[],
    purpose: MediaPurpose,
  ): Promise<string[]>;
  readMediaBuffers(mediaIds: readonly string[]): Promise<MediaBuffer[]>;
}

export interface AvailabilityPort {
  getNextFreeDate(listingId: string): Promise<string | null>;
}

export interface RentalForReview {
  id: string;
  listingId: string;
  tenantId: string;
  endDate: string;
  completed: boolean;
}

export interface RentalsReviewPort {
  getRentalForReview(rentalId: string): Promise<RentalForReview | null>;
}

export class DefaultMediaPort implements MediaPort {
  validateOwnedMedia(_userId: string, mediaIds: readonly string[]): Promise<string[]> {
    return Promise.resolve([...mediaIds]);
  }

  readMediaBuffers(): Promise<MediaBuffer[]> {
    return Promise.resolve([]);
  }
}

export class DefaultAvailabilityPort implements AvailabilityPort {
  getNextFreeDate(): Promise<string | null> {
    return Promise.resolve(null);
  }
}

export class DefaultRentalsReviewPort implements RentalsReviewPort {
  getRentalForReview(): Promise<RentalForReview | null> {
    return Promise.resolve(null);
  }
}
