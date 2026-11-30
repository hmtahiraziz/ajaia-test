# Submission contents

## Links

| Item | Where |
| --- | --- |
| Live product | https://ajaia-docs-phi-nine.vercel.app |
| Walkthrough video | https://www.loom.com/share/8fc8a0f141eb4675ac5332ce929f7a65 (also in [VIDEO_URL.txt](VIDEO_URL.txt)) |

## Test accounts

All three are seeded and listed on the login page with one-click sign-in.

| Name | Email | Password |
| --- | --- | --- |
| Alice Johnson | `alice@example.com` | `demo1234` |
| Bob Martinez | `bob@example.com` | `demo1234` |
| Carol Nguyen | `carol@example.com` | `demo1234` |

To review sharing: sign in as Alice in one window and Bob in a private window, then follow "Try the sharing flow" in the README.

## What is in this folder

| File or folder | What it is |
| --- | --- |
| `README.md` | Overview, local setup and run instructions, demo accounts, supported file types, what works, what was cut, what comes next |
| `ARCHITECTURE.md` | Architecture note: priorities, data model, access model, trade-offs |
| `AI_WORKFLOW.md` | AI workflow note: tools, where AI helped, what was changed or rejected, how the work was verified |
| `SUBMISSION.md` | This file |
| `VIDEO_URL.txt` | Link to the 3–5 minute walkthrough video |
| `docs/screenshots/` | Five screenshots: login, dashboard, editor, share dialog, view-only document |
| `src/` | Application source: pages, API routes, components, services |
| `tests/` | Automated tests (Vitest) and fixtures |
| `drizzle/` | SQL migrations |
| `scripts/` | Database migrate and seed scripts |
| `.github/workflows/ci.yml` | CI: lint, typecheck, tests, build |
| `.env.example` | Environment variables, all optional for local development |
| `package.json`, `package-lock.json`, config files | Dependencies and tooling configuration |

`node_modules/`, `.next/` and the local database in `data/` are not included; `npm install` and `npm run db:setup` recreate them.

## Running locally

```bash
npm install
npm run db:setup
npm run dev
```

Requires Node.js 22.12 or newer. No environment variables or external services are needed. Full instructions are in the README.

## Status of each requirement

| Requirement | Status |
| --- | --- |
| Create, rename, edit, save and reopen documents | Working |
| Bold, italic, underline, headings, bulleted and numbered lists | Working |
| File upload (`.txt`, `.md`, `.docx` up to 2 MB → new document) | Working; limits stated in the UI and README |
| Owner, grant access, owned vs shared distinction | Working, with viewer and editor roles |
| Persistence of documents, formatting and sharing | Working (SQLite locally, Turso in production) |
| Setup instructions, validation and error handling, automated tests, architecture note | Included |
| Live deployment | Deployed on Vercel with a Turso database — see Links above |
| Walkthrough video | Recorded — see Links above |
| Stretch: live co-editing with presence, role-based sharing, Markdown export, version history | Working |

## What is incomplete

Nothing in the core requirements is partial. The following were left out on purpose and are explained in the README and architecture note: live cursors and selections, WebSocket transport (live sync uses one-second polling), comments, sign-up, images and tables, public link sharing.

With another 2–4 hours I would add, in order: live cursors and selections; one Playwright end-to-end test of sharing and live editing; a persistent-connection transport for sync; sign-up and invitations.
