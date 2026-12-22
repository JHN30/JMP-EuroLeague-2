# JMP EuroLeague improvement plan

## Round 2 - frontend follow-up

The local critique `2026-12-21T23-36-07Z__frontend-src` scored **25/40**. Its [29 findings and page reviews](plan-2.md) have their own checklist because the IDs restart at F1. Use the Round 2 links below for new work. Check off each verified fix once in `plan-2.md`.

### Work order

Follow the critique's priority order, one fix at a time. Check the same pairing before and after each comparison change.

| Priority | Finding | What to verify |
|---|---|---|
| 1 | [F1 · Final Four statistics](plan-2.md#f1) | Open 2025 game 406. Only Final Four measures count in Overview and Statistics. Show postseason ratings separately with their own games and ranks. |
| 2 | [F5 · Partial results](plan-2.md#f5) | Delay and fail the advanced request, then retry. A partial tally must never look complete. |
| 3 | [F2 · Unavailable seasons](plan-2.md#f2) | Keep `/1999/games/1` in place and offer recovery. Deliberate season changes still open Home. |
| 4 | [F4 · Player phase](plan-2.md#f4) | Follow Vezenkov from game 406 to his two-game Final Four sample. Switch to the regular season and check the label and count. |
| 5 | [F3 · Mobile menu focus](plan-2.md#f3) | Tab in both directions and close with Escape. Focus stays visible throughout. |
| 6 | [F6 · Group and phase labels](plan-2.md#f6) | Compare 2005 OLY and PAN, then the 2025 finalists. Each rank identifies its stage and any group. |

Continue with the [16 minor findings](plan-2.md#f7) and [7 polish items](plan-2.md#f14) in checklist order. Verify each affected flow on phone and desktop in both themes. Repeat the frontend critique after the round.

## Round 1 - completed

The [21 December 2026 critique](critique-baseline.md) scored **26/40** and identified **25 findings**. Complete the 6 major findings first, then the remaining 19. Check off each item after verifying the change. Finding IDs match the original report.

The plan covers the main web app. Preserve its existing visual identity and give historical seasons the same care as the current season. The separate Live broadcast app is outside scope.

Work through one unchecked finding at a time. Start with `$fix` and the finding ID from this plan. After reviewing the spec, use `$implement` with the Impeccable command under that finding. For `shape`, review the design brief before coding. Use `$complete` to verify and archive the fix, then commit and merge with approval.

## Phase 1 - 6 major findings (P1)

Work through these in order. The decisions for F19 and F2 below supersede the alternatives in the original critique.

- [x] **F1 · Player comparisons** - From both Top scorers and Rosters, opening a player comparison must show the selected players immediately. Verify that the URL and displayed pair agree on Back, Forward and reload.

  `$impeccable harden F1 (Player comparisons) from .impeccable/plan.md`
- [x] **F19 · Switching seasons from a game** - Go to the **selected season’s Home page**. Drop the previous game number and filters. Verify that switching seasons from game 178 cannot open an unrelated game 178.

  `$impeccable harden F19 (Switching seasons from a game) from .impeccable/plan.md`
- [x] **F3 · Completed games** - Add “Compare these teams this season” with both clubs, season, applicable phase and a way back to the result. Keep the single-game comparison available.

  `$impeccable shape F3 (Completed games) from .impeccable/plan.md`
- [x] **F2 · Mobile Home** - **Keep upcoming games first** and add direct jumps to Latest scores and Standings in the round header. Check that the sticky header leaves each destination visible.

  `$impeccable layout F2 (Mobile Home) from .impeccable/plan.md`
- [x] **F4 · Mobile season visibility** - Keep the selected season visible in the sticky header, including while scrolling archived Standings and Compare.

  `$impeccable adapt F4 (Mobile season visibility) from .impeccable/plan.md`
- [x] **F13 · Tip-off times** - Increase the text to at least 12px and remove the extra fading. Verify at least 4.5:1 contrast on ordinary and featured cards in both themes.

  `$impeccable typeset F13 (Tip-off times) from .impeccable/plan.md`

## Phase 2 - 19 remaining findings

### 16 minor findings (P2)

#### Comparisons and navigation

- [x] **F7 · Custom comparisons** - Make the team and player pickers reachable above suggestions or through a direct jump.

  `$impeccable layout F7 (Custom comparisons) from .impeccable/plan.md`
- [x] **F8 · Browser history** - Let Back restore the comparison picker after opening a pair.

  `$impeccable harden F8 (Browser history) from .impeccable/plan.md`
- [x] **F9 · Shareable analysis tabs** - Preserve the selected Game or Compare tab in the URL across reloads and shared links.

  `$impeccable harden F9 (Shareable analysis tabs) from .impeccable/plan.md`
- [x] **F14 · Back labels** - Name the actual destination, such as “Choose teams”, “Choose players” or “Back to game”.

  `$impeccable clarify F14 (Back labels) from .impeccable/plan.md`
- [x] **F16 · Invalid player links** - Explain which player failed to load, keep the valid selection visible and offer replacement or retry.

  `$impeccable harden F16 (Invalid player links) from .impeccable/plan.md`
- [x] **F18 · Mobile game tabs** - Make offscreen tabs discoverable, especially Team comparison, Shooting and Play-by-play.

  `$impeccable adapt F18 (Mobile game tabs) from .impeccable/plan.md`

#### Team identity, results and standings

- [x] **F5 · Club names** - Use recognizable short names where space permits on match cards and game headings. Check the fallback when crests are missing.

  `$impeccable clarify F5 (Club names) from .impeccable/plan.md`
- [x] **F6 · Mobile box scores** - Keep a surname or selected-player label visible when scrolling across statistics.

  `$impeccable adapt F6 (Mobile box scores) from .impeccable/plan.md`
- [x] **F10 · Recent form** - Add W/L marks or distinct shapes to Home’s form bars and clarify the order of results.

  `$impeccable adapt F10 (Recent form) from .impeccable/plan.md`
- [x] **F11 · Mobile Standings** - Show ranked rows earlier. Keep a compact cutoff summary and move secondary highlights below the table or into a disclosure.

  `$impeccable layout F11 (Mobile Standings) from .impeccable/plan.md`
- [x] **F12 · Advanced Standings** - State the ranking metric and round above the rows so fans can distinguish net-rating order from official league position.

  `$impeccable clarify F12 (Advanced Standings) from .impeccable/plan.md`

#### Readability and metric help

- [x] **F17 · Metric definitions** - Give tappable definitions a visible cue or short instruction.

  `$impeccable clarify F17 (Metric definitions) from .impeccable/plan.md`
- [x] **F20 · Home and Standings labels** - Raise key 10-11px labels to 12px and recheck narrow layouts.

  `$impeccable typeset F20 (Home and Standings labels) from .impeccable/plan.md`
- [x] **F21 · First-place badge** - Improve contrast between the gold numeral and its light-theme background.

  `$impeccable colorize F21 (First-place badge) from .impeccable/plan.md`
- [x] **F22 · Game comparison hints** - Enlarge “Lower is better” from 9.6px.

  `$impeccable typeset F22 (Game comparison hints) from .impeccable/plan.md`
- [x] **F23 · Highlighted statistics** - Improve text contrast on tinted comparison values.

  `$impeccable colorize F23 (Highlighted statistics) from .impeccable/plan.md`

### 3 polish findings (P3)

- [x] **F15 · Finished seasons** - Hide the redundant Upcoming games panel once the season is confirmed complete. Preserve cancellation and unavailable-data messages.

  `$impeccable distill F15 (Finished seasons) from .impeccable/plan.md`
- [x] **F24 · Orange emphasis** - Improve light-theme contrast for “Top game”, awards and other small orange text.

  `$impeccable colorize F24 (Orange emphasis) from .impeccable/plan.md`
- [x] **F25 · Compare headings** - Remove the repeated “ANY TWO TEAMS” label above “Compare any two teams”.

  `$impeccable distill F25 (Compare headings) from .impeccable/plan.md`

## Follow-up

After each phase, check the affected flows on phone and desktop in both themes. Run `$impeccable polish` and repeat `$impeccable critique frontend/src` to compare with the baseline.
