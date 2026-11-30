import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDb, type Db } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { users } from "@/lib/db/schema";

export type TestDb = { db: Db; cleanup: () => void };

/**
 * A real libSQL database in a temp file with the production migrations
 * applied, so tests exercise the same SQL the app runs.
 */
export async function createTestDb(): Promise<TestDb> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ajaia-docs-test-"));
  const db = createDb({ url: `file:${path.join(dir, "test.db")}` });
  await runMigrations(db);
  return { db, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

export const ALICE = "user_alice";
export const BOB = "user_bob";
export const CAROL = "user_carol";

export async function insertTestUsers(db: Db): Promise<void> {
  const createdAt = new Date();
  await db.insert(users).values(
    [
      { id: ALICE, name: "Alice", email: "alice@example.com" },
      { id: BOB, name: "Bob", email: "bob@example.com" },
      { id: CAROL, name: "Carol", email: "carol@example.com" },
    ].map((user) => ({ ...user, passwordHash: "not-used-in-tests", createdAt })),
  );
}

export function paragraphDoc(text: string) {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}
