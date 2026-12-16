import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../auth/auth.module";
import { RefreshToken } from "../auth/entities/refresh-token.entity";
import { Booking } from "../bookings/entities/booking.entity";
import { ChatReport } from "../chats/entities/chat-report.entity";
import { Listing } from "../listings/entities/listing.entity";
import { MediaModule } from "../media/media.module";
import { Rental } from "../rentals/entities/rental.entity";
import { User } from "../users/entities/user.entity";
import { UsersModule } from "../users/users.module";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([User, RefreshToken, Listing, Booking, Rental, ChatReport]),
    AuthModule,
    UsersModule,
    MediaModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
