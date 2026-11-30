import type { JSONContent } from "@tiptap/core";
import {
  blob,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const SHARE_ROLES = ["viewer", "editor"] as const;
export type ShareRole = (typeof SHARE_ROLES)[number];

/**
 * Why a version exists:
 *   auto    – kept automatically; it is the state before someone's changes
 *   pause   – kept when someone stopped typing; the state they left it in
 *   manual  – someone chose "Save version now"; it is the state at that moment
 *   restore – the state that a restore replaced
 */
export const VERSION_KINDS = ["auto", "pause", "manual", "restore"] as const;
export type VersionKind = (typeof VERSION_KINDS)[number];

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    /**
     * Tiptap / ProseMirror document JSON. Always a readable snapshot of the
     * document: used for lists, export, version history and validation.
     */
    content: text("content", { mode: "json" }).$type<JSONContent>().notNull(),
    /**
     * Yjs state for live co-editing. Null until the document is first opened
     * in the editor, when it is built from `content`. From then on the two
     * are written together, so `content` always mirrors this state.
     */
    ydocState: blob("ydoc_state", { mode: "buffer" }),
    /** Bumped on every write; used for compare-and-swap and cheap "anything new?" polls. */
    revision: integer("revision").notNull().default(0),
    /**
     * When the current stretch of editing began: set when content first
     * appears or when editing resumes after a pause. Version history uses it
     * to checkpoint a little while into a session rather than at its first
     * keystroke.
     */
    editingSince: integer("editing_since", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("documents_owner_idx").on(table.ownerId)],
);

/** Who has a document open right now (heartbeat rows, pruned by age on read). */
export const documentPresence = sqliteTable(
  "document_presence",
  {
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.userId] })],
);

export const documentShares = sqliteTable(
  "document_shares",
  {
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role", { enum: SHARE_ROLES }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.documentId, table.userId] }),
    index("document_shares_user_idx").on(table.userId),
  ],
);

export const documentVersions = sqliteTable(
  "document_versions",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content", { mode: "json" }).$type<JSONContent>().notNull(),
    kind: text("kind", { enum: VERSION_KINDS }).notNull().default("auto"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("document_versions_doc_idx").on(table.documentId, table.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type DocumentShareRow = typeof documentShares.$inferSelect;
export type DocumentVersionRow = typeof documentVersions.$inferSelect;
