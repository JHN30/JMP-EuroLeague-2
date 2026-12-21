# Fix: Custom comparisons first

**Type:** Fix
**Status:** verified
**Branch:** fix/custom-comparisons-first

## The problem

Impeccable F7. Team and player pickers are buried below suggested pairs.

## The fix

Place the existing panels first on both Compare views and match the loading layout.

## Build steps

- [x] Reorder the panels and test narrow screens. Done when both custom choices are visible before suggestions, with keyboard order matching the layout.

## Verify

Confirm local API health. Run compare.spec.js compare-layout.spec.js compare-player-layout.spec.js compare-team-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":673,"specSha256":"2cc8f8143eaedd4a5d5f2e1342168bdb81d33d3344c8622783dd97e46404a538","branch":"refs/heads/fix/custom-comparisons-first","head":"8cbb821627fe92d06ede9304f2ae555eed66a9cb","baseRef":"refs/heads/master","baseCommit":"8cbb821627fe92d06ede9304f2ae555eed66a9cb","sourceTree":"c938ebdb3366f7c5cc7f9f3459d3207ca3ff48dc","absentOptional":[]} -->
