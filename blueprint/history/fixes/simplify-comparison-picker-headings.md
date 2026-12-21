# Fix: Simplify comparison picker headings

**Type:** Fix
**Status:** verified
**Branch:** fix/simplify-comparison-picker-headings

## The problem

Impeccable F25. The line above each custom picker repeats its heading.

## The fix

Keep one descriptive heading for each team and player picker and match the loading placeholder. Preserve the suggestion headings and picker order.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run compare.spec.js compare-layout.spec.js compare-player-layout.spec.js compare-team-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":711,"specSha256":"d2ae44d8fdcf6a93ca4a332f6fa495093f0123bdecdcbdecd7e01a16a356f63a","branch":"refs/heads/fix/simplify-comparison-picker-headings","head":"d40b4b64873c771fa6e55dc403a746ed80b21b31","baseRef":"refs/heads/master","baseCommit":"d40b4b64873c771fa6e55dc403a746ed80b21b31","sourceTree":"60554dac5d3d3c4a45dd66254eb9a72fe7319719","absentOptional":[]} -->
