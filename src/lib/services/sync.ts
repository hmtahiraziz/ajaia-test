import { and, eq, gt, ne } from "drizzle-orm";
import * as Y from "yjs";
import { requireAccess, roleAllows, type DocumentAccess } from "@/lib/access";
import { bytesToBase64 } from "@/lib/base64";
import { canonicalContent, contentFromYDoc, yDocFromContent } from "@/lib/collab/ydoc";
import type { Db } from "@/lib/db/client";
import { documentPresence, documents, users, type DocumentRow } from "@/lib/db/schema";
import { isValidDocumentContent } from "@/lib/editor/extensions";
import { badRequest, conflict, documentNotFound } from "@/lib/errors";
import type { Collaborator, EditorDocument, SyncResult } from "@/lib/types";
import { CONTENT_MAX_BYTES } from "@/lib/validation-limits";
import {
  editingSinceAfterSave,
  snapshotAfterPause,
  snapshotBeforeOverwrite,
} from "./versions";

/**
 * Live co-editing over plain HTTP.
 *
 * Each document has a Yjs state (a CRDT). A client sends the edits it has
 * made since its last request together with a summary of what it already
 * has (its state vector); the server merges the edits and answers with
 * whatever the client is missing. Because Yjs updates merge in any order
 * and are idempotent, a request that is retried, duplicated or raced by
 * another editor can never lose or double-apply text.
 */

const MAX_WRITE_ATTEMPTS = 5;
/**
 * A collaborator counts as "here" for this long after their last heartbeat.
 * Visible windows send one every 5 seconds and background windows every 10,
 * but browsers slow timers in long-hidden tabs to about one a minute, so the
 * window has to outlast that. Closing the document removes the person at
 * once (see `leave`), so this only governs crashes and lost connections.
 */
export const PRESENCE_WINDOW_MS = 75_000;
/** An encoded Yjs update with nothing in it is two zero bytes. */
const EMPTY_UPDATE_BYTES = 2;

export type SyncInput = {
  /** Local edits to merge, as a Yjs update. Requires write access. */
  update?: Uint8Array;
  /** What the client already has; the response contains everything else. */
  stateVector: Uint8Array;
  /** New title, if the client renamed the document. Requires write access. */
  title?: string;
  /** The last revision the client saw, for a cheap "nothing new" answer. */
  revision?: number;
  /** Record that the user is here and return who else is. */
  presence?: boolean;
  /** The user closed the document: stop counting them as present. */
  leave?: boolean;
  /**
   * The user stopped typing a while ago: keep the document as a version.
   * Ignored for viewers and when someone else is still editing.
   */
  checkpoint?: boolean;
};

/** Injectable so tests can move time forward. */
export type Clock = () => Date;
const systemClock: Clock = () => new Date();

function loadYDoc(row: DocumentRow): Y.Doc {
  if (row.ydocState === null) return yDocFromContent(row.content);
  const ydoc = new Y.Doc();
  Y.applyUpdate(ydoc, row.ydocState);
  return ydoc;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Applies a change to the stored document with compare-and-swap on
 * `revision`: if another request wrote first, reload and merge on top of
 * its result. Also creates the Yjs state the first time a document is
 * opened, so every client starts from the same shared history.
 */
async function applyChange(
  db: Db,
  userId: string,
  firstRow: DocumentRow,
  change: { update?: Uint8Array; title?: string },
  clock: Clock,
): Promise<{ row: DocumentRow; ydoc: Y.Doc }> {
  let row = firstRow;

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const ydoc = loadYDoc(row);
    const previousContent = canonicalContent(row.content);
    let content = previousContent;

    if (change.update) {
      try {
        Y.applyUpdate(ydoc, change.update);
        content = contentFromYDoc(ydoc);
      } catch {
        throw badRequest("That edit couldn't be read. Reload the page and try again.");
      }
      if (!isValidDocumentContent(content)) {
        throw badRequest("That edit produced unsupported content and was not saved.");
      }
      if (Buffer.byteLength(JSON.stringify(content), "utf8") > CONTENT_MAX_BYTES) {
        throw badRequest("This document is too large to save (limit is 1 MB of content).");
      }
    }

    const contentChanged = !sameJson(previousContent, content);
    const titleChanged = change.title !== undefined && change.title !== row.title;
    const needsInitialState = row.ydocState === null;
    if (!needsInitialState && !change.update && !titleChanged) {
      return { row, ydoc };
    }

    const now = clock();
    const next = {
      ydocState: Buffer.from(Y.encodeStateAsUpdate(ydoc)),
      content,
      title: titleChanged ? (change.title as string) : row.title,
      revision: row.revision + 1,
      // Creating the initial state is bookkeeping, not an edit.
      updatedAt: contentChanged || titleChanged ? now : row.updatedAt,
      editingSince: contentChanged ? editingSinceAfterSave(row, now) : row.editingSince,
    };
    const saved = await db
      .update(documents)
      .set(next)
      .where(and(eq(documents.id, row.id), eq(documents.revision, row.revision)))
      .returning({ id: documents.id });

    if (saved.length === 1) {
      if (contentChanged) {
        try {
          await snapshotBeforeOverwrite(db, row, content, userId, now);
        } catch (error) {
          // The edit is already saved. A problem writing history must not
          // turn that into a failed save for the person typing.
          console.error("Could not record a version snapshot:", error);
        }
      }
      return { row: { ...row, ...next }, ydoc };
    }

    const [fresh] = await db
      .select()
      .from(documents)
      .where(eq(documents.id, row.id))
      .limit(1);
    if (!fresh) throw documentNotFound();
    row = fresh;
  }

  // Only reachable under sustained contention. The client keeps its edits
  // and retries, so nothing is lost.
  throw conflict("The document is busy. Your changes will be retried.");
}

async function touchPresence(
  db: Db,
  userId: string,
  documentId: string,
): Promise<Collaborator[]> {
  const now = new Date();
  await db
    .insert(documentPresence)
    .values({ documentId, userId, lastSeenAt: now })
    .onConflictDoUpdate({
      target: [documentPresence.documentId, documentPresence.userId],
      set: { lastSeenAt: now },
    });

  return db
    .select({ id: users.id, name: users.name })
    .from(documentPresence)
    .innerJoin(users, eq(users.id, documentPresence.userId))
    .where(
      and(
        eq(documentPresence.documentId, documentId),
        ne(documentPresence.userId, userId),
        gt(documentPresence.lastSeenAt, new Date(now.getTime() - PRESENCE_WINDOW_MS)),
      ),
    )
    .orderBy(users.name);
}

/** Handles `checkpoint`: keeps a version if the document has gone quiet. */
async function keepPauseVersion(
  db: Db,
  userId: string,
  access: DocumentAccess,
  input: SyncInput,
  clock: Clock,
): Promise<void> {
  if (!input.checkpoint || !roleAllows(access.role, "write")) return;
  try {
    await snapshotAfterPause(db, access.document, userId, clock());
  } catch (error) {
    // History is best-effort; it must never break syncing.
    console.error("Could not record a version after a pause:", error);
  }
}

/** One round of the sync protocol. Read access to pull, write access to push. */
export async function syncDocument(
  db: Db,
  userId: string,
  documentId: string,
  input: SyncInput,
  clock: Clock = systemClock,
): Promise<SyncResult> {
  const isWrite = input.update !== undefined || input.title !== undefined;
  const access = await requireAccess(db, userId, documentId, isWrite ? "write" : "read");

  if (input.leave) {
    await db
      .delete(documentPresence)
      .where(
        and(
          eq(documentPresence.documentId, documentId),
          eq(documentPresence.userId, userId),
        ),
      );
    return {
      update: null,
      revision: access.document.revision,
      title: access.document.title,
      role: access.role,
    };
  }

  const collaborators = input.presence
    ? await touchPresence(db, userId, documentId)
    : undefined;

  const unchanged =
    !isWrite &&
    access.document.ydocState !== null &&
    input.revision === access.document.revision;
  if (unchanged) {
    await keepPauseVersion(db, userId, access, input, clock);
    // Nothing to merge and nothing new: skip decoding the document entirely.
    return {
      update: null,
      revision: access.document.revision,
      title: access.document.title,
      role: access.role,
      collaborators,
    };
  }

  const { row, ydoc } = await applyChange(
    db,
    userId,
    access.document,
    { update: input.update, title: input.title },
    clock,
  );
  await keepPauseVersion(db, userId, { ...access, document: row }, input, clock);

  let missing: Uint8Array;
  try {
    missing = Y.encodeStateAsUpdate(ydoc, input.stateVector);
  } catch {
    throw badRequest("The sync request couldn't be read. Reload the page and try again.");
  }

  return {
    update: missing.byteLength > EMPTY_UPDATE_BYTES ? bytesToBase64(missing) : null,
    revision: row.revision,
    title: row.title,
    role: access.role,
    collaborators,
  };
}

/** Everything the editor page needs to start: metadata plus the shared state. */
export async function openDocumentForEditing(
  db: Db,
  userId: string,
  documentId: string,
): Promise<EditorDocument> {
  const access = await requireAccess(db, userId, documentId, "read");
  const { row, ydoc } = await applyChange(db, userId, access.document, {}, systemClock);
  const [owner] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, row.ownerId))
    .limit(1);

  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    role: access.role,
    owner,
    ydocState: bytesToBase64(Y.encodeStateAsUpdate(ydoc)),
    revision: row.revision,
  };
}
