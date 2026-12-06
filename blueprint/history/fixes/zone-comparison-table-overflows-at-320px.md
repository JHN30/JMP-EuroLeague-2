# Fix: Zone comparison table overflows at 320px

**Type:** Fix
**Status:** verified
**Branch:** `fix/zone-comparison-table-overflows-at-320px`

## The problem

On a game page's **Shooting** tab, the **Zone comparison** panel's table (zones down the side; each club's Share and
FG% across) is 5px wider than its panel on a 320px-wide phone. It scrolls sideways inside the panel by those 5px. At
360px and wider it fits. Two tests in `game-shooting-layout.spec.js` (`:245` and `:297`) fail on this.

Measured on 2026-12-06 on real games (2025 games 406, 300 and 150) at 320px: the table's scroll width is 275px against
a 270px box. With the FG% highlight padding removed it is 270px and fits exactly.

Cause: `a78d9fc` (number alignment, 2026-12-01) gave every FG% value the highlight's padding
(`inline-block rounded px-1 max-sm:px-0.5`) so shaded and unshaded values line up. Before, only the shaded "higher"
value had it. On phones that adds 4px to each of the four FG% columns' widest values, in
`frontend/src/games/ZoneComparison.jsx` (`ZoneRow`).

## The fix

Keep the alignment and the shade's look, but stop the padding from adding width on phones. Below `sm`, give the FG% span
a negative horizontal margin equal to its padding (`max-sm:-mx-0.5`). The shade then reaches into the cell's own 3px
padding instead of widening the column. Leave `sm` and up unchanged.

Must not break:

- Shaded and unshaded FG% values stay lined up in each column.
- The shade, the `(higher)` screen-reader text and the count under the FG% on phones.
- Every other assertion in `game-shooting-layout.spec.js`, at 320, 390 and 639px.

## Build steps

- [x] **Stop the FG% padding from widening the table on phones.** Add the offsetting negative margin below `sm` in
  `ZoneRow`. Done when the zone table has no inner scroll at 320px on a real game, and `game-shooting-layout.spec.js`
  and `responsive.spec.js` pass on the local DB, with lint and build clean.

## Verify

- `cd frontend && npx playwright test game-shooting-layout.spec.js responsive.spec.js`, after `/api/health` reports
  `"target":"local"`.
- `cd frontend && npm run lint` and `npm run build`.
- Manual: open any played game, go to the Shooting tab, and set the browser to 320px wide (DevTools device toolbar).
  The Zone comparison table should not scroll sideways, and the shaded FG% should still line up with the others.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2379,"specSha256":"03e8a1679a27b17a0d291ebeb1daac4586be5afb483e5587e1f4c2d04978bf66","branch":"refs/heads/fix/zone-comparison-table-overflows-at-320px","head":"148b6a745163a928e4af73d0acffd440776e6c8c","baseRef":"refs/heads/master","baseCommit":"148b6a745163a928e4af73d0acffd440776e6c8c","sourceTree":"7ba863a1c29c6c5f53f867a4278cfa8f521eeab2","absentOptional":[]} -->
