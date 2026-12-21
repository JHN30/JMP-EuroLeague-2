# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

EuroLeague fans check who plays today, follow a live game, catch up on results and see where their team stands. The same fan may then want to compare players, understand a team's form or look up a record. Those questions should be approachable without specialist analytics knowledge.

The owner also uses the site to check the underlying data. Engineers and recruiters can explore it as an example of full-stack and data engineering work.

## Product Purpose

JMP EuroLeague brings the season together so fans can answer everyday basketball questions quickly and explore the numbers behind them without having to piece together multiple sources.

When priorities compete, serve them in this order.

1. Make live games and current-season scores, fixtures and standings quick to reach.
2. Give almost equal priority to advanced stats and comparisons. Keep them simple to use and aim to put them one click from the relevant team, player or result.
3. Support trustworthy historical research across seasons and competition formats.

## Positioning

A fan can start with a familiar result, follow it to a box score, then compare the teams or players in the context of that season. The archive preserves how each competition was played, including historical groups, Top 16 stages and knockout formats.

## Operating Context

Fans use phones and desktops for both quick checks and detailed comparisons. The site opens on the current season. Keep the selected season as fans move between pages, and show the relevant phase, group and round. Make the scope of cross-season records and head-to-head results explicit.

Live is specific to the current season. It uses the viewer's local day to identify today's games and hands off to a separate live app during the game window. Outside that window, fans can check upcoming games.

## Capabilities and Constraints

The public site is read-only and requires no account. It covers EuroLeague standings, schedules, results, box scores, teams, rosters, player profiles, game logs, leaders, comparisons, records and postseason results. EuroCup is planned for local development only.

Coverage varies by season and statistic. Preserve official corrections and cancellations. Distinguish a recorded zero from missing data, an unfinished game or an unavailable metric. Keep the user's selection clear during loading, partial results and errors.

## Brand Commitments

Use the public name JMP EuroLeague. Identify the site as an independent fan project. Avoid implying affiliation with or endorsement by Euroleague Basketball. Club names and logos belong to their owners.

## Evidence on Hand

- `blueprint/project-plan.md` and `blueprint/build-plan.md` describe product scope and historical coverage.
- `frontend/src/App.jsx` defines the season routes. The API serves curated PostgreSQL data.
- `frontend/public/logo-header.png` and the site icons in `frontend/public/` provide the existing identity. `frontend/src/lib/SiteFooter.jsx` carries the independence statement.

## Product Principles

- Answer the immediate game or season question first.
- Keep standard functionality easy to find. Simplify the steps to deeper analysis and explain unfamiliar metrics where fans use them.
- Preserve context as fans move from a result to a comparison.
- Represent each era accurately and make limits in the evidence clear.

## Accessibility & Inclusion

Use semantic structure, descriptive labels, keyboard access, visible focus and sufficient contrast in both themes. Convey status with text or another cue alongside color. Keep essential results and comparisons readable on small screens without relying solely on sideways scrolling.
