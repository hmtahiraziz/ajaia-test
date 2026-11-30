import { createDb } from "../src/lib/db/client";
import { seedDatabase } from "../src/lib/db/seed";
import { DEMO_USERS } from "../src/lib/demo-accounts";
import { describeDatabase, prepareDatabaseConfig } from "./load-env";

async function main() {
  const config = prepareDatabaseConfig();
  await seedDatabase(createDb(config));
  console.log(
    `Seeded ${DEMO_USERS.length} demo users into ${describeDatabase(config.url)}`,
  );
}

main().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
