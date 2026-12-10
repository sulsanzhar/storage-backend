import { readFile } from "node:fs/promises";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { InjectDataSource } from "@nestjs/typeorm";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { DataSource } from "typeorm";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { Public } from "../../../common/decorators/public.decorator";
import { AppException } from "../../../common/errors/app.exception";
import { ErrorCode } from "../../../common/errors/error-code";
import type { AuthUser } from "../../../common/types/auth-user";
import { OptionalJwtGuard } from "../../catalog/guards/optional-jwt.guard";
import { MediaVisibility } from "../../media/entities/media-file.entity";
import { MediaPurpose } from "../../media/entities/media.entity";
import { isMediaPurpose, MEDIA_RULES, UPLOAD_HARD_LIMIT } from "../../media/media.rules";
import { MediaService, type UploadedFileLike } from "../../media/media.service";
import { Listing } from "../entities/listing.entity";
import { ListingStatus } from "../enums/listing-status.enum";
import { MediaAccessQueryDto, UploadMediaDto } from "./dto/owner-listing.dto";
import { OwnerListingsService } from "./owner-listings.service";

/**
 * One upload endpoint for every purpose (listing, review, assistant, avatar, chat).
 * Returns a permanent `{ mediaId, url }`; private files get a signed URL.
 */
@ApiTags("media")
@Controller("media")
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly owner: OwnerListingsService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  @Post()
  @ApiBearerAuth()
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: UPLOAD_HARD_LIMIT + 1, files: 1 } }),
  )
  async upload(
    @CurrentUser() user: AuthUser,
    @Body() dto: UploadMediaDto,
    @UploadedFile() file: UploadedFileLike | undefined,
  ) {
    if (!isMediaPurpose(dto.purpose)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.MEDIA_INVALID_PURPOSE,
        "Недопустимое назначение файла (purpose)",
      );
    }
    if (dto.purpose === MediaPurpose.LISTING) {
      if (!dto.listingId) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.MEDIA_INVALID_PURPOSE,
          "Для фото объявления нужен listingId",
        );
      }
      return this.owner.attachPhoto(user, dto.listingId, file, dto.replaceMediaId);
    }
    const saved = await this.media.save({ ownerId: user.id, purpose: dto.purpose, file });
    return { media: this.media.toDto(saved) };
  }

  /** Public route: public purposes and published listing photos are open; the rest need a signature or JWT. */
  @Public()
  @UseGuards(OptionalJwtGuard)
  @Get(":id")
  async download(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: MediaAccessQueryDto,
    @CurrentUser() viewer: AuthUser | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const m = await this.media.findActive(id);
    if (!m) {
      const { media: file, fullPath } = await this.media.resolveAuthorizedFile(id, viewer ?? null);
      const data = await readFile(fullPath);
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader(
        "Cache-Control",
        file.visibility === MediaVisibility.PUBLIC ? "public, max-age=86400" : "private, no-store",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (!file.mimeType.startsWith("image/")) {
        res.setHeader(
          "Content-Disposition",
          `inline; filename="${encodeURIComponent(file.originalName)}"`,
        );
      }
      res.send(data);
      return;
    }

    let isPublic = MEDIA_RULES[m.purpose].isPublic;
    if (!isPublic && m.purpose === MediaPurpose.LISTING && m.listingId) {
      const l = await this.dataSource
        .getRepository(Listing)
        .findOne({ where: { id: m.listingId } });
      isPublic = Boolean(
        l && l.status === ListingStatus.PUBLISHED && !l.deletedAt && l.mediaIds.includes(m.id),
      );
    }
    if (!isPublic && !this.media.verifySignature(m.id, query.exp, query.sig)) {
      throw AppException.forbidden(ErrorCode.FORBIDDEN, "Нет доступа к этому файлу");
    }

    let data: Buffer;
    try {
      data = await this.media.readFileOf(m);
    } catch {
      throw AppException.notFound(ErrorCode.MEDIA_NOT_FOUND, "Файл отсутствует в хранилище");
    }
    res.setHeader("Content-Type", m.mimeType);
    res.setHeader("Cache-Control", isPublic ? "public, max-age=86400" : "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!m.mimeType.startsWith("image/")) {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(m.originalName)}"`,
      );
    }
    res.send(data);
  }

  @Delete(":id")
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    const m = await this.media.findOwned(user.id, id);
    if (m.purpose === MediaPurpose.LISTING) {
      await this.owner.detachPhoto(user, m);
      return;
    }
    await this.media.remove(m.id);
  }
}
