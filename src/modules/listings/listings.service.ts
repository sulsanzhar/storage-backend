import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository, type SelectQueryBuilder } from "typeorm";
import { Listing } from "./entities/listing.entity";
import { ListingStatus } from "./enums/listing-status.enum";

export interface PublishedCatalogFingerprint {
  count: number;
  fingerprint: string;
}

/**
 * Read-only query helpers over the shared `listings` contract.
 * Owner creation, editing, moderation, uploads, and 3D logic belong to Amirzhan's module.
 */
@Injectable()
export class ListingsService {
  constructor(
    @InjectRepository(Listing)
    private readonly listings: Repository<Listing>,
  ) {}

  createPublishedQuery(alias: string): SelectQueryBuilder<Listing> {
    return this.listings
      .createQueryBuilder(alias)
      .where(`${alias}.status = :publishedStatus`, { publishedStatus: ListingStatus.PUBLISHED });
  }

  findPublishedById(id: string): Promise<Listing | null> {
    return this.listings.findOne({
      where: { id, status: ListingStatus.PUBLISHED },
    });
  }

  findPublishedByIds(ids: readonly string[]): Promise<Listing[]> {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }
    return this.listings.find({
      where: {
        id: In([...ids]),
        status: ListingStatus.PUBLISHED,
      },
    });
  }

  findAllPublished(): Promise<Listing[]> {
    return this.listings.find({
      where: { status: ListingStatus.PUBLISHED },
      order: { publishedAt: "DESC", createdAt: "DESC" },
    });
  }

  async getPublishedFingerprint(): Promise<PublishedCatalogFingerprint> {
    const raw = await this.listings
      .createQueryBuilder("l")
      .select("COUNT(l.id)", "count")
      .addSelect("MAX(l.updated_at)", "maxUpdatedAt")
      .where("l.status = :status", { status: ListingStatus.PUBLISHED })
      .getRawOne<{ count?: string; maxUpdatedAt?: string | Date | null }>();

    const count = Number(raw?.count ?? 0);
    const maxUpdated =
      raw?.maxUpdatedAt instanceof Date
        ? raw.maxUpdatedAt.toISOString()
        : (raw?.maxUpdatedAt ?? "none");

    return {
      count,
      fingerprint: `${count}:${maxUpdated}`,
    };
  }
}
