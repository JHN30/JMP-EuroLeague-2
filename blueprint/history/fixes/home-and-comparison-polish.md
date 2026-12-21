# Fix: Home and comparison polish

**Type:** Fix
**Status:** verified
**Branch:** fix/home-and-comparison-polish

## The problem

A comparison opened from a game loses its return link after changing phase and reloading. On a 320px phone the Trends tab is clipped and short club names such as Bayern Munich truncate on Home.

## The fix

Preserve the game origin for phase changes in the same session. Keep direct links independent of that history. Fit the comparison sections and short club names at phone widths, retaining the current typography, scores and form marks.

## Build steps

- [x] Refine the Home-to-Compare flow. Done when a phase change and reload keep Back to game, shared links still return to the picker, all comparison tabs are reachable without sideways scrolling and short names fit without displacing the results.

## Verify

Check local API health, then run Playwright home-layout.spec.js home-form-chart.spec.js compare.spec.js compare-layout.spec.js compare-team-layout.spec.js compare-player-layout.spec.js game-overview.spec.js responsive.spec.js. Inspect phone and desktop layouts in both themes. Run frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1163,"specSha256":"1e28e1550349bb56fe08421de9a2164818b226acce84266d8bbb0fd35e28077a","branch":"refs/heads/fix/home-and-comparison-polish","head":"3d4a1cd9e104ec10b979f007a55f46e33b52cd8d","baseRef":"refs/heads/master","baseCommit":"3d4a1cd9e104ec10b979f007a55f46e33b52cd8d","sourceTree":"66124d4c8b149c4542de8eb5e497ed5e69306be5","absentOptional":[]} -->
