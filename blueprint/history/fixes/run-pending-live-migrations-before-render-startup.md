# Fix: Run pending Live migrations before Render startup

**Type:** Fix
**Status:** verified
**Branch:** fix/run-pending-live-migrations-before-render-startup

## The problem

The main app builds and starts without applying its checked-in Live migrations. The demo shares migrations 0000 through 0004. Native Live also needs 0005, which adds `live.games.correction_due`.

## The fix

- Add a root `npm run db:migrate` command backed by a compiled backend entry point. Use the app's validated database target, existing pg and Drizzle dependencies, `backend/drizzle/live` and the demo's `live.__drizzle_migrations` journal.
- Apply only pending migrations. Preserve existing data and journal entries, refuse conflicting history and handle overlapping starts safely. Report success or failure without credentials and exit nonzero on failure.
- Set the Render start command to `npm run db:migrate && npm start`. Document the command for the existing service. Keep install, build, standalone start and development commands unchanged. Leave warehouse schemas, the demo and existing migrations alone.

## Build steps

- [x] Wire the runner into Render and add focused checks. **Done when** an existing demo database gets only 0005, a second start applies nothing and migration failure prevents server startup.

## Verify

- Build both apps. Use disposable local PostgreSQL to check fresh setup, a populated 0004 upgrade, repeat and overlapping runs, incompatible history, failure handling and unchanged warehouse data.
- Inspect the production command and confirm local testing never targets a hosted or application database. Deployment, hosted changes, commit and push are separate decisions.

## Evidence

- `npm run build` passed. The standalone TypeScript check of `backend/scripts/check-live-migrations.ts` passed.
- `node --import tsx scripts/check-live-migrations.ts` from `backend` passed on disposable loopback PostgreSQL. Fresh setup applied six migrations, repeat applied zero and the warehouse test row stayed intact. Two concurrent upgrades from 0004 applied 0005 once and kept the journal and saved game.
- A missing lease table rolled back the column and journal entry. Root `npm run db:migrate` succeeded on current history and exited nonzero on a conflicting journal, blocking the second command in Render's `&&` chain. The disposable cluster was stopped and removed. No hosted checks or changes.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2407,"specSha256":"b65c2536c66821fe00aa8844981a0fe8caeb3df810d2f8a83016d1fd6307bf45","branch":"refs/heads/fix/run-pending-live-migrations-before-render-startup","head":"ea50f5797cf8c5c83eb9e7e3af8e76857ab0ad11","baseRef":"refs/heads/live","baseCommit":"a32aa40fcfb8d87277309eb86accec33d015d3d2","sourceTree":"89a1bbb7dd69ef3b7ae6e670c772f42648060d1a","absentOptional":[]} -->

## Independent review

# Independent Review

**Status:** passed
**Target commit:** ea50f5797cf8c5c83eb9e7e3af8e76857ab0ad11
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** b65c2536c66821fe00aa8844981a0fe8caeb3df810d2f8a83016d1fd6307bf45
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-29T23:20:50.109Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-29T23:26:12.743Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base master HEAD`, `Get-FileHash -Algorithm SHA256 blueprint/context/current-feature.md`, `git status --short --untracked-files=all` and `git diff --check master...HEAD` excluding the evidence files passed.
- Backend `tsc --noEmit` and `tsc --ignoreConfig --noEmit --strict --esModuleInterop --skipLibCheck --target es2022 --module node16 --moduleResolution node16 scripts/check-live-migrations.ts` passed.
- Backend `node --import tsx` runs of `scripts/check-live-foundations.ts`, `scripts/check-live-collector.ts`, `scripts/check-live-storage.ts` (offline), `scripts/check-live-api.ts` and `scripts/check-live-api.ts --built` passed.
- `node frontend/scripts/check-live-client.mjs` passed.
- `npm --prefix frontend run lint` failed with 19 errors in the ignored `frontend/.vite/postseason/main.jsx`. `npm --prefix frontend run lint -- --ignore-pattern ".vite/**"` passed.
- In-memory Node checks of the compiled runner with a stub database and Drizzle SQL compilation passed.

## Evidence

- Reviewed the full 386-file delta outside the two evidence files using diff-wide checks and targeted inspection. Covered the installed adapter changes, plans and histories, deployment configuration, package scripts, SQL, backend collector, persistence and streams, frontend client and page integrations, layout changes and tests. No missing relative imports or new focused tests surfaced. One new conditional skip needs a published local game.
- The runner takes its advisory lock before reading history in one transaction. All seven journal prefixes worked with LF and CRLF hashes in the isolated runner check. A mismatched hash stopped before any migration insert. Render chains startup with `&&` and the standalone start scripts remain unchanged.
- The verified spec records a successful build, disposable PostgreSQL fresh install, repeat and concurrent upgrade, data preservation, rollback and rejection of conflicting history. The reviewer independently exercised the compiled loopback API including a 15-second SSE heartbeat.

## Findings

- No new findings. F-03, F-37 and F-38 remain open at P3, P2 and P3 respectively. No open or fixed P0 or P1 findings.

## Remaining risk

- This evidence-only review did not rerun `npm run build`, `npm run db:migrate`, `node --import tsx scripts/check-live-migrations.ts` or the database portion of `scripts/check-live-storage.ts`. No disposable cluster was provided to the reviewer.
- Playwright was unavailable without a verified local backend. Hosted startup, real feeds, deployed streaming and game-night load remain unverified. No standalone unit, security scan or performance command is declared.
- The ordinary frontend lint command still sees an ignored Vite artifact. Generated files, dependencies and build output were excluded from source review.
