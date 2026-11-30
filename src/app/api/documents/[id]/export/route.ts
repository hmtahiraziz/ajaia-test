import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { badRequest } from "@/lib/errors";
import { documentToMarkdown, markdownFileName } from "@/lib/export/markdown";
import { apiRoute } from "@/lib/http";
import { getDocument } from "@/lib/services/documents";

type Context = RouteContext<"/api/documents/[id]/export">;

/** GET ?format=md — downloads the document as a Markdown file. */
export const GET = apiRoute(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;

  const format = new URL(request.url).searchParams.get("format") ?? "md";
  if (format !== "md") {
    throw badRequest("Unsupported export format. Only “md” is available.");
  }

  const document = await getDocument(getDb(), user.id, id);
  return new Response(documentToMarkdown(document.content), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${markdownFileName(document.title)}"`,
      "Cache-Control": "no-store",
    },
  });
});
