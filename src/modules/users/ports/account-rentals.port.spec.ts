import type { DataSource } from "typeorm";
import { DefaultAccountRentalsPort } from "./account-rentals.port";

describe("DefaultAccountRentalsPort", () => {
  it("queries rentals using valid RentalStatus values UPCOMING and ACTIVE", async () => {
    const query = jest
      .fn<Promise<unknown[]>, [string, unknown[]?]>()
      .mockResolvedValueOnce([{ tbl: "rentals" }])
      .mockResolvedValueOnce([{ cnt: 2 }]);
    const port = new DefaultAccountRentalsPort({ query } as unknown as DataSource);

    const count = await port.countActiveOrFutureRentals("user-1");

    expect(count).toBe(2);
    expect(query).toHaveBeenCalledTimes(2);
    const secondSql = query.mock.calls[1]?.[0] ?? "";
    expect(secondSql).toContain("'UPCOMING', 'ACTIVE'");
    expect(secondSql).not.toContain("PENDING");
  });

  it("returns 0 when rentals table does not exist", async () => {
    const query = jest.fn().mockResolvedValueOnce([{ tbl: null }]);
    const port = new DefaultAccountRentalsPort({ query } as unknown as DataSource);

    await expect(port.countActiveOrFutureRentals("user-1")).resolves.toBe(0);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
