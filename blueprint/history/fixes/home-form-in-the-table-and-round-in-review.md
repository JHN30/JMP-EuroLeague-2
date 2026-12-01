# Fix: Home form in the table and Round in review

**Type:** Fix
**Status:** verified
**Branch:** fix/home-form-in-the-table-and-round-in-review

## The problem

Group B of the Home redesign (ideas 4 and 6). The Form board ("Last 5 games") repeats the League table: the same
clubs sorted by recent wins, in a whole section of its own. Home also says nothing about the best individual
performances of the round that just finished. Hot right now covers the last five games, not one round.

## The fix

### 1. Last‑5 form in the League table; the Form board goes (frontend)

- Each League table row shows the club's last five results as the slim bars the upcoming cards use (from the
  standings entry's `form`, already loaded), between the name and the move arrow, at every width (phones show TV
  codes, so there is room). Grouped tables get them too.
- The bars become one shared Home style (`.form-bars`, today's `.match-card-form`) used by both the cards and the
  table. Screen readers get "Last 5: win, loss, ...".
- Remove the Form board: `FormBoard.jsx`, its place in `Dashboard.jsx`, its skeleton block in `HomeSkeleton.jsx`, its
  `.form-board` CSS when nothing else uses it, and its browser tests (`home-layout.spec.js` "form board",
  `home-form-chart.spec.js` "the Form board lists every club...").

### 2. Round in review (backend + frontend)

- **Backend:** `GET /api/seasons/:seasonCode/season-highs` accepts optional `phase` and `round` (validated like the
  games route: the phase must belong to the season's format and exist, a round needs a phase and must exist). With
  them, each metric's best single game comes from that round's played games only. Without them, the answer is
  unchanged (Overview's season highs). No new endpoint, table or dependency.
- **Which round:** the newest finished round. That is the latest played game's phase and round, unless the next
  scheduled game is in the same phase and round (the round is still under way); then the round before it. No section
  when there is no such round (nothing played yet, or the first round still under way).
- **Section:** "Round in review" (kicker the round's name, e.g. "ROUND 14"), directly after the League table and
  Latest scores row. Four cards in the Hot right now style: **Player of the round** (highest PIR, highlighted like Game
  of the round), then the round's best **Points**, **Rebounds** and **Assists**. Each card shows the player, club, the
  number and "vs OPP", and opens that game. A 2×2 grid on phones, four across from lg, numbers at the foot of each
  card (as in the other Home cards).
- Its trouble never hides the rest of Home: a failed request shows the panel's normal error with Retry.

### Must not break

Overview's season highs (same endpoint without the new parameters), the League table matching the Latest scores
height on desktop, Hot right now, grouped and historical seasons, finished and cancelled seasons, phones at 320px.

## Build steps

- [x] 1. **Form in the table, Form board removed.** Done when every League table row shows its last‑5 bars with
  screen-reader text, the rows still line up, and the Form board, its skeleton, CSS and tests are gone.
- [x] 2. **Round filter on season highs.** Done when `season-highs?phase=RS&round=14` returns that round's best games,
  invalid phase/round values get 400/404 like the games route, and the plain request is unchanged.
- [x] 3. **Round in review section.** Done when Home shows the newest finished round's Player of the round (PIR),
  Points, Rebounds and Assists cards linking to their games, hidden when no round is finished, in current, finished
  and grouped seasons.

## Changes made during implementation

- **Player of the round's label is "Player of the round"**, with "PIR · vs OPP" under the number: "Player of the round · PIR"
  wrapped "· PIR" onto a line of its own.
- **A round given without a phase** gets the games route's own answer: 400 `INVALID_ROUND` "Round requires a phase".
- The bars are one small component (`dashboard/FormBars.jsx`) shared by the game cards and the table.

## Verify

- `cd frontend && npm run lint`; `npm run build` at the root (backend TypeScript check and frontend build).
- Browser (local DB only; `/api/health` must report `"target":"local"`): `home-layout.spec.js home-round-status.spec.js
  home-form-chart.spec.js responsive.spec.js` plus `overview-sections.spec.js` (season highs). Add tests: the table's
  bars match each club's form; Round in review's cards match the API for the newest finished round; the API's round
  filter and its 400/404s.
- Manually on Home for 2026-27 (round under way or between rounds), 2025-26 (finished) and 2012-13 (grouped), at
  phone and desktop widths.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4728,"specSha256":"c9a0ff87a897eda12a4da1d254bb9bc9825c68958eeb2f1de3c3a3f24ab7a0f8","branch":"refs/heads/fix/home-form-in-the-table-and-round-in-review","head":"d88db1943a2976881b59fdc6b4295d4c65cd7aa1","baseRef":"refs/heads/master","baseCommit":"d88db1943a2976881b59fdc6b4295d4c65cd7aa1","sourceTree":"4e324188f100964b84ab8ac4f8e3b667ef71f610","absentOptional":[]} -->
