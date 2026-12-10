import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../../database/base.entity";

export enum MediaScope {
  AVATAR = "AVATAR",
  CHAT_ATTACHMENT = "CHAT_ATTACHMENT",
  LISTING = "LISTING",
  REVIEW = "REVIEW",
}

export enum MediaVisibility {
  PUBLIC = "PUBLIC",
  PRIVATE = "PRIVATE",
}

@Entity("media_files")
export class MediaFile extends BaseEntity {
  @Index()
  @Column({ name: "owner_user_id", type: "uuid" })
  ownerUserId!: string;

  @Column({ type: "enum", enum: MediaScope, enumName: "media_scope" })
  scope!: MediaScope;

  @Column({
    type: "enum",
    enum: MediaVisibility,
    enumName: "media_visibility",
    default: MediaVisibility.PRIVATE,
  })
  visibility!: MediaVisibility;

  @Index()
  @Column({ name: "chat_id", type: "uuid", nullable: true })
  chatId!: string | null;

  @Column({ name: "original_name", type: "varchar", length: 255 })
  originalName!: string;

  @Column({ name: "mime_type", type: "varchar", length: 120 })
  mimeType!: string;

  @Column({ name: "size_bytes", type: "bigint" })
  sizeBytes!: string;

  @Column({ name: "storage_path", type: "varchar", length: 255 })
  storagePath!: string;
}
