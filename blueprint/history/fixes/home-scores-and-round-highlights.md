# Fix: Home scores and round highlights

**Type:** Fix
**Status:** verified
**Branch:** fix/home-scores-and-round-highlights
**Integration branch:** live

The approved Home critique found competing scores and records, forced empty space, inaccessible expansion and repetitive highlights with unclear scope and destinations. Preserve live behavior and face-off cards. Use existing data, routes and theme tokens.

- [x] Rebuild the latest scores list and align the natural-height standings. Prioritize mobile scores, fix expansion focus and targets, deduplicate round context and let results load independently.
- [x] Connect verified round movement to games, distinguish the highest PIR and other round highs from player form, and compare recent and season averages with explicit destinations.
- [x] Group team highlights by stage with visible thresholds, context and scoped error recovery.
- [x] Verify current and archived seasons, keyboard and responsive behavior, theme and loading states, relevant browser specs, lint and build.
- [x] Match Home standings to the W/L form in Upcoming games, remove the visible key and preserve accessible ordering.
- [x] Align desktop scores and standings panels and footer links, keeping stacked layouts independent.

Reference: .impeccable/critique/2026-12-24T16-42-16Z__frontend-src-dashboard-dashboard-jsx.md (F1-F19).

## Review notes

The scores list precedes standings on phones and sits on the left at desktop widths. Results omit records and keep leading scorers, overtime, forfeits and margin tags. Both expansion controls move focus. The movement story needs a single regular-season table, consecutive snapshots and a matching win in the loaded results. Missing evidence leaves the box-score highlights in place. The form table links to player profiles and the Leaders page's form section. The team section retains all four statistics with the stage shown.

Browser review covered 320, 390, 768, 1024, 1440 and 1920 pixels with current and historical data. Local full-page captures are in .impeccable/review/home-final-1536.png and .impeccable/review/home-final-390.png.

## Verification

- Root npm run build passed for the backend and frontend. Frontend npm run lint passed. Git diff whitespace check passed.
- Local API health confirmed before Playwright. All 108 tests passed in the initial redesign run of home-layout.spec.js home-form-chart.spec.js home-round-status.spec.js responsive.spec.js live-fixtures.spec.js grouped-pages.spec.js elimination-series.spec.js leaders.spec.js.
- The first test run caught three-digit score overflow. The final score columns passed the layout checks at phone, tablet and desktop widths.
- No new dependencies or backend changes. No independent implementation review requested. Manual workflow gates remain unselected.

### Standings form follow-up

The shared TeamForm displays green W and muted L letters. The most recent result stays on the right. Screen readers retain the order and result descriptions. Below 360px the Home table hides crests to leave room for club names.

- Root build and targeted ESLint on src/dashboard and e2e/home-form-chart.spec.js passed.
- All 67 tests passed across home-layout.spec.js home-form-chart.spec.js home-round-status.spec.js responsive.spec.js grouped-pages.spec.js.
- Checked the current table at 320, 360, 375, 390, 640, 1024, 1280 and 1440 pixels, including both themes on desktop.

### Panel alignment follow-up

The desktop grid aligns the scores and standings panels and their links. Spare height is distributed between rows without a measured height or an inner scrollbar. Stacked panels remain independent. Loss letters retain the neutral color so downward movement stays distinct.

- Matched panel bottoms and footer positions in 2026 at 1024, 1280, 1536 and 1920 pixels, and in 2012 and 2025 at 1024 and 1536 pixels. Checked stacked layouts at 390 and 768 pixels.
- Root build, targeted ESLint on src/dashboard and e2e/home-layout.spec.js and all 67 browser tests in the five specs above passed. A regression check now measures both panel edges and link positions.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4108,"specSha256":"af7861e7b78a6e9e668db4a5751a3bfb8f19c61c27cee09a0430817cffda59e5","branch":"refs/heads/fix/home-scores-and-round-highlights","head":"ddf147eabdaa27e366fffca4163a9779408aa335","baseRef":"refs/heads/live","baseCommit":"ddf147eabdaa27e366fffca4163a9779408aa335","sourceTree":"1a7e86c7bd8a9558e76d5bb79a7784cd5f1ac662","absentOptional":[]} -->
