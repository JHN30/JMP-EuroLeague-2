# Fix: Restore the comparison picker on Back

**Type:** Fix
**Status:** verified
**Branch:** fix/restore-the-comparison-picker-on-back

## The problem

Impeccable F8. Opening a pair replaces the picker in browser history.

## The fix

Push one entry for completed pairs including fixtures and suggestions. Replace incomplete edits and preserve the original phase on Back.

## Build steps

- [x] Update comparison navigation and test Back and Forward for suggested teams, players and manual picks. Done when Back restores the prior picker with any first choice and Forward restores the pair.

## Verify

Confirm local API health. Run compare.spec.js compare-layout.spec.js compare-player-layout.spec.js compare-team-layout.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":779,"specSha256":"41418d192e4c3eb7151999dff585826c412bd83f77a07b796ef23572ecff43ae","branch":"refs/heads/fix/restore-the-comparison-picker-on-back","head":"4a7264202c6e37be3c7f5caeaa8bba1df3de57b4","baseRef":"refs/heads/master","baseCommit":"4a7264202c6e37be3c7f5caeaa8bba1df3de57b4","sourceTree":"9361f63a559679b9624d5a1875cf790ca87fe0e1","absentOptional":[]} -->
