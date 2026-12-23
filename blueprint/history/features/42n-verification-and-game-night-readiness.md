# Feature: Verification and game-night readiness

**From build-plan:** feature 42n
**Build attempt:** 1
**Status:** verified
**Branch:** feature/verification-and-game-night-readiness
**Integration branch:** live

## Goal

Make the native Live experience reproducible on a quiet day. Prove what the app does as viewers arrive, leave and return, including exactly when upstream polling and live database activity stop. Leave a repeatable record of local results and any outstanding hosting and real-game checks before 42o.

## Design reference

Use the current native scoreboard and analysis screens. Adapt the sibling `jmp-euroleague-live-demo/frontend/src/components/ReplayLab.tsx` and `SourceHealthTab.tsx` and their playback and health helpers for developer controls and diagnostics. Keep this site's existing panel, focus, theme and responsive patterns. The demo checkout and its ignored recordings must not be runtime dependencies.

## In scope

- Development-only playback of recorded game data and passive source health for an open game. Provide a small, deterministic offline example that works on a clean checkout.
- Repeatable evidence across the collector, temporary storage, HTTP, SSE, client and current-season views, including the fixture surfaces integrated in 42m.
- Verify resource use, accessibility, both themes, responsive behavior and delivery through the built Express app. Document and perform the hosted checks when an authorized native deployment is available. Identify what still needs real game traffic.

## Out of scope

- 42o cutover, replacing the public redirect or wake checks, changing the Live tab's existing development behavior, removing `LIVE_URL` or `LIVE_DEV_URL`, or retiring the demo.
- No deployment, push, remote configuration, live upstream collection, Neon experiments, load testing on shared infrastructure, or merge into `master`. No new production diagnostics endpoint, scheduled probes, persistent telemetry, recording service, data migration or warehouse writes.
- Keep current timing, demand, caching, data eligibility and retention rules. Surface any newly discovered product defect with reproduction evidence for a focused fix. Do not relax assertions to make the exercise pass.

## Build loop

Start from local `live` with 42m integrated. Check for relevant changes on local `master` again before final verification and flag any missing fixes for review. Work through the steps in order, checking each, with one feature review after all steps and no checkpoint commits. Apply the configured regular gates. `/complete` creates the final commit and requires separate approval to squash-merge into `live`.

## Build steps

- [x] 1. **Make offline replay usable.** Inventory the existing recording reader, demo controls and native rendering inputs. Reuse the recording format and existing normalization for a small synthetic timeline. Accept a compatible local recording without uploading it or committing real data. Expose replay from the development native Live screen even on a quiet day. Mount the existing scoreboard and analysis against the replay clock in isolation from live hooks. Support play, pause, seek, speed, pregame, tip-off when known, final and exit. Label playback clearly. Stop timers and discard replay state on exit or game change.
  **Done when** a focused browser check plays a game forward, seeks back before a change and reaches a corrected final twice with identical results. No later observation leaks backwards. Two windows move independently. Empty, malformed or unsupported input gives an associated, announced error that clears on valid selection. Replaying creates no live subscription, upstream request, database work or change to real scores.

- [x] 2. **Show source health in development.** Read each source from the already open detail or replay view. Show the seven names, waiting, OK, empty, error and blocked states, last check, last valid value, change time, next check, latency, failure counts and bounded recent outcomes where supplied. Distinguish stale, missing, unchanged and newly corrected values. Use the relevant clock and safe text. Keep the controls and fixture out of production imports and static assets.
  **Done when** a focused test changes one source from healthy to failed to recovered while others stay current. A failed check leaves the last valid time intact. Missing timing stays unavailable. Opening and closing diagnostics adds no requests or demand. The production build and route smoke check show no lab, health UI, recording assets or way to enable them by URL.

- [x] 3. **Measure demand, sharing and shutdown.** Extend the current offline scripts where coverage is missing. Use a controllable clock, fake upstream and observable request, database and lease counts. Run two eligible games concurrently, overlapping card viewers and detail viewers, one game upgrading while the other stays score-only. Exercise hiding, disconnection, abandoned tabs, rapid return, downgrade and last-viewer departure. Include a quiet day, changed tip-off, cancellation, postponement and hard stops during grace.
  **Done when** per-game counts over recorded intervals prove the demand and cadence rules below, independent of viewer count. Check just before and at expiry. Pending writes finish before lease release. Advance through further polling and renewal intervals with no viewers and show zero new upstream, live SQL, cleanup or renewal activity. Health, navigation alone, unrelated pages and historical views leave an idle collector idle. Renewed valid demand restarts once.

- [x] 4. **Exercise recovery and publication.** Cover a midgame join with missing history, stale and partial replies, malformed data, source refusal, reconnection, revision gaps, server restart and ownership transfer. Use the isolated PostgreSQL exercise for actual fencing, retention and recovery. Exercise overtime, a withdrawn final, downward correction, delayed publication across midnight, an unwatched game and a stale cached preview. Follow the existing game URL into the warehouse report.
  **Done when** scripts and browser cases show no duplicate owner or stale overwrite, no invented history or zeroes, visible delays and recovery, and consistent corrected scores and plays across affected tabs and cards. Restart preserves deadlines. The published report takes precedence at the same address and old events cannot reopen collection. Missing snapshots and report errors offer the existing honest fallback and retry. Live failure leaves unrelated Express routes usable.

- [x] 5. **Check the viewer experience.** Exercise Live, the pinned score, Dashboard, Overview, Box score, Team comparison, Play-by-play, Game flow, Shooting and Rotations. Follow representative links from Home, Games, teams, Compare, season Overview and postseason, then return. Include loading, empty, postponed, unavailable, partial, delayed, error and completed states. Exercise direct links, keyboard navigation and filters during updates, Back, focus restoration and reduced motion.
  **Done when** focused Playwright checks and a recorded visual review cover both EuroLeague themes at 320px, around 640px and 1024px, and a wide desktop. Verify readable contrast, semantic labels, visible focus, accessible chart information, non-color status cues, sensible announcements without repeated clock chatter, no stolen focus, obscured controls or page overflow. Historical pages, official results, standings, Compare actions and bracket outcomes remain intact.

- [x] 6. **Verify delivery and record readiness.** Check the built single-service path against `render.yaml` and exercise the existing live router with controlled local inputs. Measure actual streamed arrival times, sizes and resource counts. Write a concise readiness record linked from the README with reproducible commands, environment, revision, observations, failures and remaining checks. Provide the exact authorized hosted procedure from browser through the public edge and Render to Express, including how to end demand and confirm shutdown.
  **Done when** local evidence distinguishes first snapshot, subsequent events, heartbeats, reconnect and close from a buffered response. Compare live cache headers and untouched warehouse caching. Record hosted evidence only from a permitted deployment serving this native revision. If unavailable, explicitly mark hosted streaming unverified and retain it as a pre-cutover check. List real game-night checks, expected results, stop conditions and outstanding defects. Run the final build and relevant checks and record results without claiming production readiness from simulation.

## Files / areas

- `backend/src/live/{recording,game,coverage,collector,state,hub,model}.ts`, `backend/src/live/storage/`, `backend/src/routes/live.ts`, `backend/src/index.ts` and `render.yaml` define the behavior under test. Prefer existing seams and targeted changes to `backend/scripts/check-live-*.ts`.
- `frontend/src/live/LivePage.jsx`, `NativeLivePage.jsx`, `NativeGame.jsx`, `LiveMatch.jsx`, `LiveAnalysis.jsx`, the live client and stream, and adjacent development-only modules. Inspect `frontend/src/games/GameDetailPage.jsx` and the existing fixture consumers for integration checks.
- `frontend/scripts/check-live-client.mjs`, `frontend/e2e/live-native.spec.js`, `live-fixtures.spec.js`, `live.spec.js`, `responsive.spec.js` and relevant layout specs. Keep readiness evidence in the repository documentation, outside generated test output.

## Data / contracts

- Keep the canonical `EYYYY:gameCode` identity with numeric game codes 1 through 9999. Validate recording identity, ordered finite observation times, endpoint, HTTP status and payload before use. Preserve the demo's season, game and events with `at`, `endpoint`, `httpStatus`, optional `data` and `error`. At a replay position only use information available then. Failed checks affect health, never the timestamp of good data. Keep input local, render as text and omit raw feed bodies, arbitrary error details, paths and secrets from diagnostics and evidence.
- Eligibility and demand must both hold. Use schedule data before five minutes to tip-off. Carry active games across midnight. Highest demand wins per game. Visible cards share Header every 15 seconds. Opening a game fetches missing detail immediately. Header, BoxScore and PlayByPlay normally refresh every 15 seconds. Points, Evolution, Comparison and ShootingGraphic use 22.5 seconds. Preserve concurrency limits, backoff and upstream 403/429 halt.
- Allow 60 seconds after last relevant demand ends before downgrade or shutdown. Expire hidden and disconnected viewers. During final corrections allow at most one poll per source every two minutes. Stop by ten minutes after confirmed final or the existing six-hour missing-final limit. Grace cannot extend either deadline. Summaries stay in memory. Only changed detail belongs in temporary PostgreSQL `live` storage with seven-day retention. Measure lease work separately from detail writes.
- Preserve one shared visible-score query with bounded batches and one stream for the open game per client. The server owns eligibility, validation, revisions, lease and polling. Keep passive `GET /api/live/collection`, `/api/live/games` summaries without detail, `/api/live/games/:season/:game` snapshots and its `/events` stream. Verify invalid, denied, missing, rate-limited and unavailable responses retain existing status and safe error shape. Check slow-client bounds, cleanup and reconnect snapshots.
- Verify `Cache-Control: no-store, no-transform` on live responses, `text/event-stream` and `X-Accel-Buffering: no` at Express, and actual incremental delivery with no browser or edge cache reuse. Compare repeated requests, timing, revisions and available cache evidence along the hosting path. Preserve normal warehouse caching. A header check alone cannot establish delivery.

## Testing

- No project Verify or unit test command is declared. Use the existing checks. From `backend`, run `node --import tsx scripts/check-live-foundations.ts` and likewise `check-live-collector.ts`, `check-live-api.ts` and `check-live-storage.ts`. Distinguish the in-memory storage checks from the integration path requiring `LIVE_SCRATCH_PORT` and `LIVE_SCRATCH_PASSWORD` for a dedicated empty loopback test cluster. Never use the application database for that exercise.
- From the root run `node frontend/scripts/check-live-client.mjs` and `npm run build`. Inspect generated production assets. From `frontend` run scoped lint and, only after `/api/health` reports `target` equal to `local`, run `npx playwright test live-native.spec.js live-fixtures.spec.js live.spec.js responsive.spec.js postseason-layout.spec.js` and affected layout specs. Isolate upstream and external wake requests in local exercises. Follow the project rule for broad shared changes.
- Record scenario duration, viewer and game counts, upstream calls by source, SQL reads, writes and renewals, stream and listener counts, payload sizes and observed resource use before, during and after activity. Separate simulated time from wall time and local measurements from hosted consumption. No invented performance thresholds or cost estimates.
- A real game night still needs confirmation of actual schedule changes, source timing and gaps, concurrent games, real corrections when observed, publication timing, edge delivery and idle resource use. Mark unobserved cases pending. Stop live checks on upstream refusal, unexpected duplicate collection or persistent idle activity. Do not create a second collector for verification.

## Notes for the AI

- Keep replay separate from real demand. Use existing React, Vite development guards, theme tokens and native controls. Reuse the available tests and source models before adding helpers. No new dependency or automatic background work is planned.
- Never read real environment files or log credentials. Report blocked, skipped and failed checks separately. Keep the current production redirect and one-collector rollout boundary intact until 42o.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":14179,"specSha256":"e9b193d56f6bc0df225d5d2a65a655522a6899f5c914491f6a02b2dc7aeb1ee1","branch":"refs/heads/feature/verification-and-game-night-readiness","head":"7567d74eaa116e320aa7731602374e242b075020","baseRef":"refs/heads/live","baseCommit":"7567d74eaa116e320aa7731602374e242b075020","sourceTree":"c08d195a48e1c15589f0175a2c9e2798149d275d","absentOptional":[]} -->
