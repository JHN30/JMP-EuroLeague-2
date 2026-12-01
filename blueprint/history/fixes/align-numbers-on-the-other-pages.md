# Fix: Align numbers on the other pages

**Type:** Fix
**Status:** verified
**Branch:** fix/align-numbers-on-the-other-pages

## The problem

Home now lines numbers up perfectly. Every number in a repeated row sits in a fixed-width, right-aligned slot, so the last
digit lines up row to row. Optional items keep their width. Card values sit at the same height. The other pages don't:

- Tabular figures are already on for the whole site (`body` in `index.css`), and nothing overrides them. The jitter comes
  from alignment, not the font.
- **Left-aligned number columns.** daisyUI's default puts "9-3" and "12-10", or "5.2" and "12.3", on different last-digit
  positions in Standings (Overview, Advanced, Margins, Ahead/behind, Streaks/form, Race snapshot), the player game log
  and career tables, and the team roster tables.
- **Centred number columns.** The same happens with "9" and "13", or "85" and "102", in the game box score, the
  quarter-by-quarter scores, and the shooting tables and zone comparison.
- **Numbers after variable-width content:**
  - In the Home/Away/L10 record bar, the number isn't right-aligned.
  - On the player Overview, the shooting percentage sits before a "made/att" suffix of varying width.
  - Elsewhere the slot moves with what comes before it or what it holds:
    - The Head-to-head scoreboard and "When they met" scores, and the play-by-play running score.
    - The team page's Win/Loss labels, and the team games score below sm.
    - Compare's "#3 vs #12" rank and the average before Change.
    - The Postseason matchup score, which renders only when it exists.
    - The Records value below sm, followed by optional badges.
- **Card values at different heights.** This happens when a name wraps:
  - the Standings KPI strip;
  - the Season overview hero cards;
  - the Season overview leader and season-high cards.

The user chose **right-align every number column and its header across the site**, including the tables that are centred
today, as Basketball Reference does and as Home now does.

## The fix

Make the same slot changes Home uses, page by page:

- **Number columns:** `text-right` on the numeric `th`/`td`, so each header sits over its column. Group headers spanning
  columns (box score) stay centred. Name, team, form and badge columns keep their current alignment.
- **Numbers in flex rows:** a fixed-width (`w-…`/`min-w-…`), `flex-none`, `text-right` slot. A score made of two numbers
  ("99-102") is split into right/left-aligned halves around the dash where the dash should hold still.
- **Optional per-row items:** always render their slot, either empty or a muted "–", so later columns don't shift.
- **Card grids:** add the Standings KPI strip, the Season overview hero cards and the leader/high cards to the existing
  `.home-chips` rules (card stretches, value `margin-top: auto`) rather than inventing a new mechanism.

It must not break:

- the pinned first columns and sticky headers;
- the phone layouts (no new wrapping, no wider tables at rest);
- tier rows and the `colSpan` headings;
- screen-reader text;
- existing specs. Update only assertions that check the old alignment itself.

Shared components get opt-in props only, so other pages keep their look. `StatBarCell` takes an optional `className`
for its `td`.

Left out on purpose:

- **The minus character.** Compare uses "−" (U+2212), which a spec checks, and the rest uses "-". Right-aligned
  digits line up either way.
- **Chart canvases.**
- Items the audit found already correct:
  - the Leaders board rows;
  - `RacePanel`;
  - `NextGamesPanel`;
  - the Standings position cell;
  - the Records desktop column;
  - the Overview extras value block;
  - Live.

## Build steps

- [x] **1. Standings page**
  - Right-align the number columns and their headers in:
    - `StandingsTable` (GP, W, L, PCT, PF, PA, DIFF, Home, Away, L10, Net)
    - `AdvancedStandingsView` (shaded heat cells stay centred)
    - `MarginsView`
    - `AheadBehindView`
    - `StreaksFormView`
    - `RaceSnapshotTable` (position, record, move)
  - Right-align the `RecordBar` number.
  - Make the KPI strip (`.kpi-strip-5`) values sit at one height.
  - Done when: in every Standings view, each number column's last digits share one right edge with its header at
    desktop and phone widths, and the KPI values share one baseline.
- [x] **2. Players and Teams**
  - Players:
    - Right-align the player game log, including the advanced columns. The Result score gets a fixed right-aligned slot
      after the badge.
    - Right-align the career table, including Age and the totals row.
    - Player Overview: give `ShotRow` separate fixed slots for the percentage and the made/att suffix, and give the
      `PercentileBars` labels a fixed width.
  - Teams:
    - Right-align the roster tables, with `StatBarCell` taking a `className`.
    - Team games: a fixed score slot at every width, with the Forfeit badge outside it.
    - Team page: a fixed Win/Loss label slot.
    - `TeamLeagueProfile`: a fixed value width at lg.
    - Teams list: the record line always takes its place.
  - Done when: on a player page (Overview, Games, Career) and a team page (Roster, Games), numbers and their headers share
    one right edge per column, and no row's numbers move with label or badge width.
- [x] **3. Games**
  - Right-align the box score's number headers and cells (group headers stay centred).
  - Right-align the quarter-by-quarter scores and Total.
  - Right-align `ShootingTables` and `ZoneComparison`, with the "–" fallback in the same slot.
  - Give the play-by-play running score fixed halves so the colon holds still.
  - Fixtures card: check that both teams' crests line up when one side wraps or lacks a record, and fix it with
    start-aligned team columns and an always-rendered record slot if they don't.
  - Done when: on a game page (Overview, Box score, Shooting, Play-by-play) every number column and the running score
    line up, and Fixtures cards show both crests at one height.
- [x] **4. Compare, Postseason, Records, Leaders, Season overview**
  - Compare:
    - The Head-to-head scoreboard score is split around a fixed dash, and the Forfeit label goes in its own slot.
    - "When they met" gets a fixed-width centre column.
    - Compare team "#3 vs #12": a fixed slot for the own rank.
    - Compare player Change: a fixed slot for the average.
  - Postseason:
    - `Matchup`: an always-rendered score slot.
    - `MatchupDetail`: a right-aligned score/time.
  - Records: the value is the right-most item below sm, with the badges before it.
  - Leaders:
    - The mover arrow is `flex-none`.
    - `Movement` leaves an empty slot instead of nothing.
  - Season overview:
    - The hero cards and the leader/high card values sit at one height.
    - `OverviewExtras`' signed margin uses `formatSignedDecimal`, so there is no "-0.0".
  - Done when: on each of these pages, the listed numbers keep one position row to row and card values share a
    baseline.

## Verify

- `cd frontend && npm run lint` and `npm run build` pass.
- Browser specs on the local DB (`/api/health` says `"target":"local"`). This change reaches most pages, so run the full
  suite: `npm run test:browser`.
- Screenshot and measure each changed table and list at 1280px and 390px. Compare the right edges of the numbers in one
  column (all equal within 1px) and check that the header sits over them. Check the card value tops in one strip are
  equal.
- Manually: open Standings (every view), a player page, a team page, a game page (Box score, Shooting, Play-by-play),
  Head-to-head, Postseason, Records and the Season overview. Check that numbers line up on the last digit and that
  nothing wraps or widens on a phone.

## Build notes

- **Shooting tables:** the FG% cells (a percentage and a made-attempted count) needed more than right alignment. The count
  now has a fixed slot from sm, a missing value keeps that slot, and every percentage has the same padding whether or not
  it is shaded. Without this, the percentages moved with the count's width and the shaded ones sat 4px off.
- **Fixtures cards:** both team columns start at the top (`.fixture-card-body`), so the crests line up when one name wraps
  at 768px. The score block stays vertically centred.
- **Ahead/behind:** the quarter numbers over their diverging bars are right-aligned too, because signs of different
  widths shifted them when centred. In the Advanced view the Net bar column keeps a left-aligned header, since its
  number sits in a fixed slot at the cell's left.
- **Reverted after the suite:**
  - The Teams list's always-rendered record line. `teams-layout.spec.js` deliberately expects no line when a club has no
    record or the standings fail, and grid cards already share their height.
  - The team Games tab's score slot below sm. A 4rem minimum cut off the opponent at 320px, and the score is already the
    right-most item there.
- **Out of scope, failing on master too:** 7 Home specs still expect cards the Home redesign replaced:
  - `grouped-pages.spec.js` (5)
  - `skeleton-loading.spec.js:69`
  - `tv-codes-layout.spec.js:62`


<!-- blueprint:completion {"schemaVersion":1,"specBytes":9170,"specSha256":"0ceea9621c1da8979c2264ccf024a43754ca9ed95ec698ac774a8d0d993dd533","branch":"refs/heads/fix/align-numbers-on-the-other-pages","head":"622373d70ef88f8c2d5f0e344b1a0de136ed05c0","baseRef":"refs/heads/master","baseCommit":"622373d70ef88f8c2d5f0e344b1a0de136ed05c0","sourceTree":"c9ee415db91c3c1aea6d00f0e9b144b504a89187","absentOptional":[]} -->
