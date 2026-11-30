import { and, desc, eq, inArray } from "drizzle-orm";
import { requireAccess } from "@/lib/access";
import type { Db } from "@/lib/db/client";
import {
  documents,
  documentVersions,
  users,
  type DocumentRow,
} from "@/lib/db/schema";
import { isEmptyDocument } from "@/lib/editor/extensions";
import { notFound } from "@/lib/errors";
import type { DocumentSummary, VersionDetail, VersionSummary } from "@/lib/types";

/** At most one automatic snapshot per document in this window. */
export const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;
export const MAX_VERSIONS_PER_DOCUMENT = 20;

function sameContent(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function insertSnapshot(
  db: Db,
  document: DocumentRow,
  userId: string,
  now: Date,
): Promise<void> {
  await db.insert(documentVersions).values({
    id: crypto.randomUUID(),
    documentId: document.id,
    title: document.title,
    content: document.content,
    createdBy: userId,
    createdAt: now,
  });

  // The table never holds more than MAX + 1 rows per document, so trimming
  // in memory is cheap.
  const newestFirst = await db
    .select({ id: documentVersions.id })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, document.id))
    .orderBy(desc(documentVersions.createdAt));
  const stale = newestFirst.slice(MAX_VERSIONS_PER_DOCUMENT);
  if (stale.length > 0) {
    await db.delete(documentVersions).where(
      inArray(
        documentVersions.id,
        stale.map((row) => row.id),
      ),
    );
  }
}

/**
 * Called just before a document's content is overwritten. Keeps the outgoing
 * state as a version, but only when it is worth keeping: it has text, it
 * differs from what is about to be saved, and (unless `force`) no snapshot
 * was taken in the last few minutes — autosave fires every second or so and
 * should not flood the history.
 */
export async function snapshotBeforeOverwrite(
  db: Db,
  document: DocumentRow,
  nextContent: unknown,
  userId: string,
  now: Date,
  options: { force?: boolean } = {},
): Promise<void> {
  if (isEmptyDocument(document.content)) return;
  if (sameContent(document.content, nextContent)) return;

  const [latest] = await db
    .select({
      createdAt: documentVersions.createdAt,
      content: documentVersions.content,
    })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, document.id))
    .orderBy(desc(documentVersions.createdAt))
    .limit(1);

  if (latest) {
    if (sameContent(latest.content, document.content)) return;
    const age = now.getTime() - latest.createdAt.getTime();
    if (!options.force && age < SNAPSHOT_INTERVAL_MS) return;
  }
  await insertSnapshot(db, document, userId, now);
}

export async function listVersions(
  db: Db,
  userId: string,
  documentId: string,
): Promise<VersionSummary[]> {
  await requireAccess(db, userId, documentId, "write");
  const rows = await db
    .select({
      id: documentVersions.id,
      title: documentVersions.title,
      createdAt: documentVersions.createdAt,
      createdByName: users.name,
    })
    .from(documentVersions)
    .innerJoin(users, eq(users.id, documentVersions.createdBy))
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(desc(documentVersions.createdAt));
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

async function findVersion(db: Db, documentId: string, versionId: string) {
  const [row] = await db
    .select({
      id: documentVersions.id,
      title: documentVersions.title,
      content: documentVersions.content,
      createdAt: documentVersions.createdAt,
      createdByName: users.name,
    })
    .from(documentVersions)
    .innerJoin(users, eq(users.id, documentVersions.createdBy))
    .where(
      and(
        eq(documentVersions.id, versionId),
        // Scoping by document id stops a version id from another document
        // being read through a document the caller can access.
        eq(documentVersions.documentId, documentId),
      ),
    )
    .limit(1);
  if (!row) throw notFound("Version not found.");
  return row;
}

export async function getVersion(
  db: Db,
  userId: string,
  documentId: string,
  versionId: string,
): Promise<VersionDetail> {
  await requireAccess(db, userId, documentId, "write");
  const row = await findVersion(db, documentId, versionId);
  return { ...row, createdAt: row.createdAt.toISOString() };
}

/**
 * Replaces the document's content with an earlier version. The current state
 * is always snapshotted first, so a restore can itself be undone.
 */
export async function restoreVersion(
  db: Db,
  userId: string,
  documentId: string,
  versionId: string,
): Promise<DocumentSummary> {
  const { document } = await requireAccess(db, userId, documentId, "write");
  const version = await findVersion(db, documentId, versionId);
  const now = new Date();

  await snapshotBeforeOverwrite(db, document, version.content, userId, now, {
    force: true,
  });
  await db
    .update(documents)
    .set({ content: version.content, updatedAt: now })
    .where(eq(documents.id, documentId));

  return { id: document.id, title: document.title, updatedAt: now.toISOString() };
}
