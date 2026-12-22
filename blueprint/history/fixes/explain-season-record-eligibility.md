# Fix: Explain season record eligibility

**Type:** Fix

**Status:** verified

**Branch:** `fix/explain-season-record-eligibility`

## The problem

Impeccable Round 2 F10. The record book presents a 34-game example as a universal cutoff.

## Build steps

- [x] State the two-thirds rule, both examples and historical Top 16 coverage. Done when Show every season includes the API minimum and totals stay unrestricted.

## Verify

Exercise per-game player and club results, advanced rates, the record book and a historical schedule.

## Evidence

Five checks passed for record eligibility, including the historical API minimum, rate and per-game views, and 320px Records.

Passed npm run build and Playwright with local data. Browser command arguments included records.spec.js records-api.spec.js records-layout.spec.js responsive.spec.js -g "totals or per game|record book:|a player rate|minimum is two thirds|Records does|records fit".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":936,"specSha256":"8f7a79ddb95095c7c41ac6012d6f1dea71ce5e69905e9ee4a80c6f9c71383877","branch":"refs/heads/fix/explain-season-record-eligibility","head":"af03d53185899324bc3d5fb14f34d4c03a428284","baseRef":"refs/heads/master","baseCommit":"af03d53185899324bc3d5fb14f34d4c03a428284","sourceTree":"599f25201472ff3097c8e8496345c3d8485a67fb","absentOptional":[]} -->
