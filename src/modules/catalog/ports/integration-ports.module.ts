import { Module } from "@nestjs/common";
import {
  AVAILABILITY_PORT,
  DefaultAvailabilityPort,
  DefaultMediaPort,
  DefaultRentalsReviewPort,
  MEDIA_PORT,
  RENTALS_REVIEW_PORT,
} from "./integration.ports";

@Module({
  providers: [
    { provide: MEDIA_PORT, useClass: DefaultMediaPort },
    { provide: AVAILABILITY_PORT, useClass: DefaultAvailabilityPort },
    { provide: RENTALS_REVIEW_PORT, useClass: DefaultRentalsReviewPort },
  ],
  exports: [MEDIA_PORT, AVAILABILITY_PORT, RENTALS_REVIEW_PORT],
})
export class IntegrationPortsModule {}
