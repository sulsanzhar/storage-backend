import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ListingStats } from "./entities/listing-stats.entity";
import { StatsService } from "./stats.service";

@Module({
  imports: [TypeOrmModule.forFeature([ListingStats])],
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
