# Fix: Restore player directory filters and paging

**Type:** Fix

**Status:** verified

**Branch:** `fix/restore-player-directory-filters-and-paging`

## The problem

Impeccable Round 2 F16. Returning from a player discards the list filters and the current page.

## Build steps

- [x] Keep the search, club, position and page on the current URL, replacing the entry as it changes. Done when Back restores the list and filtering still resets pagination.

## Verify

Check browser Back, reload, pending search, filters, paging and stale page recovery.

## Evidence

Six checks passed after keeping controlled fields synchronous during address changes. Verified rapid typing, Back, reload, combined filters and empty-page recovery.

Passed npm run build and Playwright with local data. Browser command arguments included players-layout.spec.js -g "Back restores|page|filters".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":876,"specSha256":"2c4af84590ea6bbcde03ae9150e1651dcb936d4f99929becd5193a256ebab54c","branch":"refs/heads/fix/restore-player-directory-filters-and-paging","head":"f798ac8afb3ab0a6f2b4c321df7b1699f73e34ce","baseRef":"refs/heads/master","baseCommit":"f798ac8afb3ab0a6f2b4c321df7b1699f73e34ce","sourceTree":"314f40caf2d762b8c557bdf032e9385c345053ae","absentOptional":[]} -->
