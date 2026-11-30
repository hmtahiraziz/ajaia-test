import { defineConfig } from "drizzle-kit";

// Only used by `npm run db:generate` to turn schema changes into SQL files.
// Applying migrations goes through scripts/migrate.ts.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
});
