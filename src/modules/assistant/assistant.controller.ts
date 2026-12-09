import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { AssistantService } from "./assistant.service";
import { AssistantRequestDto } from "./dto/assistant-request.dto";
import type { AssistantResponseDto } from "./dto/assistant-response.dto";

@ApiTags("assistant")
@ApiBearerAuth()
@Controller("assistant")
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  ask(
    @CurrentUser() user: AuthUser,
    @Body() dto: AssistantRequestDto,
  ): Promise<AssistantResponseDto> {
    return this.assistantService.ask(user.id, dto);
  }
}
