# Fix: Overview puts the season in context with league numbers, a team landscape, and luck and movers

**Type:** Fix
**Status:** verified
**Branch:** fix/overview-season-in-context

## The problem

After Fix A the Overview tells how the season went, but not what kind of season it was:

- Nothing compares the league with last season: scoring, pace, the three-point share, how many games were close.
- The balance of power between clubs only shows as a standings order. Nothing shows which clubs win with offense, which with
  defense, and which are good at both.
- Nothing points out the clubs whose record beats or trails their point difference, or the clubs that rose or fell most
  since last season.

## The fix

Three new Overview sections, all in `frontend/src/season/`, and a shorter Best single games panel (requested after the first review,
see "Review changes" below). Each one sits in its own new file, with its logic in a plain `.js`
helper, as Fix A did with `phaseStoryResults.js`. All data comes from existing endpoints; there is no backend change.

### Season in numbers (directly below the Phase story)

- Eight cards for the Regular Season, each with this season's value and its change from last season ("+2.3 vs 2024-25"):

  | Card | Source | How |
  | --- | --- | --- |
  | Points per game | league team stats (`getLeagueTeamStats(season, "RS")`) | total points / total team games |
  | Pace | advanced standings (`getAdvancedStandings(season, { scope: "RS" })`) | `leaguePace` |
  | Offensive rating | advanced standings | `leagueOffensiveRating` |
  | Three-point attempt share | league team stats | 3PA / FGA |
  | Three-point % | league team stats | 3PM / 3PA |
  | Free-throw rate | league team stats | FTA / FGA |
  | Decided by 5 or fewer | RS phase results (`getPhaseResults(season, "RS")`) | share of games, each game counted once |
  | Went to overtime | RS phase results | share of games whose regulation score was level, with the count beside it |

- The comparison:
  - Changes are coloured by direction, as the user asked after review: this season's value and its change are green when the
    figure went up, red when it went down, plain when it held.
  - Shares change in percentage points.
  - The 2000-01 season has no previous season, so it shows values only.
  - A failed or missing last-season request also shows values only, never an error.
- Traditional figures come first (points, threes, free throws); pace and rating sit beside them, following the project's
  "traditional stats first" rule.
- Grid: 2 columns on phones, 4 from `lg`, card values on one level.
- Requests reuse the existing cache keys: `["league-team-stats", season, "RS"]`, `["phase-results", season, "RS"]` and a new
  `["advanced-standings-overview", season, "RS"]`. Each is fetched for this season and last season.

### Team landscape and Over- and under-achievers (side by side from `lg`, equal height, after Most valuable / Home and away)

**Team landscape**
- A Chart.js scatter of every club in the Regular Season table:
  - x is offensive rating;
  - y is defensive rating, with the axis reversed so better defense sits higher.
- Each point is the club's crest, falling back to a dot. Dashed lines at the league average split the chart into four
  corners: "Good at both ends", "Offense first", "Defense first" and "Struggling".
- A tooltip gives the club's name, ORtg, DRtg and net rating.
- The canvas gets an `aria-label` naming the best and worst net rating.
- `ScatterController` is added to `lib/chartSetup.js`, the only change outside `season/`.
- Clubs come from the Regular Season standings, so the clubs excluded in 2021 do not appear.

**Over- and under-achievers**
- **Luck:** wins minus Pythagorean wins (`wins - pythagoreanWins` from advanced standings). Shows the three luckiest and three
  unluckiest clubs as "+2.6 wins".
- **Movers:**
  - Shows the three clubs that climbed most and the three that fell most from last season's final Regular Season place to
    this season's place (current place while the season runs). Example: "↑ 9 · 14th → 5th".
  - Only clubs in both tables count.
  - Hidden when either season's table is grouped (positions are group-local), and for the first season. Without movers the
    luck lists run to five a side, so the panel keeps pace with the chart beside it.
- Rows use crest plus TV code (TV code on phones), with fixed right-aligned number slots.

### Review changes (2026-12-01)

The first build's eight number cards took a lot of space for little information, and the leader and season-high cards were
mostly empty space. The user chose:

- **Season in numbers as comparison rows.** A compact table instead of cards:
  - each figure on one row, with this season, last season and the change (▲ in green, ▼ in red);
  - two tables of four rows side by side from `lg`, one table of eight on phones;
  - the overtime row keeps its game count;
  - the first season shows this season's column alone.
- **Statistical leaders stay as they were.** A top-5 version was tried, and the user asked for it to be reverted to the single
  leader per card.
- **Best single games as compact cards.** The same information in shorter cards: the club, the opponent and the date on one line
  ("OLY vs MTA · 17 Nov 2026"), and a smaller photo.

### Must not break

- Fix A's top of the page and Phase story, the skeleton, and the other Overview sections.
- A season with ratings estimated from box scores (2000s, `connected: false`) still shows the landscape and luck.
- Cancelled 2019 compares with 2018. 2020 compares with the cancelled 2019 (per-game figures, so the shorter season still
  compares fairly).
- Phones at 320-390 px: no overflow and no swipe rows.

## Build steps

- [x] **1. Season in numbers.**
  - Build the helper that computes the eight figures and the section with this season against last season.
  - Done when:
    - 2025 shows eight cards with changes against 2024-25;
    - 2000 shows values with no comparison;
    - nothing overflows at 390 px.
- [x] **2. Team landscape.**
  - Register the scatter controller, then build the chart with crests, the average lines, corner labels and the tooltip.
  - Done when: 2025 and 2004 show every table club on the chart, and 2021 shows 15.
- [x] **3. Over- and under-achievers.**
  - Build the luck and movers lists, next to the landscape at equal height.
  - Done when:
    - 2025 shows three luckiest, three unluckiest, three risers and three fallers;
    - 2012 (grouped) shows luck only, five a side;
    - 2026 uses current places.

- [x] **4. Review changes.**
  - Build the comparison rows and the compact season-high cards.
  - Done when:
    - 2025's Season in numbers is two four-row tables at 1280 px and one table at 390 px;
    - the season-high cards are visibly shorter than before, with nothing overflowing at 320-1920 px.

## Verify

- `cd frontend && npm run lint` and `npm run build` pass.
- Browser specs on the local DB (`/api/health` says `"target":"local"`):
  - `overview-layout.spec.js`
  - `overview-sections.spec.js`
  - `season-status.spec.js`
  - `cancelled-season.spec.js`
  - `excluded-season.spec.js`
  - `grouped-pages.spec.js`
  - `skeleton-loading.spec.js`
  - `responsive.spec.js`

  Add checks for the eight cards and their comparison line, the landscape canvas, and the luck and movers lists.
- Screenshots at 390 px and 1280 px for 2026, 2025, 2021, 2012 and 2000. Nothing overflows, the side-by-side panels match in
  height, and the numbers line up.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":7528,"specSha256":"958914ebc936b93b3dab0bcbe1068905bbec5dec7e073eaa170e271458dbabfb","branch":"refs/heads/fix/overview-season-in-context","head":"a0339eb7c75d9649a621ce041d30eb405726cb63","baseRef":"refs/heads/master","baseCommit":"a0339eb7c75d9649a621ce041d30eb405726cb63","sourceTree":"33623e95fe18b77c96931e4be7eab74de63db1b1","absentOptional":[]} -->
