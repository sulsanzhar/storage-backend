import { Body, Controller, Post } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { type PaymentResponseDto, ProcessPaymentDto } from "./dto/payment.dto";
import { PaymentsService } from "./payments.service";

@Controller("payments")
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  process(
    @CurrentUser() user: AuthUser,
    @Body() dto: ProcessPaymentDto,
  ): Promise<PaymentResponseDto> {
    return this.paymentsService.processPayment(user.id, dto);
  }
}
