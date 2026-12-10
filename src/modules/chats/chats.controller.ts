import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import type { UploadedFileLike } from "../media/media.service";
import { ChatsService } from "./chats.service";
import {
  ArchiveChatDto,
  ChatMessageResponseDto,
  ChatResponseDto,
  ListChatsQueryDto,
  OpenChatDto,
  ReportChatDto,
  SaveDraftDto,
  SendMessageDto,
  TypingDto,
} from "./dto/chats.dto";
import type { ChatReportStatus } from "./enums/chat.enum";

@ApiTags("Chats")
@ApiBearerAuth()
@Controller("chats")
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListChatsQueryDto,
  ): Promise<{ items: ChatResponseDto[]; unreadTotal: number }> {
    return this.chatsService.listForUser(user.id, query);
  }

  @Post()
  open(@CurrentUser() user: AuthUser, @Body() dto: OpenChatDto): Promise<ChatResponseDto> {
    return this.chatsService.openChat(user.id, dto);
  }

  @Get(":id")
  getOne(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ChatResponseDto> {
    return this.chatsService.getChat(id, user.id);
  }

  @ApiConsumes("application/json", "multipart/form-data")
  @Post(":id/messages")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 20 * 1024 * 1024 } }))
  sendMessage(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @UploadedFile() file?: UploadedFileLike,
  ): Promise<ChatMessageResponseDto> {
    return this.chatsService.sendMessage(id, user.id, dto, file);
  }

  @Post(":id/read")
  @HttpCode(HttpStatus.OK)
  markRead(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<{ readAt: string }> {
    return this.chatsService.markRead(id, user.id);
  }

  @Post(":id/typing")
  @HttpCode(HttpStatus.NO_CONTENT)
  typing(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: TypingDto,
  ): Promise<void> {
    return this.chatsService.notifyTyping(id, user.id, dto.isTyping);
  }

  @Patch(":id/draft")
  saveDraft(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveDraftDto,
  ): Promise<{ draft: string }> {
    return this.chatsService.saveDraft(id, user.id, dto);
  }

  @Patch(":id/archive")
  setArchived(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ArchiveChatDto,
  ): Promise<{ archived: boolean }> {
    return this.chatsService.setArchived(id, user.id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteForMe(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.chatsService.deleteForUser(id, user.id);
  }

  @Post(":id/report")
  report(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReportChatDto,
  ): Promise<{ id: string; status: ChatReportStatus }> {
    return this.chatsService.reportChat(id, user.id, dto);
  }
}
