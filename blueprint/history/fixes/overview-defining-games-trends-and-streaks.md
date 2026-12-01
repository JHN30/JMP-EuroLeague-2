# Fix: Overview adds more defining games, a scoring chart toggle and streaks of the season

**Type:** Fix
**Status:** verified
**Branch:** fix/overview-defining-games-trends-and-streaks

## The problem

The Overview's last sections are thin for a page meant to go into detail:

- **Defining games** shows only four picks, all chosen by score: the closest, the highest-scoring, the lowest-scoring and the
  biggest blowout. It leaves out the games people remember: a comeback, an upset, a game that needed several overtimes, a
  duel between two scorers.
- **Scoring through the season** charts one figure, points per team per round, with nothing to compare it against.
- **Nothing shows streaks:** the longest winning and losing runs, the best home or road run, or who is hot or cold now.

## The fix

The work is in `frontend/src/season/`, plus one small addition to an existing backend query.

### 1. More defining games

Four new picks join the existing four, each skipped when a season has no game that fits. Each one avoids games an earlier
pick already took, as now.

| Pick | Rule | Card detail |
| --- | --- | --- |
| Biggest comeback | Winner who overcame the largest deficit: the loser's largest lead in the game | "Came back from 21 down" |
| Biggest upset | Winner placed furthest below the loser in the summary table (final places, or current while the season runs). Skipped for grouped tables, whose places are group-local. | "14th beat 1st" |
| Most overtimes | Most periods after the fourth (at least one) | "Double overtime" / "3 overtimes" |
| Scorers' duel | Highest-scoring pair of the two sides' top scorers, when both scored 25 or more | "Vezenkov 37 · Hifi 31" |

**Data:**
- The Overview's played-games request (`fetchAllPlayedGames`) asks with `cards=true`, which already returns each side's top
  scorer and `overtimes`.
- The one backend change: the `cards` response also carries each side's largest lead, `largestLeads: { local, road }`, read
  from the existing per-game score-flow table (`app_game_team_score_flow.largest_lead`). It is null where a season has no
  play-by-play.
- Nothing else in the games response changes. Home's cards (Latest scores) ignore the new field.

**Layout:**
- The grid gets four columns from `2xl` (two from `sm`, as now), so the eight cards fill two rows. At `xl` (1280 px) four
  columns would cut the clubs' short names, so the cards stay two across there.
- Card markup and the existing picks are unchanged.

### 2. Scoring chart toggle

- A three-way switch above the chart, using the app's existing segmented control:
  - **Points** (as now);
  - **Winning margin**: the average margin of victory per round;
  - **Home wins**: the share of the round's games won at home.
- Each view draws last season's Regular Season average as a dashed reference line labelled with the season ("2025-26 average").
  The averages come from last season's RS phase results (`["phase-results", previous, "RS"]`), which Season in numbers
  already loads: points per team, margin, and home win share (the `home` flag). For the first season there is no line.
- The Highest / Lowest / Latest summary under the chart follows the chosen view.
- **Data limit:** pace and three-point share per round, suggested earlier, would need a new backend aggregate (per-game
  possessions and attempts for every round). All three views here come from the played games already on the page.

### 3. Streaks of the season (new panel, after Defining games)

Built from the season's played games in date order, all phases, forfeits counted as the standings count them. Each card
shows the crest, club (TV code on phones), the run's length and its dates (first and last game).

| Card | Rule |
| --- | --- |
| Longest winning run | Most wins in a row |
| Longest losing run | Most losses in a row |
| Best home run | Most home wins in a row (home games only) |
| Best road run | Most road wins in a row (road games only) |
| Hottest now | Longest current winning run. Only while the season runs. |
| Coldest now | Longest current losing run. Only while the season runs. |

- A tie goes to the run that ended latest.
- Cards: 2 per row, with the crest above the run on phones and beside it from `sm`. From `lg` a finished season's four cards
  sit 4 across; a running season's six sit 3 across, and 6 from `2xl`.
- Cards in a row share one height, with values aligned at the foot.

### Found while verifying

- Both chart boxes (Team landscape and Scoring through the season) clip their canvas. Under the parallel browser tests a canvas
  could keep its old width for several seconds after a resize, which made the 2021 page scroll sideways at 320 px.
- The reference line's legend sits at the chart's left, clear of the Postseason divider's label.
- On a 320 px phone the three chart buttons overflowed the panel. `ToggleButtons` gets an opt-in `fill` prop (the buttons share
  the row below `sm`, with less side padding, on one line); only the chart uses it, so Leaders and Records are unchanged.

### Must not break

- Fix A and Fix B sections, the skeleton, Home's Latest scores (same `cards` request).
- Seasons without play-by-play (the 2000s) skip the comeback pick and keep everything else. Cancelled 2019 and excluded-club
  2021 keep working.
- No new request beyond `cards=true` on the existing played-games pages.

## Build steps

- [x] **1. More defining games.**
  - Add `largestLeads` to the `cards` games response.
  - Request the Overview's played games with `cards=true`.
  - Add the four picks.
  - Done when:
    - 2025 shows eight defining games, including a comeback with its deficit and a scorers' duel;
    - 2000 shows no comeback pick;
    - 2012 shows no upset pick;
    - the backend builds.
- [x] **2. Scoring chart toggle.**
  - Add the switch, the margin and home-win series, and last season's reference line.
  - Done when:
    - 2025 switches between the three views, each with a "2024-25 average" line;
    - 2000 has no line.
- [x] **3. Streaks of the season.**
  - Build the panel from the played games.
  - Done when:
    - 2025 shows the four season cards;
    - 2026 also shows Hottest now and Coldest now;
    - nothing overflows at 320-1920 px.

## Verify

- `cd backend && npm run build`, `cd frontend && npm run lint` and `npm run build` pass.
- Browser specs on the local DB (`/api/health` says `"target":"local"`):
  - `overview-layout.spec.js`
  - `overview-sections.spec.js`
  - `season-status.spec.js`
  - `cancelled-season.spec.js`
  - `excluded-season.spec.js`
  - `grouped-pages.spec.js`
  - `skeleton-loading.spec.js`
  - `responsive.spec.js`
  - the Home specs that read the `cards` games (`home-layout.spec.js`, `home-round-status.spec.js`)

  Add checks for the new picks, the chart switch and the streak cards.
- Screenshots at 390 px and 1280 px for 2026, 2025, 2012 and 2000.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":6858,"specSha256":"8cb622e66c7ce38f8ce1e36960dae26357d5caeb16ef18291578dab7a7419d3c","branch":"refs/heads/fix/overview-defining-games-trends-and-streaks","head":"513723f20a11588edd1fc7735658d1ffc714a2ca","baseRef":"refs/heads/master","baseCommit":"513723f20a11588edd1fc7735658d1ffc714a2ca","sourceTree":"4a1eaf998afd5f805d539e74c540d99d44c05889","absentOptional":[]} -->
