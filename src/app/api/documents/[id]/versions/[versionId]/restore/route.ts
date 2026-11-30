import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute } from "@/lib/http";
import { getDocument } from "@/lib/services/documents";
import { restoreVersion } from "@/lib/services/versions";

type Context = RouteContext<"/api/documents/[id]/versions/[versionId]/restore">;

export const POST = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id, versionId } = await context.params;
  const db = getDb();
  await restoreVersion(db, user.id, id, versionId);
  // Return the full document so the editor can show the restored content.
  return Response.json({ document: await getDocument(db, user.id, id) });
});
