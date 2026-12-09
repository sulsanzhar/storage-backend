import { Module } from "@nestjs/common";
import { IntegrationPortsModule } from "../catalog/ports/integration-ports.module";
import { StatsModule } from "../catalog/stats.module";
import { ListingsModule } from "../listings/listings.module";
import { PricingModule } from "../pricing/pricing.module";
import { AssistantController } from "./assistant.controller";
import { AssistantService } from "./assistant.service";
import { GeocoderService } from "./geocoder.service";
import { LlmProvidersService } from "./llm-providers.service";

@Module({
  imports: [ListingsModule, StatsModule, PricingModule, IntegrationPortsModule],
  controllers: [AssistantController],
  providers: [AssistantService, GeocoderService, LlmProvidersService],
  exports: [AssistantService],
})
export class AssistantModule {}
