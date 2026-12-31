# Fix: Load heavy page sections on demand

**Type:** Fix
**Status:** verified
**Branch:** fix/load-heavy-page-sections-on-demand
**Integration branch:** live

Batch 12 covers PERF-11 in the root `findings.md`. Start from local `live` at `1a73f61`. Leave the report untracked. PERF-12 render work and PERF-13 database investigation are separate batches.

## The problem

`frontend/src/App.jsx` already starts the matching route import during season validation. But `season/SeasonLayout.jsx` pulls 14 page-specific skeletons into the shared startup code, and five routes import large sections before anyone opens them. The production entry script alone is 340,423 bytes. Moving a library to another eagerly loaded file can shrink that number without saving a single download.

Cold Chromium visits to the production build at `1a73f61`, in decimal kB. Count all distinct first-party JS files requested through the settled page. Gzip is the sum of Node's default `gzipSync` on each file, an estimate of transfer size. Targets below are for the route total.

| Route | JS files | Raw kB | Gzip kB | Target gzip kB |
|---|---:|---:|---:|---:|
| `/privacy` | 7 | 551.1 | 167.9 | < 167.9 |
| `/2026/home` | 27 | 638.9 | 202.4 | ≤ 202.4 |
| `/2025/standings` | 24 | 650.6 | 203.1 | < 203.1 |
| `/2025/compare` | 49 | 778.9 | 244.5 | < 244.5 |
| `/2025/teams/MAD` | 40 | 949.4 | 302.2 | ≤ 250 |
| `/2025/players/003733` | 35 | 933.0 | 294.6 | < 294.6 |
| `/2025/players/003733?tab=statistics` | 35 | 933.0 | 294.6 | ≤ 245 |
| `/2025/games/1` | 34 | 912.4 | 293.4 | < 293.4 |
| `/2025/games/1?tab=box-score` | 34 | 912.4 | 293.4 | ≤ 245 |

## The fix

Use existing React lazy imports and local Suspense boundaries. Keep the page header, selected tab, controls and keyboard focus usable while code loads. Keep the current URLs, responsive layouts, chart content, loading labels, reduced motion and retry behavior. Preserve the [route preload](../history/fixes/reduce-page-load-waterfalls.md) and [request cancellation](../history/fixes/reduce-repeat-season-requests-and-cancel-unused-reads.md) work. Keep existing data requests parallel with imports wherever the page already starts them. No backend, cache policy, dependency or visual redesign changes.

## Build steps

- [x] **Trim startup code.** Keep lightweight route-shaped placeholders in `SeasonLayout.jsx` using shared skeleton pieces. Leave detailed panel skeletons with their pages. Preserve the Home and detail layouts and an immediate accessible fallback even if a chunk stalls. *Done when:* unrelated skeleton implementations stay out of startup, Privacy loads no season page code, and the matching route still starts while the catalog is held without starting page API calls.
- [x] **Split profile and game tabs.** Defer Team Advanced (including RatingsChart), Shooting and Roster, Player Career, Advanced and Shooting, and Game Rotations, Team Comparison and ShootingStudio. Keep shared helpers outside deferred views where needed. Check the static imports of `PlayerOverviewSection` and `games/gameFlow.jsx`, which couples PeriodTable to ScoreFlowChart. *Done when:* no default profile or game requests ShootingStudio. Team Overview, Player Statistics and Game Box score load no Chart.js. Player and Game Overview still render their actual charts. Direct links, switching away during load and reopening work, including the shared Game comparison shots and already-lazy NativeGame.
- [x] **Split Compare and Standings.** Defer team and player trends, rosters and other unused comparison bodies. Check named header imports that could pull whole panels back in. Defer RaceView and AdvancedStandingsView outside Table. *Done when:* the picker and an opened Overview exclude unused comparison panels, Table excludes Race and Advanced, and each selected section loads on first use and reopens without a second module download. These pages already avoid Chart.js.
- [x] **Check the production output.** Inspect static imports and Vite preloads. Evaluate separating stable React, router and query libraries in `frontend/vite.config.js` only if a rebuild after a small application edit demonstrates stable vendor assets without extra startup work or circular imports. Record the decision. *Done when:* the route targets and module exclusions hold, with before/after bytes and request counts recorded here. No blanket prefetching or fixed chunk filenames.

## Verify

1. Run root `npm run build` and lint changed frontend files. Before browser runs confirm `/api/health` reports `target: local`. Use the backend serving `frontend/dist` at `http://localhost:3000` for bundle evidence. Use fresh Chromium contexts at 1440×960, `X-Disable-Live: 1`, analytics declined and external requests blocked. Wait for real content, network idle and another 800 ms. Match successful script URLs to local build files. Check rendered content, console and failed imports so a broken page cannot pass by downloading less.
2. Add focused Playwright coverage for module requests on cold defaults, direct links, first use, rapid tab changes and repeat visits. Hold a tab import to verify the rest of the page stays usable. Exercise a failed chunk against the build and preserve the existing single reload guard and error panel. Check mobile at 390 px, keyboard navigation and both themes. Do not hard-code build hashes or use Vite dev-server byte counts.
3. Run `load-order.spec.js`, `request-freshness.spec.js`, `profile-tabs.spec.js`, the affected game, player, team, Compare and Standings specs and `responsive.spec.js`. The shared shell affects all routes, so also run `npm run test:browser` from `frontend`. Recheck failures against `1a73f61` and report any unresolved differences. Do not weaken existing assertions to meet a size target.

## Production measurements

Cold Chromium visits using the same local API, viewport, disk files and per-file gzip estimate as the baseline. No page errors, failed scripts, alerts or pending loading states remained on these routes. All nine totals meet their targets.

| Route | JS files before → after | Raw kB before → after | Gzip kB before → after |
|---|---:|---:|---:|
| `/privacy` | 7 → 9 | 551.1 → 499.8 | 167.9 → 160.9 |
| `/2026/home` | 27 → 30 | 638.9 → 589.9 | 202.4 → 196.2 |
| `/2025/standings` | 24 → 28 | 650.6 → 561.1 | 203.1 → 185.5 |
| `/2025/compare` | 49 → 45 | 778.9 → 622.2 | 244.5 → 205.0 |
| `/2025/teams/MAD` | 40 → 39 | 949.4 → 622.7 | 302.2 → 204.0 |
| `/2025/players/003733` | 35 → 34 | 933.0 → 782.9 | 294.6 → 256.8 |
| `/2025/players/003733?tab=statistics` | 35 → 31 | 933.0 → 583.3 | 294.6 → 188.2 |
| `/2025/games/1` | 34 → 42 | 912.4 → 810.7 | 293.4 → 273.2 |
| `/2025/games/1?tab=box-score` | 34 → 34 | 912.4 → 603.7 | 293.4 → 200.8 |

- The entry script fell from 340,423 to 74,888 bytes. The new 292,380-byte shared vendor file is included in every total. In the controlled trial before the final cleanup, grouping the React, router and query packages reduced the static entry dependencies including the entry from nine files to seven and 131,616 to 131,487 gzip bytes. A trial rebuild with an in-memory change to `main.jsx` changed the entry hash and kept the vendor hash. The static import graph had no cycles.
- The selected route keeps its detailed loading layout with an immediate shared fallback. Some pages now load more small files, particularly Game Overview. These are byte and request measurements. Deployed latency remains unmeasured.
- Player and Game Overview rendered a chart. Team Overview, Player Statistics and Game Box score loaded no Chart.js. No default profile or game loaded ShootingStudio. An opened player comparison (`003527` and `003733`) loaded Player Overview without other comparison bodies, at 215.5 gzip kB.
- On the dark-theme production build, returning 404 once for Team Advanced reloaded the document once and displayed the chart. Repeating the 404 yielded the existing Reload page control after one reload.

## Verification results

- Root `npm run build`, ESLint on all 11 changed frontend files and `git diff --check` passed. The final vendor hash matched the controlled trial.
- Local Chromium passed the 13 route preload, 47 profile/game and 63 Compare/Standings checks during implementation. The final focused run passed 39/39, including all 14 tests in `section-loading.spec.js`. Those include a stalled route, cold tabs, and a held Team Advanced import with keyboard activation, switching away and reopening at 390 px in light mode with reduced motion.
- The four-worker `npm run test:browser` run passed 774/786. It preceded the last route-stall test and final cleanup. Six failures reproduced at the same assertions on a separate local build from `1a73f61` using the same database: `excluded-season:97`, `grouped-pages:77`, `grouped-thirty-two:87,143,157` and `progressive-disclosure:16`. The existing expectations were left intact.
- The other six failures passed on a one-worker rerun (8/8 including all three photo variants): `live-native:1239,2058`, `load-order:426`, `player-overview-layout:101`, `player-shooting-games-layout:493` and `profile-tabs:32`. The full suite was not repeated after that run.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":9228,"specSha256":"4cbff4ee12810d55dd58dd0e6ba863bdd173c59f6bc5167e9c55af42e241d4e4","branch":"refs/heads/fix/load-heavy-page-sections-on-demand","head":"1a73f610ee4dadebdca801d75b74723f0a53d569","baseRef":"refs/heads/live","baseCommit":"1a73f610ee4dadebdca801d75b74723f0a53d569","sourceTree":"0cef9ca05c245b8a5bca1e5920e2fef019018488","absentOptional":[]} -->
