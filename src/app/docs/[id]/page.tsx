import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DocumentEditor } from "@/components/editor/DocumentEditor";
import { requirePageUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { AppError } from "@/lib/errors";
import { getDocument } from "@/lib/services/documents";
import type { DocumentDetail } from "@/lib/types";

type Params = PageProps<"/docs/[id]">["params"];

/**
 * Loads the document for the signed-in user. Access is decided on the server:
 * a document the user can't see renders the same "not found" page as one
 * that doesn't exist.
 */
async function DocumentLoader({ params }: { params: Params }) {
  const { id } = await params;
  const user = await requirePageUser();

  let document: DocumentDetail;
  try {
    document = await getDocument(getDb(), user.id, id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
  // Keyed on the saved revision: whenever the server sends a newer version
  // (for example, re-opening a document someone else edited), the editor
  // starts fresh from it instead of keeping stale in-memory content.
  return (
    <DocumentEditor
      key={`${document.id}:${document.updatedAt}`}
      initialDocument={document}
    />
  );
}

function EditorSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading document" className="flex flex-1 flex-col">
      <div className="h-[105px] border-b border-line bg-surface" />
      <div className="px-3 py-6 sm:py-10">
        <div className="mx-auto h-[60vh] w-full max-w-[816px] animate-pulse rounded-xl border border-line bg-surface" />
      </div>
    </div>
  );
}

export default function DocumentPage({ params }: PageProps<"/docs/[id]">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <DocumentLoader params={params} />
    </Suspense>
  );
}
