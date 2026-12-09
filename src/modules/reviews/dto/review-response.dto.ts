export class ReviewAuthorDto {
  id!: string;
  firstName!: string;
  lastNameInitial!: string;
  avatarUrl!: string | null;
}

export class ReviewResponseDto {
  id!: string;
  rentalId!: string;
  listingId!: string;
  rating!: number;
  tags!: string[];
  text!: string | null;
  photoMediaIds!: string[];
  createdAt!: Date;
  author!: ReviewAuthorDto;
}
