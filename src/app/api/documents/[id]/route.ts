import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute, readJsonBody } from "@/lib/http";
import { deleteDocument, getDocument, renameDocument } from "@/lib/services/documents";
import { renameDocumentSchema } from "@/lib/validation";

type Context = RouteContext<"/api/documents/[id]">;

export const GET = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return Response.json({ document: await getDocument(getDb(), user.id, id) });
});

export const PATCH = apiRoute(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  // Rename only. Content is edited through POST /api/documents/[id]/sync.
  const { title } = renameDocumentSchema.parse(await readJsonBody(request));
  const document = await renameDocument(getDb(), user.id, id, title);
  return Response.json({ document });
});

export const DELETE = apiRoute(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  await deleteDocument(getDb(), user.id, id);
  return Response.json({ ok: true });
});
