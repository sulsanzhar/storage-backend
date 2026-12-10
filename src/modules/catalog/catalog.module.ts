import { Module } from "@nestjs/common";
import { FavoritesModule } from "../favorites/favorites.module";
import { ListingsModule } from "../listings/listings.module";
import { PricingModule } from "../pricing/pricing.module";
import { UsersModule } from "../users/users.module";
import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { OptionalJwtGuard } from "./guards/optional-jwt.guard";
import { IntegrationPortsModule } from "./ports/integration-ports.module";
import { RecommendationsService } from "./recommendations.service";
import { StatsModule } from "./stats.module";

@Module({
  imports: [
    ListingsModule,
    UsersModule,
    StatsModule,
    PricingModule,
    FavoritesModule,
    IntegrationPortsModule,
  ],
  controllers: [CatalogController],
  providers: [CatalogService, RecommendationsService, OptionalJwtGuard],
  exports: [CatalogService, RecommendationsService],
})
export class CatalogModule {}
