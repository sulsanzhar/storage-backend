import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ListingsModule } from "../listings/listings.module";
import { MediaModule } from "../media/media.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { UsersModule } from "../users/users.module";
import { ChatsController } from "./chats.controller";
import { ChatsService } from "./chats.service";
import { Chat } from "./entities/chat.entity";
import { ChatMessage } from "./entities/chat-message.entity";
import { ChatParticipant } from "./entities/chat-participant.entity";
import { ChatReport } from "./entities/chat-report.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([Chat, ChatParticipant, ChatMessage, ChatReport]),
    UsersModule,
    ListingsModule,
    MediaModule,
    NotificationsModule,
  ],
  controllers: [ChatsController],
  providers: [ChatsService],
  exports: [ChatsService],
})
export class ChatsModule {}
