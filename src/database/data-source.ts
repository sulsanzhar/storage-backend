import "dotenv/config";
import { DataSource } from "typeorm";
import { buildDataSourceOptions } from "./data-source-options";

const url = process.env["DATABASE_URL"];
if (!url) {
  throw new Error("DATABASE_URL is not set");
}

/** Used only by the TypeORM CLI (migrations) and the seed script. */
export default new DataSource(buildDataSourceOptions(url));
