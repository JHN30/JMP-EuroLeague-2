# Fix: Count live finals in Home round progress

**Type:** Fix
**Status:** verified
**Branch:** fix/count-live-finals-in-home-round-progress

## The problem

On Home, Round 20 shows "0 of 10 games played" while five Upcoming games cards show Final. The cards use live and saved scores. The header resolves published results through `useKnownResults`, then `roundStatus` counts only `game.played`. A final can leave the live count without entering the played count until publication.

## The fix

Let Home passively observe the shared live client's reconciled finals for the current season. Include first-load finals, overtime, saved finals and finals still open for corrections. If a newer correction reopens a game, remove its provisional finish.

For the displayed round, count each season and game code once across published results and known finals. Published results take precedence. Keep the schedule's round total. Never infer a finish from tip-off, a score alone, `done`, Finalizing or a stopped feed. Ignore live evidence for postponed or cancelled games.

Use the combined result only for Home's round progress, next tip and Follow live eligibility. Keep the confirmed live count separate. When all games finish, show the completed count without "Under way". Preserve round selection, historical seasons, standings and official results. Do not change the database, publication schedule or card visibility rules. The header must create no requests, streams or polling. If coverage is incomplete, make clear that only known finishes are counted.

## Build steps

- [x] Connect the shared client's final state to `Dashboard.jsx` and `roundStatus.js`, with focused tests. **Done when** five finals and five future fixtures show "5 of 10 games played" with tomorrow's next tip, and publishing those same results leaves the count at five.

## Verify

- At 390px and 1440px, five finals showed 5 of 10 with tomorrow's tip. An overtime correction showed four played and one live, then five played again. Saved finals survived midnight and reload. Hidden cards created no extra demand.
- The offline checks covered mixed published and live results, other seasons and rounds, unavailable games, duplicate keys and 10 of 10. The header marks incomplete coverage as "confirmed only".
- `npm run build`, `node frontend/scripts/check-live-client.mjs` and focused frontend ESLint passed. With local API health confirmed, `npx playwright test home-round-status.spec.js live-fixtures.spec.js --workers=3` passed all 51 tests from `frontend`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2535,"specSha256":"e7ba47ccb71b05ccad026a34899d01f0af17738ba5aefc91b5b9ef90abf8dc7e","branch":"refs/heads/fix/count-live-finals-in-home-round-progress","head":"a10cc3eaadceff892791b5345779ee9305a014aa","baseRef":"refs/heads/live","baseCommit":"a10cc3eaadceff892791b5345779ee9305a014aa","sourceTree":"23a077f06408a2c91eb90fb02b882ab9a6c0c620","absentOptional":[]} -->
