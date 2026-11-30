import type { JSONContent } from "@tiptap/core";
import type { ShareRole, VersionKind } from "@/lib/db/schema";

/**
 * Shapes that cross the server/client boundary (API responses and props).
 * Dates are ISO strings so the same types work for JSON and for RSC props.
 */

export type AccessRole = "owner" | ShareRole;

export type PublicUser = { id: string; name: string; email: string };

export type DocumentSummary = {
  id: string;
  title: string;
  updatedAt: string;
};

export type SharedDocumentSummary = DocumentSummary & {
  role: ShareRole;
  ownerName: string;
};

export type DocumentList = {
  owned: DocumentSummary[];
  shared: SharedDocumentSummary[];
};

export type DocumentDetail = DocumentSummary & {
  content: JSONContent;
  role: AccessRole;
  owner: PublicUser;
};

/** What the editor page starts from: metadata plus the shared Yjs state. */
export type EditorDocument = DocumentSummary & {
  role: AccessRole;
  owner: PublicUser;
  /** Base64-encoded Yjs state. */
  ydocState: string;
  revision: number;
};

export type Collaborator = { id: string; name: string };

/** Response of one sync round (see lib/services/sync.ts). */
export type SyncResult = {
  /** Base64 Yjs update with everything the client was missing, if anything. */
  update: string | null;
  revision: number;
  title: string;
  role: AccessRole;
  /** Present only when the request asked for presence. */
  collaborators?: Collaborator[];
};

export type ShareEntry = PublicUser & { role: ShareRole };

export type VersionSummary = {
  id: string;
  title: string;
  kind: VersionKind;
  createdAt: string;
  createdByName: string;
};

export type VersionDetail = VersionSummary & { content: JSONContent };

export type ApiErrorBody = { error: { code: string; message: string } };
