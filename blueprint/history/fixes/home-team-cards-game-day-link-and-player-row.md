# Fix: Home team cards, game-day link and player row

**Type:** Fix
**Status:** verified
**Branch:** fix/home-team-cards-game-day-link-and-player-row

## The problem

Group C of the Home redesign (ideas 5, 7, 8), reshaped during review. Two of the KPI strip's four cards repeated the
page: "Leader in wins" is the League table's first row, and "In-form team" is what the table's form bars show. The race
at the cut lines turned out to repeat the table too (its coloured Playoff and Play-In lines are the first thing on
Home). On a game day nothing on Home pointed to the Live tab. And the cards below the table read players, teams,
players: crowded, with the team cards sandwiched between two near-identical player panels.

## The fix

Frontend only, scoped to `frontend/src/dashboard/` (plus an opt-in prop on the shared `CompactMetric`). No new request:
standings, team stats, format and the round's games are already loaded.

### 1. Team cards that the table doesn't show (`KpiStrip.jsx`)

- The strip is **Clutch team**, **Comeback kings**, Best offense, Best defense, in every season.
- **Clutch team:** the best record in games decided by 5 points or fewer (standings `margins.pointDifference1To5`),
  ranked by wins minus losses (6-0 beats 7-5), then fewest losses, then table position. The number is the record
  ("6-2"), with "in close games" under it; the tooltip says "decided by 5 points or fewer".
- **Comeback kings:** the most wins after trailing at half-time (standings `aheadBehind.half1Behind`), then fewest
  losses, then table position. The number is the wins ("3"), with "wins from behind at half" under it; the
  tooltip gives the record in those games.
- A tie names the others as "+N level". Until some club has such a win (the first rounds), Leader in wins and In-form
  team take those places. Every card opens its team's page.
- Best offense and Best defense say their unit ("points per game", "points allowed per game") with the league's points
  per game in their tooltip. Every card has one short line under its number, so the row's numbers sit at one height.

### 2. Game-day link in the header (`Dashboard.jsx`)

- On a game day (the round's games include one that is still to finish today: `hasGameStillToFinishToday`, the Live
  tab's own rule), the header's round line ends with a "Follow live →" link to the Live tab (`/:season/live`). Not on
  other days, not for past seasons.

### 3. Teams, then players (`Dashboard.jsx`, `HomeSkeleton.jsx`, `index.css`)

- Order: Upcoming games, League table + Latest scores, the team strip, then Round in review beside Hot right now.
- From lg the two player panels share one row as equal-height halves, each a 2x2 grid of equal-height cards with a
  smaller photo; a panel alone (no finished round to review) takes the whole row, four across. Below lg they stack.

### Must not break

The KPI strip's 2x2 phone grid and four-across desktop row and its team links, the header's round line, Round in review
and Hot right now on phones, finished, grouped, historical and cancelled seasons.

## Build steps

- [x] 1. **Team cards.** Done when the strip shows Clutch team, Comeback kings, Best offense and Best defense with the
  clubs and numbers the standings give (current, finished and grouped seasons), each opening its team's page, with the
  numbers in one line.
- [x] 2. **Game-day link.** Done when the header shows "Follow live →" to the Live tab on a game day and not
  otherwise (checked by setting the clock in a browser test).
- [x] 3. **Teams, then players.** Done when the team strip sits right under the League table and Latest scores, and
  Round in review and Hot right now share one row from lg as two equal-height panels of 2x2 equal-height cards (a lone
  panel takes the whole row), stacked below lg.

## Changes made during implementation

- **Race cards built, then replaced.** The first version led the strip with "Playoff line · 6th/7th" and "Play-In
  line · 10th/11th" cards (the two clubs either side, the margin, games left). The user found they repeat the table's
  coloured lines and chose Clutch team and Comeback kings instead.
- **`CompactMetric` gets opt-in `note` (a line under the value, its own `.kpi-chip-note` style) and `title` props** (the
  shared card; no other page passes them).
- **Each team card says what its number counts in one short line** ("6-2 in close games", "3 wins from behind at half"),
  with the detail in a tooltip: a two-line version looked busy.
- **Comeback kings shows wins, not the record:** "9-13 when behind at half-time" read like a bad record for the
  league's most comebacks.
- **The header tests' game-day lines now end with "· Follow live →"** (today, under way, and the Los Angeles and
  Dubai cases), plus a test for the link itself.
- The branch was renamed from `fix/home-race-cards-and-game-day-link` to match the new title.

## Verify

- `cd frontend && npm run lint`; `npm run build` at the root.
- Browser (local DB only; `/api/health` must report `"target":"local"`): `home-layout.spec.js home-round-status.spec.js
  home-form-chart.spec.js responsive.spec.js overview-sections.spec.js overview-layout.spec.js`, with tests that the
  team cards match the standings in the current, 2025-26 and 2012-13 seasons, that every card opens a team page, that
  Follow live appears only on a game day, and that the two player panels sit side by side at equal heights.
- Manually on Home for 2026-27, 2025-26 (finished) and 2012-13 (grouped), at phone and desktop widths.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":5527,"specSha256":"4fe734bd2aa452a9da389b0f39353756248ad2d9808995fc6f451706270f3260","branch":"refs/heads/fix/home-team-cards-game-day-link-and-player-row","head":"b36ce7f7bb468832f1e0261d7d910168c9cfcde9","baseRef":"refs/heads/master","baseCommit":"b36ce7f7bb468832f1e0261d7d910168c9cfcde9","sourceTree":"940f4d0eaea8370b2ea1629983209523fc069344","absentOptional":[]} -->
