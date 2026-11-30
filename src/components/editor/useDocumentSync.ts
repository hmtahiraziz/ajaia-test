"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  queueTitle,
  SyncEngine,
  type CollabSession,
  type SaveStatus,
} from "@/lib/client/sync-engine";
import type { AccessRole, Collaborator } from "@/lib/types";

/**
 * Runs live sync for one open document and exposes what the UI needs: the
 * save status, who else is here, and ways to rename and to wait for a save.
 */
export function useDocumentSync({
  documentId,
  session,
  role,
  onRemoteTitle,
}: {
  documentId: string;
  session: CollabSession;
  role: AccessRole;
  /** Called when someone else (or another tab) renamed the document. */
  onRemoteTitle: (title: string) => void;
}) {
  const canWrite = role !== "viewer";
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const engineRef = useRef<SyncEngine | null>(null);

  const onRemoteTitleRef = useRef(onRemoteTitle);
  useEffect(() => {
    onRemoteTitleRef.current = onRemoteTitle;
  });

  useEffect(() => {
    const engine = new SyncEngine({
      documentId,
      session,
      canWrite,
      role,
      onStatus: setStatus,
      onRemoteTitle: (title) => onRemoteTitleRef.current(title),
      onCollaborators: setCollaborators,
      // A changed role or removed access means the page is showing the wrong
      // UI; reloading gets the right one (read-only, editable, or not found).
      onAccessChanged: () => window.location.reload(),
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.stop();
      engineRef.current = null;
    };
  }, [documentId, session, canWrite, role]);

  // Closing the tab can't wait for a request, so ask the browser to confirm.
  const hasUnsavedChanges = status.state !== "saved";
  useEffect(() => {
    if (!canWrite || !hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [canWrite, hasUnsavedChanges]);

  const saveTitle = useCallback(
    (title: string) => {
      if (canWrite) queueTitle(session, title);
    },
    [canWrite, session],
  );

  /** Resolves true once every local change has reached the server. */
  const flush = useCallback(
    () => engineRef.current?.flush() ?? Promise.resolve(true),
    [],
  );

  const retry = useCallback(() => engineRef.current?.retry(), []);

  return { status, collaborators, saveTitle, flush, retry };
}
