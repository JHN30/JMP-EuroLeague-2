# Fix: Show scoring details in live play-by-play

**Type:** Fix
**Status:** verified
**Branch:** fix/show-scoring-details-in-live-play-by-play

## The problem

Live Play-by-play opens on Key moments. In both the original demo and the current app, All plays shows points added and event badges on the play itself. In `frontend/src/live/lib/pbp.js`, `momentPbpRow` sets the gain to zero. Key moments also skips most free throws and shows ties and lead changes as separate rows.

## The fix

- Keep Key moments as the default. Reuse the detailed rows from `pbpRows` and the existing `PbpRow` styling. Include made free throws and keep the existing key events. Leave routine plays in their current filters.
- Show the scoring team's highlighted score and +1, +2 or +3 once per confirmed make. Keep player totals, shooting figures and matched assists when available. Attach Tied, Lead change and the active run to the scoring row. Keep Timeout, Challenge, Technical and Fouled out badges on the relevant events. Avoid duplicate rows and badges.
- Calculate from the full available play history before filtering or reversing. Preserve live updates, corrections, gap handling, clock order and same-clock sequence. Never infer a gain across missing scores. Keep one active run from five unanswered points, update it across periods and remove it when the opponent scores.
- Limit changes to Live Play-by-play. Keep Dashboard, Game flow, regular game pages and data fetching unchanged.

## Build steps

- [x] Use the existing detailed play rows for Key moments and add focused regression coverage. **Done when** the same play has the same gain, details and applicable badges in Key moments, All plays and Scoring, with no duplicate tie or lead-change entry.

## Verify

- At 390px and 1440px, open Live > Play-by-play. Check a three that ties the game, two same-clock free throws that change the lead and extend a run, an assisted two and a timeout. Confirm gains, labels and player details fit in both themes.
- Switch filters, search and reverse order. Check that a late assist stays with its basket, a run grows from 5-0 to 7-0 then clears on an opposing score, and corrections update the original row. Check missing history and missed shots for false gains.
- Run the frontend build and focused `live-native.spec.js` Playwright cases after confirming the API health target is local.

## Evidence

- With API health reporting local, 15 focused Playwright cases in `live-native.spec.js` passed using simulated feeds. Checked screenshots at 390px and 1440px in both themes.
- Verified same-clock free throws, combined scoring and assist rows, searchable badges, a 5-0 run extending to 7-0 then clearing, delayed assists, missing scores and corrections.
- `npm run build`, ESLint on the three changed frontend files and `git diff --check` passed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2837,"specSha256":"df4f74b03239a4aba38cf962b55d21f370e21d4049813bc38d4dbb18eba83b64","branch":"refs/heads/fix/show-scoring-details-in-live-play-by-play","head":"2c7220a0a302c0fbf915231d00b98dca76cd030f","baseRef":"refs/heads/live","baseCommit":"2c7220a0a302c0fbf915231d00b98dca76cd030f","sourceTree":"067d4d9d7ff16a60aeb9cdec083f04ae436d7af6","absentOptional":[]} -->
