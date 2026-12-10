import {
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from "class-validator";
import type { ListingSnapshot } from "../entities/chat.entity";
import { ChatKind } from "../enums/chat.enum";

export class ListChatsQueryDto {
  @IsOptional()
  @IsString()
  tab?: "all" | "unread" | "archive" | "all_including_archive";

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class OpenChatDto {
  @IsOptional()
  @IsEnum(ChatKind)
  kind?: ChatKind;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  listingId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  bookingId?: string;

  @IsOptional()
  @IsUUID("4")
  ownerUserId?: string;

  @IsOptional()
  @IsObject()
  listingSnapshot?: ListingSnapshot;
}

export class SendMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;

  @IsOptional()
  @IsUUID("4")
  attachmentMediaId?: string;
}

export class SaveDraftDto {
  @IsString()
  @MaxLength(4000)
  draft!: string;
}

export class ArchiveChatDto {
  @IsBoolean()
  archived!: boolean;
}

export class TypingDto {
  @IsBoolean()
  isTyping!: boolean;
}

export class ReportChatDto {
  @IsString()
  @Length(1, 300)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  details?: string;
}

export class ChatMessageResponseDto {
  id!: string;
  from!: "me" | "them" | "system";
  senderUserId!: string | null;
  systemKind!: string | null;
  text!: string;
  attachment!: {
    mediaId: string;
    url: string;
    name: string;
    mimeType: string;
    size: number;
    isImage: boolean;
  } | null;
  status?: "sent" | "read";
  createdAt!: Date;
}

export class ChatResponseDto {
  id!: string;
  kind!: ChatKind;
  peerUserId!: string | null;
  peerName!: string;
  peerAvatarUrl!: string | null;
  peerOnline!: boolean;
  peerLastSeenAt!: Date | null;
  listingId!: string | null;
  bookingId!: string | null;
  listingSnapshot!: ListingSnapshot | null;
  archived!: boolean;
  draft!: string;
  unread!: number;
  updatedAt!: Date;
  messages!: ChatMessageResponseDto[];
}
