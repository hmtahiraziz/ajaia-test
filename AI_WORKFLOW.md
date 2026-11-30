# AI workflow note

## Tools used

- **Claude Code** (Anthropic's coding agent, model Claude Fable 5.2) in the Claude desktop app, for planning, implementation, tests and documentation.
- Its built-in browser, to drive the running app the way a reviewer would (sign in, type, share, upload) and check the result.

No other AI tools were used.

## How the work was split

I used the agent as the implementer and kept the product decisions.

- **Plan first.** Before any code, I had it produce a written plan from the brief: scope, data model, access rules, build order, verification steps and risks. I chose the stack (Next.js full stack), the deployment path (Vercel + Turso, so reviewers need no local services), and which stretch items to allow, and approved the plan before it started.
- **Backend before UI.** The plan's build order put the data layer, access control and services first, with tests, then the HTTP API (exercised with curl), and only then the interface. Problems were found at the cheapest layer.
- **I set the version-history behaviour myself** after using it: keep a version 30 seconds after typing stops, and on Ctrl+S / ⌘S. The agent's part was working out how to do "after typing stops" on a server with no background jobs (the editor reports the pause on its next sync round, and the server double-checks that the document really has gone quiet).
- **Small commits** at each step, so the history shows the order things were built in.
- **Testing it myself changed the scope.** The approved plan cut real-time editing. When I tried the build with two windows side by side, edits in one did not show in the other until a reload, and that read as broken. I sent that back as a requirement. The cheap fix, re-fetching the document on a timer, was not used, because two people typing at once would overwrite each other; the agent implemented a CRDT (Yjs) synced over a polling endpoint instead, since the deployment target has no WebSockets.

## Where AI materially sped things up

- **Scaffolding and boilerplate**: schema, migrations, seed script, route handlers, and the dialog/toast/button primitives were produced in minutes rather than hours.
- **Test coverage**: 57 tests across permissions, live sync, import, export, versions and validation, written alongside the code they cover. The live-sync tests use a simulated second editor that speaks the real protocol, which made "two people type at once" a unit test.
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
| After rewriting a server module while the dev server was running, "restore version" returned a 500 (`prepareRestore is not a function`) although tests and the type checker were clean | Reading the server log instead of assuming a code bug | It was the dev server holding a stale module. Restarting it then caused open pages to reload in a loop; file-change tracing showed no source was changing, and clearing the dev cache fixed it. Confirmed against a production build that neither problem exists outside dev mode |
| Yjs loaded three times in one server process (Next.js bundles pages, route handlers and server-rendered components separately), which Yjs warns can break its type checks | A warning in the dev log during the live-sync work | Yjs configured as an external server package so there is one copy; verified the warning is gone in dev and in the production build |
| Version history that, after the move to live sync, recorded the first two characters of a new document as its only version and then nothing for five minutes | I asked for the versioning to be re-checked; a reproduction test printed the single version `"He"` | Snapshot rules rewritten as a pure function (original of an upload, resume after a pause, five-minute checkpoints, large deletions, restores) with a test per rule and an injectable clock |
| The rewritten version rules erred the other way: on the live site I typed into a new document for several minutes and history stayed empty, because a first version needed a one-minute pause | Trying it on the deployed site; the live database showed 48 saves and no versions, with no errors | First automatic version one minute into editing, a "Save version now" button, and labels saying why each version exists; migrations now run as part of the build so a deploy cannot go live ahead of its schema |
| Presence avatars that never appeared when I tested with two windows, although live editing worked | My own two-window test; the agent reproduced it by simulating a hidden window | The editor stopped syncing in any window that was not visible, so that person's presence expired. Background windows now keep a slow heartbeat, and closing a document removes the avatar immediately |
| Undo/Redo buttons announced as toggle buttons (`aria-pressed`); the "Remove" action lost its red color to a class conflict | Reading the accessibility tree and screenshots | Only real toggles are marked pressed; a dedicated button variant |

Things deliberately *not* accepted from the default path: an in-memory test database (libSQL's in-memory mode does not share state across connections reliably, so tests use a temp-file database built from the real migrations), and storing document content as HTML (JSON validated against the editor schema avoids sanitizing HTML at all).

## How correctness, UX and reliability were verified

- **Automated**: `npm test` (57 tests against a real SQLite database created from the production migrations), `npm run lint`, `npm run typecheck`, and `npm run build`, all clean. The same four run in GitHub Actions.
- **API level**: every route was called with curl as two different users, including the failure paths: no session, wrong password, invalid JSON, invalid content, empty title, unknown share email, viewer attempting to edit, editor attempting to share, access after revocation, unsupported and oversized uploads.
- **In the browser**, as Alice and then as Bob:
  - typed text and applied bold, italic, underline, a heading and a numbered list, reloaded, and confirmed the stored markup matched;
  - renamed in the editor and from the dashboard; created and deleted documents;
  - uploaded an unsupported file (clear error) and a Markdown file (new formatted document);
  - shared as viewer and confirmed the document appeared under "Shared with me", opened read-only, had no toolbar, and ignored typing;
  - created, previewed and restored a version, and confirmed the restore persisted after reload;
  - checked the dashboard and editor at phone width for overflow.
- **Live editing**, with one user in the browser and a second user driven by a script speaking the sync protocol over HTTP:
  - the second user's lines appeared in the open page about a second after each was sent, with no reload, in a read-only (viewer) page and in an editable one;
  - text typed in the browser reached the second user within two polls, and a rename propagated;
  - both typed during the same seconds and every edit survived, with the browser cursor staying where it was;
  - Undo removed only the browser user's own last edit;
  - each side saw the other in the presence list; a viewer's attempt to write got a 403;
  - changing a user's role while they had the document open switched their page between read-only and editable by itself.
- **Production mode**: built and served the production build locally and re-ran login, `.md`/`.docx` import and live sync against it, since development mode can hide bundling problems.

## What was not verified

- No automated browser test exists; UI flows were checked by hand as above.
- Live editing was verified with one real browser plus a scripted second client, and by unit tests of the merge. Two real browsers typing into the same paragraph at the same instant was not driven automatically.
- Live sync has not been load-tested; it was exercised with two or three clients.
- `.docx` import was tested with a constructed fixture, not a wide sample of real-world Word files.
