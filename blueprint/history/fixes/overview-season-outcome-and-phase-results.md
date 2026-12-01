# Fix: Overview leads with the season's outcome and the Phase story shows results

**Type:** Fix
**Status:** verified
**Branch:** fix/overview-season-outcome-and-phase-results

## The problem

The Overview should go into more detail than Home, but its top half says little about what happened:

- **A finished season opens with "Season finished".** The champion only appears in Road to the title, the last section on
  the page. The regular-season winner and the best offense, which the top cards show while a season runs, disappear once
  it ends.
- **The Phase story describes rules, not results.** Each card has the stage's dates and a sentence on how it works ("Each
  of the 20 clubs plays every other club…", "Best-of-five series."). Nothing says who won the Regular Season, who came
  through the Play-In, how the Playoff series went or how the final ended. While the season runs, nothing shows how far
  the current stage has got.

## The fix

Everything is in `frontend/src/season/` (`SeasonOverviewPage.jsx`, plus a small helper file if the result logic is
easier to read on its own) and `index.css`. The data comes from requests the page already makes:

- the phases and the season format, whose stages give their type, `gamesPerClub`, `winTarget` and
  `observed.gamesPlayed`/`gamesTotal`;
- the knockout phases' games;
- the Final Four games;
- the played games;
- the standings.

The one addition is the standings of each table stage. A season with a grouped Regular Season *and* a Top 16 needs both.
It uses the existing `getSeasonStandings` with the shared `["standings", season, phase]` cache key.

### Top of the page

- **Finished season:**
  - Road to the title moves up to directly under the page header. It already holds the champion banner and each step.
  - Below it, the two top cards return with finished-season labels:
    - "Regular-season winner" with its record. A grouped table keeps "Most wins · any group".
    - "Most points per game", as now.
  - The "Season finished" panel goes.
  - A finished season with no champion found (missing Final Four data) keeps the two cards and no banner.
- **Season in progress:** the leader and top-scorer cards stay as they are. The current stage's progress is shown in its
  Phase story card, directly below (see next).
- **Not started and cancelled:** unchanged.

### Phase story cards

Each card keeps its phase number, name, Current badge and dates. Below them, what happened:

| Stage | Played or under way | Not started |
| --- | --- | --- |
| Table (Regular Season, Top 16) | The winner with crest and record: "1st Olympiacos 26-12". In a grouped table, each group's winner. While under way, the current leader, plus a progress bar with "Round 14 of 38 · 140 of 380 games". | The rule description, as now |
| Play-In | The clubs that went through, from the Play-In clubs that appear in the Playoffs. Before the Playoffs start, the Play-In scores. | As now |
| Playoffs and other series stages | One line per series, winner first: "OLY 3-1 PAN"; an unfinished series reads "OLY 2-1 PAN". At most 4 lines, then "+N more series". A note when series went the distance ("2 went to game 5"). | As now |
| Final Four | The final, linking to its game: "Final: FBB 81-70 MCO". The third-place game too when there is one. | As now |

How the cards look:

- Clubs show as crest plus TV code, following the project's label rule (TV code on phones; no long names in these cards).
- Cards in a row keep one height.
- Numbers use fixed right-aligned slots, as the alignment fix set out.
- The rule description shows only on stages with no games yet. That removes the explanatory text from played stages.
  Two exceptions keep their sentence under the result, because it explains the table rather than the rules:
  - a cancelled season's stage (the planned format, 2019);
  - the Regular Season of a season with excluded clubs (the 15 eligible clubs and 28 counted games, 2021).
- Missing or failing data falls back to the dates alone, never an error inside a card.

### What it must not break

- **The special formats keep working:** cancelled (2019), excluded clubs (2021), grouped seasons (2000s Top 16, three
  and four groups, direct Final Four) and elimination series (2000-01).
- The Current badge and the Overview skeleton stay.
- There are no new requests beyond the extra table-stage standings, and no backend change.

## Build steps

- [x] **1. Finished season leads with its outcome.**
  - Move Road to the title under the header for finished seasons.
  - Show the two top cards with their finished-season labels, and drop "Season finished".
  - Done when: 2024 opens with the champion banner and steps, then "Regular-season winner" and "Most points per game";
    2026 is unchanged; 2019 still shows its cancelled panel.
- [x] **2. Phase story results.**
  - Build each stage type's result lines and the progress bar for the current table stage, per the table above.
  - Show the rule text only on stages with no games yet.
  - Done when:
    - 2024 shows the Regular Season winner, the Play-In clubs that went through, four Playoff series with the
      game-5 count, and the final's score.
    - 2026 shows the current leader with "Round N of 38" and its bar, and rules only on the unplayed stages.
    - A grouped season (2012) shows each group's winner.
    - The elimination season (2000) caps its series lines.

## Verify

- `cd frontend && npm run lint` and `npm run build` pass.
- Browser specs on the local DB (`/api/health` says `"target":"local"`):
  - `overview-layout.spec.js`
  - `overview-sections.spec.js`
  - `season-status.spec.js`
  - `cancelled-season.spec.js`
  - `excluded-season.spec.js`
  - `elimination-series.spec.js`
  - the `grouped-*` specs
  - `responsive.spec.js`
  
  Update only assertions that check the old hero or rule text on played stages, and add checks for the new result lines.
- Screenshots at 390px and 1280px for 2026, 2024, 2012, 2019 and 2000. Nothing overflows, phase cards keep one height,
  and the result numbers line up.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":6049,"specSha256":"d66ec296666b1121fa87db1b68eebc28c1d7ed2da8088836a044dc037fd6cf46","branch":"refs/heads/fix/overview-season-outcome-and-phase-results","head":"6f1ec3fb0655c53417b92e7275f7bb7e6e7bf11c","baseRef":"refs/heads/master","baseCommit":"6f1ec3fb0655c53417b92e7275f7bb7e6e7bf11c","sourceTree":"0bb9f9558b1317ec2c35372a8bdcce8586241580","absentOptional":[]} -->
