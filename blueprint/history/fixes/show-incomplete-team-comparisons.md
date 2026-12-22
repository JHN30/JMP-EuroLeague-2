# Fix: Show incomplete team comparisons

**Type:** Fix

**Status:** verified

**Branch:** `fix/show-incomplete-team-comparisons`

## The problem

Impeccable Round 2 F5. Failed or pending ratings and standings silently change team tallies.

## Build steps

- [x] Separate loading, failed and empty sources. Keep available statistics visible and withhold affected tallies until retry succeeds. Done when missing ratings cannot produce a partial verdict and separate postseason data stays independent.

## Verify

Simulate delayed and failed advanced and standings responses in Chromium. Check recovery and both phase scopes, then run the comparison and Leaders specs and the root build.

## Evidence

47 existing tests passed. Both new delayed-request and retry cases passed after correcting the intercepted URL. Verified standings failures in both themes at phone and desktop widths with no page errors or horizontal overflow.

Passed npm run build and Playwright with local data. Specs: compare.spec.js compare-team-layout.spec.js leaders.spec.js responsive.spec.js.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1067,"specSha256":"966fc42c1e229dbcc5bcd28411cd1ae68573229a6f24e5a62a82ac1ff00775c6","branch":"refs/heads/fix/show-incomplete-team-comparisons","head":"099b97c58c65dac87c7fc7e86df228c8bf3134f3","baseRef":"refs/heads/master","baseCommit":"099b97c58c65dac87c7fc7e86df228c8bf3134f3","sourceTree":"536e9c27e85df4c2f3680fae3d81584d4c2e60b5","absentOptional":[]} -->
