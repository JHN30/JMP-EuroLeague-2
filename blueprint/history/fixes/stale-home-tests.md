# Fix: Stale Home tests

**Type:** Fix
**Status:** verified
**Branch:** fix/stale-home-tests

## The problem

Seven browser tests outside the `home-*` specs still describe the Home page from before the 2026-12-01 redesign. They fail
on master (checked at 622373d and still at a78d9fc). The page works; the tests are out of date:

| Test | Expects | Home now |
| --- | --- | --- |
| `grouped-pages.spec.js:53` (2012-2015, 4 runs) | "Most wins · any group" in the KPI strip | The strip leads with Clutch team. "Most wins · any group" is now only the fallback when no club has a close-game win |
| `grouped-pages.spec.js:167` | "Leader in wins" in the modern season's strip | Same: "Leader in wins" is only the fallback |
| `skeleton-loading.spec.js:69` | 4 leader-card skeletons | 8: Round in review and Hot right now, 4 each |
| `tv-codes-layout.spec.js:62` | Every `aria-hidden` span in a League table row is a TV code | Rows now also carry the place move ("▲1", "–"), which is `aria-hidden` too |

## The fix

Update only the assertions, and keep what each test protects:

- **Grouped Home** (`:53`): still no league leader. The strip must not say "Leader in wins" (unchanged), and it shows the
  Clutch team card instead of the removed assertion.
- **Modern Home** (`:167`): the single-table wording. The strip must not say "any group", in place of the removed
  "Leader in wins" check.
- **Skeleton:** 8 leader-card skeletons. Fix the comment to name the two player panels.
- **TV codes:** read only the club label's `aria-hidden` span inside each row's team link, so the move column isn't taken
  for a club name.

No product code changes. Don't weaken the other assertions in these tests.

## Build steps

- [x] **1. Update the four tests**
  - Edit `grouped-pages.spec.js`, `skeleton-loading.spec.js` and `tv-codes-layout.spec.js` as above.
  - Done when: those seven tests pass on the local DB, and the rest of each of the three files still passes.

## Verify

- `/api/health` reports `"target":"local"`.
- `cd frontend && npx playwright test e2e/grouped-pages.spec.js e2e/skeleton-loading.spec.js e2e/tv-codes-layout.spec.js`
  passes in full.
- `npm run lint` passes.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2183,"specSha256":"4a85d020a2f2e8a307186bcd482af9b45975668fcaaeff40bed7ef642fa99a2c","branch":"refs/heads/fix/stale-home-tests","head":"a78d9fc575f56e197700a382b7009552143afaeb","baseRef":"refs/heads/master","baseCommit":"a78d9fc575f56e197700a382b7009552143afaeb","sourceTree":"2e0c5f55c2d7d563b6b695ffab2ce904863ccb8d","absentOptional":[]} -->
