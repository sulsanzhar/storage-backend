import { forwardRef, Module } from "@nestjs/common";
import { BookingsModule } from "../../bookings/bookings.module";
import { BookingsService } from "../../bookings/bookings.service";
import { RentalsModule } from "../../rentals/rentals.module";
import { RentalsService } from "../../rentals/rentals.service";
import {
  AVAILABILITY_PORT,
  DefaultMediaPort,
  MEDIA_PORT,
  RENTALS_REVIEW_PORT,
} from "./integration.ports";

@Module({
  imports: [BookingsModule, forwardRef(() => RentalsModule)],
  providers: [
    { provide: MEDIA_PORT, useClass: DefaultMediaPort },
    { provide: AVAILABILITY_PORT, useExisting: BookingsService },
    { provide: RENTALS_REVIEW_PORT, useExisting: RentalsService },
  ],
  exports: [MEDIA_PORT, AVAILABILITY_PORT, RENTALS_REVIEW_PORT],
})
export class IntegrationPortsModule {}
