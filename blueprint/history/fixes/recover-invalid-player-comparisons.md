# Fix: Recover invalid player comparisons

**Type:** Fix
**Status:** verified
**Branch:** fix/recover-invalid-player-comparisons

## The problem

Impeccable F16. A failed player lookup silently drops a shared comparison back to suggestions.

## The fix

Identify each unresolved player beside the relevant field. Keep any valid selection, allow replacement, and offer retry for temporary errors.

## Build steps

- [x] Handle missing and failed player lookups. Done when an invalid link retains the valid side and replacement or retry opens the pair without a reload.

## Verify

Confirm local API health. Run compare.spec.js compare-layout.spec.js compare-player-layout.spec.js compare-team-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":775,"specSha256":"b3209727871bedda5a662132d6c7d59d324cd7144e5f3d1f14fd9e3480d20541","branch":"refs/heads/fix/recover-invalid-player-comparisons","head":"de685f8e54a637e3d889f5841e6b70e66fb43290","baseRef":"refs/heads/master","baseCommit":"de685f8e54a637e3d889f5841e6b70e66fb43290","sourceTree":"f262506248988ad6fbdd359e69e2474ac73bbb04","absentOptional":[]} -->
