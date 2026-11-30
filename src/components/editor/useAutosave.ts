"use client";

import type { JSONContent } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, jsonBody } from "@/lib/client/api";

export type SaveStatus =
  | { state: "saved" }
  | { state: "unsaved" }
  | { state: "saving" }
  | { state: "error"; message: string };

const AUTOSAVE_DELAY_MS = 1000;

/**
 * Debounced autosave for one document.
 *
 * - Edits are coalesced: we track *that* the title/content changed and read
 *   the latest value when the request is actually sent.
 * - Only one request is in flight at a time, so an older save can never
 *   land after a newer one. Changes made mid-request go out in the next one.
 * - A failed save keeps the changes pending; the next edit or "Retry"
 *   resends them.
 */
export function useAutosave(documentId: string, getContent: () => JSONContent | null) {
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });

  const pendingTitle = useRef<string | null>(null);
  const contentDirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const getContentRef = useRef(getContent);
  useEffect(() => {
    getContentRef.current = getContent;
  });

  const saveLoop = useCallback(async (): Promise<boolean> => {
    while (pendingTitle.current !== null || contentDirty.current) {
      const title = pendingTitle.current;
      const content = contentDirty.current ? getContentRef.current() : null;
      pendingTitle.current = null;
      contentDirty.current = false;

      const patch = {
        ...(title !== null ? { title } : {}),
        ...(content ? { content } : {}),
      };
      if (Object.keys(patch).length === 0) break;

      setStatus({ state: "saving" });
      try {
        await api(`/api/documents/${documentId}`, {
          method: "PATCH",
          body: jsonBody(patch),
        });
      } catch (error) {
        // Put the changes back, unless something newer replaced them.
        if (title !== null && pendingTitle.current === null) pendingTitle.current = title;
        if (content) contentDirty.current = true;
        setStatus({ state: "error", message: errorMessage(error) });
        return false;
      }
    }
    setStatus({ state: "saved" });
    return true;
  }, [documentId]);

  /** Saves anything pending now. Resolves to true once everything is saved. */
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    running.current ??= saveLoop().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [saveLoop]);

  const schedule = useCallback(() => {
    setStatus((current) => (current.state === "saving" ? current : { state: "unsaved" }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
  }, [flush]);

  const saveTitle = useCallback(
    (title: string) => {
      pendingTitle.current = title;
      schedule();
    },
    [schedule],
  );

  const saveContent = useCallback(() => {
    contentDirty.current = true;
    schedule();
  }, [schedule]);

  // Save on the way out (navigating to another page in the app).
  useEffect(() => () => void flush(), [flush]);

  // Closing the tab can't wait for a request, so ask the browser to confirm.
  const hasUnsavedChanges = status.state !== "saved";
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  return { status, saveTitle, saveContent, flush };
}
