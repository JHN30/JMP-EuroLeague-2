# JMP EuroLeague

**JMP EuroLeague** is a data-driven web application for exploring EuroLeague basketball seasons. It brings standings, games, teams, players, leaders, comparisons, and the postseason bracket together in one interactive interface.

**Website:** https://www.jmpeuroleague.com/

---

## Motivation

My main goal was to create a clear and fun way to follow a EuroLeague season.

Basketball produces a huge amount of data, but a table full of numbers rarely tells you who is actually playing well. Unless you already love statistics, it is hard to see what is going on.

I wanted to present that data in a clear, concise, and understandable way, so that even someone who is not crazy about statistics can look at a page and see what is going on, who is good, and who is bad.

I also wanted the statistics to be easy to read for everyone, even the advanced ones. A number should come with enough context (a league rank, a clear visual, a plain explanation) that you can tell at a glance whether it is good, average, or bad.

JMP EuroLeague puts the results, the statistics, and the context around them in one place. The goal is to give both myself and other fans an intuitive understanding of a season, from a single game to the road to the title, without needing to dig through endless data.

---

## Quick Start

### Use the Website
1. Open https://www.jmpeuroleague.com/
2. Explore the pages.

Use the season selector at the top to switch between seasons.

Navigate to Compare to start from the games of the coming round, or to Postseason to see the bracket.

---

## Usage

### Core Features

- **Home**  
  Standings, recent results, upcoming games, and statistical leaders at a glance.

- **Live**  
  Follow current-season games from the schedule through live scores, analysis and the published game report. The Live tab stays on this site and shows the next round on quiet days.

- **Standings**  
  Track official rankings, records, form, and advanced views by phase.

- **Games**  
  Browse results and fixtures by round, with full box scores, shot charts, and play-by-play.

- **Teams**  
  Explore a club's snapshot, statistics, roster, shooting, advanced numbers, and games.

- **Players**  
  Explore a player's overview, career, statistics, advanced numbers, shooting, and games.

- **Leaders**  
  Rank players, teams, and advanced metrics, with filters and a view of who is hot right now.

- **Records**  
  Archive-to-date records: the best player seasons, player games, team seasons, and team games, in traditional and advanced metrics, with a podium, the record's progression, and the best of each season.

- **Compare**  
  Compare any two teams or players, or start from a coming game.

- **Postseason**  
  Follow the Play-In, Playoffs, and Final Four bracket, or see how it would look from the current standings.

---

### Data

Every number comes from a curated data pipeline that publishes to a PostgreSQL database. The app reads those tables as published instead of recomputing them.

Key concepts:
- 27 seasons, 2000-01 to 2026-27
- Qualified players (a minimum of games) for rankings and leaders
- Advanced statistics (PER, Win Shares, RAPM, on/off) shown with their sample size

JMP Rating, win probabilities, and a Predictor are planned for a later phase:  
https://github.com/JHN30/JMP-Rating

---

### Tech Stack

**Frontend**
- React
- Vite
- React Router
- TanStack Query
- TailwindCSS + DaisyUI
- Chart.js
- Motion

**Backend**
- Node.js
- Express.js
- TypeScript
- Drizzle ORM
- PostgreSQL

**Testing**
- Playwright

**Infrastructure**
- Neon (database)
- Render (deployment)
- Cloudflare (domain)

---

## Contributing

Contributions are welcome, but there are a few things to keep in mind.

This project relies on:
- A private database (seasons, games, players, ratings, etc.)
- A data pipeline that fills it
- A deployed domain (Cloudflare)

Because of this, running the full application locally requires additional setup and access that is not included in the public repository.

### What you *can* do

You can still:
- Explore and improve the frontend (UI/UX, components, styling)
- Review and suggest improvements to the pages and the statistics shown
- Suggest optimizations and improvements in general
- Open issues for bugs or feature ideas

### Running locally (limited mode)

You can run the project locally with your own configuration:
- Provide your own PostgreSQL instance
- Set `DB_TARGET=local` and point `LOCAL_DB_URL` at it in `backend/.env` (see Environment Variables below)
- Mock or seed your own data for testing (the tables the API reads are described in `DATA_DICTIONARY.md`)

See the [Live game-night checks](LIVE_READINESS.md) for offline replay, source health, isolated database checks and the pre-cutover checklist.

### Contributing workflow

```bash
# Clone the repository
git clone https://github.com/JHN30/JMP-EuroLeague-2.git
cd JMP-EuroLeague-2

# Install dependencies (each app has its own package.json)
cd backend
npm install
cd ../frontend
npm install
cd ..

# Start backend (from root directory)
cd backend
npm run dev

# Start frontend (from root directory and in separate terminal)
cd frontend
npm run dev

# Or, from the root directory, run both apps with one command
npm run dev          # both dev servers
npm run build        # build both apps
npm start            # run the built app (the API also serves the built frontend)

# Check the frontend (from frontend directory)
npm run lint
npm run build

# Run the browser tests (from frontend directory)
npm run test:browser

# Check the backend (from backend directory)
npm run build
```

If you'd like to contribute:
- Fork the repository
- Create a feature branch
- Open a pull request to `main`

---

If you're interested in deeper collaboration or need access to certain parts of the system, feel free to reach out.

### Environment Variables

Create a `.env` file in the `backend` directory (`.env.example` shows the format):

```bash
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

# Which database the API reads: "neon" (the default, and what production uses) or "local" (your own PostgreSQL copy for development)
DB_TARGET="local | neon"

# Neon, used when DB_TARGET is "neon" or not set
DB_URL=your_neon_connection_string

# Local PostgreSQL, used when DB_TARGET is "local"
LOCAL_DB_URL=postgresql://postgres:password@localhost:5432/database

# Optional: the local schema that holds the app_* tables (default: gold)
# LOCAL_DB_SCHEMA=gold
```

With `DB_TARGET=local` the API reads `LOCAL_DB_URL` and accepts every season the local copy holds (2000-01 to 2026-27); with `neon` it serves the same 27 seasons (2000-01 to 2026-27). A running development backend reports its target at `/api/health`. The browser tests (`npm run test:browser`) must only run against a local database: check that `/api/health` says `"target":"local"` first.

The Render manifest runs Express and serves the built frontend on the same origin. Provide `DB_URL` through the service settings. Before enabling native scores on a host, review the [collector handover and fallback](LIVE_READINESS.md#switch-and-fallback).

### Live database startup

For the existing Render service, check **Settings > Build & Deploy** on the revision that includes the migration runner. Keep the build command as `npm run install:ci && npm run build`. Set the start command to `npm run db:migrate && npm start`. The repository manifest uses the same sequence. Plain `npm start` and `npm run dev` still start without applying migrations.

Run `npm run db:migrate` from the root after building with the normal backend environment. It uses the same database as the API. The default target is Neon (`DB_URL`). For a local database, explicitly set `DB_TARGET=local` and `LOCAL_DB_URL`. Only the reviewed SQL in `backend/drizzle/live` runs. The runner locks the upgrade in a transaction and checks the demo's `live.__drizzle_migrations` history before applying pending files. It leaves warehouse data alone.

The database role needs permission to apply the Live schema changes. An existing demo through 0004 receives only 0005, which adds `live.games.correction_due`. A current journal reports zero applied. A failed migration or conflicting history stops startup. Check the selected database, role and migration history before retrying. Preserve the existing journal.

The frontend reads one optional variable, `VITE_API_URL` (default `http://localhost:3000/api` in development and `/api` in a production build, which the API serves on the same origin). It is public, so it must never hold a secret.

---
