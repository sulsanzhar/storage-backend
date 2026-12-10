import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DomainEvent } from "./entities/domain-event.entity";
import { Notification } from "./entities/notification.entity";
import { NotificationSetting } from "./entities/notification-setting.entity";
import {
  EventsController,
  NotificationsController,
  NotificationSettingsController,
} from "./notifications.controller";
import { NotificationsService } from "./notifications.service";

@Module({
  imports: [TypeOrmModule.forFeature([Notification, NotificationSetting, DomainEvent])],
  controllers: [NotificationsController, NotificationSettingsController, EventsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
