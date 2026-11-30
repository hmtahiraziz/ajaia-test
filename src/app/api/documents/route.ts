import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { apiRoute, readJsonBody } from "@/lib/http";
import { createDocument, listDocuments } from "@/lib/services/documents";
import { createDocumentSchema } from "@/lib/validation";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return Response.json(await listDocuments(getDb(), user.id));
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = createDocumentSchema.parse(await readJsonBody(request));
  const document = await createDocument(getDb(), user.id, input);
  return Response.json({ document }, { status: 201 });
});
