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
import { useAutosave } from "@/components/editor/useAutosave";
import { VersionHistoryDialog } from "@/components/editor/VersionHistoryDialog";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { hardNavigate } from "@/lib/client/navigation";
import { editorExtensions } from "@/lib/editor/extensions";
import type { DocumentDetail } from "@/lib/types";
import { DEFAULT_TITLE, TITLE_MAX_LENGTH } from "@/lib/validation-limits";

export function DocumentEditor({ initialDocument }: { initialDocument: DocumentDetail }) {
  const { id, role, owner } = initialDocument;
  const canEdit = role !== "viewer";
  const isOwner = role === "owner";
  const toast = useToast();
  const router = useRouter();

  const [title, setTitle] = useState(initialDocument.title);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const extensions = useMemo(
    () => [
      ...editorExtensions,
      Placeholder.configure({
        placeholder: canEdit ? "Start writing…" : "This document is empty.",
      }),
    ],
    [canEdit],
  );

  // The editor and the autosave hook need each other, so the save callback
  // goes through a ref that is filled in once both exist.
  const saveContentRef = useRef<() => void>(() => {});

  const editor = useEditor({
    extensions,
    content: initialDocument.content,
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
    onUpdate: () => saveContentRef.current(),
  });

  const getContent = useCallback(() => editor?.getJSON() ?? null, [editor]);
  const { status, saveTitle, saveContent, flush } = useAutosave(id, getContent);
  useEffect(() => {
    saveContentRef.current = saveContent;
  }, [saveContent]);

  // Cmd/Ctrl+S saves immediately instead of opening the browser's save dialog.
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void flush();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canEdit, flush]);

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

  function handleRestored(restored: DocumentDetail) {
    editor?.commands.setContent(restored.content, { emitUpdate: false });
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
                <SaveIndicator status={status} onRetry={() => void flush()} />
              ) : (
                <p className="text-sm text-muted">Owned by {owner.name}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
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
          onRestored={handleRestored}
        />
      )}
    </div>
  );
}
