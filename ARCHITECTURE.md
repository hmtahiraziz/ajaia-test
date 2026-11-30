# Architecture note

## What I prioritized, and why

The brief rewards a coherent slice over breadth, so I ordered the work by what a reviewer would actually exercise:

1. **Not losing what people write.** An editor that drops text is worthless whatever else it does. The document is a CRDT, so concurrent edits merge instead of overwriting; saves are idempotent and retried until acknowledged; the save state is always visible; and version history can bring back earlier content.
2. **Access logic that is correct, not just present.** Sharing is the "full stack" part of the brief. All permission decisions live in one module and are covered by tests, including the cases that are easy to get wrong (a non-shared user probing for a document, an editor trying to share, a version id from another document).
3. **File upload that produces something useful.** Uploading a `.docx` or `.md` and getting a properly structured, editable document is more product-relevant than attaching a blob.
4. **Low reviewer friction.** One-click demo accounts, no services to install locally, a seeded document that explains what to try.

Real-time co-editing was originally cut: the first version saved whole documents and showed other people's changes only on reload. Testing it with two windows side by side made it obvious that this reads as broken in a "collaborative" editor, so it was added, done properly with a CRDT rather than as a refresh-on-change shortcut that would lose text when two people type at once. What is still cut is listed at the end.

## Stack

| Layer | Choice | Reason |
| --- | --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript strict | One codebase and one deployment for UI and API |
| Editor | Tiptap 3 (ProseMirror) | Schema-based document model; the same schema runs on the server |
| Co-editing | Yjs (CRDT) over a short-polling HTTP endpoint | Merges concurrent edits; needs no WebSocket, so it runs on serverless |
| Data | SQLite via libSQL + Drizzle ORM | A file locally (zero setup), Turso in production, same driver and SQL |
| Auth | Seeded accounts, scrypt password hashes, signed HTTP-only JWT cookie (`jose`) | Enough to demonstrate multi-user access without building account management |
| Validation | Zod at every route boundary | Typed inputs inside, user-facing messages outside |
| Tests | Vitest against a real database built from the migrations | Tests run the same SQL as production |
| Hosting | Vercel + Turso | Free, no cold-start sleep, nothing for reviewers to pay for |

## Shape of the code

```
Browser ── fetch ──▶ Route handler ──▶ Service ──▶ access.ts ──▶ Drizzle ──▶ SQLite / Turso
 (React + Tiptap)    (session, Zod,     (business    (role and
                      error mapping)     rules)       permission)
```

- **Route handlers are thin.** Each one reads the session, validates input with Zod, calls a service and returns JSON. A single wrapper turns thrown errors into `{ error: { code, message } }` with the right status.
- **Services are framework-free.** They take `(db, userId, …)` and throw typed domain errors. That is why the tests can call them directly against a temp database with no HTTP or mocking.
- **Pages** read the session and initial data on the server, then hand off to client components that talk to the same JSON API.

## Data model

```
users              (id, email UNIQUE, name, password_hash, created_at)
documents          (id, owner_id → users, title, content JSON, ydoc_state BLOB, revision,
                    editing_since, created_at, updated_at)
document_presence  (document_id → documents, user_id → users, last_seen_at)
                   PRIMARY KEY (document_id, user_id)
document_shares    (document_id → documents, user_id → users, role, created_at)
                   PRIMARY KEY (document_id, user_id)
document_versions  (id, document_id → documents, title, content JSON, kind, created_by → users,
                    created_at)
```

Ownership is a column on the document; shares only ever grant `viewer` or `editor`. That makes "exactly one owner" a property of the schema rather than something code has to maintain, and the composite primary key makes duplicate shares impossible.

**Content is stored as Tiptap/ProseMirror JSON, not HTML.** Structure is preserved exactly, nothing is ever rendered from stored HTML (so there is no stored-XSS surface to sanitize), and the server can validate a save against the real schema.

**Each document has two representations, written together.** `ydoc_state` is the Yjs state used for live editing; `content` is the readable JSON snapshot derived from it on every write. Lists, export, version history and validation all read `content` and never need to know about Yjs. `ydoc_state` is created lazily, on the server, the first time a document is opened, so every client starts from the same shared history (two clients each converting the JSON themselves would duplicate the content when merged).

## Access model

`src/lib/access.ts` is the only place that decides permissions:

| Role | read | write (edit, restore versions) | manage (share, delete) |
| --- | --- | --- | --- |
| owner | ✓ | ✓ | ✓ |
| editor | ✓ | ✓ | – |
| viewer | ✓ | – | – |

- No access at all returns **404**, identical to a missing document, so ids cannot be probed.
- Insufficient role returns **403** with a message the UI shows as-is.
- The UI hides what you cannot do, but that is presentation only. Every API call re-checks on the server, and the session user is re-read from the database on each request.

## Editing, saving and live sync

The editor schema is defined once (`src/lib/editor/extensions.ts`) and used by the browser editor, the server-side import, and server-side validation of every write. Anything the server stores is something the editor can render.

**The protocol** is one endpoint, `POST /api/documents/:id/sync`, called by every open editor about once a second and sooner after a local edit:

```
client → { update?: edits since last acknowledged round,
           stateVector: what the client already has,
           title?, revision, presence?, checkpoint? }
server → { update: everything the client is missing, revision, title, role, collaborators? }
```

- **Why this is safe.** Yjs updates commute and are idempotent. A request that is retried, duplicated, or raced by another editor cannot lose or double-apply text, so the client simply resends until acknowledged. This is what makes plain HTTP good enough.
- **Server writes are compare-and-swap** on `revision`: load state, merge the update, write only if the revision is unchanged, otherwise reload and merge again. Two simultaneous requests can never overwrite each other's state.
- **Every write is validated** after merging: the result must parse against the editor schema, stay under 1 MB, and contain no links other than `http`, `https`, `mailto` or `tel`. An update that would produce anything else is rejected and nothing is stored.
- **Access is checked on every round.** Pulling needs read access; pushing edits or a title needs write access. The response carries the caller's current role, so a role change or revocation takes effect in an open page within a second.
- **Cheap when idle.** If the client's revision matches, the server answers without decoding the document. Polling slows to every 3 seconds after 30 seconds without changes, and to every 10 seconds while the tab is hidden.
- **Presence** is a heartbeat row per user and document. A visible window refreshes it every five seconds and a background window every ten, so someone with the document open in another tab still counts as present. Closing the document removes the row at once (a `leave` message sent with `sendBeacon`); otherwise a row is ignored after 75 seconds, long enough to outlast the timer throttling browsers apply to long-hidden tabs.

**Why polling rather than WebSockets:** the app deploys to serverless functions, which cannot hold connections open. Short polling costs about a second of latency and one small request per second per open editor; in exchange there is no extra service to run or pay for. The protocol does not depend on the transport, so it could move to a WebSocket unchanged.

## File import

`upload → size/type checks → convert to HTML (marked / mammoth) → parse against the editor schema → validated JSON → new document`

Parsing against the schema is what makes import safe: scripts, images, inline styles and anything else the editor does not support are dropped during conversion rather than filtered afterwards. Limits (types and 2 MB) live in one module that drives the server check, the file picker and the help text, so the UI cannot drift from the server.

## Version history

Saves arrive every fraction of a second while someone types, so "a version per save" would be noise. Versions are kept at the moments a person would plausibly want to return to.

**When typing stops.** The main rule: 30 seconds after someone stops typing, the document is kept as they left it. The server cannot notice a pause by itself (there are no background jobs on serverless), so the editor, which is polling anyway, sets a `checkpoint` flag on a sync round once its user has been idle for 30 seconds. The server then keeps a version only if nobody has changed the document for at least 20 seconds, so one person pausing never captures a collaborator mid-sentence, and only if it differs from the newest version.

**On request.** Ctrl+S / ⌘S and the "Save version now" button keep the current state immediately.

**Before a change replaces something** (`shouldSnapshot`, a pure function with a test per case), as a safety net for cases the pause rule cannot cover:

- the original, the first time an uploaded or seeded document is edited;
- a checkpoint a minute into a stretch of uninterrupted typing, then about every five minutes (the document records when the current stretch began, in `editing_since`);
- the state before a large deletion (half or more of a document of 200+ characters), regardless of timing;
- the state before a restore, always, so a restore can be undone;
- where a document stood when editing resumes after a pause, if that was not already kept (for example, the tab was closed before the 30 seconds were up).

An empty document or a duplicate of the newest version is never kept. Each version records why it exists (`pause`, `manual`, `auto` or `restore`) so the list can say "After edits by…", "Saved by…", "Before changes by…" or "Before a restore by…".

The restored content is applied by the editor as an ordinary edit to the shared document, so it reaches everyone who has it open. Only the newest 50 versions per document are kept, and a failure while recording history is logged but never fails a save or a sync round.

## Framework-specific decisions

- Next.js 16 enables Cache Components by default, which prerenders a static shell and requires request-time data to sit behind `<Suspense>`. Every page here is per-user, so pages are a static shell plus one suspended, request-time component, and nothing uses `use cache`.
- With that setting the router keeps previous pages mounted but hidden. Two consequences are handled explicitly: transient "busy" UI state is cleared when an action finishes rather than left set on navigation, and the sync engine is stopped when the editor is hidden and resumes (catching up from the server) when it is shown again.
- Next.js bundles server components, route handlers and server-rendered client components separately, which would load three copies of Yjs into one process. Yjs is therefore loaded as an external package on the server so there is exactly one.
- Signing in and out do a full page load, so nothing cached for one user can be shown to the next.

## Trade-offs I would revisit

- **Polling.** Fine at this scale; at real scale I would move sync to a persistent connection and keep documents in memory between writes instead of loading the state per request.
- **No live cursors.** Presence shows who is here, not where they are.
- **Yjs state grows** with edit history (deletions leave small markers). It would need periodic compaction for very long-lived documents.
- **JWT sessions cannot be revoked individually.** Acceptable for seeded demo accounts; real accounts would want server-side sessions.
- **Version pruning and snapshotting are not in one transaction.** A failure between them leaves at worst an extra version; I chose simplicity over a transaction here.
- **No end-to-end browser test.** The service-level tests cover the logic; the UI flows were verified by hand in a browser (see AI_WORKFLOW.md).
