# Native Live game-night checks

**42n, 23 December 2026.** Local checks passed on the 42n changes based on `live` at `7567d74`. Public streaming and real game-night behavior remain unverified. Keep the redirect until the separate cutover review. This guide does not authorize deployment or a second collector.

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
```

The built check loads the compiled Express router and hub with a controlled session on loopback. It waits for a real heartbeat. The storage command alone checks serialization and correction diffs. To repeat the database run, use a **fresh, disposable PostgreSQL cluster** bound to 127.0.0.1 with an empty postgres database, user `live_test`, password authentication and a port in 49152-65535. Set `LIVE_SCRATCH_PORT` and `LIVE_SCRATCH_PASSWORD` for that shell only. Rerun the storage command. Require the isolated migrations and idle checks in its output. Stop and dispose of the scratch cluster afterward. Never target the application database.

With both local servers available, check that `GET http://localhost:3000/api/health` reports `target` equal to `local` before any browser run. From `frontend` run the following.

```sh
npx playwright test live-native.spec.js live-fixtures.spec.js live.spec.js responsive.spec.js postseason-layout.spec.js --workers=4
```

Review the screenshots under `frontend/test-results`. Verify focus after Back, keyboard selection, readable charts and missing-data messages, pinned score placement and that updates do not move focus. Check the build output under `frontend/dist/assets` for accidental Replay lab, Source health or recording content.

## Observations on Windows, Node 24 and Chromium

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

## Pending before cutover

Run only with approval on an environment serving the native revision, with one active collector. Record revision, UTC times, viewer count, game IDs, observed headers, frame arrival times and resource deltas. Omit tokens, raw feed bodies and connection details.

1. **Public path.** Confirm the revision on Render behind the public hostname. Keep browser caching enabled. Open Network, preserve the log and start with `/api/health` and `/api/live/collection`. Neither should start collection. With an eligible game, repeat a visible card read and open the game. Inspect `/api/live/games?season=YYYY&games=N`, `/api/live/games/YYYY/N` and its `/events` stream using the actual year and code. A manual detail read also creates demand.
2. **Delivery.** Compare public and authorized origin observations. Confirm no live responses come from browser cache or an edge HIT, no growing Age, and ordinary warehouse caching remains intact. Check the SSE content type and origin buffering header. Observe a snapshot before the next update, advancing revision links and individual arrivals. Check heartbeat comments with an unbuffered client if the browser hides them. Disconnect and reconnect for a fresh snapshot. Batched delivery at close or cache reuse blocks cutover.
3. **Real game.** Observe a quiet period, the opening five minutes before tip-off, concurrent games, a late join, breaks and a reconnect. Compare score-only and detail call counts, database reads, changed writes, lease renewals and process memory. Check for duplicate owners. Record actual schedule changes, missing data, overtime and corrections only if they occur. Keep unobserved cases pending.
4. **Final and idle.** Verify corrections run at most once per source per two minutes and stop ten minutes after the confirmed final, or sooner when demand expires. Check the same game URL after warehouse publication. Close all test streams and tabs, including diagnostic clients. After the last heartbeat or disconnect and 60 seconds of grace, verify pending writes finished and the lease was released. With no other viewers, observe at least two renewal intervals without recurring live queries, cleanup or upstream polls.
5. **Stop conditions.** Stop the exercise on upstream 403/429, duplicate collection, continued idle work, stale cached streams or an incorrect published handover. Close test viewers, preserve sanitized evidence and investigate before cutover. No service changes or fallback switch are part of this check.
