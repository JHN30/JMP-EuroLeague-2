# Fix: Home upcoming games face-off

**Type:** Fix
**Status:** verified
**Branch:** fix/home-upcoming-games-face-off
**Integration branch:** live

## The problem

Home squeezes names, form, rank and record around a reserved score column. Long names break inside words and the form marks are hard to read.

## The fix

Apply approved option C. Place the local tipoff or score between the crests. Keep team names, rank, record and the last five results in letters below. Preserve fixture status, top game, last meeting, links, ordering, mobile expansion and live updates. Leave Latest scores and the league table visually unchanged.

## Build steps

- [x] Apply the face-off layout to Upcoming games and its loading state. Done when the selected design fits phone and desktop cards, scores replace times without crowding names, and form remains readable during play.

- [x] Align each crest with the team name, record and form by separating the two team columns. Done when all four centers agree within one pixel and the center stays clear.

- [x] Remove the form caption from the Upcoming games header. Keep the letter sequence, accessible descriptions and the existing league table legend.

## Verify

Check the local home page in both themes, run focused Home, live fixture and responsive browser specs against the local API, lint changed files and build.

Passed the root build, focused ESLint and 81 Playwright tests across home-layout, home-form-chart, home-round-status, live-fixtures and responsive. Checked phone and desktop captures in both themes. Live scores used the simulated fixture feed.

After the alignment adjustment, the root build, focused lint and all 59 tests in home-layout, live-fixtures and responsive passed. Checked crest and label centers across 320 to 1920 pixels.

After removing the caption, npm run build, focused ESLint and all 39 tests in home-form-chart, home-layout and responsive passed against the local API.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1946,"specSha256":"0314821cf2d8932dd9a9a9290b8d48878a175e3d3205af3a6cfaaac933909121","branch":"refs/heads/fix/home-upcoming-games-face-off","head":"139a9c781fddbeb90b77f3009d47591eac8553a1","baseRef":"refs/heads/live","baseCommit":"139a9c781fddbeb90b77f3009d47591eac8553a1","sourceTree":"a75f6b7c554b08c9d8ae648bde7523e818f95373","absentOptional":[]} -->
