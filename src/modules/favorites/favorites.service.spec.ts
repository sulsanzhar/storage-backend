import type { DataSource, Repository } from "typeorm";
import { ErrorCode } from "../../common/errors/error-code";
import type { StatsService } from "../catalog/stats.service";
import type { ListingsService } from "../listings/listings.service";
import type { PricingService } from "../pricing/pricing.service";
import type { Favorite } from "./entities/favorite.entity";
import { FavoritesService } from "./favorites.service";

describe("FavoritesService", () => {
  const userId = "00000000-0000-4000-8000-000000000100";
  const listingId = "00000000-0000-4000-8000-000000000001";

  it("throws LISTING_NOT_FOUND when adding an unpublished or missing listing", async () => {
    const favoritesRepo = {} as Repository<Favorite>;
    const listingsService = {
      findPublishedById: jest.fn().mockResolvedValue(null),
    } as unknown as ListingsService;
    const statsService = { adjustFavoritesCount: jest.fn() } as unknown as StatsService;
    const pricingService = {} as PricingService;
    const dataSource = {} as DataSource;

    const service = new FavoritesService(
      favoritesRepo,
      listingsService,
      statsService,
      pricingService,
      dataSource,
    );

    await expect(service.addFavorite(userId, listingId)).rejects.toMatchObject({
      response: { code: ErrorCode.LISTING_NOT_FOUND },
    });
  });

  it("is idempotent on addFavorite and only increments stats when a new row is inserted", async () => {
    const inserted = new Set<string>();

    const txRepo = {
      createQueryBuilder: jest.fn(() => {
        let key = "";
        const qb: {
          insert: jest.Mock;
          into: jest.Mock;
          values: jest.Mock;
          orIgnore: jest.Mock;
          returning: jest.Mock;
          execute: jest.Mock;
        } = {
          insert: jest.fn(),
          into: jest.fn(),
          values: jest.fn((v: { userId: string; listingId: string }) => {
            key = `${v.userId}:${v.listingId}`;
            return qb;
          }),
          orIgnore: jest.fn(),
          returning: jest.fn(),
          execute: jest.fn(() => {
            if (inserted.has(key)) {
              return Promise.resolve({ raw: [] });
            }
            inserted.add(key);
            return Promise.resolve({ raw: [{ id: "fav-1" }] });
          }),
        };
        qb.insert.mockReturnValue(qb);
        qb.into.mockReturnValue(qb);
        qb.orIgnore.mockReturnValue(qb);
        qb.returning.mockReturnValue(qb);
        return qb;
      }),
    };

    const listingsService = {
      findPublishedById: jest.fn().mockResolvedValue({ id: listingId }),
    } as unknown as ListingsService;
    const statsService = {
      adjustFavoritesCount: jest.fn().mockResolvedValue(undefined),
    } as unknown as StatsService;
    const dataSource = {
      transaction: jest.fn((cb: (m: { getRepository: () => typeof txRepo }) => unknown) =>
        cb({ getRepository: () => txRepo }),
      ),
    } as unknown as DataSource;

    const service = new FavoritesService(
      {} as Repository<Favorite>,
      listingsService,
      statsService,
      {} as PricingService,
      dataSource,
    );

    await service.addFavorite(userId, listingId);
    await service.addFavorite(userId, listingId);

    expect(statsService.adjustFavoritesCount).toHaveBeenCalledTimes(1);
    expect(statsService.adjustFavoritesCount).toHaveBeenCalledWith(listingId, 1, expect.anything());
  });

  it("is idempotent on removeFavorite and only decrements stats when a row existed", async () => {
    const deleteMock = jest
      .fn()
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 0 });
    const txRepo = { delete: deleteMock };

    const statsService = {
      adjustFavoritesCount: jest.fn().mockResolvedValue(undefined),
    } as unknown as StatsService;
    const dataSource = {
      transaction: jest.fn((cb: (m: { getRepository: () => typeof txRepo }) => unknown) =>
        cb({ getRepository: () => txRepo }),
      ),
    } as unknown as DataSource;

    const service = new FavoritesService(
      {} as Repository<Favorite>,
      {} as ListingsService,
      statsService,
      {} as PricingService,
      dataSource,
    );

    await service.removeFavorite(userId, listingId);
    await service.removeFavorite(userId, listingId);

    expect(statsService.adjustFavoritesCount).toHaveBeenCalledTimes(1);
    expect(statsService.adjustFavoritesCount).toHaveBeenCalledWith(
      listingId,
      -1,
      expect.anything(),
    );
  });
});
