# Fix: Keep unavailable season links in place

**Type:** Fix

**Status:** verified

**Branch:** `fix/keep-unavailable-season-links-in-place`

## The problem

Impeccable Round 2 F2. An unavailable season could reuse the game number in another season.

## Build steps

- [x] Replace silent season substitution with a named recovery page and explicit Home and archive choices. Done when an unsupported season never loads another game, while valid legacy links and deliberate switches still work.

## Verify

Check a direct and reloaded 1999 game URL, archive selection, current Home and intentional season changes on a valid game.

## Evidence

40 tests passed including the all-seasons.spec.js season switcher case. At 320, 390 and 1280 pixels in both theme checks the unavailable page fit without overflow. No request reused game 1 on initial load or reload.

Passed npm run build and Playwright with local data. Specs: season-catalog-refresh.spec.js readable-addresses.spec.js detail-back-links.spec.js responsive.spec.js urls-and-titles.spec.js.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1047,"specSha256":"a20f82ea0dce5b5593f1880037cf1ccedc4d136f8a34db9ac20a8b9db87b7ab2","branch":"refs/heads/fix/keep-unavailable-season-links-in-place","head":"578990812e05c706583c0ee4dc12e41b2018eb35","baseRef":"refs/heads/master","baseCommit":"578990812e05c706583c0ee4dc12e41b2018eb35","sourceTree":"263fc8381e18b30b8951352c510f61af3b20295b","absentOptional":[]} -->
