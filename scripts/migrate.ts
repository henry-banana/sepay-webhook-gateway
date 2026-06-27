import "dotenv/config";
import { closePool } from "../src/db/pool";
import { runMigrations } from "../src/db/migrate";

process.env.DATABASE_URL ??= "postgres://postgres:postgres@localhost:5433/sepay_gateway";

try {
  const applied = await runMigrations();
  console.log(JSON.stringify({ applied }));
} finally {
  await closePool();
}
