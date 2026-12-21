import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { StatsModule } from "../../catalog/stats.module";
import { MediaModule } from "../../media/media.module";
import { NotificationsModule } from "../../notifications/notifications.module";
import { UsersModule } from "../../users/users.module";
import { Listing } from "../entities/listing.entity";
import { ListingModel } from "./entities/listing-model.entity";
import { ListingModerationLog } from "./entities/listing-moderation-log.entity";
import { MediaController } from "./media.controller";
import { ModerationController } from "./moderation.controller";
import { ModerationService } from "./moderation.service";
import { OwnerListingsController, Room3dController } from "./owner-listings.controller";
import { OwnerListingsService } from "./owner-listings.service";
import { DefaultOwnerRentalsPort, OWNER_RENTALS_PORT } from "./owner-rentals.port";
import { RoomVisionService } from "./room-vision.service";

/**
 * Amirzhan: owner wizard, media upload, 3D generation, moderation.
 * Writes to the shared `listings` table; Sanzhar's read-only ListingsService is untouched.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Listing, ListingModel, ListingModerationLog]),
    MediaModule,
    NotificationsModule,
    UsersModule,
    StatsModule,
  ],
  controllers: [OwnerListingsController, Room3dController, MediaController, ModerationController],
  providers: [
    OwnerListingsService,
    ModerationService,
    RoomVisionService,
    // Adylzhan binds his rentals implementation here.
    { provide: OWNER_RENTALS_PORT, useClass: DefaultOwnerRentalsPort },
  ],
  exports: [OwnerListingsService],
})
export class OwnerListingsModule {}
