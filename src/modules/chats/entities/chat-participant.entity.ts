import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";
import { User } from "../../users/entities/user.entity";
import { ParticipantRole } from "../enums/chat.enum";
import { Chat } from "./chat.entity";

@Entity("chat_participants")
@Unique(["chatId", "userId"])
export class ChatParticipant extends BaseEntity {
  @Index()
  @Column({ name: "chat_id", type: "uuid" })
  chatId!: string;

  @ManyToOne(() => Chat, { onDelete: "CASCADE" })
  @JoinColumn({ name: "chat_id" })
  chat!: Chat;

  @Index()
  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user!: User;

  @Column({
    name: "participant_role",
    type: "enum",
    enum: ParticipantRole,
    enumName: "chat_participant_role",
    default: ParticipantRole.RENTER,
  })
  participantRole!: ParticipantRole;

  @Column({ type: "boolean", default: false })
  archived!: boolean;

  @Column({ name: "deleted_for_user_at", type: "timestamptz", nullable: true })
  deletedForUserAt!: Date | null;

  @Column({ type: "text", default: "" })
  draft!: string;

  @Column({ name: "last_read_message_id", type: "uuid", nullable: true })
  lastReadMessageId!: string | null;

  @Column({ name: "last_read_at", type: "timestamptz", nullable: true })
  lastReadAt!: Date | null;
}
