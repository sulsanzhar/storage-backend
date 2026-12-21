import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { UserRole } from "../users/enums/user-role.enum";
import type { Paginated } from "../../common/dto/pagination.dto";
import type { AuthUser } from "../../common/types/auth-user";
import {
  EmitDomainEventDto,
  NotificationResponseDto,
  NotificationSettingsResponseDto,
  NotificationsQueryDto,
  UpdateNotificationSettingsDto,
} from "./dto/notifications.dto";
import { NotificationsService } from "./notifications.service";

@ApiTags("Notifications")
@ApiBearerAuth()
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: NotificationsQueryDto,
  ): Promise<Paginated<NotificationResponseDto> & { unreadCount: number }> {
    return this.notificationsService.listForUser(user.id, query);
  }

  @Patch(":id/read")
  markRead(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<{ unreadCount: number }> {
    return this.notificationsService.markRead(user.id, id);
  }

  @Post("read-all")
  @HttpCode(HttpStatus.OK)
  markAllRead(@CurrentUser() user: AuthUser): Promise<{ unreadCount: number }> {
    return this.notificationsService.markAllRead(user.id);
  }
}

@ApiTags("Notifications")
@ApiBearerAuth()
@Controller("me/notification-settings")
export class NotificationSettingsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  getSettings(@CurrentUser() user: AuthUser): Promise<NotificationSettingsResponseDto> {
    return this.notificationsService.getSettings(user.id);
  }

  @Put()
  saveSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateNotificationSettingsDto,
  ): Promise<NotificationSettingsResponseDto> {
    return this.notificationsService.saveSettings(user.id, dto);
  }
}

@ApiTags("Events")
@ApiBearerAuth()
@Controller("events")
export class EventsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  emit(@Body() dto: EmitDomainEventDto): Promise<{
    deduplicated: boolean;
    notificationsCount: number;
    systemMessageId: string | null;
  }> {
    return this.notificationsService.emitDomainEvent(dto);
  }
}
