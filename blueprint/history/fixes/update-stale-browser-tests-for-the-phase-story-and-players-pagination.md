# Fix: Update stale browser tests for the Phase story and players pagination

**Type:** Fix
**Status:** verified
**Branch:** `fix/update-stale-browser-tests-for-the-phase-story-and-players-pagination`

## The problem

Six browser tests fail on `master` because two earlier fixes changed the page on purpose and left a spec behind. A
`/debug` run on 2026-12-06 confirmed both causes.

- **`historical-era-pages.spec.js:46`** (the 2016, 2017, 2018, 2020 and 2022 cases). The "completed Home and Overview"
  step expects the Regular Season's Phase story card to say `N clubs`, `N games` and `top 8 reach the Playoffs`. Overview
  fix A (`a0339eb`) shows that format sentence only while a stage has no games, or for a cancelled or exceptional season
  (`frontend/src/season/SeasonOverviewPage.jsx:172-173`). A finished season's card shows its result instead: dates, then
  the winner's place, name, code and record (for 2016: `1st Real Madrid RMB 23-7`).
- **`progressive-disclosure.spec.js:162`**. The Players page reads its position from the response's
  `pagination.offset` since `5b0e88e` (`frontend/src/players/PlayersPage.jsx:134`), as the real API sends it. This spec's
  `/players` mock returns only `{ total, hasMore }`. So page 2 is read as offset 0: it shows `Showing 1-60 of 120` and
  greys out Next.

## The fix

Test-only. No product code changes.

- **Historical Overview step:** replace the three format-sentence assertions with checks of the finished card's result.
  The card should name the Regular Season winner with `1st` and its record, taken from the `/phases/RS/standings` rows
  the test already loads. Keep the `Play-In` heading check. The club and game counts stay covered by the test's other
  steps (Standings row count, Round slider max, Teams link count).
- **Players pagination mock:** add `limit` and `offset` to the mocked `pagination` in `progressive-disclosure.spec.js`,
  matching the real API's shape. Keep every other assertion as it is.

Must not break: the other steps of both specs. Don't loosen any assertion beyond the two above.

## Build steps

- [x] **Bring both specs up to date.** Update the historical Overview step and the players mock as above.
  Done when `historical-era-pages.spec.js` (all cases) and `progressive-disclosure.spec.js` pass on the local DB.

## Verify

- `cd frontend && npx playwright test historical-era-pages.spec.js progressive-disclosure.spec.js`, after
  `/api/health` reports `"target":"local"`.
- `cd frontend && npm run lint`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2503,"specSha256":"56bc6d8662c408d792ffdce99abba44b31697bdfa2edca7fe37051c3c874a6f5","branch":"refs/heads/fix/update-stale-browser-tests-for-the-phase-story-and-players-pagination","head":"1c0347c896798a5d4f746a17b6d937779ad4d59d","baseRef":"refs/heads/master","baseCommit":"1c0347c896798a5d4f746a17b6d937779ad4d59d","sourceTree":"d2e917f72e8e4f3f3b3336949ad732383c7c7dbd","absentOptional":[]} -->
