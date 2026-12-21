# Fix: Visible mobile season label

**Type:** Fix
**Status:** verified
**Branch:** fix/visible-mobile-season-label

## The problem

Impeccable F4. On phones the selected season is hidden inside the menu while scrolling long tables.

## The fix

Show the formatted season beside the menu in the sticky phone header. Keep the existing menu selector, page label, back link and desktop controls.

## Build steps

- [x] Add the label and browser tests. Done when the correct year stays visible on archived Standings and Compare, follows a season change, and fits at 320px.

## Verify

Confirm local API health. Run phone-menu.spec.js urls-and-titles.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":721,"specSha256":"20cbed0ea74a6966952d448c9350bdf57e6d0acb6378531d905fceeb2ddd65c6","branch":"refs/heads/fix/visible-mobile-season-label","head":"bb1fdff5a13eabdc9273abc2462bf0f7500a11f0","baseRef":"refs/heads/master","baseCommit":"bb1fdff5a13eabdc9273abc2462bf0f7500a11f0","sourceTree":"227de31e0762298997875be72bdc5bd167a7da5e","absentOptional":[]} -->
