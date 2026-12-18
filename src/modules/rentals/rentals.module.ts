import { forwardRef, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BookingsModule } from "../bookings/bookings.module";
import { ListingsModule } from "../listings/listings.module";
import { ReviewsModule } from "../reviews/reviews.module";
import { UsersModule } from "../users/users.module";
import { Receipt } from "./entities/receipt.entity";
import { Rental } from "./entities/rental.entity";
import { RentalsController } from "./rentals.controller";
import { RentalsService } from "./rentals.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([Rental, Receipt]),
    ListingsModule,
    BookingsModule,
    UsersModule,
    forwardRef(() => ReviewsModule),
  ],
  controllers: [RentalsController],
  providers: [RentalsService],
  exports: [RentalsService],
})
export class RentalsModule {}
