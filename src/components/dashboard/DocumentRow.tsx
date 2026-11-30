"use client";

import { Eye, FileText, Pencil, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, InlineError } from "@/components/ui/Feedback";
import { errorMessage } from "@/lib/client/api";
import { formatRelativeTime } from "@/lib/client/format";
import type { DocumentSummary, SharedDocumentSummary } from "@/lib/types";
import { TITLE_MAX_LENGTH } from "@/lib/validation-limits";

const ICON_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors duration-150 " +
  "hover:bg-sunken hover:text-ink sm:size-10";

function RowLink({
  href,
  icon,
  title,
  meta,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  meta: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-4 py-3 hover:bg-canvas"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-sm text-muted">{meta}</span>
      </span>
    </Link>
  );
}

function UpdatedAt({ iso }: { iso: string }) {
  // Relative to "now", so server and client renders can legitimately differ.
  return (
    <time dateTime={iso} suppressHydrationWarning>
      Edited {formatRelativeTime(iso)}
    </time>
  );
}

export function OwnedDocumentRow({
  document,
  onRename,
  onDelete,
}: {
  document: DocumentSummary;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(document.title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startRenaming() {
    setDraft(document.title);
    setError(null);
    setRenaming(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const title = draft.trim();
    if (title === "") {
      setError("Title can't be empty.");
      return;
    }
    if (title === document.title) {
      setRenaming(false);
      return;
    }
    setSaving(true);
    try {
      await onRename(document.id, title);
      setRenaming(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  if (renaming) {
    return (
      <li className="px-4 py-3">
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`rename-${document.id}`}>
            Document title
          </label>
          <input
            id={`rename-${document.id}`}
            autoFocus
            // Pre-select so typing replaces the old title straight away.
            onFocus={(event) => event.target.select()}
            value={draft}
            maxLength={TITLE_MAX_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setRenaming(false);
            }}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-base sm:min-h-10"
          />
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-55 sm:min-h-10"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setRenaming(false)}
            className="min-h-11 rounded-lg px-3 text-sm font-medium hover:bg-sunken sm:min-h-10"
          >
            Cancel
          </button>
        </form>
        <InlineError className="mt-2">{error}</InlineError>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-1 pr-2">
      <RowLink
        href={`/docs/${document.id}`}
        icon={<FileText className="size-5 shrink-0 text-accent" aria-hidden />}
        title={document.title}
        meta={<UpdatedAt iso={document.updatedAt} />}
      />
      <button
        type="button"
        onClick={startRenaming}
        aria-label={`Rename “${document.title}”`}
        title="Rename"
        className={ICON_BUTTON}
      >
        <Pencil className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete “${document.title}”`}
        title="Delete"
        className={`${ICON_BUTTON} hover:bg-danger-soft hover:text-danger`}
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </li>
  );
}

export function SharedDocumentRow({ document }: { document: SharedDocumentSummary }) {
  return (
    <li className="flex items-center gap-3 pr-4">
      <RowLink
        href={`/docs/${document.id}`}
        icon={<Users className="size-5 shrink-0 text-muted" aria-hidden />}
        title={document.title}
        meta={
          <>
            Shared by {document.ownerName} · <UpdatedAt iso={document.updatedAt} />
          </>
        }
      />
      {document.role === "editor" ? (
        <Badge tone="accent">
          <Pencil className="size-3" aria-hidden />
          Can edit
        </Badge>
      ) : (
        <Badge>
          <Eye className="size-3" aria-hidden />
          View only
        </Badge>
      )}
    </li>
  );
}
