import { forwardRef, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { IntegrationPortsModule } from "../catalog/ports/integration-ports.module";
import { StatsModule } from "../catalog/stats.module";
import { ListingsModule } from "../listings/listings.module";
import { UsersModule } from "../users/users.module";
import { Review } from "./entities/review.entity";
import { ReviewsController } from "./reviews.controller";
import { ReviewsService } from "./reviews.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([Review]),
    ListingsModule,
    StatsModule,
    UsersModule,
    forwardRef(() => IntegrationPortsModule),
  ],
  controllers: [ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
