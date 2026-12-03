# Fix: Keep player pagination in sync with results

**Type:** Fix
**Status:** verified
**Branch:** `fix/keep-player-pagination-in-sync-with-results`
**Fixes:** F-08

## The problem

The Players directory keeps the last response visible during a page change. It displays the requested offset beside those older cards and enables Next using the previous response's `hasMore`. On a slow connection, repeated clicks can skip a page or move beyond the last page. An empty response at a nonzero offset hides the Previous button.

## The fix

Keep the player cards, displayed range, total, and pagination controls tied to the response on screen. Use the response's pagination metadata for the displayed range. Temporarily disable page navigation while the new page is loading and while a new search is waiting for its debounce, so a click cannot take the new search past its first page. Keep the search and filters usable. When a settled response at a nonzero offset is empty, give the user a Previous control. Keep the first-page empty messages, request retry, filter reset, and scroll-to-results behavior.

## Build steps

- [x] **Make Players pagination follow the displayed data.** Update `PlayersPage.jsx` and extend `players-layout.spec.js`. Done when a held page-two response leaves page-one cards and range visible, repeated clicks cannot request page three, and the range updates when page two arrives. A settled empty page offers a way back, and changing the search or filters restarts at the first page.
- [x] **Keep navigation waiting while the recovery page refreshes (F-08 audit).** After Previous from an empty page, the cached destination shows while its refresh is pending; it is not placeholder data, so Next stayed enabled and led back to the empty page. Done when page navigation stays disabled while the displayed page is refetching, and the existing recovery test holds that refresh and checks Next is disabled and no later page is requested before it settles.
- [x] **Restore the card separators (F-19 audit).** A local check rewrote `PlayersPage.jsx` in the wrong encoding, turning both `·` separators into `Â·` and adding a byte-order mark. Done when both separators are `·` again, the file is UTF-8 without a byte-order mark and matches HEAD outside this fix, and `players-layout.spec.js` passes, including the card body text check.

## Verify

- Hold page two in Playwright and check the visible range, disabled navigation, and request offsets before releasing it. Cover a search change during the debounce or a pending page request. The first request for the new search should start at offset zero.
- Simulate a later page becoming empty as the result set shrinks. Confirm Previous returns to available results and an empty first-page search still displays the existing empty state.
- Check `/api/health` reports `"target":"local"` before running `players-layout.spec.js`. Run frontend lint and the production frontend build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2951,"specSha256":"1fed7d4a11eca1068f7865ea65536792134b21517760802ae1bd786b9ad28f66","branch":"refs/heads/fix/keep-player-pagination-in-sync-with-results","head":"5bff99556f0cab7faa4211b6ed6b4f4fb42cd802","baseRef":"refs/heads/master","baseCommit":"5bff99556f0cab7faa4211b6ed6b4f4fb42cd802","sourceTree":"8ef45face6a8995f99fda0c839eb8c2798948308","absentOptional":[]} -->

## Findings

### keep-player-pagination-in-sync-with-results.md/F-08 [P2] closed - Player pagination can skip pages while loading

**File:** frontend/src/players/PlayersPage.jsx:174
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Placeholder data leaves the old cards and `hasMore` in place while the displayed range immediately takes the new offset. In Chromium with a delayed response, Next stayed enabled and a second click skipped from the first page to the third. Passing the final page can leave the directory empty without its Previous control.
**Suggested fix:** Show the range for the rendered response and disable page advances during placeholder loading. Keep a way back when an offset returns no players.
**Resolution:** Closed by the 2026-12-03 current audit. Navigation waits for both the uncached page request and the cached recovery page's refresh, and the range continues to describe the visible cards. The Chromium recovery test held the first-page refresh after the list shrank from 200 to 50 players. Next remained disabled while the old cards were visible, no other page was requested, and the range updated to 1-50 of 50 after release. The delayed page, search debounce, scroll, and filter cases also passed. The unrelated card text regression is tracked in F-19.

### keep-player-pagination-in-sync-with-results.md/F-19 [P3] closed - Player cards display an extra character before their separators

**File:** frontend/src/players/PlayersPage.jsx:31
**Found:** 2026-12-03 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** Both player metadata separators changed from `·` to `Â·`. Chromium displayed the extra character on both lines, and the existing card-layout test failed at `frontend/e2e/players-layout.spec.js:167` because the height, weight, and age text contained the corrupted separators.
**Suggested fix:** Restore both middle-dot literals, save the file as UTF-8 without the newly added byte-order mark, and rerun `players-layout.spec.js`.
**Resolution:** Closed by the 2026-12-03 current audit. Both separator lines match the base and the source decodes as UTF-8 without a byte-order mark. All 10 `players-layout.spec.js` cases passed against the local API, including the previously failing card text assertion and the held-response pagination recovery test. Frontend lint and production build passed.
