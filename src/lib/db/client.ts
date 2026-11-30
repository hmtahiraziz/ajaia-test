import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { getDatabaseConfig, type DatabaseConfig } from "@/lib/env";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

export function createDb(config: DatabaseConfig): Db {
  return drizzle(createClient(config), { schema });
}

// Reuse one client across hot reloads in dev and across warm invocations in prod.
const globalForDb = globalThis as typeof globalThis & { __appDb?: Db };

export function getDb(): Db {
  globalForDb.__appDb ??= createDb(getDatabaseConfig());
  return globalForDb.__appDb;
}
