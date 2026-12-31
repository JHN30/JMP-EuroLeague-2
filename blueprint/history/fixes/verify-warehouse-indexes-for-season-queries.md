# Fix: Verify warehouse indexes for season queries

**Type:** Fix
**Status:** verified
**Branch:** fix/verify-warehouse-indexes-for-season-queries
**Integration branch:** live

Batch 14 covers PERF-13 from the local performance report.

## The problem

The application schema shows keys but cannot establish which secondary indexes the warehouse publishes. A missing index in a schema file alone does not prove a slow read. The app treats published season tables as read-only.

## The fix

Verify all six leads against local PostgreSQL with current repository queries. Benchmark justified candidates on temporary data only. Record a reproducible proposal for the warehouse publisher, with measured tradeoffs and post-publish checks. Do not alter app migrations, managed tables, pipeline or production.

## Build steps

- [x] **Baseline.** Inventory actual indexes and inspect local EXPLAIN ANALYZE with buffers across each reported query family. *Done when* the notes distinguish expensive scans from selective or cheap reads.
- [x] **Candidate comparison.** Try promising keys on session-local copies and compare plans, timings and results. *Done when* the reference documents evidence, candidate SQL, exclusions and ownership.

## Verify

Confirm the local target and schema, use bound repository parameters, compare representative player and season reads, check the source inventory after rollback and audit the report. No schema change is part of the app release.

## Verification and audit

- Added a standalone local read-only checker in `backend/scripts/check-season-indexes.ts`. Its strict TypeScript check passed with `npx --no-install tsc --ignoreConfig --noEmit --strict --skipLibCheck --target es2022 --module node16 --esModuleInterop scripts/check-season-indexes.ts` from backend. The root build passed. This diagnostic does not change browser or API behavior.
- Both summary and full-plan runs completed locally. The final check returned 12 existing indexes across 11 relations and 33 nonempty SQL results. A remote-host fixture was rejected before connecting. The checker keeps the repository's bindings on one read-only connection, restores the query handler, rolls back and closes the pool.
- Tested candidate keys on temporary copies. All 33 ordered results matched. Six definitions passed a further syntax check on temporary tables. The original catalog is unchanged. The player game-log key regressed form and was excluded. No new unresolved audit findings.
- See [the publisher handoff](../../reference/perf-13-warehouse-indexes.md) for trial results, exclusions, DDL and instructions. Warehouse adoption and production validation remain external. No managed indexes have been deployed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2708,"specSha256":"be4b8add8aa2b26174ad81054dc502717d5364e97e642b7deb31e9024c1cb3fa","branch":"refs/heads/fix/verify-warehouse-indexes-for-season-queries","head":"e09d58121f68127ba0106c5d5e51f1b0cf3bb912","baseRef":"refs/heads/live","baseCommit":"e09d58121f68127ba0106c5d5e51f1b0cf3bb912","sourceTree":"83d17260608dcae6387c5d1f0fdc7ae73981ecab","absentOptional":[]} -->
