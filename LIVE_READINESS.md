# Native Live game-night checks

**42o cutover candidate.** The normal Live and game addresses now use the native client in both builds. Hosted traffic has not been switched by this work. Public streaming and real game-night behavior remain unverified.

## Try a game without polling

In the development app, select **Live**, then **Replay lab** below the list. The sample starts paused. Play through the failed refresh, recovery, 81-78 final and 80-78 correction. Seek back to tip-off. Open **Source health** to compare the last check with the last valid value. Exit to return to today's games.

A local file can replace the sample. Choose a demo `.json.gz` or plain JSON recording with season, game and time-ordered events. The browser parses it locally. Event times are epoch milliseconds. Each event needs an endpoint and HTTP status, with optional data or error. Empty, malformed and out-of-order files are rejected. The lab keeps the timeline in tab memory until exit or replacement. Use a trusted local recording. No files are uploaded or saved. An observation missing from the recording cannot be recovered.

**Source health** also appears under the native game scoreboard when a view is available. It observes the existing feed. A dash means unavailable, including response time when a source supplies none. Recent checks are newest first. The lab and diagnostics are development-only.

## Repeat local verification

Use the installed dependencies and Node 24. Run from the repository root, then the indicated subfolders. No real feed or Neon credentials are needed for the scripts.

```sh
npm run build
node frontend/scripts/check-live-client.mjs
cd backend
node --import tsx scripts/check-live-foundations.ts
node --import tsx scripts/check-live-collector.ts
node --import tsx scripts/check-live-api.ts
node --import tsx scripts/check-live-api.ts --built
node --import tsx scripts/check-live-storage.ts
node --import tsx scripts/check-live-finals.ts
```

The finals check covers saving complete stats after the last play, with nobody watching, late visits, restarts, corrections, outages and shutdown. It uses controlled feeds and counts every request.

The built check loads the compiled Express router and hub with a controlled session on loopback. It waits for a real heartbeat. The storage command alone checks serialization and correction diffs. To repeat the database run, use a **fresh, disposable PostgreSQL cluster** bound to 127.0.0.1 with an empty postgres database, user `live_test`, password authentication and a port in 49152-65535. Set `LIVE_SCRATCH_PORT` and `LIVE_SCRATCH_PASSWORD` for that shell only. Rerun the storage command. Require the isolated migrations and idle checks in its output. Stop and dispose of the scratch cluster afterward. Never target the application database.

With both local servers available, check that `GET http://localhost:3000/api/health` reports `target` equal to `local` before any browser run. Playwright sends `X-Disable-Live: 1` by default. The API rejects marked summary, detail and stream requests before looking up fixtures. Mocked responses and passive status checks still work. Use the matching backend revision even when reusing an existing server. From `frontend` run the following.

```sh
npx playwright test live-native.spec.js live-fixtures.spec.js live.spec.js responsive.spec.js postseason-layout.spec.js detail-back-links.spec.js back-link-scroll.spec.js --workers=4
npm run test:browser -- --workers=4
```

Review the screenshots under `frontend/test-results`. Verify focus after Back, keyboard selection, readable charts and missing-data messages, pinned score placement and that updates do not move focus. Check the build output under `frontend/dist/assets` for accidental Replay lab, Source health or recording content.

To test the compiled migration command after building, run `node --import tsx scripts/check-live-migrations.ts` from `backend` with the same scratch settings on a separate, empty disposable cluster. It creates a test database and simulates an incompatible journal. Stop and dispose of that cluster after the check.

## 42n baseline on Windows, Node 24 and Chromium

These measurements describe the earlier development preview based on `live` at `7567d74`, before the production route changed.

- Build, scoped ESLint, focused TypeScript, client and backend checks passed. The five browser specs passed all 88 tests. The local master branch had no commits missing from live.
- Two independent replays, invalid input, correction, rewind, source failure and recovery passed. A local 4,308-event E2026 game 66 recording reached 85-82. All eight analysis tabs were opened at 320, 640, 1024 and 1440px in both themes, without page overflow, uncaught errors or Live API requests. The browser still uses the site's ordinary season data.
- Reviewed light and dark screenshots, including 320px and the 640px and 1024px layouts. Keyboard checks covered the replay controls, diagnostic disclosure, direct links, pinned score and focus return. Reduced-motion checks included both sides of the two breakpoints. Sampled contrast for diagnostic labels, values, Play and score text was at least 4.91 to 1. Status uses text and the seek clock is outside the status region. No screen reader session was performed.
- Browser scenarios exercised the scoreboard, analyses, visible fixture demand on Home, Games, team pages, Compare, season Overview and postseason, as well as missing snapshots, midnight, delayed publication, corrected plays, report retry and official results taking precedence. Historical views and official bracket outcomes remained separate.
- Scratch PostgreSQL checks covered lease ownership, rejected stale writes, changed data, restart, withdrawn finals, correction deadlines, eviction and seven-day cleanup. Offline checks covered rescheduling, late joins, visibility, stream gaps, hard stops, backoff and refusal. The HTTP checks verified safe 400, 403, 404, 429 and 503 replies, slow-client disconnect and independent health.

### Demand and cost signals

The synthetic run started with two overlapping card reads, then two detail viewers for game 9001. One left immediately. Both games stayed visible. Through 45 simulated seconds, including the initial observation and checks at the interval boundaries, the upstream counts were as follows.

| Source | 9001, opened | 9002, card only |
| --- | ---: | ---: |
| Header | 4 | 4 |
| BoxScore and PlayByPlay, each | 4 | 0 |
| Points, Evolution, Comparison and ShootingGraphic, each | 3 | 0 |

One schedule request served both games. After the final detail viewer left at 45 seconds, detail still ran just before the 60-second grace expired. Only Header continued afterward. The final card read was at 120 seconds. At 179.999 seconds the collector was active and at 180 it was idle.

The entire run to idle included six SQL reads, four data writes, ten transaction-control statements and one lease acquisition, one renewal and one release. The transaction check saw no open transaction at release. The simulated clock then advanced another 180 seconds. Across 21 real seconds idle, two renewal intervals, upstream, catalog and SQL counts were unchanged. Two simultaneous return reads acquired one new lease. Scratch test process RSS was 101 MiB before the scenario, 85 MiB active and 86 MiB idle. These samples include the test runtime. They cannot predict hosted memory or Neon billing.

### Local delivery

The compiled router returned `Cache-Control: no-store, no-transform`, `text/event-stream` and `X-Accel-Buffering: no` for SSE. A synthetic score change was injected only after the snapshot arrived. The final built check measured the following cumulative wall times.

| Event | Elapsed | Bytes |
| --- | ---: | ---: |
| Snapshot | 4 ms | 2026 |
| Update linked to that revision | 6 ms | 2078 |
| Heartbeat | 15015 ms | 8 |
| Reconnected snapshot | 15019 ms | 2080 |

A separate smoke check used the compiled single-service Express entry and built browser assets with synthetic live state and local season responses. The public Live route ignored the replay query. Summary and detail bodies were 232 and 1978 bytes, respectively, for that small sample. The stream delivered separate frames and ended with zero listeners. Warehouse caching remains scoped to the seasons router. The local checks cannot establish edge cache behavior or production latency.

## 42o local verification

Tested the working changes on `feature/cutover` based on `live` at `27dbf30` on Windows with Node 24 and Chromium. Local `master` had no additional commits. No production traffic changed.

- The root build, ESLint on changed frontend files, TypeScript on the live checks and the client, foundations, collector, API and storage commands above passed. The compiled frontend excluded the developer panels, recording loader and demo wake path. Isolated startup accepted absent or obsolete demo settings. Invalid or missing database, port and origin settings still failed validation.
- The compiled Express entry served the built client on loopback without demo settings. The browser used local season responses and a controlled game in the native hub. Both retired paths returned 404 without demand. A card requested only a summary. Following it and reloading kept one game stream. A score of 21–18 advanced to 23–18 and corrected to 22–18. The published report replaced the scoreboard at the same address, retained Back to Live and left zero listeners. The hub went idle after the simulated grace period.
- The separate built API check delivered an uncached snapshot, an incremental update, a heartbeat after 15 seconds and a new snapshot on reconnect. A disposable PostgreSQL run repeated the ownership, recovery, correction and cleanup checks. The two-game scenario issued one schedule request, fetched only Header for the unopened game, released its lease at idle and added no SQL or upstream calls for two renewal periods. This does not measure Neon billing.
- Browser runs used the verified local development API. Live scenarios used controlled clocks and fixtures. Reviewed light and dark screenshots at 320, 640, 1024 and 1440px. No screen reader session, public edge test or real game-night observation was performed.
- The full `npm run test:browser -- --workers=4` run had 486 passes and 12 failures. Six report cases lacked a default-season response in their mock. Two native game cases and the reduced-motion standings race timed out. After adding the missing mock response, all nine passed with unchanged assertions in a 153-test, three-worker rerun covering the seven specs above, all eleven specs importing `support/game-fixtures.js` and `standings-race-layout.spec.js`. This was the initial run, before independent review.
- Three `player-career-layout.spec.js` failures remain open. Both an in-memory build of `27dbf30` and the cutover build showed an unavailable season for the tests' `/2025-26/players/TGB` and `/2025-26/players/006760` addresses. Both offered the Season by season tab under `/2025/players/`. The player tests and routes were left unchanged.

### Review fixes after `b44cc36`

- Reran `npm run test:browser -- --workers=4 --output=test-results/42o-after-review` with the local API and the browser opt-out enabled. Of 502 tests, 499 passed, including all 62 Live tests. Only the three player-career cases described above failed. The API check used an eligible synthetic game and verified that opted-out requests for cards, detail and events made no catalog reads, snapshot restores or collection calls. The browser check covered both fetch and EventSource.
- The third-quarter regression kept a 45–42 score visible without inventing period points, runs, minutes tied or lineups. A known two-point gain stayed +2 through period filtering. Full history restored game flow and rotations. A retracted 85–82 final stayed corrected at 85–85 after expiry with storage both online and offline. The board's polite score announcement excluded the ticking clock. This was a DOM check.
- The storage check distinguished missing counts from a reported zero. The disposable PostgreSQL run repeated recovery, ownership, correction and idle checks. No SQL or upstream work occurred during the two idle renewal intervals.

### Update size

The first event on a connection is the complete game. Each later update carries the scores, status and source times, and only the feeds that changed since the last event on that connection. These figures are synthetic, uncompressed and measured over loopback SSE. Hosted traffic was not measured. The first sample has 560 plays, 150 shots, 24 players and 30 recorded checks for each source. The API check above prints its new sizes.

| One update | Before | After |
| --- | ---: | ---: |
| Every source checked, nothing changed | 159257 bytes | 13835 bytes |
| Every source checked, one play added | 159451 bytes | 121383 bytes |

A second run used the real collector, hub and router for ten simulated minutes with one detail viewer. Both versions sent 65 updates.

| Average per minute | Before | After |
| --- | ---: | ---: |
| Nothing changed, 500 plays | 939 KiB | 89 KiB |
| About six plays a minute, up to 633 plays | 1106 KiB | 479 KiB |

- The play list is resent whole when a play is added, so it is most of what remains during play. The recorded checks are 12 of the 14 KB in an update without a change.
- The server still ends each connection after 120 seconds and the reconnect sends a complete snapshot. At 177 KiB that adds about 88 KiB a minute. It is unchanged and is not in the table.

## Switch and fallback

**Local preparation only.** A local merge into `live` does not authorize a merge into `master`, a push, a hosted change or a deployment. Obtain separate approvals before carrying out the hosted steps below. Keep the demo recoverable until hosted delivery and a game night are accepted.

### Before changing traffic

- Record the intended native revision and the **actual last working redirect release** from deployment history, including its frontend, API, demo revision and required configuration. Keep rollback settings in the host's configuration store. Local `master` at `0b85fdd` contains the redirect handlers. Its deployment status is unknown. The 42n base also exposes native collection routes, so a redirect UI alone does not prove the native collector is disabled.
- Verify the target database, Live schema, existing demo history, lease fencing and required privileges before deployment. Preserve existing data. Missing history for existing tables or conflicting history blocks rollout. Do not migrate a hosted schema during a rehearsal.
- For the approved deployment, use `npm run db:migrate && npm start` as the Render start command. Confirm `live.__drizzle_migrations` reaches `0005_correction_deadlines` and `live.games.correction_due` exists. The migration lock protects database upgrades only. The collector handover below is still required.
- Confirm the Render service builds both apps, serves them with `npm start`, uses the public origin as `FRONTEND_URL`, serves the API on that same origin and checks `/api/health`. Check that the public edge bypasses caching and buffering on native Live routes. Preserve existing warehouse cache policy. The native release ignores the old demo variables. Retain the old release's required HTTPS `LIVE_URL` for fallback.
- Choose a quiet window. Identify every process capable of polling, including direct demo sessions and overlapping deploy instances. Establish an approved way to prevent new work and restarts on the outgoing service. Verify that request logs, lease state and database activity can demonstrate the handover. Do not assume that the independent demo uses the native lease.

### Transition order

| Stage | Allowed upstream owner | Required evidence before advancing |
| --- | --- | --- |
| Existing redirect | Demo only | No native demand can reach an active collector. The previous revision and its configuration are recoverable. |
| Drain demo | None after drain | Prevent new demo sessions and wake-ups. Stop its collection, let pending writes finish, verify upstream traffic has ceased and any lease has cleared. Keep it stopped even if an old tab retries. |
| Deploy native | Native only, on demand | After separate deployment approval, verify the exact revision. No demo worker restarts. Health and unrelated pages leave collection idle, apart from the planned checks of unpublished games at 2, 2.5, 3 and 5 hours after tip, the retries of incomplete finals and one catch-up at startup. During a game there is one lease owner across instances. |
| Accept or hold | Native only | Run the public and game-night checks below. Hold retirement until accepted. Stop on unexpected activity or failed handover. |

If exclusivity cannot be proved, keep the incoming collector stopped. A healthy site or one process reporting idle is insufficient evidence about other instances. Old cached clients may still call the removed endpoints. Confirm they cannot restart the demo and retest navigation with a fresh page load.

### Fallback after separate approval

1. On upstream refusal, duplicate owners, recurring idle work, broken navigation, cached or buffered updates or incorrect report handover, end the exercise. Record the affected revision, game, timing and sanitized symptoms. Preserve warehouse data and temporary snapshots.
2. Block new native demand, including requests from already-open clients. Drain streams and all native instances. Allow writes to finish and check that the lease is released, incoming work cannot restart it and polling has stopped. Keep the demo stopped throughout this transition.
3. Restore the known working redirect frontend and API together with their saved configuration. Confirm that the restored version cannot start native collection. Only then enable the demo as sole collector. Verify the redirect's URL and wake checks, current-season navigation, theme, Back, quiet-day cards, ordinary game reports, health and cache behavior.
4. If neither path is safe, keep collection stopped and investigate. Do not alternate collectors automatically. Removing hosted rollback settings or permanently retiring the demo requires a separate decision.

## Pending public and game-night checks

Run only with approval on an environment serving the native revision, with one active collector. Record revision, UTC times, viewer count, game IDs, observed headers, frame arrival times and resource deltas. Omit tokens, raw feed bodies and connection details.

1. **Public path.** Confirm the revision on Render behind the public hostname. Keep browser caching enabled. Confirm desktop and mobile Live links stay on site, with no URL lookup, external redirect or wake request. Open Network, preserve the log and start with `/api/health` and `/api/live/collection`. Neither should start collection. With an eligible game, repeat a visible card read and open the game. Inspect `/api/live/games?season=YYYY&games=N`, `/api/live/games/YYYY/N` and its `/events` stream using the actual year and code. A manual detail read also creates demand.
2. **Delivery.** Compare public and authorized origin observations. Confirm no live responses come from browser cache or an edge HIT, no growing Age, and ordinary warehouse caching remains intact. Check the SSE content type and origin buffering header. Observe a snapshot before the next update, advancing revision links and individual arrivals. Check heartbeat comments with an unbuffered client if the browser hides them. Disconnect and reconnect for a fresh snapshot. Batched delivery at close or cache reuse blocks cutover.
3. **Real game.** Observe a quiet period, the opening five minutes before tip-off, concurrent games, a late join, breaks and a reconnect. Compare score-only and detail call counts, database reads, changed writes, lease renewals and process memory. Check for duplicate owners. Record actual schedule changes, missing data, overtime and corrections only if they occur. Keep unobserved cases pending.
4. **Final and idle.** Verify corrections run at most once per source per two minutes and stop ten minutes after the confirmed final, or sooner when demand expires. Check the same game URL after warehouse publication. Close all test streams and tabs, including diagnostic clients. After the last heartbeat or disconnect and 60 seconds of grace, verify pending writes finished and the lease was released. With no other viewers, observe at least two renewal intervals without recurring live queries, cleanup or upstream polls. A planned check of a finished game may still run once and must release its lease.
5. **Stop conditions.** Stop the exercise on upstream 403/429, duplicate collection, continued idle work, stale cached streams or an incorrect published handover. Close test viewers, preserve sanitized evidence and investigate before cutover. No service changes or fallback switch are part of this check.
