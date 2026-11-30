import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as Y from "yjs";
import { base64ToBytes } from "@/lib/base64";
import { contentFromYDoc, YDOC_FIELD } from "@/lib/collab/ydoc";
import { createDb, type Db } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { users } from "@/lib/db/schema";
import { openDocumentForEditing, syncDocument } from "@/lib/services/sync";
import type { SyncResult } from "@/lib/types";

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

/**
 * A stand-in for a browser editor: holds its own Yjs document and talks to
 * the sync service exactly as the real client does (push pending updates,
 * send a state vector, apply what comes back).
 */
export class TestClient {
  readonly ydoc = new Y.Doc();
  title = "";
  revision: number | undefined;
  private pending: Uint8Array[] = [];

  private constructor(
    private readonly db: Db,
    private readonly userId: string,
    private readonly documentId: string,
  ) {
    this.ydoc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== "remote") this.pending.push(update);
    });
  }

  static async open(db: Db, userId: string, documentId: string): Promise<TestClient> {
    const opened = await openDocumentForEditing(db, userId, documentId);
    const client = new TestClient(db, userId, documentId);
    Y.applyUpdate(client.ydoc, base64ToBytes(opened.ydocState), "remote");
    client.title = opened.title;
    client.revision = opened.revision;
    return client;
  }

  private get fragment() {
    return this.ydoc.getXmlFragment(YDOC_FIELD);
  }

  private paragraph(text: string): Y.XmlElement {
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText(text)]);
    return paragraph;
  }

  appendParagraph(text: string): void {
    this.fragment.insert(this.fragment.length, [this.paragraph(text)]);
  }

  /** Replaces the whole document with a single paragraph. */
  setParagraph(text: string): void {
    this.ydoc.transact(() => {
      this.fragment.delete(0, this.fragment.length);
      this.fragment.insert(0, [this.paragraph(text)]);
    });
  }

  appendElement(nodeName: string): void {
    this.fragment.insert(this.fragment.length, [new Y.XmlElement(nodeName)]);
  }

  pendingUpdate(): Uint8Array | undefined {
    return this.pending.length > 0 ? Y.mergeUpdates(this.pending) : undefined;
  }

  /** One sync round: pushes local edits (if any) and pulls what is missing. */
  async sync(
    options: { title?: string; presence?: boolean; checkpoint?: boolean; at?: Date } = {},
  ): Promise<SyncResult> {
    const { at, ...input } = options;
    const update = this.pendingUpdate();
    const result = await syncDocument(
      this.db,
      this.userId,
      this.documentId,
      {
        update,
        stateVector: Y.encodeStateVector(this.ydoc),
        revision: this.revision,
        ...input,
      },
      // `at` lets a test say when this save happens.
      at ? () => at : undefined,
    );
    this.pending = [];
    if (result.update) {
      Y.applyUpdate(this.ydoc, base64ToBytes(result.update), "remote");
    }
    this.title = result.title;
    this.revision = result.revision;
    return result;
  }

  content() {
    return contentFromYDoc(this.ydoc);
  }

  texts(): string[] {
    return (this.content().content ?? []).map((node) =>
      (node.content ?? []).map((child) => child.text ?? "").join(""),
    );
  }
}

/** Opens the document as `userId`, replaces its content, and saves (at time `at`). */
export async function writeParagraph(
  db: Db,
  userId: string,
  documentId: string,
  text: string,
  at?: Date,
): Promise<void> {
  const client = await TestClient.open(db, userId, documentId);
  client.setParagraph(text);
  await client.sync({ at });
}
