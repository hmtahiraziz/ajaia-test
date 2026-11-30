import { and, asc, eq } from "drizzle-orm";
import { requireAccess } from "@/lib/access";
import type { Db } from "@/lib/db/client";
import { documentShares, users, type ShareRole } from "@/lib/db/schema";
import { badRequest, conflict, notFound } from "@/lib/errors";
import type { ShareEntry } from "@/lib/types";

export async function listShares(
  db: Db,
  userId: string,
  documentId: string,
): Promise<ShareEntry[]> {
  await requireAccess(db, userId, documentId, "manage");
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: documentShares.role,
    })
    .from(documentShares)
    .innerJoin(users, eq(users.id, documentShares.userId))
    .where(eq(documentShares.documentId, documentId))
    .orderBy(asc(users.name));
}

export async function addShare(
  db: Db,
  userId: string,
  documentId: string,
  input: { email: string; role: ShareRole },
): Promise<ShareEntry> {
  const { document } = await requireAccess(db, userId, documentId, "manage");

  const email = input.email.trim().toLowerCase();
  const [target] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (!target) {
    throw notFound(`No account found for ${email}. They need an account first.`);
  }
  if (target.id === document.ownerId) {
    throw badRequest("You already own this document.", "cannot_share_with_owner");
  }

  const inserted = await db
    .insert(documentShares)
    .values({
      documentId,
      userId: target.id,
      role: input.role,
      createdAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ userId: documentShares.userId });
  if (inserted.length === 0) {
    throw conflict(
      `${target.name} already has access. Change their role in the list below.`,
    );
  }
  return { ...target, role: input.role };
}

export async function updateShareRole(
  db: Db,
  userId: string,
  documentId: string,
  targetUserId: string,
  role: ShareRole,
): Promise<void> {
  await requireAccess(db, userId, documentId, "manage");
  const updated = await db
    .update(documentShares)
    .set({ role })
    .where(
      and(
        eq(documentShares.documentId, documentId),
        eq(documentShares.userId, targetUserId),
      ),
    )
    .returning({ userId: documentShares.userId });
  if (updated.length === 0) {
    throw notFound("That person doesn't have access to this document.");
  }
}

export async function removeShare(
  db: Db,
  userId: string,
  documentId: string,
  targetUserId: string,
): Promise<void> {
  await requireAccess(db, userId, documentId, "manage");
  const removed = await db
    .delete(documentShares)
    .where(
      and(
        eq(documentShares.documentId, documentId),
        eq(documentShares.userId, targetUserId),
      ),
    )
    .returning({ userId: documentShares.userId });
  if (removed.length === 0) {
    throw notFound("That person doesn't have access to this document.");
  }
}
