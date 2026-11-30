import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute } from "@/lib/http";
import { listVersions } from "@/lib/services/versions";

type Context = RouteContext<"/api/documents/[id]/versions">;

export const GET = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return Response.json({ versions: await listVersions(getDb(), user.id, id) });
});
