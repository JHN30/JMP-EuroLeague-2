# Fix: Explain advanced standings order

**Type:** Fix
**Status:** verified
**Branch:** fix/explain-advanced-standings-order

## The problem

Impeccable F12. Advanced standings use numeric ranks that resemble official league positions.

## The fix

Explain the net rating order and actual selected round above every advanced table. Keep the explanation accurate after scope, view or round changes.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run grouped-standings.spec.js stage-scopes.spec.js cancelled-season.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":705,"specSha256":"f622e335f02b8b5934c16fac674def5d28db1328c1ba4f671217782ef988678f","branch":"refs/heads/fix/explain-advanced-standings-order","head":"8332d6e9c785c09988462852e5810bdfc8589cac","baseRef":"refs/heads/master","baseCommit":"8332d6e9c785c09988462852e5810bdfc8589cac","sourceTree":"44ea194590e906d57dde8a4c1ab6c0515c1c64f1","absentOptional":[]} -->
