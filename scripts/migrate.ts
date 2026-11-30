import { createDb } from "../src/lib/db/client";
import { runMigrations } from "../src/lib/db/migrate";
import { describeDatabase, prepareDatabaseConfig } from "./load-env";

async function main() {
  const config = prepareDatabaseConfig();
  await runMigrations(createDb(config));
  console.log(`Migrations applied to ${describeDatabase(config.url)}`);
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
