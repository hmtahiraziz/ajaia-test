# Ajaia Docs

A lightweight collaborative document editor: create and format documents in the browser, turn uploaded files into documents, share them with other people as a viewer or an editor, and edit them together live.

Built as a deliberately scoped take-home slice. See [ARCHITECTURE.md](ARCHITECTURE.md) for what was prioritized and why, [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used, and [SUBMISSION.md](SUBMISSION.md) for the list of deliverables.

**Live URL:** https://ajaia-docs-phi-nine.vercel.app

![Editor](docs/screenshots/03-editor.jpg)

## Demo accounts

The app ships with three seeded accounts. They are listed on the login page with one-click sign-in.

| Name | Email | Password |
| --- | --- | --- |
| Alice Johnson | `alice@example.com` | `demo1234` |
| Bob Martinez | `bob@example.com` | `demo1234` |
| Carol Nguyen | `carol@example.com` | `demo1234` |

Alice owns a seeded "Welcome to Ajaia Docs" document. To test sharing, sign in as Alice in one window and as Bob in a private/incognito window.

## Run it locally

Requires **Node.js 22.12 or newer** (24 also works). No database server or other service is needed: local data lives in a SQLite file at `./data/local.db`.

```bash
npm install
npm run db:setup   # creates ./data/local.db, applies migrations, seeds the demo accounts
npm run dev        # http://localhost:3000
```

No environment variables are needed for development. To run a production build locally, copy `.env.example` to `.env.local` and set `SESSION_SECRET` (the app refuses to start in production mode without one):

```bash
cp .env.example .env.local   # then set SESSION_SECRET, e.g. from: openssl rand -base64 32
npm run build
npm run start
```

To start again from a clean database, delete the `data/` folder and re-run `npm run db:setup`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` / `npm run start` | Apply pending migrations and build for production / serve it |
| `npm test` | Run the automated tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate route types and run `tsc` |
| `npm run db:setup` | Apply migrations and seed demo data (safe to re-run) |
| `npm run db:generate` | Generate a new SQL migration after changing `src/lib/db/schema.ts` |

## What works end to end

**Documents**

- Create, rename (from the dashboard or in the editor), reopen and delete documents.
- Rich text: bold, italic, underline, headings 1–3, bulleted and numbered lists, undo/redo, with the usual keyboard shortcuts.
- Autosave a fraction of a second after each change. Cmd/Ctrl+S saves immediately and also keeps a version (see version history below). A status next to the title always shows *Saved*, *Unsaved changes…*, *Saving…* or *Not saved* with a Retry action. Closing the tab with unsaved changes asks for confirmation.
- Content is stored as structured JSON (the editor's own document model), so formatting survives refresh exactly.

**Live co-editing**

- When two people have the same document open, each sees the other's edits within about a second, without reloading. Viewers watch changes arrive; editors can type at the same time.
- Simultaneous edits are merged, not overwritten: the document is a Yjs CRDT, so two people typing in different places (or the same place) both keep their text.
- Avatars in the header show who else has the document open, including people who have it in a background tab. They disappear as soon as that person closes the document.
- Renames, and changes to your own access (viewer ⇄ editor, or access removed), also take effect in the open page without a manual reload.

**File upload**

- "Upload file" on the dashboard turns a file into a new, editable document named after the file.
- **Supported types: `.txt`, `.md`, `.docx`. Maximum size: 2 MB.** This is stated next to the button.
- `.md` and `.docx` keep headings, bold/italic/underline, links and lists. Images, tables and custom styling are dropped (see limitations).
- Unsupported types, empty files, oversized files and files that are not really `.docx` are rejected with a specific message. The obvious cases are caught in the browser before uploading; the server checks everything again.

**Sharing**

- Every document has one owner. The owner can share it by email with another account as **Can view** or **Can edit**, change the role later, or remove access.
- The dashboard separates **My documents** from **Shared with me**; shared documents show who shared them and a *Can edit* / *View only* badge.
- Viewers get a read-only editor with no toolbar and a banner explaining why; they still see edits live. Editors can edit and use version history but cannot share or delete.
- Access is enforced on the server for every request. A document you have no access to returns "not found", the same as one that does not exist.

**Stretch items included**

- Live co-editing with presence, as above.
- Role-based sharing (viewer / editor), as above.
- **Download .md**: export any document you can open as Markdown.
- **Version history**: owners and editors can preview and restore earlier states. A version is kept automatically **30 seconds after you stop typing**, about every 5 minutes during long uninterrupted stretches, the first time an uploaded or seeded document is edited, and always just before a large deletion or a restore. You can also keep one at any time with **Ctrl+S / ⌘S** or the **Save version now** button. The newest 50 are kept.

### Try the sharing flow

1. Sign in as **Alice** and open "Welcome to Ajaia Docs".
2. Click **Share**, pick `bob@example.com`, leave the role as *Can view*, click Share.
3. In a private window, sign in as **Bob**. The document appears under **Shared with me** with a *View only* badge and opens read-only.
4. With both windows side by side, type as Alice: the text appears in Bob's window about a second later, and each header shows the other person's avatar.
5. As Alice, change Bob's role to *Can edit*. Bob's page switches to the editable view by itself; now type in both windows at once and both edits are kept.
6. As Alice, click **Remove** next to Bob. Bob's page switches to "not found".

## Not included, on purpose

- **Live cursors and selections** of other people. You see their edits and that they are present, but not where their cursor is.
- **WebSockets.** Live sync uses short polling (about one request per second per open editor), because the app is deployed on serverless functions. Edits arrive within roughly a second rather than instantly.
- Offline editing. Edits made while disconnected are kept in the open tab and sent when the connection returns, but do not survive closing the tab.
- Comments and suggestion mode.
- Sign-up, password reset and login rate limiting. Accounts are seeded.
- Folders, search, and sorting options on the dashboard.
- Images and tables in the editor (and therefore in imports).
- Public "anyone with the link" sharing, and sharing with people who do not have an account.
- PDF export, and importing a file into an existing document.

### Known limitations

- When your role on an open document changes, the page reloads itself to show the right view; anything typed in the instant before a downgrade to viewer is not saved (the server refuses it).
- Restoring a version replaces the whole document for everyone who has it open.
- Markdown has no underline, so underlined text is exported as `<u>…</u>`.
- `.docx` import relies on Word's built-in heading and list styles; text formatted to merely look like a heading stays a paragraph.
- Importing is limited to 2 MB per file, and a document's content to 1 MB.

### What I would build next (2–4 hours)

1. Live cursors and selections (Yjs awareness), carried on the existing sync endpoint.
2. One Playwright end-to-end test of sharing and live editing across two browser contexts.
3. Move sync to a WebSocket or server-sent events on a host that supports them, to cut latency and request volume.
4. Sign-up, and invitations for people without an account.

## Tests

```bash
npm test
```

57 tests run against a real SQLite database created from the production migrations:

- **Live sync** (`tests/live-sync.test.ts`): one editor's change reaches another; simultaneous edits merge; a retried request does not duplicate text; viewers can follow but not write; unsupported content is rejected; titles and presence propagate.
- **Access and sharing** (`tests/sharing-access.test.ts`): owner, editor and viewer permissions; non-shared users get "not found"; owned vs shared lists; role changes and revocation; validation of share requests.
- **File import** (`tests/import.test.ts`): `.txt`, `.md` and a real `.docx` fixture map onto the right editor nodes; scripts and unsafe links are dropped; bad files are rejected.
- **Version history** (`tests/versions.test.ts`): what is and isn't kept as a version (30 seconds after typing stops, but not while a collaborator is still typing; no first-keystroke noise; five-minute checkpoints; the original of an upload; large deletions), saving a version on request, pruning, restore, and that a history failure never fails a save.
- **Markdown export** (`tests/markdown-export.test.ts`) and **input validation** (`tests/validation.test.ts`).

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, tests and a production build on every push.

## Deploying (Vercel + Turso)

Vercel's filesystem is read-only, so production uses a hosted libSQL database on [Turso](https://turso.tech). Both have free tiers; reviewers never need an account.

1. Create a Turso database and note its URL (`libsql://…`) and an auth token.
2. Apply migrations and seed the demo accounts against it, once, from your machine:

   ```bash
   TURSO_DATABASE_URL="libsql://…" TURSO_AUTH_TOKEN="…" npm run db:setup
   ```

3. Import the repository into Vercel and set three environment variables: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `SESSION_SECRET` (a random string of 32+ characters).
4. Deploy. The default Next.js build settings work unchanged. `npm run build` applies any pending database migrations before building, so later deployments keep the schema up to date by themselves.

## Project layout

```
src/app/                 pages and API route handlers
src/components/          UI: dashboard, editor, dialogs, small primitives
src/lib/access.ts        who can do what with a document (single source of truth)
src/lib/services/        documents, shares, versions, sync — framework-free business logic
src/lib/client/          browser-side sync engine and API helper
src/lib/import/          .txt / .md / .docx → document
src/lib/export/          document → Markdown
src/lib/editor/          the document schema shared by browser and server
src/lib/db/              Drizzle schema, client, migrations runner, seed
drizzle/                 generated SQL migrations
tests/                   Vitest suites and fixtures
```
