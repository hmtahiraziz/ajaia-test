import type { JSONContent } from "@tiptap/core";
import type { ShareRole } from "@/lib/db/schema";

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

export type ShareEntry = PublicUser & { role: ShareRole };

export type VersionSummary = {
  id: string;
  title: string;
  createdAt: string;
  createdByName: string;
};

export type VersionDetail = VersionSummary & { content: JSONContent };

export type ApiErrorBody = { error: { code: string; message: string } };
