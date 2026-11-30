import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { documents, documentShares, type DocumentRow } from "@/lib/db/schema";
import { documentNotFound, forbidden } from "@/lib/errors";
import type { AccessRole } from "@/lib/types";

/**
 * The single source of truth for who can do what with a document.
 *
 *   read   – open the document
 *   write  – change title/content, restore versions
 *   manage – share, change roles, delete
 */
export type Permission = "read" | "write" | "manage";

const ROLE_PERMISSIONS: Record<AccessRole, readonly Permission[]> = {
  owner: ["read", "write", "manage"],
  editor: ["read", "write"],
  viewer: ["read"],
};

const DENIED_MESSAGES: Record<Exclude<Permission, "read">, string> = {
  write: "You have view-only access to this document.",
  manage: "Only the document owner can do that.",
};

export function roleAllows(role: AccessRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export type DocumentAccess = { document: DocumentRow; role: AccessRole };

/** Returns the caller's role on a document, or null when they have none. */
export async function resolveAccess(
  db: Db,
  userId: string,
  documentId: string,
): Promise<DocumentAccess | null> {
  const [document] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!document) return null;
  if (document.ownerId === userId) return { document, role: "owner" };

  const [share] = await db
    .select({ role: documentShares.role })
    .from(documentShares)
    .where(
      and(
        eq(documentShares.documentId, documentId),
        eq(documentShares.userId, userId),
      ),
    )
    .limit(1);
  return share ? { document, role: share.role } : null;
}

/**
 * Throws 404 when the caller cannot see the document at all (so its existence
 * is not revealed) and 403 when they can see it but lack the permission.
 */
export async function requireAccess(
  db: Db,
  userId: string,
  documentId: string,
  permission: Permission,
): Promise<DocumentAccess> {
  const access = await resolveAccess(db, userId, documentId);
  if (!access) throw documentNotFound();
  if (!roleAllows(access.role, permission)) {
    throw forbidden(DENIED_MESSAGES[permission as "write" | "manage"]);
  }
  return access;
}
