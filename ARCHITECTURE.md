# Architecture note

## What I prioritized, and why

The brief rewards a coherent slice over breadth, so I ordered the work by what a reviewer would actually exercise:

1. **Not losing what people write.** An editor that drops text is worthless whatever else it does. Autosave is serialized (one request in flight, newer edits queued), failures stay pending and are retried, the save state is always visible, and version history can bring back overwritten content.
2. **Access logic that is correct, not just present.** Sharing is the "full stack" part of the brief. All permission decisions live in one module and are covered by tests, including the cases that are easy to get wrong (a non-shared user probing for a document, an editor trying to share, a version id from another document).
3. **File upload that produces something useful.** Uploading a `.docx` or `.md` and getting a properly structured, editable document is more product-relevant than attaching a blob.
4. **Low reviewer friction.** One-click demo accounts, no services to install locally, a seeded document that explains what to try.

Real-time co-editing was the main thing I cut. Done properly it needs a CRDT (Yjs), a persistent connection and a different deployment shape; done badly it corrupts documents. Role-based sharing, Markdown export and version history were cheaper and each deepens a core flow.

## Stack

| Layer | Choice | Reason |
| --- | --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript strict | One codebase and one deployment for UI and API |
| Editor | Tiptap 3 (ProseMirror) | Schema-based document model; the same schema runs on the server |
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
documents          (id, owner_id → users, title, content JSON, created_at, updated_at)
document_shares    (document_id → documents, user_id → users, role, created_at)
                   PRIMARY KEY (document_id, user_id)
document_versions  (id, document_id → documents, title, content JSON, created_by → users, created_at)
```

Ownership is a column on the document; shares only ever grant `viewer` or `editor`. That makes "exactly one owner" a property of the schema rather than something code has to maintain, and the composite primary key makes duplicate shares impossible.

**Content is stored as Tiptap/ProseMirror JSON, not HTML.** Structure is preserved exactly, nothing is ever rendered from stored HTML (so there is no stored-XSS surface to sanitize), and the server can validate a save against the real schema.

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

## Editing and saving

- The editor schema is defined once (`src/lib/editor/extensions.ts`) and used by the browser editor, the server-side import, and server-side validation of every save. Anything the server stores is something the editor can render.
- Saves are validated server-side: must parse against the schema, at most 1 MB, and links may only use `http`, `https`, `mailto` or `tel`.
- Autosave (`useAutosave`) debounces by one second, sends at most one request at a time, and reads the latest content at send time rather than queueing stale snapshots. An older save can therefore never land after a newer one from the same tab.
- Concurrent edits from different people are last-write-wins. This is a deliberate cut, documented in the README, with version history as the recovery path.

## File import

`upload → size/type checks → convert to HTML (marked / mammoth) → parse against the editor schema → validated JSON → new document`

Parsing against the schema is what makes import safe: scripts, images, inline styles and anything else the editor does not support are dropped during conversion rather than filtered afterwards. Limits (types and 2 MB) live in one module that drives the server check, the file picker and the help text, so the UI cannot drift from the server.

## Version history

Before content is overwritten, the outgoing state is snapshotted if it has text, differs from the incoming content, and no snapshot was taken in the last five minutes. Autosave fires constantly, so "a version per save" would be noise; a time window gives useful restore points cheaply. Restoring always snapshots the current state first, so a restore can be undone. Only the newest 20 versions per document are kept.

## Framework-specific decisions

- Next.js 16 enables Cache Components by default, which prerenders a static shell and requires request-time data to sit behind `<Suspense>`. Every page here is per-user, so pages are a static shell plus one suspended, request-time component, and nothing uses `use cache`.
- With that setting the router keeps previous pages mounted but hidden. Two consequences are handled explicitly: transient "busy" UI state is cleared when an action finishes rather than left set on navigation, and the editor is keyed on the document's saved revision so re-opening a document always starts from the latest server state.
- Signing in and out do a full page load, so nothing cached for one user can be shown to the next.

## Trade-offs I would revisit

- **Last-write-wins.** The first improvement would be a revision check on save, then live updates.
- **JWT sessions cannot be revoked individually.** Acceptable for seeded demo accounts; real accounts would want server-side sessions.
- **Version pruning and snapshotting are not in one transaction.** A failure between them leaves at worst an extra version; I chose simplicity over a transaction here.
- **No end-to-end browser test.** The service-level tests cover the logic; the UI flows were verified by hand in a browser (see AI_WORKFLOW.md).
