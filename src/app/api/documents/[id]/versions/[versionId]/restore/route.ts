import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute } from "@/lib/http";
import { prepareRestore } from "@/lib/services/versions";

type Context = RouteContext<"/api/documents/[id]/versions/[versionId]/restore">;

/**
 * Saves the current state to the history and returns the version to restore.
 * The editor then applies that content to the shared document.
 */
export const POST = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id, versionId } = await context.params;
  const version = await prepareRestore(getDb(), user.id, id, versionId);
  return Response.json({ version });
});
