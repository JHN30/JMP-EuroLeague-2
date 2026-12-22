# Fix: Remove the redundant Season label from Standings

**Type:** Fix

**Status:** verified

**Branch:** `fix/remove-the-redundant-season-label-from-standings`

## The problem

Impeccable Round 2 F29. The generic Season label repeats context already available beside the Standings title.

## Build steps

- [x] Omit the kicker when absent and keep the phase controls under the Standings heading. Done when no empty label remains and other pages keep their kickers.

## Verify

Check the phone title and selected phase, historical and advanced tables, and responsive routes with and without a kicker.

## Evidence

Ten checks passed including shared headers and the phase selection, phone and grouped standings, advanced ranks and the corrected season. Reviewed phone and desktop in light and dark themes. Frontend lint passed and 63 checks passed in the combined Playwright run of player-overview-layout.spec.js compare.spec.js game-overview.spec.js home-layout.spec.js grouped-standings.spec.js.

Passed npm run build and Playwright with local data. Browser command arguments included grouped-standings.spec.js excluded-season.spec.js responsive.spec.js -g "phone standings|advanced ranks|corrected standings|grouped tables and races|Standings does|Home does|Games does|Players does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1287,"specSha256":"0bc3ee7c397c66c59ea49eaad67bce44bc7d5f085f6d50953c21dbbefbdb5524","branch":"refs/heads/fix/remove-the-redundant-season-label-from-standings","head":"8a36929b57301b5b6261f9233784048ebd5be8dd","baseRef":"refs/heads/master","baseCommit":"8a36929b57301b5b6261f9233784048ebd5be8dd","sourceTree":"860b226b38a0db7839114ca3adff82d590b27b65","absentOptional":[]} -->
