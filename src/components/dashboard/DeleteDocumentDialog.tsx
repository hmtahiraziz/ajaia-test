"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { InlineError } from "@/components/ui/Feedback";
import { errorMessage } from "@/lib/client/api";
import type { DocumentSummary } from "@/lib/types";

export function DeleteDocumentDialog({
  document,
  onCancel,
  onConfirm,
}: {
  /** The document to delete, or null when the dialog is closed. */
  document: DocumentSummary | null;
  onCancel: () => void;
  onConfirm: (document: DocumentSummary) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onCancel();
  }

  async function confirm() {
    if (!document) return;
    setError(null);
    setDeleting(true);
    try {
      await onConfirm(document);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog
      open={document !== null}
      onClose={close}
      size="sm"
      title="Delete this document?"
    >
      <p className="text-sm">
        <span className="font-medium">“{document?.title}”</span> will be deleted
        for you and for everyone it’s shared with. This can’t be undone.
      </p>
      <InlineError className="mt-4">{error}</InlineError>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={close} disabled={deleting}>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm} loading={deleting}>
          Delete document
        </Button>
      </div>
    </Dialog>
  );
}
