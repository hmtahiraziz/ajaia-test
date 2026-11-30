"use client";

import { BookmarkPlus, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { ReadOnlyDocument } from "@/components/editor/ReadOnlyDocument";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { InlineError } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/lib/client/api";
import { formatDateTime } from "@/lib/client/format";
import type { VersionDetail, VersionSummary } from "@/lib/types";

/** One line saying what a version is, depending on how it came to exist. */
function describeVersion(version: VersionSummary): string {
  switch (version.kind) {
    case "pause":
      return `After edits by ${version.createdByName}`;
    case "manual":
      return `Saved by ${version.createdByName}`;
    case "restore":
      return `Before a restore by ${version.createdByName}`;
    default:
      return `Before changes by ${version.createdByName}`;
  }
}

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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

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

  async function saveNow() {
    setError(null);
    setSaving(true);
    try {
      const { version } = await api<{ version: VersionSummary }>(versionsUrl, {
        method: "POST",
      });
      setVersions((current) => [version, ...(current ?? [])]);
      toast.success("Version saved.");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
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
      description="A version is kept automatically 30 seconds after you stop typing, about every 5 minutes during long stretches of typing, and before large deletions. Ctrl+S or ⌘S saves one at any time. Restoring keeps your current version in the history."
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Want a point to come back to? Save the document as it is right now
          (or press Ctrl+S / ⌘S while editing).
        </p>
        <Button
          size="sm"
          onClick={saveNow}
          loading={saving}
          icon={<BookmarkPlus className="size-4" aria-hidden />}
        >
          Save version now
        </Button>
      </div>
      <InlineError className="mb-4">{error}</InlineError>

      {versions === null && (
        <p className="text-sm text-muted" aria-busy="true">
          Loading versions…
        </p>
      )}
      {versions?.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-line-strong px-6 py-8 text-center">
          <p className="font-medium">No versions yet</p>
          <p className="mt-1 text-sm text-muted">
            One is kept automatically 30 seconds after you stop typing. You
            can also save one yourself with the button above.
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
                  <p className="truncate text-sm text-muted">{describeVersion(version)}</p>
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
