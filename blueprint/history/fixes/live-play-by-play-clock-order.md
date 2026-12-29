# Fix: Live play-by-play clock order

**Type:** Fix
**Status:** verified
**Branch:** fix/live-play-by-play-clock-order

## The problem

Live Play-by-play uses the provider's play number within a period. Late corrections can have higher play numbers than newer actions. In Q2, a 0:42 assist appeared after a 0:24 basket, and a 4:29 assist split the 2:13 sequence.

## The fix

Use the game clock to position timed plays within their own quarter or overtime. Keep provider order at equal clocks, respect period boundaries and keep untimed events without guessing their time. Group a delayed assist with its matching basket when the team and clock agree. Preserve scoring totals, run calculations, filters and both display directions.

## Build steps

- [x] Correct the live timeline and add regression coverage. Done when both assists appear at their original times, the 2:13 plays stay together, and reversing the list or filtering it preserves the correct order.

## Verify

- Recreated the Q2 corrections in Chromium, including a late update. Both assists joined their matching baskets. All plays, Scoring, team and search filters, and both directions passed.
- All 12 focused tests in `live-native.spec.js` passed against the local target. The root build, focused ESLint and `node frontend/scripts/check-live-client.mjs` passed, including coverage for overtime, period markers, equal clocks and untimed rows.
- Checked 183 snapshots of a separate local replay. Timed rows stayed chronological, every play appeared exactly once and the score sequence stayed unchanged.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1570,"specSha256":"d7e74dca10ca1e1aa8896f788e3597c742f02ba53d55e2de90505a768e8dfd4a","branch":"refs/heads/fix/live-play-by-play-clock-order","head":"bcd00bf5172ccfa891fb0ec24eebd52df1223be9","baseRef":"refs/heads/live","baseCommit":"bcd00bf5172ccfa891fb0ec24eebd52df1223be9","sourceTree":"c6c987fd6f15765b10d84ab9a456315aaa4668d9","absentOptional":[]} -->
