# Fix: Legible first place numerals

**Type:** Fix
**Status:** verified
**Branch:** fix/legible-first-place-numerals

## The problem

Impeccable F21. The gold numeral has insufficient contrast on its light-mode tint.

## The fix

Keep the existing tint and dark theme. Darken the light-theme numeral and verify at least 4.5 to 1 contrast against the rendered badge on Home and Standings in both themes.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run home-layout.spec.js grouped-standings.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":665,"specSha256":"307e5b5db3add4aab56ce66c7276bfdbb7a51c84c26bbfacab48562a89b60d9a","branch":"refs/heads/fix/legible-first-place-numerals","head":"00373571dbbae0f851878e278055b487ed168a40","baseRef":"refs/heads/master","baseCommit":"00373571dbbae0f851878e278055b487ed168a40","sourceTree":"7412f2e061196221540990a781b844afe06938d3","absentOptional":[]} -->
