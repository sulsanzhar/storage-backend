import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { config } from "dotenv";
config({ quiet: true });

async function run() {
  const connection = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!connection) throw new Error("Set TEST_DATABASE_URL to a local PostgreSQL URL");
  const url = new URL(connection);
  url.searchParams.delete("schema");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.search) {
    throw new Error("Set TEST_DATABASE_URL to a local PostgreSQL URL without query parameters");
  }
  url.pathname = "/postgres";
  const client = new Client({ connectionString: url.href });
  const name = "storage_e2e_" + randomUUID().replaceAll("-", "");
  await client.connect();
  try {
    await client.query(`CREATE DATABASE "${name}"`);
    try {
      url.pathname = "/" + name;
      const result = spawnSync(
        process.execPath,
        [
          require.resolve("jest/bin/jest"),
          "--config",
          "./test/jest-e2e.json",
          "--runInBand",
          ...process.argv.slice(2).filter((arg) => arg !== "--runInBand"),
        ],
        {
          stdio: "inherit",
          env: {
            ...process.env,
            NODE_ENV: "test",
            UPLOAD_DIR: join(tmpdir(), name),
            TEST_PROVIDERS_MODE: "sandbox",
            DATABASE_URL: url.href,
            DEMO_PAYMENTS_ENABLED: "true",
          },
        },
      );
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    } finally {
      await client.query(`DROP DATABASE "${name}"`);
    }
  } finally {
    await client.end();
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "E2E setup failed");
  process.exitCode = 1;
});
