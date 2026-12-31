// How long an answer is used before returning to it asks again.
export const FRESH_MS = 5 * 60 * 1000;
const PAST_SEASON_FRESH_MS = 24 * 60 * 60 * 1000;

// The queries whose second key part is a season and whose answer covers only that season. A query left out (records, careers,
// head-to-head, live scores) keeps the ordinary five minutes, so a number in a key is never mistaken for a season.
const SEASON_QUERIES = new Set([
  // The season, its games and its tables.
  "season-format", "phases", "rounds", "games", "fixtures", "fixtures-next", "fixtures-stages", "recent-results", "phase-results",
  "standings", "standings-summary", "standings-race", "advanced-standings", "advanced-standings-overview", "advanced-standings-team-overview",
  "game-flow", "postseason-series", "postseason-ff-games", "postseason-po-games", "postseason-round", "rs-remaining",
  "overview-phase-games", "overview-played-games", "overview-win-shares", "overview-rapm",
  // One game.
  "game", "box-score", "play-by-play", "game-advanced", "game-team-flow", "game-lineups", "shots",
  // Leaders.
  "league-leaderboard", "leaders-advanced-board", "leaders-advanced-top", "leaders-advanced-cards", "leaders-advanced-scopes",
  "leaders-form", "leaders-form-highlights", "leaders-season-live", "leaders-card-pool", "season-leaders", "season-highs",
  // Teams.
  "teams", "team", "team-roster", "team-coaches", "team-roster-stats", "team-games", "team-stats-summary", "team-players-advanced",
  "team-advanced", "team-lineups", "league-team-stats", "teamShots",
  // Players.
  "players", "player", "player-registrations", "player-season-stats", "player-games", "player-advanced", "playerShots", "shotSummary",
  "positionShots",
  // Compare.
  "player-compare-stats", "player-picker-search", "player-picker-top", "comparison-resolve-player", "compare-suggestions", "compare-next-game",
]);

// Seasons before the current one no longer change, so their answers stay fresh for a day while cached.
// The current season, a later one, and any season while the catalog or the current season is unknown keep the ordinary time.
export function freshTime(client, [name, seasonCode]) {
  if (!SEASON_QUERIES.has(name)) return FRESH_MS;
  const seasons = client.getQueryData(["seasons"])?.seasons;
  const startYear = (code) => seasons?.find((season) => season.seasonCode === code)?.startYear ?? NaN;
  return startYear(seasonCode) < startYear(client.getQueryData(["default-season"])) ? PAST_SEASON_FRESH_MS : FRESH_MS;
}
