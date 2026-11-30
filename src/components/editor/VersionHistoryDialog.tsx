"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { ReadOnlyDocument } from "@/components/editor/ReadOnlyDocument";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { InlineError } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { formatDateTime } from "@/lib/client/format";
import type { VersionDetail, VersionSummary } from "@/lib/types";

export function VersionHistoryDialog({
  documentId,
  open,
  onClose,
  onRestore,
}: {
  documentId: string;
  open: boolean;
  onClose: () => void;
  /** Receives the version to put back; the editor applies it. */
  onRestore: (version: VersionDetail) => void;
}) {
  const versionsUrl = `/api/documents/${documentId}/versions`;

  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [preview, setPreview] = useState<VersionDetail | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load the list each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    let active = true;
    api<{ versions: VersionSummary[] }>(versionsUrl).then(
      ({ versions: loaded }) => {
        if (active) setVersions(loaded);
      },
      (caught) => {
        if (!active) return;
        setError(errorMessage(caught));
        setVersions([]);
      },
    );
    return () => {
      active = false;
    };
  }, [open, versionsUrl]);

  /** Clears everything so the next open starts from a loading state. */
  function close() {
    setVersions(null);
    setPreview(null);
    setError(null);
    onClose();
  }

  async function togglePreview(version: VersionSummary) {
    if (preview?.id === version.id) {
      setPreview(null);
      return;
    }
    setError(null);
    setLoadingPreviewId(version.id);
    try {
      const { version: detail } = await api<{ version: VersionDetail }>(
        `${versionsUrl}/${version.id}`,
      );
      setPreview(detail);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoadingPreviewId(null);
    }
  }

  async function restore(version: VersionSummary) {
    setError(null);
    setRestoringId(version.id);
    try {
      // The server keeps the current state in the history first, then hands
      // back the content to restore.
      const { version: toRestore } = await api<{ version: VersionDetail }>(
        `${versionsUrl}/${version.id}/restore`,
        { method: "POST" },
      );
      setVersions(null);
      setPreview(null);
      onRestore(toRestore);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title="Version history"
      description="Versions are saved automatically: when you return after a pause, about every 5 minutes while you keep editing, and before large deletions. Restoring keeps your current version in the history."
    >
      <InlineError className="mb-4">{error}</InlineError>

      {versions === null && (
        <p className="text-sm text-muted" aria-busy="true">
          Loading versions…
        </p>
      )}
      {versions?.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-line-strong px-6 py-8 text-center">
          <p className="font-medium">No earlier versions yet</p>
          <p className="mt-1 text-sm text-muted">
            A version appears once there is an earlier state worth going back
            to: for example after you pause and continue, or change an
            uploaded document.
          </p>
        </div>
      )}

      <ul className="space-y-2">
        {versions?.map((version) => {
          const isPreviewed = preview?.id === version.id;
          return (
            <li key={version.id} className="rounded-xl border border-line">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{formatDateTime(version.createdAt)}</p>
                  <p className="truncate text-sm text-muted">
                    Replaced by an edit from {version.createdByName}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-expanded={isPreviewed}
                  loading={loadingPreviewId === version.id}
                  onClick={() => togglePreview(version)}
                >
                  {isPreviewed ? "Hide preview" : "Preview"}
                </Button>
                <Button
                  size="sm"
                  loading={restoringId === version.id}
                  disabled={restoringId !== null}
                  onClick={() => restore(version)}
                  icon={<RotateCcw className="size-4" aria-hidden />}
                >
                  Restore
                </Button>
              </div>
              {isPreviewed && preview && (
                <div className="max-h-80 overflow-y-auto border-t border-line bg-canvas px-5 py-4">
                  <ReadOnlyDocument key={preview.id} content={preview.content} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
