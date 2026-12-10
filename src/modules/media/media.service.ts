import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, type EntityManager, In, IsNull, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { AuthUser } from "../../common/types/auth-user";
import type { Env } from "../../config/env";
import type { MediaBuffer, MediaPort } from "../catalog/ports/integration.ports";
import { UserRole } from "../users/enums/user-role.enum";
import { MediaFile, MediaScope, MediaVisibility } from "./entities/media-file.entity";
import { Media, MediaPurpose } from "./entities/media.entity";
import { MEDIA_RULES, sniffImageType } from "./media.rules";

/** Minimal shape of a multer memory-storage file (avoids a dependency on @types/multer). */
export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface MediaDto {
  mediaId: string;
  url: string;
  name: string;
  mimeType: string;
  size: number;
  purpose: MediaPurpose;
  listingId: string | null;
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

const EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
/** Signed URLs are stable for a 6-hour window so browsers can cache them. */
const SIGN_WINDOW_SECONDS = 6 * 3600;

/**
 * Unified file module (Amirzhan's listings/review/assistant media + Ramzat's avatar/chat attachments).
 * Bound to Sanzhar's MEDIA_PORT.
 */
@Injectable()
export class MediaService implements MediaPort {
  private readonly storageDir: string;
  private readonly secret: string;

  constructor(
    @InjectRepository(Media) private readonly media: Repository<Media>,
    @InjectRepository(MediaFile) private readonly mediaFiles: Repository<MediaFile>,
    private readonly dataSource: DataSource,
    config: ConfigService<Env, true>,
  ) {
    this.storageDir = resolve(process.cwd(), config.get("UPLOAD_DIR", { infer: true }));
    this.secret = config.get("JWT_ACCESS_SECRET", { infer: true });
  }

  // ---------- URLs ----------

  /** Permanent URL. Works without a signature only for public files / published listing photos. */
  static permanentUrl(id: string): string {
    return `/api/v1/media/${id}`;
  }

  private sign(id: string, exp: number): string {
    return createHmac("sha256", this.secret).update(`media:${id}:${exp}`).digest("base64url");
  }

  /** Short-lived URL for private files (draft photos in the wizard, moderator queue). */
  signedUrl(id: string, nowMs = Date.now()): string {
    const exp = (Math.floor(nowMs / 1000 / SIGN_WINDOW_SECONDS) + 2) * SIGN_WINDOW_SECONDS;
    return `${MediaService.permanentUrl(id)}?exp=${exp}&sig=${this.sign(id, exp)}`;
  }

  verifySignature(id: string, exp: unknown, sig: unknown): boolean {
    const e = Number(exp);
    if (!Number.isInteger(e) || e * 1000 < Date.now() || typeof sig !== "string") return false;
    const expected = Buffer.from(this.sign(id, e));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  toDto(m: Media, signed = !MEDIA_RULES[m.purpose].isPublic): MediaDto {
    return {
      mediaId: m.id,
      url: signed ? this.signedUrl(m.id) : MediaService.permanentUrl(m.id),
      name: m.originalName,
      mimeType: m.mimeType,
      size: m.sizeBytes,
      purpose: m.purpose,
      listingId: m.listingId,
    };
  }

  // ---------- write ----------

  validateFile(purpose: MediaPurpose, file: UploadedFileLike | undefined): string {
    const rule = MEDIA_RULES[purpose];
    if (!file?.buffer?.length) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.MEDIA_FILE_REQUIRED,
        "Файл не передан",
      );
    }
    if (file.size > rule.maxBytes) {
      throw new AppException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        ErrorCode.MEDIA_TOO_LARGE,
        `Размер (${rule.label}) не должен превышать ${rule.maxBytes / 1024 / 1024} МБ`,
      );
    }
    if (!rule.sniff) return file.mimetype || "application/octet-stream";
    const real = sniffImageType(file.buffer);
    if (real === "image/heic") {
      throw new AppException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        ErrorCode.MEDIA_HEIC_NOT_CONVERTED,
        "HEIC нужно сконвертировать в JPG перед загрузкой",
      );
    }
    if (!real || !rule.types?.includes(real)) {
      throw new AppException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        ErrorCode.MEDIA_UNSUPPORTED_TYPE,
        `Недопустимый формат: ${rule.label} — ${rule.types?.join(", ")}`,
      );
    }
    return real;
  }

  async save(
    params: {
      ownerId: string;
      purpose: MediaPurpose;
      listingId?: string | null;
      file: UploadedFileLike | undefined;
    },
    manager?: EntityManager,
  ): Promise<Media> {
    const mimeType = this.validateFile(params.purpose, params.file);
    const file = params.file!;
    await mkdir(this.storageDir, { recursive: true });
    const storageKey = `${Date.now()}-${randomUUID()}${EXT[mimeType] ?? ""}`;
    await writeFile(join(this.storageDir, storageKey), file.buffer);
    const repo = manager ? manager.getRepository(Media) : this.media;
    try {
      return await repo.save(
        repo.create({
          ownerId: params.ownerId,
          purpose: params.purpose,
          listingId: params.listingId ?? null,
          mimeType,
          sizeBytes: file.size,
          originalName: (file.originalname || storageKey).slice(0, 255),
          storageKey,
          deletedAt: null,
        }),
      );
    } catch (error) {
      await unlink(join(this.storageDir, storageKey)).catch(() => undefined);
      throw error;
    }
  }

  /** Soft-deletes the row and removes the file. */
  async remove(id: string, manager?: EntityManager): Promise<void> {
    const repo = manager ? manager.getRepository(Media) : this.media;
    const m = await repo.findOne({ where: { id, deletedAt: IsNull() } });
    if (!m) return;
    await repo.update(id, { deletedAt: new Date() });
    await unlink(join(this.storageDir, m.storageKey)).catch(() => undefined);
  }

  // ---------- read ----------

  findActive(id: string, manager?: EntityManager): Promise<Media | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Promise.resolve(null);
    const repo = manager ? manager.getRepository(Media) : this.media;
    return repo.findOne({ where: { id, deletedAt: IsNull() } });
  }

  async findOwned(ownerId: string, id: string): Promise<Media> {
    const m = await this.findActive(id);
    if (!m || m.ownerId !== ownerId) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Файл не найден");
    }
    return m;
  }

  readFileOf(m: Media): Promise<Buffer> {
    return readFile(join(this.storageDir, m.storageKey));
  }

  // ---------- MediaPort (Sanzhar's reviews & assistant) ----------

  async validateOwnedMedia(
    userId: string,
    mediaIds: readonly string[],
    purpose: "review" | "assistant",
  ): Promise<string[]> {
    const ids = [...new Set(mediaIds)];
    if (ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Файл не найден");
    }
    const rows = ids.length
      ? await this.media.find({ where: { id: In(ids), deletedAt: IsNull() } })
      : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.map((id) => {
      const m = byId.get(id);
      if (!m || m.ownerId !== userId || m.purpose !== (purpose as MediaPurpose)) {
        throw AppException.notFound(
          ErrorCode.MEDIA_NOT_FOUND,
          "Файл не найден или принадлежит другому пользователю",
        );
      }
      return this.toDto(m).url;
    });
  }

  async readMediaBuffers(mediaIds: readonly string[]): Promise<MediaBuffer[]> {
    const ids = [...new Set(mediaIds)].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (!ids.length) return [];
    const rows = await this.media.find({ where: { id: In(ids), deletedAt: IsNull() } });
    const out: MediaBuffer[] = [];
    for (const m of rows) {
      try {
        out.push({ id: m.id, mimeType: m.mimeType, data: await this.readFileOf(m) });
      } catch {
        // file missing on disk — skip, the caller treats photos as optional
      }
    }
    return out;
  }

  // ---------- Avatar & Chat attachments (Ramzat's auth/chats) ----------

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

    await mkdir(this.storageDir, { recursive: true });
    const ext = extname(file.originalname || "").slice(0, 12);
    const storedName = `${Date.now()}-${randomUUID()}${ext}`;
    await writeFile(join(this.storageDir, storedName), file.buffer);

    const saved = await this.mediaFiles.save(
      this.mediaFiles.create({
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
    const media = await this.mediaFiles.findOneBy({ id: mediaId });
    if (!media) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Media file not found");
    }
    if (media.ownerUserId !== ownerUserId) {
      throw AppException.forbidden(ErrorCode.MEDIA_FORBIDDEN, "Cannot attach another user's file");
    }
    return media;
  }

  async attachToChat(mediaId: string, chatId: string): Promise<void> {
    await this.mediaFiles.update({ id: mediaId }, { chatId });
  }

  async resolveAuthorizedFile(
    mediaId: string,
    viewer: AuthUser | null,
  ): Promise<{ media: MediaFile; fullPath: string }> {
    const media = await this.mediaFiles.findOneBy({ id: mediaId });
    if (!media) {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Media file not found");
    }

    const fullPath = join(this.storageDir, media.storagePath);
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
