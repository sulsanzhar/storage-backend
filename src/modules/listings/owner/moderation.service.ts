import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, IsNull } from "typeorm";
import { AppException } from "../../../common/errors/app.exception";
import { ErrorCode } from "../../../common/errors/error-code";
import type { AuthUser } from "../../../common/types/auth-user";
import { StatsService } from "../../catalog/stats.service";
import { LISTING_MIN_PHOTOS } from "../../media/media.rules";
import { MediaService } from "../../media/media.service";
import { UsersService } from "../../users/users.service";
import { Listing } from "../entities/listing.entity";
import { ListingStatus } from "../enums/listing-status.enum";
import type { ModerationDecisionDto } from "./dto/owner-listing.dto";
import { ListingModerationLog } from "./entities/listing-moderation-log.entity";
import { inputKeyOf, modelInputs, validateListing } from "./owner-form";
import { type OwnerListingDto, OwnerListingsService } from "./owner-listings.service";

export const REJECT_REASONS = [
  "Фото не соответствуют описанию",
  "Плохое качество фото",
  "Неверный адрес",
  "Подозрение на чужое помещение",
  "Некорректная цена",
  "Контакты в описании или на фото",
  "3D-модель не соответствует фото",
];

@Injectable()
export class ModerationService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly owner: OwnerListingsService,
    private readonly usersService: UsersService,
    private readonly statsService: StatsService,
  ) {}

  private async withOwner(dto: OwnerListingDto) {
    const u = await this.usersService.getById(dto.ownerId).catch(() => null);
    return {
      ...dto,
      ownerUser: u
        ? { id: u.id, name: `${u.firstName} ${u.lastName}`.trim(), email: u.email, phone: u.phone }
        : null,
    };
  }

  async queue(status: "MODERATION" | "PUBLISHED" | "REJECTED" = "MODERATION") {
    const rows = await this.dataSource.getRepository(Listing).find({
      where: { status: status as ListingStatus, deletedAt: IsNull() },
      order: status === "MODERATION" ? { submittedAt: "ASC" } : { updatedAt: "DESC" },
      take: 100,
    });
    const listings = [];
    for (const row of rows) listings.push(await this.withOwner(await this.owner.toDto(row)));
    return { listings, reasons: REJECT_REASONS };
  }

  async getOne(id: string) {
    const l = await this.dataSource
      .getRepository(Listing)
      .findOne({ where: { id, deletedAt: IsNull() } });
    if (!l) throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Объявление не найдено");
    return { listing: await this.withOwner(await this.owner.toDto(l)), reasons: REJECT_REASONS };
  }

  async decide(
    moderator: AuthUser,
    id: string,
    dto: ModerationDecisionDto,
  ): Promise<OwnerListingDto> {
    const reasons = (dto.reasons ?? []).map((r) => r.trim()).filter(Boolean);
    const comment = (dto.comment ?? "").trim();
    if (dto.decision === "reject" && !reasons.length && comment.length < 5) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.LISTING_REJECT_REASON_REQUIRED,
        "Укажите причину отклонения",
      );
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const l = await manager.getRepository(Listing).findOne({
        where: { id, deletedAt: IsNull() },
        lock: { mode: "pessimistic_write" },
      });
      if (!l) throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Объявление не найдено");
      if (l.ownerId === moderator.id) {
        throw AppException.forbidden(ErrorCode.FORBIDDEN, "Cannot moderate your own listing");
      }
      if (l.status !== ListingStatus.MODERATION) {
        throw AppException.conflict(
          ErrorCode.LISTING_NOT_IN_MODERATION,
          "Объявление не ожидает модерации",
        );
      }

      const key = inputKeyOf(modelInputs(l));
      const modelRow = await this.owner.latestModel(l.id, manager);
      const model = this.owner.modelDto(modelRow, key);
      if (dto.decision === "approve") {
        const check = validateListing(l, model, LISTING_MIN_PHOTOS);
        if (!check.ok) {
          const errors = check.errors[check.firstStep as 0 | 1 | 2];
          throw AppException.conflict(
            model?.stale ? ErrorCode.MODEL3D_STALE : ErrorCode.LISTING_INVALID,
            `Объявление нельзя одобрить: ${Object.values(errors)[0] ?? ""}`,
          );
        }
      }

      await manager.getRepository(ListingModerationLog).save(
        manager.getRepository(ListingModerationLog).create({
          listingId: l.id,
          moderatorId: moderator.id,
          decision: dto.decision === "approve" ? "approved" : "rejected",
          reasons,
          comment,
          modelVersion: model?.version ?? null,
        }),
      );

      l.moderatedBy = moderator.id;
      l.moderatedAt = new Date();
      if (dto.decision === "approve") {
        // Final projection onto the shared contract — what Sanzhar's catalog serves.
        l.status = ListingStatus.PUBLISHED;
        l.publishedAt = new Date();
        l.wasPublished = true;
        l.rejectionReasons = [];
        l.moderatorComment = null;
        l.photoUrls = l.mediaIds.map((m) => MediaService.permanentUrl(m));
        l.coverUrl = l.photoUrls[0] ?? null;
        l.room3d = modelRow
          ? {
              room: { ...modelRow.room },
              fixtures: modelRow.fixtures.map((f) => ({ ...f })),
              source: modelRow.source,
              version: modelRow.version,
              inputKey: modelRow.inputKey,
            }
          : null;
      } else {
        l.status = ListingStatus.REJECTED;
        l.rejectionReasons = reasons;
        l.moderatorComment = comment || null;
      }
      const out = await manager.getRepository(Listing).save(l);
      if (dto.decision === "approve") await this.statsService.ensureRow(out.id, manager);
      return out;
    });

    return this.owner.toDto(saved);
  }
}
