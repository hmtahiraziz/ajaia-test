"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import { ArrowLeft, Download, Eye, History, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { SaveIndicator } from "@/components/editor/SaveIndicator";
import { ShareDialog } from "@/components/editor/ShareDialog";
import { Toolbar } from "@/components/editor/Toolbar";
import { useDocumentSync } from "@/components/editor/useDocumentSync";
import { VersionHistoryDialog } from "@/components/editor/VersionHistoryDialog";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { initials } from "@/lib/client/format";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { hardNavigate } from "@/lib/client/navigation";
import { createCollabSession } from "@/lib/client/sync-engine";
import { createCollaborativeExtensions } from "@/lib/collab/extensions";
import type { EditorDocument, VersionDetail } from "@/lib/types";
import { DEFAULT_TITLE, TITLE_MAX_LENGTH } from "@/lib/validation-limits";

export function DocumentEditor({ initialDocument }: { initialDocument: EditorDocument }) {
  const { id, role, owner } = initialDocument;
  const canEdit = role !== "viewer";
  const isOwner = role === "owner";
  const toast = useToast();
  const router = useRouter();

  const [title, setTitle] = useState(initialDocument.title);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // The shared (Yjs) document. Created once from the state the server sent
  // with the page; from then on it is kept in step by live sync.
  const [session] = useState(() => createCollabSession(initialDocument));

  const extensions = useMemo(
    () => [
      ...createCollaborativeExtensions(session.ydoc),
      Placeholder.configure({
        placeholder: canEdit ? "Start writing…" : "This document is empty.",
      }),
    ],
    [canEdit, session],
  );

  // No `content` here: the editor renders whatever the shared document
  // holds, including edits arriving from other people.
  const editor = useEditor({
    extensions,
    editable: canEdit,
    // Render on the client only; avoids a server/client markup mismatch.
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "doc-content min-h-[55vh]",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Document content",
      },
    },
  });

  const titleInputRef = useRef<HTMLInputElement>(null);
  const handleRemoteTitle = useCallback((remoteTitle: string) => {
    // Don't change the field under someone who is typing in it.
    if (document.activeElement === titleInputRef.current) return;
    setTitle(remoteTitle);
  }, []);

  const { status, collaborators, saveTitle, flush, retry } = useDocumentSync({
    documentId: id,
    session,
    role,
    onRemoteTitle: handleRemoteTitle,
  });

  /**
   * Cmd/Ctrl+S: make sure everything typed is saved, then keep the document
   * as a version. (Content already saves by itself; what the shortcut adds
   * is a point to come back to.)
   */
  const savingVersion = useRef(false);
  const saveVersionNow = useCallback(async () => {
    if (savingVersion.current) return;
    savingVersion.current = true;
    try {
      if (!(await flush())) {
        toast.error("Couldn't save. Check your connection and try again.");
        return;
      }
      await api(`/api/documents/${id}/versions`, { method: "POST" });
      toast.success("Version saved.");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        toast.success("Already saved. Nothing has changed since the last version.");
      } else {
        toast.error(errorMessage(caught));
      }
    } finally {
      savingVersion.current = false;
    }
  }, [flush, id, toast]);

  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        // Always stop the browser's "save page" dialog, even on key repeat.
        event.preventDefault();
        if (!event.repeat) void saveVersionNow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canEdit, saveVersionNow]);

  function handleTitleChange(value: string) {
    setTitle(value);
    // An empty title is never sent; it is replaced with a default on blur.
    if (value.trim() !== "") saveTitle(value.trim());
  }

  function handleTitleBlur() {
    if (title.trim() === "") {
      setTitle(DEFAULT_TITLE);
      saveTitle(DEFAULT_TITLE);
    }
  }

  /** Leaves for the document list only after pending edits are saved. */
  async function backToDocuments(event: MouseEvent<HTMLAnchorElement>) {
    if (status.state === "saved") return; // nothing to wait for; let the link work
    event.preventDefault();
    await flush();
    router.push("/");
  }

  async function openHistory() {
    // Make sure the server has the latest edits before showing history.
    await flush();
    setHistoryOpen(true);
  }

  async function downloadMarkdown() {
    const saved = await flush();
    if (!saved) {
      toast.error("Save your changes before downloading. Check your connection and retry.");
      return;
    }
    hardNavigate(`/api/documents/${id}/export?format=md`);
  }

  function handleRestore(version: VersionDetail) {
    // An ordinary edit to the shared document: it is saved, and shown to
    // anyone else who has the document open, like any other change.
    editor?.commands.setContent(version.content);
    setHistoryOpen(false);
    toast.success("Version restored.");
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <Link
            href="/"
            onClick={backToDocuments}
            aria-label="Back to documents"
            title="Back to documents"
            className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>

          <div className="min-w-0 flex-1 basis-48">
            <label className="sr-only" htmlFor="document-title">
              Document title
            </label>
            <input
              id="document-title"
              ref={titleInputRef}
              value={title}
              readOnly={!canEdit}
              maxLength={TITLE_MAX_LENGTH}
              onChange={(event) => handleTitleChange(event.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  editor?.commands.focus();
                }
              }}
              placeholder={DEFAULT_TITLE}
              className={`block h-10 w-full truncate rounded-lg border border-transparent bg-transparent px-2 text-lg font-semibold ${
                canEdit ? "hover:border-line focus:border-line-strong" : "cursor-default"
              }`}
            />
            <div className="px-2">
              {canEdit ? (
                <SaveIndicator status={status} onRetry={retry} />
              ) : (
                <p className="text-sm text-muted">Owned by {owner.name}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {collaborators.length > 0 && (
              <ul
                aria-label="Also in this document"
                className="flex items-center -space-x-1.5"
              >
                {collaborators.map((person) => (
                  <li
                    key={person.id}
                    title={`${person.name} is here`}
                    className="grid size-8 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-strong ring-2 ring-surface"
                  >
                    <span aria-hidden>{initials(person.name)}</span>
                    <span className="sr-only">{person.name}</span>
                  </li>
                ))}
              </ul>
            )}
            {!isOwner && (
              <Badge tone={canEdit ? "accent" : "neutral"}>
                {canEdit ? `Shared by ${owner.name} · Can edit` : "View only"}
              </Badge>
            )}
            {canEdit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={openHistory}
                icon={<History className="size-4" aria-hidden />}
                aria-label="Version history"
              >
                <span className="hidden md:inline">History</span>
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={downloadMarkdown}
              icon={<Download className="size-4" aria-hidden />}
              aria-label="Download as Markdown"
            >
              <span className="hidden md:inline">Download .md</span>
            </Button>
            {isOwner && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => setShareOpen(true)}
                icon={<Share2 className="size-4" aria-hidden />}
              >
                Share
              </Button>
            )}
          </div>
        </div>

        {canEdit && editor && (
          <div className="border-t border-line">
            <div className="mx-auto w-full max-w-5xl">
              <Toolbar editor={editor} />
            </div>
          </div>
        )}
        {!canEdit && (
          <div className="border-t border-line bg-sunken">
            <p className="mx-auto flex w-full max-w-5xl items-center gap-2 px-4 py-2 text-sm text-muted">
              <Eye className="size-4 shrink-0" aria-hidden />
              {owner.name} shared this document with you as a viewer. You can
              read and download it, but not edit it.
            </p>
          </div>
        )}
      </header>

      <main className="flex-1 px-3 py-6 sm:py-10">
        <div
          className="mx-auto w-full max-w-[816px] cursor-text rounded-xl border border-line bg-surface px-6 py-8 shadow-paper sm:px-16 sm:py-14"
          onClick={(event) => {
            // Clicking the page margin puts the cursor in the document.
            if (event.target === event.currentTarget && canEdit) {
              editor?.commands.focus("end");
            }
          }}
        >
          {editor ? (
            <EditorContent editor={editor} />
          ) : (
            <div className="min-h-[55vh] space-y-3" aria-busy="true" aria-label="Loading document">
              <div className="h-8 w-2/3 animate-pulse rounded bg-sunken" />
              <div className="h-4 w-full animate-pulse rounded bg-sunken" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-sunken" />
            </div>
          )}
        </div>
      </main>

      {isOwner && (
        <ShareDialog
          documentId={id}
          owner={owner}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      )}
      {canEdit && (
        <VersionHistoryDialog
          documentId={id}
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          onRestore={handleRestore}
        />
      )}
    </div>
  );
}
