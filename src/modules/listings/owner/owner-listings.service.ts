import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource, type EntityManager, In, IsNull } from "typeorm";
import { AppException } from "../../../common/errors/app.exception";
import { ErrorCode } from "../../../common/errors/error-code";
import type { AuthUser } from "../../../common/types/auth-user";
import { StatsService } from "../../catalog/stats.service";
import { Media, MediaPurpose } from "../../media/entities/media.entity";
import { LISTING_MAX_PHOTOS, LISTING_MIN_PHOTOS } from "../../media/media.rules";
import { type MediaDto, MediaService, type UploadedFileLike } from "../../media/media.service";
import {
  NotificationCategory,
  NotificationKind,
} from "../../notifications/enums/notification.enum";
import { NotificationsService } from "../../notifications/notifications.service";
import { UserRole } from "../../users/enums/user-role.enum";
import { UsersService } from "../../users/users.service";
import { Listing } from "../entities/listing.entity";
import { ListingStatus } from "../enums/listing-status.enum";
import type {
  CreateOwnerListingDto,
  Room3dRequestDto,
  UpdateOwnerListingDto,
} from "./dto/owner-listing.dto";
import { ListingModel } from "./entities/listing-model.entity";
import { ListingModerationLog } from "./entities/listing-moderation-log.entity";
import {
  FormValueError,
  inputKeyOf,
  type ListingCheck,
  modelInputs,
  parseNumber,
  projectColumns,
  sanitizeWizardPatch,
  STEP_TITLES,
  TYPE_LABEL,
  toWizardResponse,
  validateListing,
} from "./owner-form";
import {
  type OwnerListingRentals,
  OWNER_RENTALS_PORT,
  type OwnerRentalsPort,
} from "./owner-rentals.port";
import { roomFromAnalysis, sanitizeCv, validateRoom } from "./room-builder";
import { RoomVisionService } from "./room-vision.service";

const EDITABLE = new Set([
  ListingStatus.DRAFT,
  ListingStatus.REJECTED,
  ListingStatus.PUBLISHED,
  ListingStatus.HIDDEN,
]);
const WIZARD_TYPE_LABEL: Record<string, string> = {
  garage: "гараж",
  pantry: "кладовая или подвал",
  room: "комната",
  box: "мини-склад / бокс",
  container: "контейнер",
};

export interface OwnerModelDto {
  version: number;
  room: ListingModel["room"];
  fixtures: ListingModel["fixtures"];
  source: "ai" | "cv";
  model: string | null;
  aiError: string | null;
  summary: string | null;
  seen: string[];
  inputKey: string;
  stale: boolean;
  createdAt: Date;
}

export interface OwnerListingDto {
  id: string;
  status: ListingStatus;
  ownerId: string;
  form: ReturnType<typeof toWizardResponse>;
  currentStep: number;
  photos: Array<MediaDto & { position: number; isCover: boolean }>;
  coverUrl: string | null;
  model3d: OwnerModelDto | null;
  inputKey: string;
  check: ListingCheck;
  moderation: {
    decision: "approved" | "rejected";
    reasons: string[];
    comment: string;
    moderator: string;
    modelVersion: number | null;
    decidedAt: Date;
  } | null;
  wasPublished: boolean;
  submittedAt: Date | null;
  publishedAt: Date | null;
  hiddenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  insights?: {
    views: number;
    favorites: number;
    requests: Array<{ id: string; name: string; text: string; note: string }>;
    tenant: { userId: string; name: string; until: string | null } | null;
  };
}

/**
 * Amirzhan: owner path from draft to publication.
 * Lifecycle: DRAFT → MODERATION → PUBLISHED | REJECTED; PUBLISHED ⇄ HIDDEN; soft delete.
 * Editing a REJECTED / PUBLISHED / HIDDEN listing returns it to DRAFT, so nothing unmoderated
 * is ever shown in Sanzhar's catalog (which reads only PUBLISHED rows).
 */
@Injectable()
export class OwnerListingsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly mediaService: MediaService,
    private readonly usersService: UsersService,
    private readonly notificationsService: NotificationsService,
    private readonly statsService: StatsService,
    private readonly vision: RoomVisionService,
    @Inject(OWNER_RENTALS_PORT) private readonly rentals: OwnerRentalsPort,
  ) {}

  // ---------- helpers ----------

  private async findOwned(
    manager: EntityManager,
    user: AuthUser,
    id: string,
    lock = false,
  ): Promise<Listing> {
    const listing = await manager.getRepository(Listing).findOne({
      where: { id, deletedAt: IsNull() },
      ...(lock ? { lock: { mode: "pessimistic_write" as const } } : {}),
    });
    // 404 for foreign listings too: no existence leak.
    if (!listing || listing.ownerId !== user.id) {
      throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Объявление не найдено");
    }
    return listing;
  }

  assertEditable(l: Listing): void {
    if (l.status === ListingStatus.MODERATION) {
      throw AppException.conflict(
        ErrorCode.LISTING_LOCKED,
        "Объявление на модерации — редактирование станет доступно после проверки",
      );
    }
    if (!EDITABLE.has(l.status)) {
      throw AppException.conflict(ErrorCode.LISTING_NOT_EDITABLE, "Это объявление нельзя изменить");
    }
  }

  /** Any content change on a non-draft listing sends it back to draft. */
  private backToDraft(l: Listing): void {
    if (l.status !== ListingStatus.DRAFT) {
      l.status = ListingStatus.DRAFT;
      l.rightsConfirmedAt = null;
      l.hiddenAt = null;
    }
  }

  private syncPhotoColumns(l: Listing): void {
    l.photoUrls = l.mediaIds.map((id) => MediaService.permanentUrl(id));
    l.coverUrl = l.photoUrls[0] ?? null;
  }

  async latestModel(
    listingId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ListingModel | null> {
    return manager
      .getRepository(ListingModel)
      .findOne({ where: { listingId }, order: { version: "DESC" } });
  }

  modelDto(m: ListingModel | null, currentKey: string): OwnerModelDto | null {
    if (!m) return null;
    return {
      version: m.version,
      room: m.room,
      fixtures: m.fixtures,
      source: m.source,
      model: m.aiModel,
      aiError: m.aiError,
      summary: m.summary,
      seen: m.seen,
      inputKey: m.inputKey,
      stale: m.inputKey !== currentKey,
      createdAt: m.createdAt,
    };
  }

  async toDto(
    l: Listing,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<OwnerListingDto> {
    const mediaRows = l.mediaIds.length
      ? await manager
          .getRepository(Media)
          .find({ where: { id: In(l.mediaIds), deletedAt: IsNull() } })
      : [];
    const byId = new Map(mediaRows.map((m) => [m.id, m]));
    const photos = l.mediaIds
      .map((id) => byId.get(id))
      .filter((m): m is Media => Boolean(m))
      .map((m, i) => ({ ...this.mediaService.toDto(m, true), position: i, isCover: i === 0 }));

    const key = inputKeyOf(modelInputs(l));
    const model = this.modelDto(await this.latestModel(l.id, manager), key);
    const lastLog = await manager.getRepository(ListingModerationLog).findOne({
      where: { listingId: l.id },
      order: { createdAt: "DESC" },
      relations: { moderator: true },
    });

    return {
      id: l.id,
      status: l.status,
      ownerId: l.ownerId,
      form: toWizardResponse(l),
      currentStep: l.draftStep,
      photos,
      coverUrl: photos[0]?.url ?? l.coverUrl ?? null,
      model3d: model,
      inputKey: key,
      check: validateListing(l, model, LISTING_MIN_PHOTOS),
      moderation: lastLog
        ? {
            decision: lastLog.decision,
            reasons: lastLog.reasons,
            comment: lastLog.comment,
            moderator: lastLog.moderator ? `Модератор ${lastLog.moderator.firstName}` : "Модератор",
            modelVersion: lastLog.modelVersion,
            decidedAt: lastLog.createdAt,
          }
        : null,
      wasPublished: l.wasPublished,
      submittedAt: l.submittedAt,
      publishedAt: l.publishedAt,
      hiddenAt: l.hiddenAt,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
    };
  }

  private applyPatch(
    l: Listing,
    patch: { form?: Record<string, unknown>; currentStep?: number },
  ): boolean {
    let sanitized: ReturnType<typeof sanitizeWizardPatch>;
    try {
      sanitized = sanitizeWizardPatch(patch.form ?? {});
    } catch (error) {
      if (error instanceof FormValueError) {
        throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.LISTING_INVALID, error.message, {
          field: error.field,
        });
      }
      throw error;
    }
    const nextForm = { ...l.wizardForm, ...sanitized.form };
    const nextContacts = { ...l.ownerContacts, ...sanitized.contacts };
    const changed =
      JSON.stringify(nextForm) !== JSON.stringify(l.wizardForm) ||
      JSON.stringify(nextContacts) !== JSON.stringify(l.ownerContacts);
    l.wizardForm = nextForm;
    l.ownerContacts = nextContacts;
    if (patch.currentStep !== undefined) l.draftStep = patch.currentStep;
    Object.assign(l, projectColumns(l.id, l.wizardForm, l.ownerContacts));
    return changed;
  }

  // ---------- wizard ----------

  async create(user: AuthUser, dto: CreateOwnerListingDto): Promise<OwnerListingDto> {
    const profile = await this.usersService.getById(user.id);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Listing);
      const l = repo.create({
        ownerId: user.id,
        status: ListingStatus.DRAFT,
        wizardForm: {},
        ownerContacts: {
          owner: `${profile.firstName} ${profile.lastName}`.trim(),
          phone: profile.phone ?? "",
          email: profile.email,
          hours: "09:00 – 21:00, ежедневно",
          channels: ["chat"],
          access: "code",
          hidePhone: true,
        },
        mediaIds: [],
        draftStep: 0,
      });
      // id is needed for stable coordinates — save once, then project.
      Object.assign(l, projectColumns("new", {}, l.ownerContacts));
      const saved = await repo.save(l);
      this.applyPatch(saved, { form: dto.form, currentStep: dto.currentStep ?? 0 });
      return this.toDto(await repo.save(saved), manager);
    });
  }

  async listMine(user: AuthUser): Promise<OwnerListingDto[]> {
    const rows = await this.dataSource.getRepository(Listing).find({
      where: { ownerId: user.id, deletedAt: IsNull() },
      order: { updatedAt: "DESC" },
    });
    const ids = rows.map((r) => r.id);
    const [stats, rentals] = await Promise.all([
      this.statsService.getStatsMap(ids),
      this.rentals.getOwnerListingRentals(ids).catch(() => new Map<string, OwnerListingRentals>()),
    ]);
    const out: OwnerListingDto[] = [];
    for (const row of rows) {
      const dto = await this.toDto(row);
      const s = stats.get(row.id);
      const r = rentals.get(row.id);
      dto.insights = {
        views: s?.viewsCount ?? 0,
        favorites: s?.favoritesCount ?? 0,
        requests: r?.requests ?? [],
        tenant: r?.tenant ?? null,
      };
      out.push(dto);
    }
    return out;
  }

  async getMine(user: AuthUser, id: string): Promise<OwnerListingDto> {
    const l = await this.findOwned(this.dataSource.manager, user, id);
    return this.toDto(l);
  }

  async update(user: AuthUser, id: string, dto: UpdateOwnerListingDto): Promise<OwnerListingDto> {
    return this.dataSource.transaction(async (manager) => {
      const l = await this.findOwned(manager, user, id, true);
      this.assertEditable(l);
      let changed = this.applyPatch(l, dto);

      if (dto.photos) {
        const ids = [...new Set(dto.photos)];
        const unknown = ids.filter((m) => !l.mediaIds.includes(m));
        if (unknown.length) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.LISTING_UNKNOWN_PHOTO,
            "Фото не принадлежит этому объявлению",
            { mediaIds: unknown },
          );
        }
        // Listed photos first in the given order; the rest keep their order at the end.
        const order = [...ids, ...l.mediaIds.filter((m) => !ids.includes(m))];
        if (order.some((m, i) => m !== l.mediaIds[i])) {
          l.mediaIds = order;
          changed = true;
        }
      }
      if (changed) this.backToDraft(l);
      this.syncPhotoColumns(l);
      return this.toDto(await manager.getRepository(Listing).save(l), manager);
    });
  }

  // ---------- photos ----------

  async attachPhoto(
    user: AuthUser,
    listingId: string,
    file: UploadedFileLike | undefined,
    replaceMediaId?: string,
  ): Promise<{
    media: MediaDto & { position: number; replaced: string | null };
    listingStatus: ListingStatus;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const l = await this.findOwned(manager, user, listingId, true);
      this.assertEditable(l);
      let position = l.mediaIds.length;
      if (replaceMediaId) {
        position = l.mediaIds.indexOf(replaceMediaId);
        if (position < 0)
          throw AppException.notFound(
            ErrorCode.MEDIA_NOT_FOUND,
            "Заменяемое фото не найдено в объявлении",
          );
      } else if (l.mediaIds.length >= LISTING_MAX_PHOTOS) {
        throw AppException.conflict(
          ErrorCode.LISTING_TOO_MANY_PHOTOS,
          `Максимум ${LISTING_MAX_PHOTOS} фото в объявлении`,
        );
      }

      const media = await this.mediaService.save(
        { ownerId: user.id, purpose: MediaPurpose.LISTING, listingId: l.id, file },
        manager,
      );
      const next = [...l.mediaIds];
      if (replaceMediaId) {
        next[position] = media.id;
        await this.mediaService.remove(replaceMediaId, manager);
      } else {
        next.push(media.id);
      }
      l.mediaIds = next;
      this.backToDraft(l);
      this.syncPhotoColumns(l);
      const saved = await manager.getRepository(Listing).save(l);
      return {
        media: {
          ...this.mediaService.toDto(media, true),
          position,
          replaced: replaceMediaId ?? null,
        },
        listingStatus: saved.status,
      };
    });
  }

  /** Detaches a listing photo (DELETE /media/:id). */
  async detachPhoto(user: AuthUser, media: Media): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      if (media.listingId) {
        const l = await this.findOwned(manager, user, media.listingId, true);
        this.assertEditable(l);
        if (l.mediaIds.includes(media.id)) {
          l.mediaIds = l.mediaIds.filter((m) => m !== media.id);
          this.backToDraft(l);
          this.syncPhotoColumns(l);
          await manager.getRepository(Listing).save(l);
        }
      }
      await this.mediaService.remove(media.id, manager);
    });
  }

  // ---------- 3D ----------

  async generateModel(
    user: AuthUser,
    dto: Room3dRequestDto,
  ): Promise<{ model3d: OwnerModelDto; listingStatus: ListingStatus }> {
    // 1) Check ownership & inputs before the slow AI call; inputs are read from the DB, not the client.
    const pre = await this.findOwned(this.dataSource.manager, user, dto.listingId);
    this.assertEditable(pre);
    const inputs = modelInputs(pre);
    if (!pre.wizardForm.type || !((inputs.area ?? 0) > 0)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.MODEL3D_INPUTS_MISSING,
        "Сначала укажите тип и площадь на шаге 1",
        { step: 0 },
      );
    }
    if (pre.mediaIds.length < LISTING_MIN_PHOTOS) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.MODEL3D_INPUTS_MISSING,
        `Загрузите минимум ${LISTING_MIN_PHOTOS} фото — сейчас ${pre.mediaIds.length}`,
        { step: 2 },
      );
    }

    const cv = sanitizeCv(dto.cv);
    const images = dto.images ?? [];
    const vision = images.length
      ? await this.vision.analyze({
          images,
          type: WIZARD_TYPE_LABEL[pre.wizardForm.type] ?? "помещение",
          area: inputs.area ?? 0,
          height: inputs.height ?? 0,
        })
      : { ai: null, aiError: "no_images" };

    const { room, fixtures } = roomFromAnalysis({
      wizardType: pre.wizardForm.type,
      area: inputs.area ?? 0,
      height: inputs.height,
      cv,
      ai: vision.ai,
    });
    if (!validateRoom(room, fixtures)) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.MODEL3D_INVALID,
        "Не удалось построить корректную модель — попробуйте другие фото",
      );
    }

    // 2) Save a new version only if the inputs did not change while we were analysing.
    return this.dataSource.transaction(async (manager) => {
      const l = await this.findOwned(manager, user, dto.listingId, true);
      this.assertEditable(l);
      const key = inputKeyOf(modelInputs(l));
      if (key !== inputKeyOf(inputs)) {
        throw AppException.conflict(
          ErrorCode.MODEL3D_INPUTS_CHANGED,
          "Фото или размеры изменились во время генерации — запустите ещё раз",
        );
      }
      const prev = await this.latestModel(l.id, manager);
      const repo = manager.getRepository(ListingModel);
      const saved = await repo.save(
        repo.create({
          listingId: l.id,
          version: (prev?.version ?? 0) + 1,
          inputKey: key,
          inputs: { ...inputs },
          room,
          fixtures,
          source: vision.ai ? "ai" : "cv",
          aiModel: vision.ai ? (vision.model ?? null) : null,
          aiError: vision.ai ? null : (vision.aiError ?? "ИИ недоступен"),
          summary: vision.ai?.summary || null,
          seen: vision.ai?.objects ?? [],
          createdBy: user.id,
        }),
      );
      // The catalog payload: same room + shelves for every browser.
      l.room3d = {
        room: { ...room },
        fixtures: fixtures.map((f) => ({ ...f })),
        source: saved.source,
        version: saved.version,
        inputKey: key,
      };
      this.backToDraft(l);
      const savedListing = await manager.getRepository(Listing).save(l);
      return { model3d: this.modelDto(saved, key)!, listingStatus: savedListing.status };
    });
  }

  // ---------- lifecycle ----------

  async submit(user: AuthUser, id: string, confirmRights: boolean): Promise<OwnerListingDto> {
    const dto = await this.dataSource.transaction(async (manager) => {
      const l = await this.findOwned(manager, user, id, true);
      if (l.status === ListingStatus.MODERATION) {
        throw AppException.conflict(
          ErrorCode.LISTING_ALREADY_SUBMITTED,
          "Объявление уже на модерации",
        );
      }
      if (l.status !== ListingStatus.DRAFT && l.status !== ListingStatus.REJECTED) {
        throw AppException.conflict(
          ErrorCode.LISTING_NOTHING_TO_SUBMIT,
          "Объявление уже опубликовано — измените его, чтобы отправить повторно",
        );
      }
      const key = inputKeyOf(modelInputs(l));
      const model = this.modelDto(await this.latestModel(l.id, manager), key);
      const check = validateListing(l, model, LISTING_MIN_PHOTOS);
      if (!check.ok) {
        const step = check.firstStep as 0 | 1 | 2;
        const errors = check.errors[step];
        const code = errors.model3d
          ? model?.stale
            ? ErrorCode.MODEL3D_STALE
            : ErrorCode.MODEL3D_REQUIRED
          : ErrorCode.LISTING_INVALID;
        throw new AppException(
          code === ErrorCode.LISTING_INVALID ? HttpStatus.BAD_REQUEST : HttpStatus.CONFLICT,
          code,
          Object.values(errors)[0] ?? "Проверьте данные",
          { step, errors },
        );
      }
      if (!confirmRights) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.LISTING_RIGHTS_NOT_CONFIRMED,
          "Подтвердите право сдавать помещение",
          {
            step: 3,
            errors: { confirm: "Подтвердите право сдавать помещение" },
          },
        );
      }
      l.status = ListingStatus.MODERATION;
      l.submittedAt = new Date();
      l.rightsConfirmedAt = new Date();
      l.draftStep = 3;
      l.rejectionReasons = [];
      l.moderatorComment = null;
      this.syncPhotoColumns(l);
      return this.toDto(await manager.getRepository(Listing).save(l), manager);
    });

    // Notify all MODERATOR and ADMIN accounts that a listing arrived in moderation queue
    try {
      const [moderators, admins] = await Promise.all([
        this.usersService.findByRole(UserRole.MODERATOR),
        this.usersService.findByRole(UserRole.ADMIN),
      ]);
      const recipientIds = Array.from(new Set([...moderators, ...admins].map((u) => u.id)));
      if (recipientIds.length > 0) {
        await this.notificationsService.emitDomainEvent({
          eventId: `listing-submitted:${dto.id}:${dto.submittedAt?.getTime() ?? Date.now()}`,
          eventType: "listing.submitted",
          sourceModule: "owner-listings",
          targetUserIds: recipientIds,
          notification: {
            kind: NotificationKind.SYSTEM,
            category: NotificationCategory.LISTINGS,
            title: "Новое объявление на модерации",
            body: dto.form.title || "Проверьте новое объявление в очереди модерации",
            actionLabel: "Открыть модерацию",
            actionTo: "/moderation",
            actionPrimary: true,
          },
        });
      }
    } catch {
      // Do not fail submission if notification dispatch fails
    }

    return dto;
  }

  async hide(user: AuthUser, id: string): Promise<OwnerListingDto> {
    const repo = this.dataSource.getRepository(Listing);
    const l = await this.findOwned(this.dataSource.manager, user, id);
    if (l.status !== ListingStatus.PUBLISHED) {
      throw AppException.conflict(
        ErrorCode.LISTING_NOT_PUBLISHED,
        "Скрыть можно только опубликованное объявление",
      );
    }
    l.status = ListingStatus.HIDDEN;
    l.hiddenAt = new Date();
    return this.toDto(await repo.save(l));
  }

  async republish(user: AuthUser, id: string): Promise<OwnerListingDto> {
    const repo = this.dataSource.getRepository(Listing);
    const l = await this.findOwned(this.dataSource.manager, user, id);
    if (l.status !== ListingStatus.HIDDEN) {
      throw AppException.conflict(
        ErrorCode.LISTING_NOT_HIDDEN,
        "Повторно опубликовать можно только скрытое объявление",
      );
    }
    l.status = ListingStatus.PUBLISHED;
    l.hiddenAt = null;
    return this.toDto(await repo.save(l));
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const repo = this.dataSource.getRepository(Listing);
    const l = await this.findOwned(this.dataSource.manager, user, id);
    if (await this.rentals.hasActiveRental(l.id)) {
      throw AppException.conflict(
        ErrorCode.LISTING_HAS_ACTIVE_RENTAL,
        "Нельзя удалить объявление с активной или будущей арендой",
      );
    }
    l.status = ListingStatus.HIDDEN;
    l.deletedAt = new Date();
    await repo.save(l);
  }

  /** Owner/moderator preview in the shape of Sanzhar's public ListingDetail (subset). */
  async preview(user: AuthUser, id: string, asModerator: boolean) {
    const manager = this.dataSource.manager;
    const l = asModerator
      ? await manager.getRepository(Listing).findOne({ where: { id, deletedAt: IsNull() } })
      : await this.findOwned(manager, user, id);
    if (!l) throw AppException.notFound(ErrorCode.LISTING_NOT_FOUND, "Объявление не найдено");
    const dto = await this.toDto(l, manager);
    const owner = await this.usersService.getById(l.ownerId);
    const model = dto.model3d;
    return {
      id: l.id,
      title: l.title || "Название объекта",
      description: l.description,
      type: l.type,
      area: l.area,
      ceilingHeight: l.ceilingHeight,
      city: l.city,
      district: l.district,
      address: l.address,
      lat: l.lat,
      lng: l.lng,
      price: l.priceMonthly,
      minTermMonths: l.minTermMonths,
      amenities: l.amenities,
      access: l.accessType,
      verified: l.verified,
      instant: l.instantBooking,
      coverUrl: dto.coverUrl,
      photoUrls: dto.photos.map((p) => p.url),
      room3d: model
        ? {
            room: model.room,
            fixtures: model.fixtures,
            source: model.source,
            version: model.version,
          }
        : null,
      publishedAt: l.publishedAt,
      owner: {
        id: owner.id,
        firstName: owner.firstName,
        lastNameInitial: owner.lastName ? `${owner.lastName[0]}.` : "",
        avatarUrl: owner.avatarUrl,
        memberSince: owner.createdAt,
        phoneVerified: Boolean(owner.phone),
      },
      stats: { viewsCount: 0, favoritesCount: 0, reviewsCount: 0, rating: null, isDemo: false },
      priceEstimate: null,
      availableFrom: null,
      preview: true,
      status: l.status,
      typeLabel: TYPE_LABEL[l.wizardForm.type ?? ""] ?? null,
      areaInput: parseNumber(l.wizardForm.area),
      steps: STEP_TITLES,
    };
  }
}
