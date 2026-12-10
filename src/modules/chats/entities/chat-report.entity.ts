import { Column, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { ChatReportStatus } from "../enums/chat.enum";
import { Chat } from "./chat.entity";

@Entity("chat_reports")
export class ChatReport extends BaseEntity {
  @Index()
  @Column({ name: "chat_id", type: "uuid" })
  chatId!: string;

  @ManyToOne(() => Chat, { onDelete: "CASCADE" })
  @JoinColumn({ name: "chat_id" })
  chat!: Chat;

  @Column({ name: "reporter_user_id", type: "uuid" })
  reporterUserId!: string;

  @Column({ type: "varchar", length: 300 })
  reason!: string;

  @Column({ type: "text", nullable: true })
  details!: string | null;

  @Column({
    type: "enum",
    enum: ChatReportStatus,
    enumName: "chat_report_status",
    default: ChatReportStatus.OPEN,
  })
  status!: ChatReportStatus;
}
