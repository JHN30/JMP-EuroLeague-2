# Fix: Loading skeletons overflow on phones

**Type:** Fix
**Status:** verified
**Branch:** `fix/loading-skeletons-overflow-on-phones`

## The problem

On a phone, two loading skeletons are wider than the screen, so the page scrolls sideways until the data arrives. The
loaded pages fit; only the placeholders don't.

Measured on 2026-12-06 against the local DB (season 2026) by holding API responses so each skeleton stays on screen:
243 loading states (every page, every tab, and every panel with its own skeleton, at 320, 360 and 390px). Only these
overflow:

| Skeleton | Widths | Page width at 320px |
|---|---|---|
| Team comparison, Overview (`/compare?teamA=…&teamB=…`) | 320, 360 | 382px |
| Team comparison, Rosters tab | 320 | 334px |
| Team comparison, Overview "players to watch" panel (while season stats load) | 320 | 349px |
| Team page, phase snapshot (`/teams/<club>`, while the club's data loads) | 320 | 325px |

Cause: each of these rows puts fixed-width bars (`w-*`) side by side inside a grid whose single
column is an implicit `auto` track. The track grows to the row's min-content width instead of squeezing the bars:

- `frontend/src/comparisons/CompareSkeleton.jsx`
  - `TeamOverviewSkeleton`, the meetings rows: `w-36` + `w-48` = 336px of bars, in `grid gap-6 lg:grid-cols-2`.
  - `ListRows` (used by `TeamWatchBodySkeleton` and the Rosters lists): crest + `w-36` name bar + `w-24` figure = 296px.
    `max-w-full` doesn't help, because a fixed width still counts at full size when the track measures min-content.
  - `RostersSkeleton`, the three position matchups: two `w-36` bars in `flex justify-between` = 288px, in
    `grid gap-6 xl:grid-cols-2`.
- `frontend/src/teams/TeamPageSkeleton.jsx`
  - `SnapshotSkeleton`, the record row: `w-28` + `w-16` + `w-24` bars plus gaps = 296px, in
    `grid gap-6 lg:grid-cols-2`.

## The fix

Make these skeletons fit like their loaded layouts and the other skeletons do:

- Give the affected single-column grids `grid-cols-[minmax(0,1fr)]` below their breakpoint (as `TrendsSkeleton` already
  does), so the column can't grow past the screen.
- In the rows themselves, make the bars that sit side by side shrinkable: `w-full max-w-36` style (or `min-w-0` with a
  flexible basis) instead of a bare fixed width, so they keep their size when there's room and shrink on a 320px phone.

As built: the grid limit alone was enough. Fixed-width bars in flex rows already shrink once their column is bounded,
so no bar classes changed. Two more grids with the same unbounded column also got the limit (`ImpactRowsSkeleton` and
the Rosters squad lists), and the "players to watch" heading's `flex-1` wrapper got `min-w-0`, because its 320px note
bar was setting its minimum width.

Must not break:

- The skeletons keep matching their loaded layouts at 390px and wider (same panels, rows and heights, so no layout shift
  when the data arrives).
- No change to any loaded (non-skeleton) markup.

## Build steps

- [x] **Make the four skeletons fit a 320px phone, with a test.** Apply the fix above in `CompareSkeleton.jsx` and
  `TeamPageSkeleton.jsx`. Add one test to `compare-team-layout.spec.js` (the comparison Overview and Rosters skeletons)
  and one to `team-overview-layout.spec.js` (the team page snapshot skeleton). Each holds the relevant API responses at
  320px and asserts `findPageOverflow` finds no offenders. One width, no loops. Done when both new tests pass, the
  scratch measurement shows 0 overflowing states, and lint and build are clean.

## Verify

- `cd frontend && npx playwright test compare-team-layout.spec.js team-overview-layout.spec.js responsive.spec.js`,
  after `/api/health` reports `"target":"local"`.
- Re-run the scratch skeleton measurement (all pages, tabs and per-endpoint holds at 320/360/390px): 0 states overflow.
- `cd frontend && npm run lint` and `npm run build`.
- Manual: in DevTools set the width to 320px and throttle the network to "Slow 3G". Open a two-team comparison, then its
  Rosters tab, then a team page. While they load, the page should not scroll sideways.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4087,"specSha256":"e55d7e5ca7f63ba098bf53552e9e294000b9c9184f7fd50bc4d1c48aa2cb5df0","branch":"refs/heads/fix/loading-skeletons-overflow-on-phones","head":"3738ea6407a5d6f5c47133dceaf5151e9b9ca7f5","baseRef":"refs/heads/master","baseCommit":"3738ea6407a5d6f5c47133dceaf5151e9b9ca7f5","sourceTree":"8eb9aa3ce5c905c5c7e3cb2bbf71796e5191af76","absentOptional":[]} -->
