import type { JSONContent } from "@tiptap/core";
import { desc, eq, sql } from "drizzle-orm";
import { requireAccess } from "@/lib/access";
import type { Db } from "@/lib/db/client";
import {
  documentPresence,
  documents,
  documentShares,
  documentVersions,
  users,
} from "@/lib/db/schema";
import { EMPTY_DOCUMENT } from "@/lib/editor/extensions";
import type {
  DocumentDetail,
  DocumentList,
  DocumentSummary,
} from "@/lib/types";
import { DEFAULT_TITLE } from "@/lib/validation";

export async function listDocuments(db: Db, userId: string): Promise<DocumentList> {
  const owned = await db
    .select({
      id: documents.id,
      title: documents.title,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(eq(documents.ownerId, userId))
    .orderBy(desc(documents.updatedAt));

  const shared = await db
    .select({
      id: documents.id,
      title: documents.title,
      updatedAt: documents.updatedAt,
      role: documentShares.role,
      ownerName: users.name,
    })
    .from(documentShares)
    .innerJoin(documents, eq(documents.id, documentShares.documentId))
    .innerJoin(users, eq(users.id, documents.ownerId))
    .where(eq(documentShares.userId, userId))
    .orderBy(desc(documents.updatedAt));

  return {
    owned: owned.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
    shared: shared.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
  };
}

export async function createDocument(
  db: Db,
  userId: string,
  input: { title?: string; content?: JSONContent } = {},
): Promise<DocumentSummary> {
  const now = new Date();
  const document = {
    id: crypto.randomUUID(),
    ownerId: userId,
    title: input.title ?? DEFAULT_TITLE,
    content: input.content ?? EMPTY_DOCUMENT,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(documents).values(document);
  return { id: document.id, title: document.title, updatedAt: now.toISOString() };
}

export async function getDocument(
  db: Db,
  userId: string,
  documentId: string,
): Promise<DocumentDetail> {
  const { document, role } = await requireAccess(db, userId, documentId, "read");
  const [owner] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, document.ownerId))
    .limit(1);

  return {
    id: document.id,
    title: document.title,
    content: document.content,
    updatedAt: document.updatedAt.toISOString(),
    role,
    owner,
  };
}

/**
 * Renames a document. Content is never written here: once a document exists
 * its content changes only through the sync service, which keeps the JSON
 * snapshot and the live-editing state in step.
 */
export async function renameDocument(
  db: Db,
  userId: string,
  documentId: string,
  title: string,
): Promise<DocumentSummary> {
  await requireAccess(db, userId, documentId, "write");
  const now = new Date();
  await db
    .update(documents)
    // Bumping the revision lets open editors pick up the new title.
    .set({ title, updatedAt: now, revision: sql`${documents.revision} + 1` })
    .where(eq(documents.id, documentId));
  return { id: documentId, title, updatedAt: now.toISOString() };
}

export async function deleteDocument(
  db: Db,
  userId: string,
  documentId: string,
): Promise<void> {
  await requireAccess(db, userId, documentId, "manage");
  // Explicit, atomic cleanup rather than relying on SQLite's foreign-key
  // pragma being enabled on every connection.
  await db.batch([
    db.delete(documentShares).where(eq(documentShares.documentId, documentId)),
    db.delete(documentPresence).where(eq(documentPresence.documentId, documentId)),
    db.delete(documentVersions).where(eq(documentVersions.documentId, documentId)),
    db.delete(documents).where(eq(documents.id, documentId)),
  ]);
}
