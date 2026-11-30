import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute } from "@/lib/http";
import { getVersion } from "@/lib/services/versions";

type Context = RouteContext<"/api/documents/[id]/versions/[versionId]">;

export const GET = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id, versionId } = await context.params;
  return Response.json({ version: await getVersion(getDb(), user.id, id, versionId) });
});
