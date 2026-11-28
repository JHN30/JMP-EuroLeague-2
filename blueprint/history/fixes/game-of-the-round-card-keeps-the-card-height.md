# Fix: Game of the round card keeps the card height

**Type:** Fix
**Status:** verified
**Branch:** `fix/game-of-the-round-card-keeps-the-card-height`

## The problem

In Upcoming games (Home, and the Live page on days without games), the Game of the round card adds two lines under the teams: "★ Game of the round" and the reason ("4th vs 7th · 9-5 vs 8-6"), in `MatchCard` (`frontend/src/dashboard/RecentResults.jsx`, the `featuredReason` block). From `sm` the cards sit in a grid (`.games-row` in `index.css`), where a row takes its tallest card's height, so every card in that row grows to match. On phones the cards stack, so only that card is taller there.

## The fix

User's choice: the highlight moves into the card's header, so the featured card is exactly as tall as the others.

- In the featured card's header, `★ Game of the round` takes the place of the round label ("ROUND 15"). Every card in this panel belongs to the same round, so nothing is lost. It is shown in the primary colour at full strength; the rest of the header (the date chip) keeps its current dimming.
- The reason ("4th vs 7th · 9-5 vs 8-6") moves to a hover tooltip (`title`) on the badge and to screen-reader text right after it. Screen readers still hear "Game of the round: 4th vs 7th · 9-5 vs 8-6". The records it repeats are already on the card.
- The two lines under the teams go. The highlighted border and background stay as they are.
- Other cards, Latest scores (which never has a featured card), and the game-of-the-round choice (`gameOfTheRound.js`) are unchanged.

## Build steps

- [x] **Step 1 - Badge in the header** - In `MatchCard`, render the badge in `.match-card-head` instead of `roundLabel(...)` when `featuredReason` is set: `★` hidden from screen readers, the label, `title={featuredReason}`, and a `sr-only` ": {featuredReason}". Remove the block under the teams. Adjust `.match-card-head` / `.match-card-featured-label` in `index.css` so the badge is not dimmed and stays on one line beside the date chip. Update the `featuredReason` comment and the "two lines" comment in `home-form-chart.spec.js`. *Done when:*
  - At 640, 768, 1024 and 1280px, every card in Upcoming games has the same height as the featured card, and the badge and the date chip sit on one line without wrapping or overlapping.
  - At 390px the featured card is as tall as the others.
  - `home-form-chart.spec.js` passes unchanged in what it asserts: the badge's text with its reason, read as one string.

## Verify

- Frontend build and lint pass.
- Browser tests on the local database (`/api/health` must report `"target":"local"`): `home-form-chart.spec.js`, `home-layout.spec.js`, `live.spec.js`, and `responsive.spec.js` for the layout. The card is shared by Home and Live only, so the full suite is not needed.
- Screenshots of Upcoming games at 390, 768 and 1280px; hovering the badge shows the reason.
- Manual check: open Home on the current season. The Game of the round card is highlighted, reads "★ Game of the round" where the round was, and is as tall as its neighbours.

## Implementation notes

- Label: "★ Game of the round" plus the date chip was up to ~56px wider than the narrowest card's header (15rem cards, for example five per row at 1440px). The user chose the short label: the badge reads "★ Top game" (uppercase like the round label); its tooltip and screen-reader text are "Game of the round: 4th vs 7th · 9-5 vs 8-6". Measured at 390, 640, 768, 1024, 1280, 1440 and 1856px: every card in Upcoming games is the same height (102px on phones, 105px from 640px), no card header overflows, and the tightest fit (1440px) keeps 31px to spare.
- `home-form-chart.spec.js` changed beyond the comment: it asserted the featured header still read "Round N", which this fix replaces, so it now checks the "★ Top game" badge, its screen-reader text and its tooltip. Line 81 also read the game code from the card link with `split("/")`, which broke when fix 0392458 moved games to readable addresses ("…-vs-…-143"); it now uses `split("-")`, as the same spec already does for the tip-off order.
- Checks: frontend build and lint; `home-layout`, `live` and `responsive` specs (204 passed) and `home-form-chart` (3 passed after the line-81 fix), all on the local database.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4291,"specSha256":"06a2b3d9fb1c96203d3678441eaf33c3aa60a6ced15cc46851a091988d5c5343","branch":"refs/heads/fix/game-of-the-round-card-keeps-the-card-height","head":"b88ab565e0e706ed3732d53f1e4d1d423fbe2160","baseRef":"refs/heads/master","baseCommit":"b88ab565e0e706ed3732d53f1e4d1d423fbe2160","sourceTree":"21cfdf920169657597f426f7b63e9460f842c3a2","absentOptional":[]} -->
