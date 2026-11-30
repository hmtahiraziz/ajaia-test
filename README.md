# Ajaia Docs

A lightweight collaborative document editor: create and format documents in the browser, turn uploaded files into documents, and share them with other people as a viewer or an editor.

Built as a deliberately scoped take-home slice. See [ARCHITECTURE.md](ARCHITECTURE.md) for what was prioritized and why, [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used, and [SUBMISSION.md](SUBMISSION.md) for the list of deliverables.

**Live URL:** _not deployed yet — added here once the Vercel deployment is live_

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
| `npm run build` / `npm run start` | Production build / serve it |
| `npm test` | Run the automated tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate route types and run `tsc` |
| `npm run db:setup` | Apply migrations and seed demo data (safe to re-run) |
| `npm run db:generate` | Generate a new SQL migration after changing `src/lib/db/schema.ts` |

## What works end to end

**Documents**

- Create, rename (from the dashboard or in the editor), reopen and delete documents.
- Rich text: bold, italic, underline, headings 1–3, bulleted and numbered lists, undo/redo, with the usual keyboard shortcuts.
- Autosave about a second after you stop typing, plus Cmd/Ctrl+S. A status next to the title always shows *Saved*, *Unsaved changes…*, *Saving…* or *Not saved* with a Retry action. Closing the tab with unsaved changes asks for confirmation.
- Content is stored as structured JSON (the editor's own document model), so formatting survives refresh exactly.

**File upload**

- "Upload file" on the dashboard turns a file into a new, editable document named after the file.
- **Supported types: `.txt`, `.md`, `.docx`. Maximum size: 2 MB.** This is stated next to the button.
- `.md` and `.docx` keep headings, bold/italic/underline, links and lists. Images, tables and custom styling are dropped (see limitations).
- Unsupported types, empty files, oversized files and files that are not really `.docx` are rejected with a specific message. The obvious cases are caught in the browser before uploading; the server checks everything again.

**Sharing**

- Every document has one owner. The owner can share it by email with another account as **Can view** or **Can edit**, change the role later, or remove access.
- The dashboard separates **My documents** from **Shared with me**; shared documents show who shared them and a *Can edit* / *View only* badge.
- Viewers get a read-only editor with no toolbar and a banner explaining why. Editors can edit and use version history but cannot share or delete.
- Access is enforced on the server for every request. A document you have no access to returns "not found", the same as one that does not exist.

**Stretch items included**

- Role-based sharing (viewer / editor), as above.
- **Download .md**: export any document you can open as Markdown.
- **Version history**: the previous state is saved automatically when existing content is changed (at most one snapshot every 5 minutes, newest 20 kept). Owners and editors can preview and restore a version; restoring keeps the replaced state in the history too.

### Try the sharing flow

1. Sign in as **Alice** and open "Welcome to Ajaia Docs".
2. Click **Share**, pick `bob@example.com`, leave the role as *Can view*, click Share.
3. In a private window, sign in as **Bob**. The document appears under **Shared with me** with a *View only* badge and opens read-only.
4. Back as Alice, change Bob's role to *Can edit*. Bob reloads the document and can now edit; Alice sees Bob's changes after a reload.
5. As Alice, click **Remove** next to Bob. Bob's next request for the document returns "not found".

## Not included, on purpose

- **Real-time co-editing and presence.** Two people can edit the same document, but changes appear on reload and concurrent saves are last-write-wins. Version history is the safety net.
- Comments and suggestion mode.
- Sign-up, password reset and login rate limiting. Accounts are seeded.
- Folders, search, and sorting options on the dashboard.
- Images and tables in the editor (and therefore in imports).
- Public "anyone with the link" sharing, and sharing with people who do not have an account.
- PDF export, and importing a file into an existing document.

### Known limitations

- A viewer or editor who has a document open does not see a role change until they reload; the server rejects their saves immediately either way.
- Markdown has no underline, so underlined text is exported as `<u>…</u>`.
- `.docx` import relies on Word's built-in heading and list styles; text formatted to merely look like a heading stays a paragraph.
- Importing is limited to 2 MB per file, and a document's content to 1 MB.

### What I would build next (2–4 hours)

1. Presence and live updates: start with polling for "someone else changed this document" and a reload prompt, then move to Yjs for true co-editing.
2. A stale-write check (send the last-seen revision with each save and reject on mismatch) so a concurrent edit is surfaced instead of overwritten.
3. One Playwright end-to-end test of the share flow across two browser contexts.
4. Sign-up, and invitations for people without an account.

## Tests

```bash
npm test
```

30 tests run against a real SQLite database created from the production migrations:

- **Access and sharing** (`tests/sharing-access.test.ts`): owner, editor and viewer permissions; non-shared users get "not found"; owned vs shared lists; role changes and revocation; validation of share requests.
- **File import** (`tests/import.test.ts`): `.txt`, `.md` and a real `.docx` fixture map onto the right editor nodes; scripts and unsafe links are dropped; bad files are rejected.
- **Markdown export** (`tests/markdown-export.test.ts`), **version history** (`tests/versions.test.ts`) and **input validation** (`tests/validation.test.ts`).

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, tests and a production build on every push.

## Deploying (Vercel + Turso)

Vercel's filesystem is read-only, so production uses a hosted libSQL database on [Turso](https://turso.tech). Both have free tiers; reviewers never need an account.

1. Create a Turso database and note its URL (`libsql://…`) and an auth token.
2. Apply migrations and seed the demo accounts against it, once, from your machine:

   ```bash
   TURSO_DATABASE_URL="libsql://…" TURSO_AUTH_TOKEN="…" npm run db:setup
   ```

3. Import the repository into Vercel and set three environment variables: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `SESSION_SECRET` (a random string of 32+ characters).
4. Deploy. The default Next.js build settings work unchanged.

## Project layout

```
src/app/                 pages and API route handlers
src/components/          UI: dashboard, editor, dialogs, small primitives
src/lib/access.ts        who can do what with a document (single source of truth)
src/lib/services/        documents, shares, versions — framework-free business logic
src/lib/import/          .txt / .md / .docx → document
src/lib/export/          document → Markdown
src/lib/editor/          the document schema shared by browser and server
src/lib/db/              Drizzle schema, client, migrations runner, seed
drizzle/                 generated SQL migrations
tests/                   Vitest suites and fixtures
```
