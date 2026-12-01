# Fix: Home round recap, game context and table movement

**Type:** Fix
**Status:** verified
**Branch:** fix/home-round-recap-game-context-and-table-movement

## The problem

Home shows the season's state but not the story of the round. Latest scores are bare
scores, Upcoming games are two clubs and a time (Game of the round hides its reason in
a tooltip), and the League table doesn't show who moved after the last round. This is
group A of the Home redesign (ideas 1, 2, 3). Group B (Form board into the table,
Round in review) comes later.

## The fix

Frontend only, scoped to `frontend/src/dashboard/`. Every value comes from data the API
already returns. No new endpoint, dependency or shared component change.

### 1. Latest scores as a round recap (`RecentResults.jsx`, `MatchCard`)

- Request the played games with `cards: true` (the Games page's flag), under its own
  query key (`["games", seasonCode, "played", "desc", "cards"]`), so each game carries
  `topScorers` and `overtimes`.
- Each result card gets one footer line:
  - **Top scorer:** the game's higher scorer of the two sides (the winner's on a tie),
    as surname + points, e.g. "Vezenkov 28 PTS". Full name in `title` and for screen
    readers.
  - **One tag, at most:** `OT` / `2OT` when overtime was played; otherwise `Upset` when
    the winner sat 5 or more places below the loser in the regular-season table before
    that round (from the standings race, regular-season games only); otherwise `+N` when
    the margin is 20 or more points. Forfeits get no tag and no scorer.
- Every card gets the footer line (empty-but-reserved when missing), so cards stay equal
  height and the League table's measured height still matches.

### 2. Upcoming games with context (`UpcomingGames.jsx`, `MatchCard`)

- Each club row shows its last‑5 form with the Standings page's `FormCell` (from the
  standings entry's `form`, already loaded) and its table position next to the record
  (e.g. "3rd · 14-4"; position only for a non-grouped table).
- A footer line shows this season's most recent earlier meeting of the two clubs from
  the regular-season results (`getPhaseResults`, the same request and key as the
  Standings page, `["phase-results", seasonCode, "RS"]`), e.g. "R7: OLY 81-77 PAN".
  Nothing when they haven't met.
- Game of the round keeps its "★ Top game" badge; its reason ("1st vs 3rd · 15-3 vs
  14-4") moves from the tooltip into that card's footer line in place of the earlier
  meeting, so the card says why it is the top game and stays the same height.
- Below sm the five-stacked + "Show N more" pattern stays; no horizontal swipe rows.

### 3. League table movement (`StandingsSnapshot.jsx`)

- Fetch the standings race for the summary stage (`getStandingsRace`, the Standings
  page's Race view key) and compare each club's position in the latest round with the
  round before: "▲2" in success colour, "▼1" in error colour, nothing when unchanged,
  with "up 2 places since Round N" for screen readers (as the postseason page's
  `SeedMove` does; copy the pattern locally, don't change the postseason file).
- Grouped tables compare within the club's group; a club whose group changed, the first
  round, or a race that fails to load shows no arrows, and the table still renders.

### Must not break

Game of the round selection and its test id, the equal height of the League table and
Latest scores on desktop, loading skeletons, the empty/finished/cancelled season
messages, grouped and historical season formats, phones (no overflow at 375px).

## Build steps

- [x] 1. **Latest scores recap.** Done when each Latest scores card shows the top scorer line
   and at most one of OT / Upset / +N, forfeits show neither, and cards are equal height.
- [x] 2. **Upcoming games context.** Done when each upcoming card shows both clubs' last‑5 form
   and position, the earlier-meeting line when one exists, and Game of the round shows its
   reason in place of it, with no card taller than the rest.
- [x] 3. **Table movement arrows.** Done when the League table shows ▲/▼ moves since the
   previous round with screen-reader text, in flat and grouped seasons, and still renders
   when the race request fails.

## Changes made during implementation

- **Form as slim bars, not `FormCell` letter badges.** The W/L badges cut full club names on 4-up desktop cards
  ("Anadolu ...", "Fenerbah..."). The cards use five 5px bars in the theme's success/error colours, with a
  "Last 5: win, loss, ..." label for screen readers.
- **Before the clubs have met, the footer shows the home club's home record and the visitor's road record**
  ("FBT 7-0 at home · CZV 4-3 away"), from the regular-season results. A EuroLeague pair meets twice, so a "first
  meeting" line would fill every card for half the season. Once they have met, the footer shows that game.
- **Aligned columns.** Place, record and score are fixed-width, right-aligned columns with tabular figures, and the
  form keeps five bars' width, so every row lines up. The League table's arrow slot keeps its width when empty and its
  record is right-aligned. The upcoming grid's minimum card width is 17rem (was 15rem), so full club names fit beside
  the columns.
- **Game of the round's footer shows the meeting line like the other cards.** With each row now showing its place and
  record, the reason ("4th vs 7th · 9-5 vs 8-6") would repeat what the rows already say. The badge, its tooltip and
  screen-reader text keep the reason.
- **The top scorer carries their club's code** ("Grigonis ZAL 24 PTS"), since the game's top scorer is often on the
  losing side.
- **One combined tag instead of "at most one".** The tag names everything notable together: "Upset" (winner 5+ places
  below) or "Big upset" (10+ places), else "Blowout" (won by 20+); then "in OT" / "in 2OT"; then a blowout's margin.
  Examples: "OT", "Upset in OT", "Blowout +25", "Upset +24", "Big upset in 2OT +20". Upsets keep the warning tint.
- **Home's KPI and Hot right now cards put the number at the foot of each card**, so a label or name that wraps to two
  lines no longer pushes one card's number below its neighbours' (Home only, via a `home-chips` class; the shared
  `kpi-chip` rules are unchanged). Number alignment on other pages is a separate fix.
- The loading skeleton's card height follows the taller cards (8.4rem, 8.6rem from sm).

## Verify

- `cd frontend && npm run lint` and `npm run build` pass.
- Browser (local DB only; `/api/health` must report `"target":"local"`): run
  `home-layout.spec.js home-round-status.spec.js home-form-chart.spec.js responsive.spec.js`;
  extend `home-layout.spec.js` to assert the result footer, upcoming form and the table
  arrows' screen-reader text.
- Manually on Home for the current season, a grouped season and a finished season, at
  phone and desktop widths: tags read correctly (spot-check one OT game and one upset on
  the Games page), the earlier meeting matches the Games page, arrows match the Standings
  Race view.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":7030,"specSha256":"9f5a7f7df8f3fa97565a4f4200874a3f75a894d55dfdde5b832cdbc2c7348049","branch":"refs/heads/fix/home-round-recap-game-context-and-table-movement","head":"7bb5439eda3d2187c7251274758179cf1a0ac6e5","baseRef":"refs/heads/master","baseCommit":"7bb5439eda3d2187c7251274758179cf1a0ac6e5","sourceTree":"301f03f2df40563eb64919cd0f3106d15c07b8ae","absentOptional":[]} -->
