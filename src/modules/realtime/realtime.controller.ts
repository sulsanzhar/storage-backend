import { Controller, type MessageEvent, Sse } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Observable } from "rxjs";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { RealtimeService } from "./realtime.service";

@ApiTags("Realtime")
@ApiBearerAuth()
@Controller("realtime")
export class RealtimeController {
  constructor(private readonly realtimeService: RealtimeService) {}

  @Sse("stream")
  stream(@CurrentUser() user: AuthUser): Observable<MessageEvent> {
    return this.realtimeService.subscribe(user.id, user.sessionId);
  }
}
