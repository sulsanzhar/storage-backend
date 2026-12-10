import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Roles } from "../../common/decorators/roles.decorator";
import { UserRole } from "../users/enums/user-role.enum";
import {
  EstimatePriceDto,
  type PriceEstimateResponseDto,
  type RetrainPriceModelResponseDto,
} from "./dto/price-estimate.dto";
import { PricingService } from "./pricing.service";

@ApiTags("pricing")
@ApiBearerAuth()
@Controller()
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Post("price-estimates")
  @HttpCode(HttpStatus.OK)
  estimatePrice(@Body() dto: EstimatePriceDto): Promise<PriceEstimateResponseDto> {
    return this.pricingService.estimateFromInput(dto);
  }

  @Post("admin/price-models/retrain")
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  retrain(): Promise<RetrainPriceModelResponseDto> {
    return this.pricingService.retrainNow();
  }
}
