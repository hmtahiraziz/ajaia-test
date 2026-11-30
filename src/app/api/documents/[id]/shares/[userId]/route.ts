import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute, readJsonBody } from "@/lib/http";
import { removeShare, updateShareRole } from "@/lib/services/shares";
import { updateShareSchema } from "@/lib/validation";

type Context = RouteContext<"/api/documents/[id]/shares/[userId]">;

export const PATCH = apiRoute(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id, userId } = await context.params;
  const { role } = updateShareSchema.parse(await readJsonBody(request));
  await updateShareRole(getDb(), user.id, id, userId, role);
  return Response.json({ ok: true });
});

export const DELETE = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id, userId } = await context.params;
  await removeShare(getDb(), user.id, id, userId);
  return Response.json({ ok: true });
});
