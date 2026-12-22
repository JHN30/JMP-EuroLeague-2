# Fix: Label team ranks by phase and group

**Type:** Fix

**Status:** verified

**Branch:** `fix/label-team-ranks-by-phase-and-group`

## The problem

Impeccable Round 2 F6. The comparison header reused regular season places during knockout phases and omitted historical group names.

## Build steps

- [x] Use the selected standings phase. Name the stage and the group associated with each place. Done when changing between regular season and Top 16 changes both ranks and groups, and knockout phases never inherit a regular season record.

## Verify

Check 2005 OLY vs PAN in both table phases and 2025 OLY vs MAD in Final Four and Regular Season. Verify narrow wrapping, both themes and phase changes.

## Evidence

46 tests passed, including the phase and group transitions, both F5 retry cases and F1 game 406. Historical group labels fit phone and desktop layouts in both themes. Frontend lint passed.

Passed npm run build and Playwright with local data. Specs: compare.spec.js compare-team-layout.spec.js compare-layout.spec.js responsive.spec.js.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1057,"specSha256":"a5ef35ca854a36ffaf1a6c8289d733a148ecdc6d7068965a4aef7bc441939da7","branch":"refs/heads/fix/label-team-ranks-by-phase-and-group","head":"c877bc3b2028c12f4281c0b78a153079579ea5c2","baseRef":"refs/heads/master","baseCommit":"c877bc3b2028c12f4281c0b78a153079579ea5c2","sourceTree":"3e6153bdd538b447b725e6af1dc6d22d4ab890ce","absentOptional":[]} -->
