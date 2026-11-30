import fs from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { getDatabaseConfig } from "../src/lib/env";

/**
 * Loads `.env*` the same way Next.js does and makes sure the folder for a
 * local SQLite file exists. Returns the resolved database config.
 */
export function prepareDatabaseConfig() {
  loadEnvConfig(process.cwd());
  const config = getDatabaseConfig();
  if (config.url.startsWith("file:")) {
    const filePath = config.url.slice("file:".length);
    fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }
  return config;
}

/** Host only, so a token in the URL can never be printed. */
export function describeDatabase(url: string): string {
  if (url.startsWith("file:")) return url;
  try {
    return new URL(url).host;
  } catch {
    return "remote database";
  }
}
