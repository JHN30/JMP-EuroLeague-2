# Fix: Home score crests and player photos

**Type:** Fix
**Status:** verified
**Branch:** `fix/home-score-crests-and-player-photos`

## The problem

On `/:seasonCode/home`, the dashboard hides or omits images even when the API supplies them.

| Panel in `frontend/src/dashboard/` | Cause |
| --- | --- |
| Latest scores (`RecentResults.jsx`) | `Team` hides both crests below 410px and uses `shortTeamName` at every width. |
| Round in review (`RoundInReview.jsx`) | `RoundHigh` hides the featured PIR photo or crest below 640px. Points, Rebounds and Assists render no image at any width. |
| Hot right now / Closing stretch (`HotRightNow.jsx`) | `FormRow` uses `hidden ... sm:block lg:hidden xl:block`, hiding photos below 640px and at 1024-1279px. |

Some portraits are genuinely missing. In local 2026 RS Round 19, all three secondary leaders had photo URLs. PIR leader Dain Dainja had none in either the round or player response. His game (183) was outside the ten recent games, so the existing crest lookup also missed.

## The fix

- **Latest scores** - Below 640px, show each side's `Crest` beside `teamCode(team)` (season TV code, then existing fallbacks). Keep team names accessible to screen readers. From 640px up, retain crests and short names. Preserve the centered score, winner styling, footer, links and list toggle.
- **Round in review** - Use each record's own `playerImageUrl` at every width, independent of whether the game is in the recent list. Keep PIR prominent with a smaller phone portrait. Add a compact headshot beside each other leader's name. For absent or failed PIR photos, use the matching club crest when available, then the existing `Silhouette` from `PlayerPortrait.jsx`.
- **Hot right now** - Show each available `player.imageUrl` beside the name at all widths, including the two-column desktop layout. Keep Last 5, Season and Change aligned and readable. Apply the same behavior to Closing stretch.
- Reuse the existing decorative images, resizing and lazy loading. Keep secondary and form rows compact and text-only when a portrait is missing or fails. Allow long names to wrap. Preserve stat values, club labels, box-score and profile links, and empty states. No new requests for player data, API changes or changes to other pages.

## Build steps

- [x] Update the three dashboard components and add focused regression coverage in `frontend/e2e/home-layout.spec.js`. **Done when** both mobile teams show crests and TV codes where supplied, all four round leaders and all four form leaders show available portraits at every width, and missing images leave usable rows without broken icons or horizontal overflow.

## Verify

1. Confirm `http://localhost:3000/api/health` reports `target: local` before browser checks. Check `/2026/home` at 320, 390, 640, 1024 and 1280px in both themes. Expand Latest scores. Check a three-digit score and a TV code different from the club ID (Real Madrid uses `RMB`, club ID `MAD`).
2. Use controlled image responses and records with distinct portraits. Scroll each panel into view and assert the correct images load and are visible. Include a PIR game outside the latest ten, missing and failed images, and an archived `/2004/home` Closing stretch with no portraits. Check the game, box-score and player links.
3. Run `npm run build` at the root. From `frontend/`, run `npx playwright test home-layout.spec.js home-form-chart.spec.js home-round-status.spec.js responsive.spec.js`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3456,"specSha256":"0959be00f83b99ecbc9e7f6a0003be103f919889b2d1f4b16f2518e15d752da8","branch":"refs/heads/fix/home-score-crests-and-player-photos","head":"c1238c7dde1c71a0c0c2ada52213d59f29746bdf","baseRef":"refs/heads/live","baseCommit":"c1238c7dde1c71a0c0c2ada52213d59f29746bdf","sourceTree":"0336f38781793184a3163db32d26bc387c1a4e0d","absentOptional":[]} -->
