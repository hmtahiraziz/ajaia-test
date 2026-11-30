import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute, readJsonBody } from "@/lib/http";
import { addShare, listShares } from "@/lib/services/shares";
import { createShareSchema } from "@/lib/validation";

type Context = RouteContext<"/api/documents/[id]/shares">;

export const GET = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return Response.json({ shares: await listShares(getDb(), user.id, id) });
});

export const POST = apiRoute(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const input = createShareSchema.parse(await readJsonBody(request));
  const share = await addShare(getDb(), user.id, id, input);
  return Response.json({ share }, { status: 201 });
});
