import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DocumentEditor } from "@/components/editor/DocumentEditor";
import { requirePageUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { AppError } from "@/lib/errors";
import { openDocumentForEditing } from "@/lib/services/sync";
import type { EditorDocument } from "@/lib/types";

type Params = PageProps<"/docs/[id]">["params"];

/**
 * Loads the document for the signed-in user. Access is decided on the server:
 * a document the user can't see renders the same "not found" page as one
 * that doesn't exist.
 */
async function DocumentLoader({ params }: { params: Params }) {
  const { id } = await params;
  const user = await requirePageUser();

  let document: EditorDocument;
  try {
    document = await openDocumentForEditing(getDb(), user.id, id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
  // The editor only uses this as its starting point; live sync keeps it
  // current afterwards, including when the page is hidden and shown again.
  return <DocumentEditor key={document.id} initialDocument={document} />;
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
