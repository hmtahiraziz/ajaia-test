# AI workflow note

## Tools used

- **Claude Code** (Anthropic's coding agent, model Claude Fable 5.2) in the Claude desktop app, for planning, implementation, tests and documentation.
- Its built-in browser, to drive the running app the way a reviewer would (sign in, type, share, upload) and check the result.

No other AI tools were used.

## How the work was split

I used the agent as the implementer and kept the product decisions.

- **Plan first.** Before any code, I had it produce a written plan from the brief: scope, data model, access rules, build order, verification steps and risks. I chose the stack (Next.js full stack), the deployment path (Vercel + Turso, so reviewers need no local services), and which stretch items to allow, and approved the plan before it started.
- **Backend before UI.** The plan's build order put the data layer, access control and services first, with tests, then the HTTP API (exercised with curl), and only then the interface. Problems were found at the cheapest layer.
- **Small commits** at each step, so the history shows the order things were built in.

## Where AI materially sped things up

- **Scaffolding and boilerplate**: schema, migrations, seed script, route handlers, and the dialog/toast/button primitives were produced in minutes rather than hours.
- **Test coverage**: 30 tests across permissions, import, export, versions and validation, written alongside the code they cover.
- **Reading unfamiliar framework changes.** Next.js 16 ships its docs inside the package and changed several things (Cache Components on by default, `middleware` renamed to `proxy`, pages kept mounted when hidden). The agent read the bundled docs before writing pages instead of relying on older patterns.
- **Documentation**: first drafts of the README and architecture note, written from the code as built.

## AI output that was changed or rejected

These are the concrete cases from this build where the first output was wrong and was caught:

| What it produced | How it was caught | What replaced it |
| --- | --- | --- |
| Version pruning using `LIMIT -1 OFFSET 20`; the ORM silently dropped the limit and generated invalid SQL | Version-history tests failed | Fetch the (at most 21) ids and trim in code |
| Design tokens declared with Tailwind's `@theme inline`, so the CSS variables used by custom rules did not exist and the page rendered unstyled on a dark background | First look at the page in a browser | Separate non-inline `@theme` block; explicit light color scheme |
| A `.docx` test fixture generated with macOS `textutil` | Inspecting the converted output: it had no real Word heading or list styles, so the test would have proven nothing | A hand-built WordprocessingML fixture with real heading styles and numbering |
| `.docx` import that silently dropped underline | The new fixture's output was missing the underline mark | Explicit style mapping for underline, plus a test |
| Upload button left in its "Uploading…" state after navigating to the new document | Returning to the dashboard in the browser: the page had been kept mounted and still showed the spinner | Clear busy flags when the action finishes; key the editor on the saved revision so re-opened documents are never stale |
| Data loading written as effects that set state synchronously | The React lint rule failed | Effects that subscribe and update state from the response, with cancellation |
| Server validation that accepted a `javascript:` link (the editor refused to render it, but it was still stored) | A targeted check of what the validator accepted | Reject unsafe link protocols at the server boundary; skip them on export; tests for both |
| A speculative `serverExternalPackages` setting added "to be safe" for the import libraries | It was unverified, and the build already passed without it | Removed; instead ran a production build locally and tested import against it |
| Undo/Redo buttons announced as toggle buttons (`aria-pressed`); the "Remove" action lost its red color to a class conflict | Reading the accessibility tree and screenshots | Only real toggles are marked pressed; a dedicated button variant |

Things deliberately *not* accepted from the default path: an in-memory test database (libSQL's in-memory mode does not share state across connections reliably, so tests use a temp-file database built from the real migrations), and storing document content as HTML (JSON validated against the editor schema avoids sanitizing HTML at all).

## How correctness, UX and reliability were verified

- **Automated**: `npm test` (30 tests against a real SQLite database created from the production migrations), `npm run lint`, `npm run typecheck`, and `npm run build`, all clean. The same four run in GitHub Actions.
- **API level**: every route was called with curl as two different users, including the failure paths: no session, wrong password, invalid JSON, invalid content, empty title, unknown share email, viewer attempting to edit, editor attempting to share, access after revocation, unsupported and oversized uploads.
- **In the browser**, as Alice and then as Bob:
  - typed text and applied bold, italic, underline, a heading and a numbered list, reloaded, and confirmed the stored markup matched;
  - renamed in the editor and from the dashboard; created and deleted documents;
  - uploaded an unsupported file (clear error) and a Markdown file (new formatted document);
  - shared as viewer and confirmed the document appeared under "Shared with me", opened read-only, had no toolbar, and ignored typing;
  - created, previewed and restored a version, and confirmed the restore persisted after reload;
  - checked the dashboard and editor at phone width for overflow.
- **Production mode**: built and served the production build locally and re-ran login and `.md`/`.docx` import against it, since development mode can hide bundling problems.

## What was not verified

- No automated browser test exists; UI flows were checked by hand as above.
- Two people editing the same document at the same moment was not tested beyond confirming the documented last-write-wins behaviour.
- `.docx` import was tested with a constructed fixture, not a wide sample of real-world Word files.
