import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute } from "@/lib/http";
import { listVersions, saveVersion } from "@/lib/services/versions";

type Context = RouteContext<"/api/documents/[id]/versions">;

export const GET = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return Response.json({ versions: await listVersions(getDb(), user.id, id) });
});

/** "Save version now": keeps the document as it is at this moment. */
export const POST = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const version = await saveVersion(getDb(), user.id, id);
  return Response.json({ version }, { status: 201 });
});
