"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { DeleteDocumentDialog } from "@/components/dashboard/DeleteDocumentDialog";
import { OwnedDocumentRow, SharedDocumentRow } from "@/components/dashboard/DocumentRow";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage, jsonBody } from "@/lib/client/api";
import { IMPORT_HELP_TEXT } from "@/lib/import/limits";
import type { DocumentList, DocumentSummary } from "@/lib/types";

export function Dashboard({ initialDocuments }: { initialDocuments: DocumentList }) {
  const router = useRouter();
  const toast = useToast();
  const [documents, setDocuments] = useState(initialDocuments);
  const [creating, setCreating] = useState(false);
  // Next.js keeps this page mounted (hidden) while the editor is open, so
  // "busy" flags must be cleared explicitly rather than left set on the way
  // out. The transition covers the time the navigation itself takes.
  const [navigating, startNavigation] = useTransition();
  const [actionError, setActionError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<DocumentSummary | null>(null);

  // Re-fetch when the page is shown again (coming back from the editor, or
  // switching back to this tab), so renames and new shares appear without a
  // manual reload.
  useEffect(() => {
    let active = true;
    const refresh = () => {
      api<DocumentList>("/api/documents").then(
        (latest) => {
          if (active) setDocuments(latest);
        },
        () => {
          // Keep showing the last known list; a failed background refresh
          // shouldn't interrupt the user.
        },
      );
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  async function createDocument() {
    setActionError(null);
    setCreating(true);
    try {
      const { document } = await api<{ document: DocumentSummary }>("/api/documents", {
        method: "POST",
        body: jsonBody({}),
      });
      openDocument(document.id);
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  function openDocument(id: string) {
    startNavigation(() => router.push(`/docs/${id}`));
  }

  async function renameDocument(id: string, title: string) {
    const { document } = await api<{ document: DocumentSummary }>(`/api/documents/${id}`, {
      method: "PATCH",
      body: jsonBody({ title }),
    });
    setDocuments((current) => ({
      ...current,
      owned: current.owned.map((doc) => (doc.id === id ? document : doc)),
    }));
  }

  async function deleteDocument(target: DocumentSummary) {
    await api(`/api/documents/${target.id}`, { method: "DELETE" });
    setDocuments((current) => ({
      ...current,
      owned: current.owned.filter((doc) => doc.id !== target.id),
    }));
    setToDelete(null);
    toast.success(`Deleted “${target.title}”.`);
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2">
            <UploadButton
              onUploaded={(document) => openDocument(document.id)}
              onError={setActionError}
              disabled={creating || navigating}
            />
            <Button
              variant="primary"
              onClick={createDocument}
              loading={creating}
              disabled={navigating}
              icon={<Plus className="size-4" aria-hidden />}
            >
              New document
            </Button>
          </div>
          <p className="text-sm text-muted">{IMPORT_HELP_TEXT}</p>
        </div>
      </div>

      <InlineError className="mt-4">{actionError}</InlineError>

      <section aria-labelledby="owned-heading" className="mt-8">
        <h2 id="owned-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
          My documents
          <span className="ml-2 font-normal normal-case tracking-normal">
            {documents.owned.length}
          </span>
        </h2>
        {documents.owned.length === 0 ? (
          <EmptyState
            title="You don't have any documents yet"
            body="Create a new document, or upload a file to turn it into one."
          />
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-paper">
            {documents.owned.map((document) => (
              <OwnedDocumentRow
                key={document.id}
                document={document}
                onRename={renameDocument}
                onDelete={() => setToDelete(document)}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="shared-heading" className="mt-10">
        <h2 id="shared-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Shared with me
          <span className="ml-2 font-normal normal-case tracking-normal">
            {documents.shared.length}
          </span>
        </h2>
        {documents.shared.length === 0 ? (
          <EmptyState
            title="Nothing has been shared with you"
            body="When someone shares a document with you, it shows up here."
          />
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-paper">
            {documents.shared.map((document) => (
              <SharedDocumentRow key={document.id} document={document} />
            ))}
          </ul>
        )}
      </section>

      <DeleteDocumentDialog
        document={toDelete}
        onCancel={() => setToDelete(null)}
        onConfirm={deleteDocument}
      />
    </main>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  );
}
