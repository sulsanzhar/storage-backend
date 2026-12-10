import { forwardRef, Module } from "@nestjs/common";
import { BookingsModule } from "../../bookings/bookings.module";
import { BookingsService } from "../../bookings/bookings.service";
import { MediaModule } from "../../media/media.module";
import { MediaService } from "../../media/media.service";
import { RentalsModule } from "../../rentals/rentals.module";
import { RentalsService } from "../../rentals/rentals.service";
import {
  AVAILABILITY_PORT,
  MEDIA_PORT,
  RENTALS_REVIEW_PORT,
} from "./integration.ports";

@Module({
  imports: [MediaModule, BookingsModule, forwardRef(() => RentalsModule)],
  providers: [
    { provide: MEDIA_PORT, useExisting: MediaService },
    { provide: AVAILABILITY_PORT, useExisting: BookingsService },
    { provide: RENTALS_REVIEW_PORT, useExisting: RentalsService },
  ],
  exports: [MEDIA_PORT, AVAILABILITY_PORT, RENTALS_REVIEW_PORT],
})
export class IntegrationPortsModule {}
