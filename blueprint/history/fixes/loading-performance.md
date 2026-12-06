# Fix: Loading performance

**Type:** Fix
**Status:** verified
**Branch:** fix/loading-performance

## The problem

Home waited for several requests before it could open the default season. It then downloaded full standings and player-form responses for a few summary cards, fetched the upcoming round twice, and fetched matchup history even when there were no upcoming games. The performance target was about 50% less initial data and 50% shorter loading times while preserving app behavior.

## The fix

- Resolve the default season and send its catalog together, using the existing first-fixture rule and latest-season fallback. Reuse the returned catalog on the landing page and load Home's route code while the catalog request runs.
- Give Home compact standings and player-form views. Preserve the full API responses used by Standings and Leaders, along with Home's displayed fields, player eligibility, tie handling and historical-season behavior.
- Share the upcoming-round request across Home widgets and fetch matchup history only when there are upcoming games.
- Scope Tailwind's utility scan to the app source and entry HTML. Production compression stays at Cloudflare, so Express sends uncompressed responses as before.

## Build steps

- [x] Combine the landing requests and preload Home. Done when opening `/` still selects the season picked by the first-fixture rule, shares its catalog, and preserves season navigation and refresh recovery.
- [x] Trim and deduplicate Home's data. Done when the compact endpoints match the relevant values in the full responses, Home still shows the same results, form and standings, and the landing page transfers at least 50% less initial API data in the local comparison.
- [x] Restrict the CSS scan. Done when the production build and lint pass and responsive browser checks pass.
- [x] Repair audit F-19 and drop the Express compression middleware (F-20). Done when Home's standings summary carries `basic.pointsDifference`, the grouped-season most-wins pick matches the full standings for every season, the comparison test covers 2013 `TS`, and the `compression` packages and middleware are gone.
- [x] Repair audit F-22. Done when Home's form highlights and the Leaders page's full form list share one cached player-form calculation per season, phase and game window.

## Verify

- `npm run build`, `npm --prefix frontend run lint`, and `git diff --check` passed.
- With `/api/health` reporting `target: local`, 82 focused Playwright checks passed for Home, Live, Compare, standings race, routing, catalog refresh, API behavior, smoke and responsive layouts. Seven routing, catalog and smoke checks passed again after the final catalog-cache adjustment.
- The Home regression test compares the compact standings (2026 `RS` and grouped 2013 `TS`) and form responses with the original full responses. Direct HTTP checks matched the new default-season endpoint against the former fixture lookup.
- F-19 repair: a full-vs-summary comparison of the grouped most-wins pick over every season and table stage found no differences (previously 2013, 2008 and 2005 `TS` differed). Build, lint, `git diff --check` and 31 focused Playwright checks (Home, grouped standings, response cache, security headers, smoke) passed with `target: local`.
- Manual check with the local app. Open `/`, confirm the current season and Latest scores appear, select the 2025–26 season, and check its finished-season message, standings and form cards. Open Standings and Leaders from the navigation to verify the detailed views.

## Performance evidence

Four fresh-browser runs per build and route in throttled Chromium against the local database. Both builds used gzip. The timing is the median time to the first visible score or team entry.

| Page | Compressed API transfer | Time to content |
| --- | --- | --- |
| Current Home (`/`) | 63.6 KB → 29.2 KB, down 54% | 5.64 s → 5.28 s, down 6% |
| Archived Home (`/2025/home`) | 78.9 KB → 16.2 KB, down 79% | 4.68 s → 4.20 s, down 10% |
| Teams (`/2025/teams`) | 8.6 KB → 7.8 KB, down 10% | 3.14 s → 2.99 s, down 5% |

The Home API transfer met the 50% target on both tested seasons. The loading-time target remains unmet. Home's compressed JavaScript and CSS still total about 220 KB. Production timing remains unmeasured.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4316,"specSha256":"dc68448d0870f90550ee550cfcffede0d2685d03950bd7c55b8609cabb3acb5b","branch":"refs/heads/fix/loading-performance","head":"620115db8d6cfdf1730122fff56ac856fdd896c5","baseRef":"refs/heads/master","baseCommit":"620115db8d6cfdf1730122fff56ac856fdd896c5","sourceTree":"91dc543e1490c0d4022ba329abd5f000ce550198","absentOptional":[]} -->

## Findings

### loading-performance/F-19 [P1] closed - Home's grouped-season leader card picks the wrong club on tied wins

**File:** backend/src/db/season-standings.ts:141
**Found:** 2026-12-06 by /audit (scope: current; lens: all)
**Why it matters:** The new `view=summary` standings keep only position, games, wins, losses and last-ten from `basic`, but Home's KPI strip still calls `mostWinsEntry` (frontend/src/standings/standingsGroups.js:41), which breaks level wins by `basic.pointsDifference`. With that field missing, every tied club scores -Infinity and the first row wins. Comparing full and summary responses on the local database, the Top 16 "most wins" club changes on three archived Home pages: 2013 (CSK → BAR), 2008 (BAR → OLY) and 2005 (CSK → BAR). The spec required tie handling to stay the same. The new regression test misses it because it only compares the fields the summary chose to keep, and only for 2026.
**Suggested fix:** Add `pointsDifference` to the summary's `basic` object, and add it to the expected shape in the `home-form-chart.spec.js` comparison test. Ideally, also run that comparison on a grouped season such as 2013 `TS`.
**Resolution:** 2026-12-06 /audit current: the summary now includes `basic.pointsDifference`, which `mostWinsEntry` uses to break ties. The full and summary responses agreed on the top club across the grouped tables in 42 local regular-season and Top 16 comparisons, including CSK in 2013, BAR in 2008, and CSK in 2005. The Playwright regression check now verifies the points-difference field for 2013 Top 16 and passed.

### loading-performance/F-20 [P3] closed - Express compression duplicates what Cloudflare already does in production

**File:** backend/src/index.ts:26
**Found:** 2026-12-06 by /audit (scope: current; lens: quality, performance)
**Why it matters:** On 2026-10-29, API compression was measured and dropped: the live site already gets Brotli from Cloudflare for both `/api/*` and `/assets/*`. The new `compression` dependency and middleware add CPU work on Render's origin for every response. The spec's own measurements used gzip for both builds, so the reported savings come from the trimmed responses, not from this middleware. It mainly helps a local `npm start`.
**Suggested fix:** Remove `compression` and `@types/compression` from backend/package.json, along with the middleware line. Cloudflare's edge compression replaces it, and no production behavior is lost. Removing it is your call, because it changes shipped headers.
**Resolution:** 2026-12-06 /audit current: the Express entry point, package manifest, and lockfile match the base branch. A local request with `Accept-Encoding: br,gzip` returned the full standings without `Content-Encoding`. The repository records Brotli at Cloudflare, and both benchmark variants used gzip. The current Cloudflare configuration was outside this local review.

### loading-performance/F-21 [P3] accepted - Cloudflare's cache rule for the new /api/seasons/default path is unknown

**File:** backend/src/routes/seasons.ts:269
**Found:** 2026-12-06 by /audit (scope: current; lens: performance)
**Why it matters:** The landing page used to resolve the default season from current-season requests, which Cloudflare caches for 2 hours. The new `/api/seasons/default` path has no season code in it. If the live cache rules fall back to the 1-month TTL for it, `/` could keep sending visitors to the old season for weeks after a new season tips off.
**Suggested fix:** Check which Cloudflare cache rule matches `/api/seasons/default` (and `/api/seasons`). Give it the 2-hour current-season TTL or bypass if needed, or purge the cache when a season starts.
**Resolution:** 2026-12-06 /audit current: the route uses the common origin cache policy. The project documents separate Cloudflare TTLs for current and historical season paths, but the rules live outside the repository. The edge TTL for this new unversioned path remains unverified.
2026-12-06: accepted by the user. Cloudflare caches the API for a few hours (current season) or a month or more (older seasons) by design. Caveat: if `/api/seasons/default` falls under the long rule, purge Cloudflare once the new season's first game is published so `/` switches seasons.

### loading-performance/F-22 [P2] closed - Home and Leaders can repeat the same player-form calculation

**File:** backend/src/routes/seasons.ts:618
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** Home's highlights and Leaders' full form response used to share one request. The new `view=highlights` is cached under a separate URL, and the route computes the full result with `getPlayerForm` before choosing the response shape. Opening the two views for the same season, phase and game window can therefore repeat the box-score aggregation and ranking query while both response entries are cold. A local check returned MISS then HIT for each view separately.
**Suggested fix:** Reuse the existing bounded `remembered` helper for the common player-form calculation, keyed by season, phase and game window. Keep separate HTTP responses for the full list and the compact highlights.
**Resolution:** 2026-12-06 /audit current: the 100-entry lookup keys on season, phase and game window and shares its in-flight promise. An instrumented run of the compiled router confirmed that concurrent full and highlights requests both missed the HTTP cache and used one calculation. The production build, lint, and 28 focused Playwright checks passed. F-23 records the separate freshness effect.

### loading-performance/F-23 [P3] accepted - Player-form responses can outlive the shared calculation's freshness window

**File:** backend/src/routes/seasons.ts:625
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality, performance, tests)
**Why it matters:** A new HTTP cache entry gets its own ten-minute lifetime even when it is built from a player-form calculation that is already several minutes old. An instrumented run of the compiled router populated the full view at minute zero and highlights at minute nine. At minute eleven, the full view refreshed its data while highlights still returned the original result. The origin can therefore serve the two views from different calculations and retain form data for nearly twenty minutes. Cloudflare's separate edge policy was outside this review.
**Suggested fix:** Preserve the shared calculation and ensure any derived response expires by the time that calculation expires.
**Resolution:** 2026-12-06: accepted by the user. Data changes only when the pipeline publishes, and Cloudflare already keeps current-season answers for 2 hours, so up to 10 extra minutes of server-side reuse is not noticeable. The advanced boards stack the same two caches.
