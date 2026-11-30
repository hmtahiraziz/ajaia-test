import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute, readJsonBody } from "@/lib/http";
import { syncDocument } from "@/lib/services/sync";
import { syncSchema } from "@/lib/validation";

type Context = RouteContext<"/api/documents/[id]/sync">;

/**
 * One round of live sync: push local edits (optional), pull what is missing.
 * Open editors call this about once a second.
 */
export const POST = apiRoute(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const input = syncSchema.parse(await readJsonBody(request));
  return Response.json(await syncDocument(getDb(), user.id, id, input));
});
