import { Module } from "@nestjs/common";
import { MediaModule } from "../../media/media.module";
import { MediaService } from "../../media/media.service";
import {
  AVAILABILITY_PORT,
  DefaultAvailabilityPort,
  DefaultRentalsReviewPort,
  MEDIA_PORT,
  RENTALS_REVIEW_PORT,
} from "./integration.ports";

@Module({
  imports: [MediaModule],
  providers: [
    // Amirzhan's MediaService (src/modules/media) implements MediaPort.
    { provide: MEDIA_PORT, useExisting: MediaService },
    { provide: AVAILABILITY_PORT, useClass: DefaultAvailabilityPort },
    { provide: RENTALS_REVIEW_PORT, useClass: DefaultRentalsReviewPort },
  ],
  exports: [MEDIA_PORT, AVAILABILITY_PORT, RENTALS_REVIEW_PORT],
})
export class IntegrationPortsModule {}
