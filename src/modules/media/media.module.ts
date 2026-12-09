import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Media } from "./entities/media.entity";
import { MediaService } from "./media.service";

/**
 * File storage service (Amirzhan). HTTP routes (`/media`) live in the owner listings module,
 * because listing photos need listing rules; this module stays dependency-free so
 * IntegrationPortsModule can bind MEDIA_PORT to MediaService without cycles.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Media])],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
