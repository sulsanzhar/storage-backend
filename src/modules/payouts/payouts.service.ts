import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../../config/env";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import { Rental } from "../rentals/entities/rental.entity";
import type {
  CreatePayoutMethodDto,
  PayoutMethodResponseDto,
  PayoutResponseDto,
} from "./dto/payout.dto";
import { PayoutMethod } from "./entities/payout-method.entity";
import { Payout } from "./entities/payout.entity";
import { PayoutStatus } from "./enums/payout-status.enum";

const KZ_IBAN_REGEX = /^KZ[0-9]{18}$/;

@Injectable()
export class PayoutsService {
  constructor(
    @InjectRepository(PayoutMethod)
    private readonly methodsRepo: Repository<PayoutMethod>,
    @InjectRepository(Payout)
    private readonly payoutsRepo: Repository<Payout>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async listMethods(userId: string): Promise<PayoutMethodResponseDto[]> {
    const rows = await this.methodsRepo.find({
      where: { userId },
      order: { isDefault: "DESC", createdAt: "DESC" },
    });
    return rows.map((m) => this.toMethodDto(m));
  }

  async addMethod(userId: string, dto: CreatePayoutMethodDto): Promise<PayoutMethodResponseDto> {
    const normalizedIban = dto.iban.replace(/\s+/g, "").toUpperCase();
    if (!KZ_IBAN_REGEX.test(normalizedIban)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PAYOUT_INVALID_IBAN,
        "IBAN must match KZ format (KZ + 18 digits)",
      );
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const existingCount = await manager.count(PayoutMethod, { where: { userId } });
      const makeDefault = Boolean(dto.isDefault) || existingCount === 0;

      if (makeDefault) {
        await manager.update(PayoutMethod, { userId }, { isDefault: false });
      }

      const entity = manager.create(PayoutMethod, {
        userId,
        iban: normalizedIban,
        bankName: dto.bankName.trim(),
        recipientName: dto.recipientName.trim(),
        isDefault: makeDefault,
      });

      return manager.save(PayoutMethod, entity);
    });

    return this.toMethodDto(saved);
  }

  async setDefaultMethod(userId: string, methodId: string): Promise<PayoutMethodResponseDto> {
    const method = await this.methodsRepo.findOne({ where: { id: methodId, userId } });
    if (!method) {
      throw AppException.notFound(ErrorCode.PAYOUT_METHOD_NOT_FOUND, "Payout method not found");
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(PayoutMethod, { userId }, { isDefault: false });
      await manager.update(PayoutMethod, { id: methodId, userId }, { isDefault: true });
    });

    method.isDefault = true;
    return this.toMethodDto(method);
  }

  async deleteMethod(userId: string, methodId: string): Promise<void> {
    const method = await this.methodsRepo.findOne({ where: { id: methodId, userId } });
    if (!method) {
      throw AppException.notFound(ErrorCode.PAYOUT_METHOD_NOT_FOUND, "Payout method not found");
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(PayoutMethod, { id: methodId, userId });
      if (method.isDefault) {
        const next = await manager.findOne(PayoutMethod, {
          where: { userId },
          order: { createdAt: "DESC" },
        });
        if (next) {
          next.isDefault = true;
          await manager.save(PayoutMethod, next);
        }
      }
    });
  }

  async listOwnerPayouts(ownerId: string): Promise<PayoutResponseDto[]> {
    const rows = await this.payoutsRepo.find({
      where: { ownerId },
      order: { heldAt: "DESC" },
    });
    return rows.map((p) => this.toPayoutDto(p));
  }

  async releasePayoutForRental(ownerId: string, rentalId: string): Promise<PayoutResponseDto> {
    if (
      !this.config.get("DEMO_PAYMENTS_ENABLED", { infer: true }) ||
      this.config.get("NODE_ENV", { infer: true }) === "production"
    ) {
      throw AppException.conflict(
        ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE,
        "Payout provider is not configured",
      );
    }
    const payout = await this.payoutsRepo.findOne({ where: { rentalId, ownerId } });
    if (!payout) {
      throw AppException.notFound(ErrorCode.RENTAL_NOT_FOUND, "Payout for rental not found");
    }

    if (payout.status === PayoutStatus.PAID_OUT) {
      return this.toPayoutDto(payout);
    }

    const rental = await this.dataSource.getRepository(Rental).findOne({ where: { id: rentalId } });
    const today = new Date().toISOString().slice(0, 10);
    if (rental && String(rental.startDate).slice(0, 10) > today) {
      throw AppException.conflict(
        ErrorCode.PAYOUT_NOT_READY,
        "Payout can be released after check-in date",
      );
    }

    const defaultMethod = await this.methodsRepo.findOne({
      where: { userId: ownerId, isDefault: true },
    });
    if (!defaultMethod) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PAYOUT_METHOD_NOT_FOUND,
        "Add a default payout method before releasing payout",
      );
    }

    payout.payoutMethodId = defaultMethod.id;
    payout.status = PayoutStatus.PAID_OUT;
    payout.releasedAt = new Date();
    const saved = await this.payoutsRepo.save(payout);
    return this.toPayoutDto(saved);
  }

  private toMethodDto(m: PayoutMethod): PayoutMethodResponseDto {
    return {
      id: m.id,
      iban: m.iban,
      bankName: m.bankName,
      recipientName: m.recipientName,
      isDefault: m.isDefault,
      createdAt: m.createdAt.toISOString(),
    };
  }

  private toPayoutDto(p: Payout): PayoutResponseDto {
    return {
      id: p.id,
      rentalId: p.rentalId,
      payoutMethodId: p.payoutMethodId,
      grossAmount: p.grossAmount,
      platformFee: p.platformFee,
      netAmount: p.netAmount,
      status: p.status,
      heldAt: p.heldAt.toISOString(),
      releasedAt: p.releasedAt ? p.releasedAt.toISOString() : null,
    };
  }
}
