import { createReadStream } from "node:fs";
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { OptionalJwtGuard } from "../catalog/guards/optional-jwt.guard";
import { MediaScope, MediaVisibility } from "./entities/media-file.entity";
import { MediaResponseDto, MediaService, type UploadedFileLike } from "./media.service";

@ApiTags("Media")
@Controller("media")
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @ApiBearerAuth()
  @ApiConsumes("multipart/form-data")
  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 20 * 1024 * 1024 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body("scope") rawScope?: string,
    @Body("chatId") chatId?: string,
  ): Promise<MediaResponseDto> {
    const scope =
      rawScope && Object.values(MediaScope).includes(rawScope as MediaScope)
        ? (rawScope as MediaScope)
        : MediaScope.CHAT_ATTACHMENT;
    const visibility =
      scope === MediaScope.AVATAR || scope === MediaScope.LISTING
        ? MediaVisibility.PUBLIC
        : MediaVisibility.PRIVATE;

    return this.mediaService.saveFile({
      ownerUserId: user.id,
      scope,
      visibility,
      chatId: chatId ?? null,
      file,
    });
  }

  @Public()
  @UseGuards(OptionalJwtGuard)
  @Get(":id")
  async download(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() viewer: AuthUser | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { media, fullPath } = await this.mediaService.resolveAuthorizedFile(id, viewer ?? null);
    res.setHeader("Content-Type", media.mimeType);
    res.setHeader(
      "Cache-Control",
      media.visibility === MediaVisibility.PUBLIC ? "public, max-age=86400" : "private, no-store",
    );
    if (!media.mimeType.startsWith("image/")) {
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${encodeURIComponent(media.originalName)}"`,
      );
    }
    return new StreamableFile(createReadStream(fullPath));
  }
}
