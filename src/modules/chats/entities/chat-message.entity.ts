import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { MessageSenderType, SystemMessageKind } from "../enums/chat.enum";
import { Chat } from "./chat.entity";

@Entity("chat_messages")
@Index(["chatId", "createdAt"])
export class ChatMessage extends BaseEntity {
  @Column({ name: "chat_id", type: "uuid" })
  chatId!: string;

  @ManyToOne(() => Chat, { onDelete: "CASCADE" })
  @JoinColumn({ name: "chat_id" })
  chat!: Chat;

  @Column({ name: "sender_user_id", type: "uuid", nullable: true })
  senderUserId!: string | null;

  @Column({
    name: "sender_type",
    type: "enum",
    enum: MessageSenderType,
    enumName: "chat_message_sender_type",
    default: MessageSenderType.USER,
  })
  senderType!: MessageSenderType;

  @Column({
    name: "system_kind",
    type: "enum",
    enum: SystemMessageKind,
    enumName: "chat_system_message_kind",
    nullable: true,
  })
  systemKind!: SystemMessageKind | null;

  @Column({ name: "event_id", type: "varchar", length: 160, unique: true, nullable: true })
  eventId!: string | null;

  @Column({ type: "text", default: "" })
  body!: string;

  @Column({ name: "attachment_media_id", type: "uuid", nullable: true })
  attachmentMediaId!: string | null;

  @Column({ name: "attachment_name", type: "varchar", length: 255, nullable: true })
  attachmentName!: string | null;

  @Column({ name: "attachment_mime", type: "varchar", length: 120, nullable: true })
  attachmentMime!: string | null;

  @Column({ name: "attachment_size", type: "bigint", nullable: true })
  attachmentSize!: string | null;
}
