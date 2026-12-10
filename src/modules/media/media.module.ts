import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { MediaFile } from "./entities/media-file.entity";
import { Media } from "./entities/media.entity";
import { MediaService } from "./media.service";

/**
 * Unified file storage module: serves listing/review/assistant media (Amirzhan)
 * as well as avatar and private chat attachments (Ramzat).
 * HTTP routes (`/media`) live in `OwnerListingsModule` (`MediaController`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Media, MediaFile])],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
