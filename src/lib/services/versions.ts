import { and, desc, eq, inArray } from "drizzle-orm";
import { requireAccess } from "@/lib/access";
import type { Db } from "@/lib/db/client";
import { documentVersions, users, type DocumentRow } from "@/lib/db/schema";
import { getDocumentSchema, isEmptyDocument } from "@/lib/editor/extensions";
import { notFound } from "@/lib/errors";
import type { VersionDetail, VersionSummary } from "@/lib/types";

/** While editing continues, keep a checkpoint about this often. */
export const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;
/**
 * A document with no history yet gets its first version once its content
 * has sat unchanged for this long and is then edited again.
 */
export const IDLE_BEFORE_FIRST_SNAPSHOT_MS = 60 * 1000;
/** An edit that removes at least half of a document this long is a "large deletion". */
export const LARGE_DELETION_MIN_CHARS = 200;
export const LARGE_DELETION_RATIO = 0.5;
export const MAX_VERSIONS_PER_DOCUMENT = 20;

function canonicalJson(content: unknown): string {
  try {
    return JSON.stringify(getDocumentSchema().nodeFromJSON(content).toJSON());
  } catch {
    return JSON.stringify(content);
  }
}

/** Compares documents by meaning, not by how their JSON happens to be written. */
function sameContent(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

function textLength(content: unknown): number {
  try {
    return getDocumentSchema().nodeFromJSON(content).textContent.length;
  } catch {
    return 0;
  }
}

type SnapshotDecision = {
  /** The state about to be replaced. */
  document: Pick<DocumentRow, "content" | "createdAt" | "updatedAt">;
  nextContent: unknown;
  /** The newest existing version, if any. */
  latest: { content: unknown; createdAt: Date } | null;
  now: Date;
  force?: boolean;
};

/**
 * Decides whether the state about to be replaced is worth keeping as a
 * version. Saves arrive every fraction of a second while someone types, so
 * the aim is a short list of states a person would actually want back:
 *
 *  - the original, the first time an imported or seeded document is edited;
 *  - where things stood when someone comes back after a pause;
 *  - a checkpoint about every five minutes of continued editing;
 *  - the state just before a large deletion, always;
 *  - the state just before a restore, always (`force`).
 *
 * and never an empty document, a duplicate of the newest version, or the
 * first few keystrokes of a new document.
 */
export function shouldSnapshot({
  document,
  nextContent,
  latest,
  now,
  force = false,
}: SnapshotDecision): boolean {
  if (isEmptyDocument(document.content)) return false;
  if (sameContent(document.content, nextContent)) return false;
  if (latest && sameContent(latest.content, document.content)) return false;
  if (force) return true;

  const before = textLength(document.content);
  const isLargeDeletion =
    before >= LARGE_DELETION_MIN_CHARS &&
    textLength(nextContent) <= before * LARGE_DELETION_RATIO;
  if (isLargeDeletion) return true;

  if (latest) {
    return now.getTime() - latest.createdAt.getTime() >= SNAPSHOT_INTERVAL_MS;
  }

  // No history yet.
  const neverEdited = document.updatedAt.getTime() === document.createdAt.getTime();
  if (neverEdited) return true; // the original of an imported or seeded document
  const unchangedFor = now.getTime() - document.updatedAt.getTime();
  return unchangedFor >= IDLE_BEFORE_FIRST_SNAPSHOT_MS;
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
 * Records the state that `nextContent` replaces as a version, when
 * `shouldSnapshot` says it is worth keeping.
 */
export async function snapshotBeforeOverwrite(
  db: Db,
  document: DocumentRow,
  nextContent: unknown,
  userId: string,
  now: Date,
  options: { force?: boolean } = {},
): Promise<void> {
  // Cheap checks first, so most saves never query the history at all.
  if (isEmptyDocument(document.content)) return;

  const [latest] = await db
    .select({
      createdAt: documentVersions.createdAt,
      content: documentVersions.content,
    })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, document.id))
    .orderBy(desc(documentVersions.createdAt))
    .limit(1);

  const keep = shouldSnapshot({
    document,
    nextContent,
    latest: latest ?? null,
    now,
    force: options.force,
  });
  if (keep) await insertSnapshot(db, document, userId, now);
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
 * First half of a restore: keeps the current state as a version (always, so
 * a restore can itself be undone) and returns the content to restore.
 *
 * The content itself is put back by the editor, as an ordinary edit to the
 * shared document. That way a restore reaches everyone who has the document
 * open and merges with their work like any other change.
 */
export async function prepareRestore(
  db: Db,
  userId: string,
  documentId: string,
  versionId: string,
): Promise<VersionDetail> {
  const { document } = await requireAccess(db, userId, documentId, "write");
  const version = await findVersion(db, documentId, versionId);

  await snapshotBeforeOverwrite(db, document, version.content, userId, new Date(), {
    force: true,
  });
  return { ...version, createdAt: version.createdAt.toISOString() };
}
