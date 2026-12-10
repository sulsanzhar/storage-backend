import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";

export const ACCOUNT_RENTALS_PORT = Symbol("ACCOUNT_RENTALS_PORT");

export interface AccountRentalsPort {
  countActiveOrFutureRentals(userId: string): Promise<number>;
}

/**
 * Default integration adapter for Adylzhan's rentals module.
 * Automatically checks the `rentals` table once it exists in the shared database.
 */
@Injectable()
export class DefaultAccountRentalsPort implements AccountRentalsPort {
  constructor(private readonly dataSource: DataSource) {}

  async countActiveOrFutureRentals(userId: string): Promise<number> {
    const check = await this.dataSource.query<Array<{ tbl: string | null }>>(
      "SELECT to_regclass('public.rentals') AS tbl",
    );
    if (!check[0]?.tbl) {
      return 0;
    }

    const rows = await this.dataSource.query<Array<{ cnt: number }>>(
      `
      SELECT COUNT(*)::int AS cnt
      FROM rentals
      WHERE (tenant_id = $1 OR owner_id = $1)
        AND status IN ('PENDING', 'APPROVED', 'CONFIRMED', 'ACTIVE', 'PAID')
        AND (end_date IS NULL OR end_date >= CURRENT_DATE)
      `,
      [userId],
    );

    return rows[0]?.cnt ?? 0;
  }
}
