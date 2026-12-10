import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { AuthUser } from "../../common/types/auth-user";
import type { Env } from "../../config/env";
import { UserRole } from "../users/enums/user-role.enum";
import { MediaFile, MediaScope, MediaVisibility } from "./entities/media-file.entity";

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export class MediaResponseDto {
  mediaId!: string;
  url!: string;
  name!: string;
  mimeType!: string;
  size!: number;
  scope!: MediaScope;
  visibility!: MediaVisibility;
}

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const MAX_CHAT_ATTACHMENT_BYTES = 20 * 1024 * 1024;

@Injectable()
export class MediaService {
  private readonly uploadDir: string;

  constructor(
    @InjectRepository(MediaFile)
    private readonly mediaRepository: Repository<MediaFile>,
    private readonly dataSource: DataSource,
    config: ConfigService<Env, true>,
  ) {
    this.uploadDir = path.resolve(process.cwd(), config.get("UPLOAD_DIR", { infer: true }));
  }

  async saveFile(params: {
    ownerUserId: string;
    scope: MediaScope;
    visibility: MediaVisibility;
    chatId?: string | null;
    file?: UploadedFileLike;
  }): Promise<MediaResponseDto> {
    const { ownerUserId, scope, visibility, chatId = null, file } = params;
    if (!file) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST, "File is required");
    }

    if (scope === MediaScope.AVATAR) {
      if (!["image/jpeg", "image/png"].includes(file.mimetype)) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.USER_AVATAR_INVALID,
          "Avatar must be a JPG or PNG image",
        );
      }
      if (file.size > MAX_AVATAR_BYTES) {
        throw new AppException(
          HttpStatus.PAYLOAD_TOO_LARGE,
          ErrorCode.USER_AVATAR_INVALID,
          "Avatar size must not exceed 5 MB",
        );
      }
    } else if (scope === MediaScope.CHAT_ATTACHMENT && file.size > MAX_CHAT_ATTACHMENT_BYTES) {
      throw new AppException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        ErrorCode.CHAT_ATTACHMENT_TOO_LARGE,
        "Attachment size must not exceed 20 MB",
      );
    }

    await mkdir(this.uploadDir, { recursive: true });
    const ext = path.extname(file.originalname || "").slice(0, 12);
    const storedName = `${Date.now()}-${randomUUID()}${ext}`;
    await writeFile(path.join(this.uploadDir, storedName), file.buffer);

    const saved = await this.mediaRepository.save(
      this.mediaRepository.create({
        ownerUserId,
        scope,
        visibility,
        chatId,
        originalName: file.originalname || storedName,
        mimeType: file.mimetype || "application/octet-stream",
        sizeBytes: String(file.size),
        storagePath: storedName,
      }),
    );

    return {
      mediaId: saved.id,
      url: `/api/v1/media/${saved.id}`,
      name: saved.originalName,
      mimeType: saved.mimeType,
      size: Number(saved.sizeBytes),
      scope: saved.scope,
      visibility: saved.visibility,
    };
  }

  async getOwnedMedia(mediaId: string, ownerUserId: string): Promise<MediaFile> {
    const media = await this.mediaRepository.findOneBy({ id: mediaId });
    if (!media) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Media file not found");
    }
    if (media.ownerUserId !== ownerUserId) {
      throw AppException.forbidden(ErrorCode.MEDIA_FORBIDDEN, "Cannot attach another user's file");
    }
    return media;
  }

  async attachToChat(mediaId: string, chatId: string): Promise<void> {
    await this.mediaRepository.update({ id: mediaId }, { chatId });
  }

  async resolveAuthorizedFile(
    mediaId: string,
    viewer: AuthUser | null,
  ): Promise<{ media: MediaFile; fullPath: string }> {
    const media = await this.mediaRepository.findOneBy({ id: mediaId });
    if (!media) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Media file not found");
    }

    const fullPath = path.join(this.uploadDir, media.storagePath);
    if (!existsSync(fullPath)) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Media binary missing on disk");
    }

    if (media.visibility === MediaVisibility.PUBLIC) {
      return { media, fullPath };
    }

    if (!viewer) {
      throw AppException.unauthorized(ErrorCode.UNAUTHORIZED, "Authentication required for media");
    }

    if (
      media.ownerUserId === viewer.id ||
      viewer.role === UserRole.MODERATOR ||
      viewer.role === UserRole.ADMIN
    ) {
      return { media, fullPath };
    }

    if (media.chatId) {
      const rows = await this.dataSource.query<Array<{ "?column?": number }>>(
        "SELECT 1 FROM chat_participants WHERE chat_id = $1 AND user_id = $2 LIMIT 1",
        [media.chatId, viewer.id],
      );
      if (rows.length > 0) {
        return { media, fullPath };
      }
    }

    throw AppException.forbidden(ErrorCode.MEDIA_FORBIDDEN, "Access to this media file is denied");
  }
}
