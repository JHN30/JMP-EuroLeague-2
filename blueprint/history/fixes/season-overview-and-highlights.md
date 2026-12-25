# Fix: Season overview and highlights

**Type:** Fix
**Status:** verified
**Branch:** fix/season-overview-and-highlights
**Integration branch:** live

## Problem
Overview gives equal weight to repeated statistics, separates games from their context and hides highlights far down the page. Its scoring leader can link to the wrong club during loading, and the final games load twice.

## Approved direction
Use Arena for completed seasons, Story for ongoing seasons and Lineup C for players. Use the real season format and existing data. Keep historical groups, cancellations, unavailable data, live fixtures, navigation, independent loading, accessible controls and both themes. No demo dependencies or backend changes.

## Build steps
- [x] Lead with the final and top scorers or current leader and compact round progress. Keep phase results and title path, fix loading and duplicate queries. Done when the correct opening and timeline work across eras without a games progress bar.
- [x] Move defining games up, feature the comeback when known, align scores and crests and make additional games expandable. Group leaders by person within phase and pair highs with win shares. Done when profiles, games and phase choices work without duplicate leader portraits.
- [x] Connect team selection and ratings, group plain streak rows with home and road records, scoring and margins. Combine trends and season comparisons with signed, color-coded changes. Done when records, ties, comparisons and missing values reflect the API.
- [x] Verify current, completed, historical and partial states. Done when focused Playwright tests, responsive checks, lint, build and visual review pass.
- [x] Leave room around highlighted rows, give player links hover and focus feedback and animate the extra game rows. Done when opening, closing, keyboard use and reduced motion work at desktop and phone sizes.

## Verify
Check local API target, run Overview, affected history and responsive specs. Inspect narrow and wide layouts, both themes and keyboard controls. Stop for review before Complete.

## Verification results
- The local API reported the local database. All 46 focused Chromium checks passed, including Overview layout, sections, responsive behavior, season status, live fixtures and historical formats. The historical live score test now starts with its own page so it can detect every unexpected request independently of current game updates.
- Inspected both themes and widths from 320 to 1920 px. Checked stage keyboard navigation, highlight focus, chart selection, and historical seasons with missing portraits. Verified the current regular-season venue leaders against the local game results.
- Frontend lint, the root build for both apps and the Git whitespace check passed. No backend or shared behavior changes.
- The follow-up passed 36 targeted browser checks, five final interaction and responsive reruns, frontend lint and the root build. Checked hover spacing in both seasons from 320 to 1920 px, both themes, keyboard focus and rapid toggles. Normal and reduced motion captures at 1000 × 760 passed review for single-game hover and both highlight transitions.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3170,"specSha256":"db95c784b606488449ffef2c80932bb882919839b79959c37debd6f2b8b5d617","branch":"refs/heads/fix/season-overview-and-highlights","head":"939fcba19752d00a96f4866f3a740a7839e167b1","baseRef":"refs/heads/live","baseCommit":"939fcba19752d00a96f4866f3a740a7839e167b1","sourceTree":"d50d955db31315d6e55403ff1e8580d4ddda8907","absentOptional":[]} -->
