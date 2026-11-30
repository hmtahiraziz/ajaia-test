/**
 * Environment access in one place. Everything is read lazily (at call time)
 * so `next build` never fails on configuration that only exists at runtime.
 */

const LOCAL_DATABASE_URL = "file:./data/local.db";
const DEV_SESSION_SECRET = "dev-only-session-secret-do-not-use-in-production";

export type DatabaseConfig = { url: string; authToken?: string };

export function getDatabaseConfig(): DatabaseConfig {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) {
    return { url, authToken: process.env.TURSO_AUTH_TOKEN };
  }
  // Vercel's filesystem is read-only and not shared between invocations, so a
  // local SQLite file can never work there. Fail loudly instead of silently
  // losing data.
  if (process.env.VERCEL) {
    throw new Error(
      "TURSO_DATABASE_URL is not set. A hosted libSQL database is required on Vercel.",
    );
  }
  return { url: LOCAL_DATABASE_URL };
}

export function getSessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 32) {
    return new TextEncoder().encode(secret);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET must be set to a random string of at least 32 characters in production.",
    );
  }
  return new TextEncoder().encode(DEV_SESSION_SECRET);
}
