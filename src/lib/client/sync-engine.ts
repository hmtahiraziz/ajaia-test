import * as Y from "yjs";
import { base64ToBytes, bytesToBase64 } from "@/lib/base64";
import { api, ApiError, errorMessage, jsonBody } from "@/lib/client/api";
import { VERSION_AFTER_IDLE_MS } from "@/lib/collab/constants";
import type { AccessRole, Collaborator, SyncResult } from "@/lib/types";

/**
 * Browser side of live sync (the server side is lib/services/sync.ts).
 *
 * Roughly once a second, and sooner after a local edit, the engine sends the
 * edits made since the last acknowledged round plus a state vector, and
 * applies whatever the server says is missing. There is no WebSocket: the
 * app runs on serverless functions, and short polling is enough for edits
 * to show up in another window within about a second.
 */

export type SaveStatus =
  | { state: "saved" }
  | { state: "unsaved" }
  | { state: "saving" }
  | { state: "error"; message: string };

/** Base64 of an empty Yjs state vector, for requests that carry no document state. */
const EMPTY_STATE_VECTOR = "AA==";

/** Transaction origin used for updates that came from the server. */
const REMOTE_ORIGIN = "remote-sync";

const POLL_INTERVAL_MS = 1000;
const IDLE_POLL_INTERVAL_MS = 3000;
/**
 * A window that isn't visible (a background tab, or one covered by another
 * window) keeps syncing slowly, so its user still counts as present and it
 * is up to date when they come back.
 */
const BACKGROUND_POLL_INTERVAL_MS = 10_000;
const IDLE_AFTER_MS = 30_000;
const PUSH_DELAY_MS = 300;
const PRESENCE_INTERVAL_MS = 5000;
const MAX_BACKOFF_MS = 8000;
/** Don't alarm the user over a single dropped poll. */
const FAILURES_BEFORE_OFFLINE_NOTICE = 3;

/**
 * The shared document and what the server is known to have. Lives as long
 * as the editor component, so it survives the engine being stopped and
 * restarted (which React does when a page is hidden and shown again).
 */
export type CollabSession = {
  ydoc: Y.Doc;
  /** State vector of everything the server has acknowledged. */
  acked: Uint8Array;
  /** True when there are local edits the server has not acknowledged. */
  dirty: boolean;
  pendingTitle: string | null;
  revision: number;
  /** When this user last changed the content (ms since epoch), if ever. */
  lastEditAt: number | null;
  /** True from an edit until a version has been requested for it. */
  versionDue: boolean;
  /** Set by the running engine; called on every local edit. */
  onLocalChange: (() => void) | null;
};

export function createCollabSession(initial: {
  ydocState: string;
  revision: number;
}): CollabSession {
  const ydoc = new Y.Doc();
  Y.applyUpdate(ydoc, base64ToBytes(initial.ydocState), REMOTE_ORIGIN);
  const session: CollabSession = {
    ydoc,
    acked: Y.encodeStateVector(ydoc),
    dirty: false,
    pendingTitle: null,
    revision: initial.revision,
    lastEditAt: null,
    versionDue: false,
    onLocalChange: null,
  };
  ydoc.on("update", (_update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    session.dirty = true;
    session.lastEditAt = Date.now();
    session.versionDue = true;
    session.onLocalChange?.();
  });
  return session;
}

/** Queues a rename; it goes out with the next sync round. */
export function queueTitle(session: CollabSession, title: string): void {
  session.pendingTitle = title;
  session.onLocalChange?.();
}

type EngineOptions = {
  documentId: string;
  session: CollabSession;
  canWrite: boolean;
  role: AccessRole;
  onStatus: (status: SaveStatus) => void;
  onRemoteTitle: (title: string) => void;
  onCollaborators: (collaborators: Collaborator[]) => void;
  /** The user's role changed or access was removed; the page must reload. */
  onAccessChanged: () => void;
};

export class SyncEngine {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dueAt = Number.POSITIVE_INFINITY;
  private running: Promise<boolean> | null = null;
  private stopped = false;
  /** Set when the server rejected an edit that can never succeed. */
  private halted = false;
  private failures = 0;
  private lastPresenceAt = 0;
  private lastActivityAt = Date.now();

  constructor(private readonly options: EngineOptions) {}

  start(): void {
    this.options.session.onLocalChange = this.handleLocalChange;
    document.addEventListener("visibilitychange", this.handleVisibility);
    window.addEventListener("pagehide", this.announceLeaving);
    // Restarted with edits the previous engine never got acknowledged.
    if (this.hasPending()) this.emitStatus({ state: "unsaved" });
    this.scheduleWithin(0);
  }

  /** Stops polling. Anything unsent is pushed one last time on the way out. */
  stop(): void {
    const { session } = this.options;
    if (session.onLocalChange === this.handleLocalChange) session.onLocalChange = null;
    document.removeEventListener("visibilitychange", this.handleVisibility);
    window.removeEventListener("pagehide", this.announceLeaving);
    this.clearTimer();
    this.stopped = true; // from here on, no more callbacks into the UI
    // The final save must not re-announce presence after we say we've left.
    this.lastPresenceAt = Number.MAX_SAFE_INTEGER;
    if (this.hasPending() && !this.halted) void this.sync();
    this.announceLeaving();
  }

  /**
   * Tells the server this user has closed the document, so their avatar
   * disappears for others straight away instead of timing out. Uses
   * sendBeacon because it also works while the page is being closed.
   */
  private announceLeaving = (): void => {
    const body = jsonBody({ leave: true, stateVector: EMPTY_STATE_VECTOR });
    try {
      navigator.sendBeacon(
        `/api/documents/${this.options.documentId}/sync`,
        new Blob([body], { type: "application/json" }),
      );
    } catch {
      // Best effort: presence expires by itself if this doesn't get through.
    }
  };

  /** Resolves true once every local change has been acknowledged. */
  async flush(): Promise<boolean> {
    while (this.hasPending() || this.running) {
      if (this.halted) return false;
      if (!(await this.sync())) return false;
    }
    return true;
  }

  private hasPending(): boolean {
    const { session, canWrite } = this.options;
    return canWrite && (session.dirty || session.pendingTitle !== null);
  }

  private emitStatus(status: SaveStatus): void {
    if (!this.stopped) this.options.onStatus(status);
  }

  private handleLocalChange = (): void => {
    this.lastActivityAt = Date.now();
    if (!this.running) this.emitStatus({ state: "unsaved" });
    this.scheduleWithin(PUSH_DELAY_MS);
  };

  private handleVisibility = (): void => {
    if (document.visibilityState === "visible") this.scheduleWithin(0);
  };

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.dueAt = Number.POSITIVE_INFINITY;
  }

  /** Makes sure a round happens within `delay` ms; never pushes one later. */
  private scheduleWithin(delay: number): void {
    if (this.stopped || this.halted) return;
    const due = Date.now() + delay;
    if (this.timer && this.dueAt <= due) return;
    this.clearTimer();
    this.dueAt = due;
    this.timer = setTimeout(this.tick, delay);
  }

  private tick = async (): Promise<void> => {
    this.clearTimer();
    if (this.stopped || this.halted) return;
    const ok = await this.sync();
    this.scheduleWithin(this.nextDelay(ok));
  };

  private nextDelay(ok: boolean): number {
    if (!ok) return Math.min(POLL_INTERVAL_MS * 2 ** this.failures, MAX_BACKOFF_MS);
    if (this.hasPending()) return PUSH_DELAY_MS;
    const inBackground =
      document.visibilityState === "hidden" && !this.options.session.versionDue;
    if (inBackground) return BACKGROUND_POLL_INTERVAL_MS;
    const idle = Date.now() - this.lastActivityAt > IDLE_AFTER_MS;
    return idle ? IDLE_POLL_INTERVAL_MS : POLL_INTERVAL_MS;
  }

  /** Runs one round, or joins the one already in flight. */
  private sync(): Promise<boolean> {
    this.running ??= this.round().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async round(): Promise<boolean> {
    const { session, canWrite, documentId } = this.options;
    const { ydoc } = session;

    // Capture what this request carries, synchronously, so edits made while
    // it is in flight are cleanly left for the next round.
    const sendingEdits = canWrite && session.dirty;
    const sendingTitle = canWrite ? session.pendingTitle : null;
    session.dirty = false;
    session.pendingTitle = null;
    const vectorAtSend = Y.encodeStateVector(ydoc);
    const update = sendingEdits ? Y.encodeStateAsUpdate(ydoc, session.acked) : undefined;
    const pushing = sendingEdits || sendingTitle !== null;
    // Typing stopped a while ago and everything is saved: ask the server to
    // keep this state as a version.
    const editAtSend = session.lastEditAt;
    const requestVersion =
      canWrite &&
      session.versionDue &&
      !sendingEdits &&
      editAtSend !== null &&
      Date.now() - editAtSend >= VERSION_AFTER_IDLE_MS;
    const wantsPresence = Date.now() - this.lastPresenceAt >= PRESENCE_INTERVAL_MS;

    if (pushing) this.emitStatus({ state: "saving" });

    try {
      const result = await api<SyncResult>(`/api/documents/${documentId}/sync`, {
        method: "POST",
        body: jsonBody({
          update: update ? bytesToBase64(update) : undefined,
          stateVector: bytesToBase64(vectorAtSend),
          title: sendingTitle ?? undefined,
          revision: session.revision,
          presence: wantsPresence || undefined,
          checkpoint: requestVersion || undefined,
        }),
      });

      if (result.update) {
        Y.applyUpdate(ydoc, base64ToBytes(result.update), REMOTE_ORIGIN);
        this.lastActivityAt = Date.now();
      }
      // Everything present at send time is now on the server. If nothing was
      // typed meanwhile, that includes what we just received.
      session.acked = session.dirty ? vectorAtSend : Y.encodeStateVector(ydoc);
      session.revision = result.revision;
      this.failures = 0;
      // Done, unless the user started typing again while this was in flight.
      if (requestVersion && session.lastEditAt === editAtSend) session.versionDue = false;

      if (this.stopped) return true;
      if (wantsPresence) {
        this.lastPresenceAt = Date.now();
        this.options.onCollaborators(result.collaborators ?? []);
      }
      if (session.pendingTitle === null) this.options.onRemoteTitle(result.title);
      if (result.role !== this.options.role) this.options.onAccessChanged();
      this.emitStatus(this.hasPending() ? { state: "unsaved" } : { state: "saved" });
      return true;
    } catch (error) {
      // Put back what was not acknowledged. Resending is safe: Yjs updates
      // are idempotent, so a request that did reach the server is harmless.
      if (sendingEdits) session.dirty = true;
      if (sendingTitle !== null && session.pendingTitle === null) {
        session.pendingTitle = sendingTitle;
      }
      this.failures += 1;
      if (this.stopped) return false;

      const status = error instanceof ApiError ? error.status : 0;
      if (status === 403 || status === 404) {
        // Access was removed or downgraded while the page was open.
        this.halted = true;
        this.options.onAccessChanged();
        return false;
      }
      if (status === 400) {
        // The server will never accept this edit; retrying would loop.
        this.halted = true;
        this.emitStatus({
          state: "error",
          message: `${errorMessage(error)} Reload the page to continue.`,
        });
        return false;
      }
      if (this.hasPending()) {
        this.emitStatus({ state: "error", message: errorMessage(error) });
      } else if (this.failures >= FAILURES_BEFORE_OFFLINE_NOTICE) {
        this.emitStatus({ state: "error", message: "Connection lost. Reconnecting…" });
      }
      return false;
    }
  }

  /** "Retry" in the UI: try again now instead of waiting for the backoff. */
  retry(): void {
    if (this.halted) return;
    this.clearTimer();
    this.scheduleWithin(0);
  }
}
