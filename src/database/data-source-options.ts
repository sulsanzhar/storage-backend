import { join } from "node:path";
import type { DataSourceOptions } from "typeorm";

/**
 * Shared by the Nest app and the TypeORM CLI so migrations always see the same entities.
 * Globs resolve from this file, so they work both from `src/` (ts-node) and `dist/` (compiled).
 */
export function buildDataSourceOptions(url: string): DataSourceOptions {
  return {
    type: "postgres",
    url,
    // gen_random_uuid() is built into PostgreSQL 13+, unlike uuid_generate_v4() from uuid-ossp.
    uuidExtension: "pgcrypto",
    entities: [join(__dirname, "..", "**", "*.entity.{ts,js}")],
    migrations: [join(__dirname, "migrations", "*.{ts,js}")],
    // The schema is changed only through migrations, never synchronized automatically.
    synchronize: false,
  };
}
