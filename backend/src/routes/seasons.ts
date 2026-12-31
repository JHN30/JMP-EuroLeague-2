import { Router, type NextFunction, type Request, type Response } from "express";
import {
  CatalogDatabaseError,
  getDefaultSeasonCode,
  getPhases,
  getRounds,
  getSeason,
  getSeasons,
  SUPPORTED_SEASONS,
  type Season,
} from "../db/season-catalog";
import {
  getClubDetails,
  getClubTvCodesForSeasons,
  getPlayer,
  getPlayerCareerIdentities,
  getPlayerRegistrations,
  getPlayerImages,
  getPlayerSeasonCodes,
  getPlayers,
  PLAYER_POSITIONS,
  getTeamCoaches,
  getTeamRef,
  getTeamRoster,
  getTeams,
  getTeamsAcrossSeasons,
  hasPlayer,
  hasTeam,
} from "../db/season-identities";
import { type Game, getBoxScore, getGameDetail, getGameOfficials, getGameRound, getGames, getHeadToHeadGames, getLeagueTeamStats, getPhaseResults, getPlayByPlay, getPlayerCareerGameLogs, getPlayerGameLog, getPlayerShots, getPositionShots, getPostseasonSeries, getShots, getShotSummary, getTeamGames, getTeamShots, getTeamStatsSummary } from "../db/season-games";
import { getSeasonFormat, summaryTableStage } from "../db/season-format";
import { seasonScopes, seasonStageCodes } from "../db/season-format-registry";
import { getLatestStandingsRound, getStandings, getStandingsRace, getStandingsSummary } from "../db/season-standings";
import {
  getGameAdvanced,
  getGameFlow,
  getGameLineups,
  getGameTeamFlow,
  getLineupRatings,
  getOnOffLeaders,
  getPerLeaders,
  getRapmLeaders,
  getPlayerGamesAndClubs,
  getRoundStatBoardRows,
  getRoundStatLeaders,
  getRoundStatRows,
  getClubPlayersAdvanced,
  ROUND_PER_100_METRICS,
  ROUND_STAT_METRICS,
  type RoundPer100Metric,
  type RoundStatMetric,
  getPlayerClubs,
  getPlayerGames,
  getPlayerCareerLastAdvancedRounds,
  getPlayerOnOff,
  getPlayerRapm,
  getPlayerRoundRatings,
  getPlayerRoundStats,
  getPlayerRoundWinShares,
  getPlayersSeasonToDate,
  getPlayerStatsScopes,
  getStandingsStats,
  getStatsRounds,
  getStatsScopes,
  getTeamPbpStats,
  getTeamRounds,
  teamRoundOwnRatings,
  teamSplits,
  getTeamsSeasonToDate,
  getTeamStatsScopes,
  getWinShareLeaders,
} from "../db/season-advanced";
import { getFormHighlights, getPlayerForm } from "../db/season-form";
import { remembered } from "../db/remembered";
import { DEFAULT_METRIC, findRecordMetric, getRecordBook, getRecordRows, getSeasonHighs, MIN_SEASON_GAMES as RECORD_MIN_GAMES, perGameAvailable, RECORD_KINDS, RECORD_PERS, recordFormat } from "../db/season-records";
import { getPlayerCareerSeasonStats, getSeasonStats, getSeasonStatsLeaders, SORTABLE_STATS_FIELDS, type SortableStatsField, type StatsFilters } from "../db/season-stats";

// Case-sensitive and strict, so `/E2025/SHOTS` or a trailing slash is a 404 rather than another spelling of a cached address.
export const seasonRouter = Router({ caseSensitive: true, strict: true });

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

// The query parameters one route reads. Any other, including one that only another route reads, is a 400 before the route
// runs: otherwise it would be ignored, and each new value would be a new address for the same answer, missing the response
// cache and reading the database again (finding F-01). A route that starts reading a parameter must list it here.
function allowQuery(...names: string[]) {
  const allowed = new Set(names);
  return (req: Request, res: Response, next: NextFunction) => {
    if (Object.keys(req.query).every((name) => allowed.has(name))) next();
    else sendError(res, 400, "INVALID_QUERY", "Invalid query");
  };
}

function pageParameter(value: unknown, fallback: number, minimum: number, maximum: number): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^(0|[1-9]\d*)$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : null;
}

// The most players /season-stats returns at once (the frontend's league list; a season has about 300-350).
const LEAGUE_LIST_LIMIT = 500;

function requestedPage(req: Request, res: Response, maxLimit = 100): { limit: number; offset: number } | null {
  const limit = pageParameter(req.query.limit, 50, 1, maxLimit);
  const offset = pageParameter(req.query.offset, 0, 0, 10000);
  if (limit === null || offset === null) {
    sendError(res, 400, "INVALID_QUERY", "Invalid pagination query");
    return null;
  }
  return { limit, offset };
}

function validIdentity(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9]{1,128}$/.test(value);
}

function requestedSearch(req: Request, res: Response): string | undefined | null {
  const value = req.query.search;
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    sendError(res, 400, "INVALID_QUERY", "Invalid search query");
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  // No name holds a control character, and PostgreSQL refuses a NUL in text outright (which would fail the query and
  // read as an outage), so they are a bad request.
  if (trimmed.length > 100 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    sendError(res, 400, "INVALID_QUERY", "Invalid search query");
    return null;
  }
  return trimmed;
}

function requestedGameCode(value: unknown, res: Response): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    sendError(res, 400, "INVALID_GAME_CODE", "Invalid game code");
    return null;
  }
  const gameCode = Number(value);
  if (!Number.isSafeInteger(gameCode) || gameCode > 2147483647) {
    sendError(res, 400, "INVALID_GAME_CODE", "Invalid game code");
    return null;
  }
  return gameCode;
}

function requestedRound(req: Request, res: Response): { round: number | undefined } | null {
  const value = req.query.round;
  if (value === undefined) return { round: undefined };
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    sendError(res, 400, "INVALID_ROUND", "Invalid round");
    return null;
  }
  const round = Number(value);
  if (!Number.isSafeInteger(round) || round > 2147483647) {
    sendError(res, 400, "INVALID_ROUND", "Invalid round");
    return null;
  }
  return { round };
}

// The codes the competition knows. Which of them a season accepts comes from its format (db/season-format-registry.ts): a
// known code the season never held answers 404 PHASE_NOT_IN_SEASON, an unknown one keeps its 400 or 404.
const ADVANCED_SCOPES = ["RS", "TS", "all", "PS"];
const STAGE_CODES = ["RS", "TS", "PI", "PO", "FF"];
const SEASON_STATS_PHASES = ["RS", "TS", "PI", "PO", "FF", "all"];

// Unknown codes keep the individual route's validation error.
function allowedByFormat(seasonCode: string, code: string): boolean {
  const known = STAGE_CODES.includes(code) || ADVANCED_SCOPES.includes(code);
  const held: string[] = [...seasonStageCodes(seasonCode), ...seasonScopes(seasonCode)];
  return !known || held.includes(code);
}

function inSeasonFormat(seasonCode: string, code: string, res: Response): boolean {
  if (!allowedByFormat(seasonCode, code)) {
    sendError(res, 404, "PHASE_NOT_IN_SEASON", "Phase not in this season's format");
    return false;
  }
  return true;
}
const SEASON_STATS_MODES = ["accumulated", "perGame"];

function requestedStatsPhase(req: Request, res: Response, seasonCode: string): string | null {
  const value = req.query.phase;
  if (value === undefined) return "all";
  if (typeof value !== "string" || !SEASON_STATS_PHASES.includes(value)) {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return null;
  }
  return inSeasonFormat(seasonCode, value, res) ? value : null;
}

function requestedStatsMode(req: Request, res: Response): string | null {
  const value = req.query.mode;
  if (value === undefined) return "accumulated";
  if (typeof value !== "string" || !SEASON_STATS_MODES.includes(value)) {
    sendError(res, 400, "INVALID_MODE", "Invalid mode");
    return null;
  }
  return value;
}

// ?qualified=true keeps only players who meet the minimum games; ?minGames=N keeps players with at least N games.
function requestedStatsFilters(req: Request, res: Response): StatsFilters | null {
  const filters: StatsFilters = {};
  const { qualified, minGames, club } = req.query;
  if (club !== undefined) {
    if (!validIdentity(club)) {
      sendError(res, 400, "INVALID_QUERY", "Invalid club code");
      return null;
    }
    filters.clubCode = club;
  }
  if (qualified !== undefined) {
    if (qualified !== "true" && qualified !== "false") {
      sendError(res, 400, "INVALID_QUERY", "Invalid qualified filter");
      return null;
    }
    filters.qualified = qualified === "true";
  }
  if (minGames !== undefined) {
    const parsed = typeof minGames === "string" && /^\d{1,3}$/.test(minGames) ? Number(minGames) : NaN;
    if (!Number.isInteger(parsed) || parsed < 1) {
      sendError(res, 400, "INVALID_QUERY", "Invalid minimum games");
      return null;
    }
    filters.minGames = parsed;
  }
  return filters;
}

function requestedStatsSort(req: Request, res: Response): string | undefined | null {
  const value = req.query.sort;
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !SORTABLE_STATS_FIELDS.includes(value)) {
    sendError(res, 400, "INVALID_QUERY", "Invalid sort field");
    return null;
  }
  return value;
}

function requestedStatsOrder(req: Request, res: Response): "asc" | "desc" | null {
  const value = req.query.order;
  if (value === undefined) return "asc";
  if (value !== "asc" && value !== "desc") {
    sendError(res, 400, "INVALID_QUERY", "Invalid order");
    return null;
  }
  return value;
}

// A season is addressed by its code ("E2026") or by its year alone ("2026", which is what the site's addresses show).
async function requestedSeason(req: Request, res: Response): Promise<Season | null> {
  const requested = req.params.seasonCode;
  const seasonCode = typeof requested === "string" && /^\d{4}$/.test(requested) ? "E" + requested : requested;
  if (typeof seasonCode !== "string" || !SUPPORTED_SEASONS.some((code) => code === seasonCode)) {
    sendError(res, 400, "INVALID_SEASON", "Unsupported season");
    return null;
  }
  const season = await getSeason(seasonCode);
  if (!season) {
    sendError(res, 404, "SEASON_NOT_FOUND", "Season not found");
    return null;
  }
  return season;
}

seasonRouter.get("/", allowQuery(), async (_req, res) => {
  res.json({ seasons: await getSeasons() });
});

seasonRouter.get("/default", allowQuery(), async (_req, res) => {
  const [seasons, seasonCode] = await Promise.all([getSeasons(), getDefaultSeasonCode()]);
  res.json({ seasons, seasonCode });
});

seasonRouter.get("/:seasonCode", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (season) res.json({ season });
});

seasonRouter.get("/:seasonCode/phases", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  res.json({ phases: await getPhases(season.seasonCode) });
});

seasonRouter.get("/:seasonCode/phases/:phaseCode/rounds", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phaseCode = req.params.phaseCode;
  if (typeof phaseCode === "string" && !inSeasonFormat(season.seasonCode, phaseCode, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (typeof phaseCode !== "string" || !phases.some((phase) => phase.code === phaseCode)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  res.json({ rounds: await getRounds(season.seasonCode, phaseCode) });
});

seasonRouter.get("/:seasonCode/phases/:phaseCode/standings", allowQuery("round", "view"), async (req, res) => {
  const view = req.query.view;
  if (view !== undefined && view !== "summary") {
    sendError(res, 400, "INVALID_QUERY", "Invalid standings view");
    return;
  }
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phaseCode = req.params.phaseCode;
  if (typeof phaseCode === "string" && !inSeasonFormat(season.seasonCode, phaseCode, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (typeof phaseCode !== "string" || !phases.some((phase) => phase.code === phaseCode)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  const requested = requestedRound(req, res);
  if (!requested) return;

  let round = requested.round;
  if (round === undefined) {
    const latest = await getLatestStandingsRound(season.seasonCode, phaseCode);
    if (latest === null) {
      res.json({ round: null, standings: [] });
      return;
    }
    round = latest;
  } else {
    const rounds = await getRounds(season.seasonCode, phaseCode);
    if (!rounds.some((r) => r.number === round)) {
      sendError(res, 404, "ROUND_NOT_FOUND", "Round not found");
      return;
    }
  }

  const readStandings = view === "summary" ? getStandingsSummary : getStandings;
  res.json({ round, standings: await readStandings(season.seasonCode, phaseCode, round) });
});

// The standings race: where every club stood, and its record, after each round of the phase that has standings.
seasonRouter.get("/:seasonCode/phases/:phaseCode/standings/race", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phaseCode = req.params.phaseCode;
  if (typeof phaseCode === "string" && !inSeasonFormat(season.seasonCode, phaseCode, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (typeof phaseCode !== "string" || !phases.some((phase) => phase.code === phaseCode)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  res.json({ rounds: await getStandingsRace(season.seasonCode, phaseCode) });
});

seasonRouter.get("/:seasonCode/phases/:phaseCode/results", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phaseCode = req.params.phaseCode;
  if (typeof phaseCode === "string" && !inSeasonFormat(season.seasonCode, phaseCode, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (typeof phaseCode !== "string" || !phases.some((phase) => phase.code === phaseCode)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  res.json({ results: await getPhaseResults(season.seasonCode, phaseCode) });
});

seasonRouter.get("/:seasonCode/advanced/game-flow", allowQuery("scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const scope = requestedAdvancedScope(req, res, season.seasonCode);
  if (scope === null) return;
  const requestedScope = scope ?? "RS";
  res.json({ scope: requestedScope, clubs: await getGameFlow(season.seasonCode, requestedScope) });
});

seasonRouter.get("/:seasonCode/advanced/standings", allowQuery("round", "scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const scopeValue = requestedAdvancedScope(req, res, season.seasonCode);
  if (scopeValue === null) return;
  const requested = requestedRound(req, res);
  if (!requested) return;

  // Only scopes with rows are offered, so a season never shows an empty scope.
  const available = new Set(await getStatsScopes(season.seasonCode));
  const scopes = seasonScopes(season.seasonCode).filter((code) => available.has(code));
  const scope = scopeValue ?? scopes[0];
  if (scope === undefined || !available.has(scope)) {
    res.json({ scope: scope ?? null, scopes, round: null, rounds: [], standings: [] });
    return;
  }

  const rounds = await getStatsRounds(season.seasonCode, scope);
  const round = requested.round ?? rounds[rounds.length - 1];
  if (!rounds.includes(round)) {
    sendError(res, 404, "ROUND_NOT_FOUND", "Round not found");
    return;
  }

  const [rows, teams] = await Promise.all([
    getStandingsStats(season.seasonCode, scope, round),
    getTeams(season.seasonCode),
  ]);
  const crests = new Map(teams.map((team) => [team.clubCode, team.crestUrl]));
  const tvCodes = new Map(teams.map((team) => [team.clubCode, team.tvCode]));
  res.json({
    scope,
    scopes,
    round,
    rounds,
    standings: rows.map((row) => ({ ...row, crestUrl: crests.get(row.clubCode) ?? null, clubTvCode: tvCodes.get(row.clubCode) ?? row.clubCode })),
  });
});

const ROUND_STAT_METRIC_KEYS = Object.keys(ROUND_STAT_METRICS);
const WIN_SHARE_METRICS = ["winShares", "offWinShares", "defWinShares", "winSharesPer40"] as const;
const ROUND_TABLE_METRICS = [...ROUND_STAT_METRIC_KEYS, ...Object.keys(ROUND_PER_100_METRICS)];
const ADVANCED_LEADER_METRICS = ["per", ...WIN_SHARE_METRICS, "rapm", "onOff", ...ROUND_STAT_METRIC_KEYS, ...Object.keys(ROUND_PER_100_METRICS)];
// Default minimum minutes (on court for RAPM and on/off) per metric in a full season. Early in a season nobody has
// that many, so the default drops to a small floor and the response says the season is still early. A metric not listed
// here (the round-table rates) uses the PER default.
const LEADER_DEFAULT_MIN_MINUTES: Record<string, number> = { per: 100, winSharesPer40: 100, rapm: 500, onOff: 300 };
const EARLY_SEASON_MIN_MINUTES = 20;
const LEADERS_EVERYONE = 1000;
// The minimum games on the leaderboards, as shares of the games played so far (`num` / `den`, rounded up). Half is the default.
const LEADER_GAME_SHARES: Record<string, [number, number]> = { "25": [1, 4], "50": [1, 2], "67": [2, 3], "75": [3, 4], "90": [9, 10], "100": [1, 1] };
const DEFAULT_GAME_SHARE = "50";

// One row of an advanced board: who, their club (undefined for RAPM, whose table has none), the games that qualify them, and
// the rest of their entry in the order the answer lists it.
type BoardRow = { personKey: string; playerName: string | null; clubCode: string | null | undefined; qualifyingGames: number; rest: Record<string, unknown> };

// A board is up to ~100 KB (444 rows at most, ~220 bytes each) and clients can ask for thousands of distinct ones, so this
// cache keeps fewer than the default: ~20 MB at worst, several seasons' worth of browsing (one season's pages touch ~40).
const ADVANCED_BOARDS_KEPT = 200;

// Everyone on one advanced board, in its final order, with the round it was read at (null for RAPM and on/off), or null when
// the scope has no round yet. Paging and the games share only slice and filter it, so every page size and share reuses one read.
// `order` only changes the round-table rates: the other metrics always rank one way. Callers must not change the rows.
const advancedBoard = remembered(async function advancedBoard(
  seasonCode: string,
  metric: string,
  scope: string,
  order: string,
): Promise<{ round: number | null; rows: BoardRow[] } | null> {
  const minSeconds = 0;
  if (metric === "rapm") {
    // The RAPM table has no games, so each player's come from the season's latest round.
    const all = await getRapmLeaders(seasonCode, minSeconds, LEADERS_EVERYONE);
    const allRounds = await getStatsRounds(seasonCode, "all");
    const lastRound = allRounds[allRounds.length - 1];
    const playerGames = lastRound === undefined ? new Map<string, number>() : await getPlayerGames(seasonCode, "all", lastRound, all.map((row) => row.personKey));
    return {
      round: null,
      rows: all.map((row) => ({
        personKey: row.personKey, playerName: row.playerName, clubCode: undefined, qualifyingGames: playerGames.get(row.personKey) ?? 0,
        rest: { games: playerGames.get(row.personKey) ?? null, seconds: row.seconds, value: row.rapm, offense: row.offense, defense: row.defense },
      })),
    };
  }
  if (metric === "onOff") {
    const all = await getOnOffLeaders(seasonCode, scope, minSeconds, LEADERS_EVERYONE);
    return {
      round: null,
      rows: all.map((row) => ({
        personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.games) || 0,
        rest: { games: row.games, seconds: row.onSeconds, value: row.netRatingDiff, onNetRating: row.onNetRating, offNetRating: row.offNetRating },
      })),
    };
  }
  // PER, Win Shares and the round-table rates all read one round: the scope's latest.
  const rounds = await getStatsRounds(seasonCode, scope);
  const round = rounds[rounds.length - 1] ?? null;
  if (round === null) return null;
  if (metric === "per") {
    const all = await getPerLeaders(seasonCode, scope, round, minSeconds, LEADERS_EVERYONE);
    return {
      round,
      rows: all.map((row) => ({
        personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.gamesPlayed) || 0,
        rest: { games: row.gamesPlayed, seconds: row.secondsPlayed, value: row.per },
      })),
    };
  }
  if ((WIN_SHARE_METRICS as readonly string[]).includes(metric)) {
    const all = await getWinShareLeaders(seasonCode, scope, round, minSeconds, LEADERS_EVERYONE);
    const shareKey = metric as (typeof WIN_SHARE_METRICS)[number];
    // The table ranks by Win Shares per 40; the other shares re-sort (stable, so ties keep that order and filtering later keeps it).
    if (shareKey !== "winSharesPer40") all.sort((x, y) => Number(y[shareKey] ?? -Infinity) - Number(x[shareKey] ?? -Infinity));
    return {
      round,
      rows: all.map((row) => ({
        personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.gamesPlayed) || 0,
        rest: { games: row.gamesPlayed, seconds: row.secondsPlayed, value: row[shareKey], winShares: row.winShares, winSharesPer40: row.winSharesPer40 },
      })),
    };
  }
  const all = await getRoundStatLeaders(seasonCode, scope, round, metric as RoundStatMetric | RoundPer100Metric, minSeconds, order === "asc", LEADERS_EVERYONE);
  return {
    round,
    rows: all.map((row) => ({
      personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.gamesPlayed) || 0,
      rest: { games: row.gamesPlayed, seconds: row.secondsPlayed, value: row.value },
    })),
  };
}, ADVANCED_BOARDS_KEPT);

const CARD_LIMIT = 5;
const LOWER_IS_BETTER_CARDS = new Set(["turnoversPer100", "foulsPer100", "tovPct"]);

function topCardRows(everyone: BoardRow[], limit = CARD_LIMIT): BoardRow[] {
  const gamesPlayed = everyone.reduce((most, row) => Math.max(most, row.qualifyingGames), 0);
  const share = LEADER_GAME_SHARES[DEFAULT_GAME_SHARE];
  const minGames = Math.ceil((gamesPlayed * share[0]) / share[1]);
  return everyone.filter((row) => row.qualifyingGames >= minGames).slice(0, limit);
}

// All 34 advanced leader cards for one scope in a single response: reads each of the five underlying tables once in parallel,
// ranks every metric in memory with the same 50% games-played minimum and direction as `/advanced/leaders`, and fetches
// headshots once for the union of shown players.
seasonRouter.get("/:seasonCode/advanced/leaders/cards", allowQuery("scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const scopeValue = requestedAdvancedScope(req, res, season.seasonCode);
  if (scopeValue === null) return;

  const [available, allRounds, teams] = await Promise.all([
    getStatsScopes(season.seasonCode),
    getStatsRounds(season.seasonCode, "all"),
    getTeams(season.seasonCode),
  ]);
  const scopes = seasonScopes(season.seasonCode).filter((code) => available.includes(code));
  const earlySeason = allRounds.length < EARLY_SEASON_ROUNDS;
  const scope = scopeValue ?? scopes[0] ?? null;
  const base = { scope, scopes, earlySeason, roundsPlayed: allRounds.length };
  if (scope === null || !available.includes(scope)) {
    res.json({ ...base, cards: {} });
    return;
  }

  const scopeRounds = scope === "all" ? allRounds : await getStatsRounds(season.seasonCode, scope);
  const round = scopeRounds[scopeRounds.length - 1] ?? null;
  const lastAllRound = allRounds[allRounds.length - 1];
  const hasRapm = available.includes("all");

  const [perRows, wsRows, roundStatRows, onOffRows, rapmRows, allScopeMeta] = await Promise.all([
    round === null ? Promise.resolve([]) : getPerLeaders(season.seasonCode, scope, round, 0, LEADERS_EVERYONE),
    round === null ? Promise.resolve([]) : getWinShareLeaders(season.seasonCode, scope, round, 0, LEADERS_EVERYONE),
    round === null ? Promise.resolve([]) : getRoundStatBoardRows(season.seasonCode, scope, round, 0),
    getOnOffLeaders(season.seasonCode, scope, 0, LEADERS_EVERYONE),
    hasRapm ? getRapmLeaders(season.seasonCode, 0, LEADERS_EVERYONE) : Promise.resolve([]),
    hasRapm && scope !== "all" && lastAllRound !== undefined
      ? getPlayerGamesAndClubs(season.seasonCode, "all", lastAllRound)
      : Promise.resolve(new Map<string, { gamesPlayed: number; clubCode: string | null }>()),
  ]);

  // RAPM rows carry no games or club: reuse `roundStatRows` when `scope === "all"`, otherwise use `allScopeMeta`.
  const rapmMeta = scope === "all"
    ? new Map(roundStatRows.map((row) => [row.personKey, { gamesPlayed: Number(row.gamesPlayed) || 0, clubCode: row.clubCode }]))
    : allScopeMeta;

  const topByMetric = new Map<string, BoardRow[]>();
  topByMetric.set("per", round === null ? [] : topCardRows(perRows.map((row) => ({
    personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.gamesPlayed) || 0,
    rest: { games: row.gamesPlayed, seconds: row.secondsPlayed, value: row.per },
  }))));
  for (const shareKey of WIN_SHARE_METRICS) {
    const ordered = shareKey === "winSharesPer40"
      ? wsRows
      : [...wsRows].sort((x, y) => Number(y[shareKey] ?? -Infinity) - Number(x[shareKey] ?? -Infinity));
    topByMetric.set(shareKey, round === null ? [] : topCardRows(ordered.map((row) => ({
      personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.gamesPlayed) || 0,
      rest: { games: row.gamesPlayed, seconds: row.secondsPlayed, value: row[shareKey], winShares: row.winShares, winSharesPer40: row.winSharesPer40 },
    }))));
  }
  topByMetric.set("onOff", topCardRows(onOffRows.map((row) => ({
    personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.games) || 0,
    rest: { games: row.games, seconds: row.onSeconds, value: row.netRatingDiff, onNetRating: row.onNetRating, offNetRating: row.offNetRating },
  }))));
  topByMetric.set("rapm", !hasRapm ? [] : topCardRows(rapmRows.map((row) => {
    const meta = rapmMeta.get(row.personKey);
    return {
      personKey: row.personKey, playerName: row.playerName, clubCode: meta?.clubCode ?? null, qualifyingGames: meta?.gamesPlayed ?? 0,
      rest: { games: meta?.gamesPlayed ?? null, seconds: row.seconds, value: row.rapm, offense: row.offense, defense: row.defense },
    };
  })));

  if (round === null) {
    for (const metric of ROUND_TABLE_METRICS) topByMetric.set(metric, []);
  } else {
    const gamesPlayed = roundStatRows.reduce((most, row) => Math.max(most, Number(row.gamesPlayed) || 0), 0);
    const share = LEADER_GAME_SHARES[DEFAULT_GAME_SHARE];
    const minGames = Math.ceil((gamesPlayed * share[0]) / share[1]);
    const qualified = roundStatRows.filter((row) => (Number(row.gamesPlayed) || 0) >= minGames);
    for (const metric of ROUND_TABLE_METRICS) {
      const ascOrder = LOWER_IS_BETTER_CARDS.has(metric);
      const key = metric as RoundStatMetric | RoundPer100Metric;
      const sorted = [...qualified].sort((a, b) => {
        const av = a[key];
        const bv = b[key];
        if (av === null || av === undefined) return bv === null || bv === undefined ? 0 : 1;
        if (bv === null || bv === undefined) return -1;
        const diff = ascOrder ? Number(av) - Number(bv) : Number(bv) - Number(av);
        return diff !== 0 ? diff : (a.personKey < b.personKey ? -1 : a.personKey > b.personKey ? 1 : 0);
      });
      topByMetric.set(metric, sorted.slice(0, CARD_LIMIT).map((row) => ({
        personKey: row.personKey, playerName: row.playerName, clubCode: row.clubCode, qualifyingGames: Number(row.gamesPlayed) || 0,
        rest: { games: row.gamesPlayed, seconds: row.secondsPlayed, value: row[key] },
      })));
    }
  }

  const allShownKeys = [...new Set([...topByMetric.values()].flatMap((rows) => rows.map((row) => row.personKey)))];
  const images = await getPlayerImages(season.seasonCode, allShownKeys);
  const clubs = new Map(teams.map((team) => [team.clubCode, team]));
  const club = (clubCode: string | null) => ({
    clubCode,
    clubName: clubCode === null ? null : (clubs.get(clubCode)?.name ?? null),
    crestUrl: clubCode === null ? null : (clubs.get(clubCode)?.crestUrl ?? null),
    clubTvCode: clubCode === null ? null : (clubs.get(clubCode)?.tvCode ?? clubCode),
  });

  const cards = Object.fromEntries(
    ADVANCED_LEADER_METRICS.map((metric) => [
      metric,
      (topByMetric.get(metric) ?? []).map((row) => ({
        personKey: row.personKey,
        playerName: row.playerName,
        ...club(row.clubCode ?? null),
        ...row.rest,
        imageUrl: images.get(row.personKey) ?? null,
      })),
    ]),
  );
  res.json({ ...base, cards });
});

// One leaderboard of the advanced player metrics. PER, Win Shares and the round-table rates (per-100 figures, usage,
// shooting and rebounding percentages, PIE, game score) read each player's cumulative row at the scope's latest round;
// on/off reads the scope; RAPM is a whole-season table, so its scope is always "all". A player is ranked from a share of the games
// played so far (`games`: 25, 50 (default), 67, 75, 90 or 100 percent, or "all"), where the games played so far are the most any
// player has in the board's rows. `total` is how many players qualify, and `offset` and `limit` page through them; `order=asc`
// ranks the lowest first (fewest turnovers).
seasonRouter.get("/:seasonCode/advanced/leaders", allowQuery("games", "limit", "metric", "offset", "order", "scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const metric = req.query.metric === undefined ? "per" : req.query.metric;
  if (typeof metric !== "string" || !ADVANCED_LEADER_METRICS.includes(metric)) {
    sendError(res, 400, "INVALID_QUERY", "Invalid metric");
    return;
  }
  const scopeValue = requestedAdvancedScope(req, res, season.seasonCode);
  if (scopeValue === null) return;
  const order = req.query.order === undefined ? "desc" : req.query.order;
  if (order !== "asc" && order !== "desc") {
    sendError(res, 400, "INVALID_QUERY", "Invalid order");
    return;
  }

  const [available, allRounds, teams] = await Promise.all([
    getStatsScopes(season.seasonCode),
    getStatsRounds(season.seasonCode, "all"),
    getTeams(season.seasonCode),
  ]);
  const scopes = seasonScopes(season.seasonCode).filter((code) => available.includes(code));
  const earlySeason = allRounds.length < EARLY_SEASON_ROUNDS;
  const games = req.query.games === undefined ? DEFAULT_GAME_SHARE : req.query.games;
  const limit = pageParameter(req.query.limit, 50, 1, 100);
  const offset = pageParameter(req.query.offset, 0, 0, 900);
  if (typeof games !== "string" || (games !== "all" && !Object.hasOwn(LEADER_GAME_SHARES, games)) || limit === null || offset === null) {
    sendError(res, 400, "INVALID_QUERY", "Invalid leaderboard filter");
    return;
  }

  const scope = metric === "rapm" ? "all" : (scopeValue ?? scopes[0]);
  const base = { metric, scopes, earlySeason, roundsPlayed: allRounds.length, games };
  if (scope === undefined || !available.includes(scope)) {
    res.json({ ...base, scope: scope ?? null, round: null, gamesPlayed: 0, minGames: 0, total: 0, entries: [] });
    return;
  }

  const board = await advancedBoard(season.seasonCode, metric, scope, ROUND_TABLE_METRICS.includes(metric) ? order : "desc");
  if (board === null) {
    res.json({ ...base, scope, round: null, gamesPlayed: 0, minGames: 0, total: 0, entries: [] });
    return;
  }
  const { round, rows: everyone } = board;

  // Kept from the share of the games played so far: the most any player of the board has.
  const gamesPlayed = everyone.reduce((most, row) => Math.max(most, row.qualifyingGames), 0);
  const share = LEADER_GAME_SHARES[games];
  const minGames = share ? Math.ceil((gamesPlayed * share[0]) / share[1]) : 0;
  const rows = everyone.filter((row) => row.qualifyingGames >= minGames);
  const shown = rows.slice(offset, offset + limit);

  const clubs = new Map(teams.map((team) => [team.clubCode, team]));
  const club = (clubCode: string | null) => ({
    clubCode,
    clubName: clubCode === null ? null : (clubs.get(clubCode)?.name ?? null),
    crestUrl: clubCode === null ? null : (clubs.get(clubCode)?.crestUrl ?? null),
    clubTvCode: clubCode === null ? null : (clubs.get(clubCode)?.tvCode ?? clubCode),
  });
  // RAPM rows carry no club, so the shown players' come from the season's latest round.
  const lastRound = allRounds[allRounds.length - 1];
  const playerClubs = metric === "rapm" && lastRound !== undefined
    ? await getPlayerClubs(season.seasonCode, "all", lastRound, shown.map((row) => row.personKey))
    : new Map<string, string | null>();
  const entries = shown.map((row) => ({
    personKey: row.personKey,
    playerName: row.playerName,
    ...club(row.clubCode === undefined ? (playerClubs.get(row.personKey) ?? null) : row.clubCode),
    ...row.rest,
  }));
  // The advanced tables carry no photo, so each entry gets the one from the season statistics.
  const images = await getPlayerImages(season.seasonCode, entries.map((entry) => entry.personKey));
  res.json({ ...base, scope, round, gamesPlayed, minGames, total: rows.length, offset, entries: entries.map((entry) => ({ ...entry, imageUrl: images.get(entry.personKey) ?? null })) });
});

function requestedPersonKeyFilter(req: Request, res: Response): string | undefined | null {
  const value = req.query.personKey;
  if (value === undefined) return undefined;
  if (!validIdentity(value)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return null;
  }
  return value;
}

const FORM_PHASES = STAGE_CODES;

// Home's highlights and the Leaders page's full list are cached as separate answers, so the calculation they share is kept
// once per season, phase and game window. Callers must not change the players.
const playerForm = remembered(
  (seasonCode: string, phase: string, games: string) => getPlayerForm(seasonCode, phase, Number(games)),
  100,
);

// Who is hot and who has moved: every qualified player's per-game numbers over their last N games and over the phase, and
// their rank on each stat now and before the latest round. `games` is the length of "hot right now" (default 5).
seasonRouter.get("/:seasonCode/leaders/form", allowQuery("games", "phase", "view"), async (req, res) => {
  const view = req.query.view;
  if (view !== undefined && view !== "highlights") {
    sendError(res, 400, "INVALID_QUERY", "Invalid form view");
    return;
  }
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phase = req.query.phase === undefined ? "RS" : req.query.phase;
  if (typeof phase !== "string" || !FORM_PHASES.includes(phase)) {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return;
  }
  if (!inSeasonFormat(season.seasonCode, phase, res)) return;
  const games = pageParameter(req.query.games, 5, 1, 20);
  if (games === null) {
    sendError(res, 400, "INVALID_QUERY", "Invalid number of games");
    return;
  }
  const { lastRound, players } = await playerForm(season.seasonCode, phase, String(games));
  res.json(view === "highlights" ? getFormHighlights(players, games) : { phase, games, lastRound, players });
});

seasonRouter.get("/:seasonCode/season-stats", allowQuery("club", "limit", "minGames", "mode", "offset", "order", "personKey", "phase", "qualified", "sort"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phase = requestedStatsPhase(req, res, season.seasonCode);
  if (phase === null) return;
  const mode = requestedStatsMode(req, res);
  if (mode === null) return;
  // Up to 500 rows: a player's ranks are measured against the whole league list, read in one request.
  const page = requestedPage(req, res, LEAGUE_LIST_LIMIT);
  if (!page) return;
  const personKey = requestedPersonKeyFilter(req, res);
  if (personKey === null) return;
  const sort = requestedStatsSort(req, res);
  if (sort === null) return;
  const order = requestedStatsOrder(req, res);
  if (order === null) return;
  const filters = requestedStatsFilters(req, res);
  if (filters === null) return;
  const result = await getSeasonStats(
    season.seasonCode,
    phase,
    mode,
    page.limit,
    page.offset,
    personKey,
    sort as SortableStatsField | undefined,
    order,
    filters,
  );
  res.json({ phase, mode, players: result.items, pagination: { ...page, hasMore: result.hasMore, total: result.total } });
});

const MAX_LEADER_STATS = 10;

// The qualified leader of each listed stat (`stats`, comma-separated sortable fields), in one answer: what
// /season-stats?sort=<stat>&order=desc&limit=1&qualified=true gives for each, so a page of leader cards is one request.
seasonRouter.get("/:seasonCode/season-stats/leaders", allowQuery("mode", "phase", "stats"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phase = requestedStatsPhase(req, res, season.seasonCode);
  if (phase === null) return;
  const mode = requestedStatsMode(req, res);
  if (mode === null) return;
  // The list must be in sorted order (unique, as sorted implies with the strict check), so one set of stats has one address
  // and one cache entry; the answer is keyed by stat, so the order never mattered to it.
  const stats = typeof req.query.stats === "string" ? req.query.stats.split(",") : [];
  if (stats.length === 0 || stats.length > MAX_LEADER_STATS || stats.some((stat, index) => index > 0 && stats[index - 1] >= stat)
    || !stats.every((stat) => SORTABLE_STATS_FIELDS.includes(stat))) {
    sendError(res, 400, "INVALID_QUERY", "Invalid stats");
    return;
  }
  const leaders = await getSeasonStatsLeaders(season.seasonCode, phase, mode, stats as SortableStatsField[]);
  res.json({ phase, mode, leaders: Object.fromEntries(leaders) });
});

// The records: one route per kind, each ranking one metric of the catalogue over the loaded seasons (see db/season-records.ts).
for (const kind of RECORD_KINDS) {
  seasonRouter.get(`/:seasonCode/records/${kind}`, allowQuery("metric", "per"), async (req, res) => {
    const season = await requestedSeason(req, res);
    if (!season) return;
    const requested = req.query.metric === undefined ? DEFAULT_METRIC[kind] : req.query.metric;
    const metric = typeof requested === "string" ? findRecordMetric(kind, requested) : null;
    if (!metric) {
      sendError(res, 400, "INVALID_RECORD_METRIC", "Invalid record metric");
      return;
    }
    const per = RECORD_PERS.find((value) => value === (req.query.per ?? "total"));
    if (!per) {
      sendError(res, 400, "INVALID_RECORD_PER", "Invalid record per");
      return;
    }
    if (per === "game" && !perGameAvailable(kind, metric)) {
      sendError(res, 400, "RECORD_PER_NOT_AVAILABLE", "Per game is not available for this record");
      return;
    }
    // Per game, players and clubs need two thirds of a season's regular-season games, 23 of a 34-game season (each season's minimum is on its rows), as for the
    // ratings.
    const minGames = per === "game" ? RECORD_MIN_GAMES : (metric.minGames ?? null);
    const label = per === "game" ? `${metric.label} per game` : metric.label;
    const lowerIsBetter = metric.lowerIsBetter ?? false;
    const volume = metric.volume ?? null;
    res.json({ metric: requested, label, group: metric.group, minGames, per, lowerIsBetter, format: recordFormat(metric, per), volume, ...(await getRecordRows(kind, metric, per)) });
  });
}

// The record book: the headline records of every kind, over the loaded seasons (see db/season-records.ts).
seasonRouter.get("/:seasonCode/records/book", allowQuery(), async (req, res) => {
  if (await requestedSeason(req, res)) res.json(await getRecordBook());
});

// Overview's season highs: the season's best single game for points, rebounds, assists, steals, blocks and PIR. With `phase` and
// `round` (checked as the games route checks them), the best games of that one round, for Home's Round in review.
seasonRouter.get("/:seasonCode/season-highs", allowQuery("phase", "round"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phaseValue = req.query.phase;
  const roundResult = requestedRound(req, res);
  if (!roundResult) return;
  if (phaseValue === undefined && roundResult.round === undefined) {
    res.json(await getSeasonHighs(season.seasonCode));
    return;
  }
  if (phaseValue === undefined) {
    sendError(res, 400, "INVALID_ROUND", "Round requires a phase");
    return;
  }
  if (typeof phaseValue !== "string") {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return;
  }
  if (roundResult.round === undefined) {
    sendError(res, 400, "INVALID_ROUND", "Phase requires a round");
    return;
  }
  if (!inSeasonFormat(season.seasonCode, phaseValue, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (!phases.some((phase) => phase.code === phaseValue)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  const rounds = await getRounds(season.seasonCode, phaseValue);
  if (!rounds.some((entry) => entry.number === roundResult.round)) {
    sendError(res, 404, "ROUND_NOT_FOUND", "Round not found");
    return;
  }
  res.json(await getSeasonHighs(season.seasonCode, { phaseCode: phaseValue, roundNumber: roundResult.round }));
});

seasonRouter.get("/:seasonCode/teams", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (season) res.json({ teams: await getTeams(season.seasonCode) });
});

// The head-to-head page's clubs and meetings span every loaded season, whichever season is in the address.
seasonRouter.get("/:seasonCode/head-to-head/teams", allowQuery(), async (req, res) => {
  if (!await requestedSeason(req, res)) return;
  const seasonCodes = (await getSeasons()).map((season) => season.seasonCode);
  const teams = await getTeamsAcrossSeasons(seasonCodes);
  res.json({ teams: teams.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")) });
});

seasonRouter.get("/:seasonCode/head-to-head/games", allowQuery("teamA", "teamB"), async (req, res) => {
  if (!await requestedSeason(req, res)) return;
  const { teamA, teamB } = req.query;
  if (!validIdentity(teamA) || !validIdentity(teamB)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  const seasonCodes = (await getSeasons()).map((season) => season.seasonCode);
  res.json({ games: await getHeadToHeadGames(seasonCodes, teamA, teamB) });
});

seasonRouter.get("/:seasonCode/teams/:clubCode", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  const [team, club] = await Promise.all([getTeamRef(season.seasonCode, clubCode), getClubDetails(season.seasonCode, clubCode)]);
  if (!team) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  res.json({ team, club });
});

seasonRouter.get("/:seasonCode/teams/:clubCode/roster", allowQuery("limit", "offset"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  const page = requestedPage(req, res);
  if (!page) return;
  const result = await getTeamRoster(season.seasonCode, clubCode, page.limit, page.offset);
  res.json({ registrations: result.items, pagination: { ...page, hasMore: result.hasMore } });
});

// The head coach and assistants, for the roster page. Staff come from the same registrations as players.
seasonRouter.get("/:seasonCode/teams/:clubCode/coaches", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  res.json({ coaches: await getTeamCoaches(season.seasonCode, clubCode) });
});

seasonRouter.get("/:seasonCode/teams/:clubCode/games", allowQuery("limit", "offset", "order", "status"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  const page = requestedPage(req, res);
  if (!page) return;
  const status = requestedGameStatus(req, res);
  if (status === null) return;
  const order = requestedGameOrder(req, res);
  if (order === null) return;
  const result = await getTeamGames(season.seasonCode, clubCode, page.limit, page.offset, status, order);
  res.json({ games: result.items, pagination: { ...page, hasMore: result.hasMore } });
});

seasonRouter.get("/:seasonCode/teams/:clubCode/team-stats", allowQuery("phase"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  const phaseCode = req.query.phase;
  if (typeof phaseCode === "string" && !inSeasonFormat(season.seasonCode, phaseCode, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (typeof phaseCode !== "string" || !phases.some((phase) => phase.code === phaseCode)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  res.json(await getTeamStatsSummary(season.seasonCode, phaseCode, clubCode));
});

// Every club's season totals for one phase, for ranking a club against the league.
seasonRouter.get("/:seasonCode/team-stats", allowQuery("phase"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const phaseCode = req.query.phase;
  if (typeof phaseCode === "string" && !inSeasonFormat(season.seasonCode, phaseCode, res)) return;
  const phases = await getPhases(season.seasonCode);
  if (typeof phaseCode !== "string" || !phases.some((phase) => phase.code === phaseCode)) {
    sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
    return;
  }
  res.json(await getLeagueTeamStats(season.seasonCode, phaseCode));
});

function requestedAdvancedScope(req: Request, res: Response, seasonCode: string): string | undefined | null {
  const value = req.query.scope;
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !ADVANCED_SCOPES.includes(value)) {
    sendError(res, 400, "INVALID_SCOPE", "Invalid scope");
    return null;
  }
  return inSeasonFormat(seasonCode, value, res) ? value : null;
}

// The advanced figures of a club's players (PER, Win Shares, Win Shares per 40, usage, true shooting, PIE, game score) as they
// stand after the scope's last round. The page decides which players are worth showing.
seasonRouter.get("/:seasonCode/teams/:clubCode/players-advanced", allowQuery("scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  const scopeValue = requestedAdvancedScope(req, res, season.seasonCode);
  if (scopeValue === null) return;
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  const scope = scopeValue ?? "RS";
  const rounds = await getStatsRounds(season.seasonCode, scope);
  const round = rounds[rounds.length - 1];
  const players = round === undefined ? [] : await getClubPlayersAdvanced(season.seasonCode, scope, round, clubCode);
  res.json({ scope, round: round ?? null, earlySeason: rounds.length < EARLY_SEASON_ROUNDS, players });
});

// Trend, splits and play-by-play for one club in one scope. The trend is one point per round of
// cumulative values (never summed), each with the round's own ratings beside it (`round...` fields: what the club did in that round
// alone, from the difference of the cumulative points and possessions); the splits are the state after the club's latest round in the scope.
seasonRouter.get("/:seasonCode/teams/:clubCode/advanced", allowQuery("scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  const scopeValue = requestedAdvancedScope(req, res, season.seasonCode);
  if (scopeValue === null) return;
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }

  const available = new Set(await getTeamStatsScopes(season.seasonCode, clubCode));
  const scopes = seasonScopes(season.seasonCode).filter((code) => available.has(code));
  const scope = scopeValue ?? scopes[0];
  if (scope === undefined || !available.has(scope)) {
    res.json({ scope: scope ?? null, scopes, trend: [], splits: null, pbp: null });
    return;
  }

  const [rounds, pbp] = await Promise.all([getTeamRounds(season.seasonCode, scope, clubCode), getTeamPbpStats(season.seasonCode, scope, clubCode)]);
  const roundOwn = teamRoundOwnRatings(rounds);
  const latest = rounds[rounds.length - 1];
  res.json({
    scope,
    scopes,
    trend: rounds.map((row, index) => ({
      round: row.roundNumber,
      gamesPlayed: row.gamesPlayed,
      ...roundOwn[index],
      offensiveRating: row.offensiveRating,
      defensiveRating: row.defensiveRating,
      netRating: row.netRating,
      pace: row.pace,
      srs: row.srs ?? null,
      adjNetRating: row.adjNetRating ?? null,
    })),
    splits: latest ? teamSplits(latest) : null,
    pbp,
  });
});

const LINEUP_SIZES = [2, 3, 5];

seasonRouter.get("/:seasonCode/teams/:clubCode/lineups", allowQuery("limit", "minPossessions", "scope", "size"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  const scope = requestedAdvancedScope(req, res, season.seasonCode);
  if (scope === null) return;
  const size = pageParameter(req.query.size, 5, 2, 5);
  if (size === null || !LINEUP_SIZES.includes(size)) {
    sendError(res, 400, "INVALID_QUERY", "Invalid lineup size");
    return;
  }
  const minPossessions = pageParameter(req.query.minPossessions, 100, 0, 5000);
  const limit = pageParameter(req.query.limit, 15, 1, 50);
  if (minPossessions === null || limit === null) {
    sendError(res, 400, "INVALID_QUERY", "Invalid lineup filter");
    return;
  }
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }

  const lineupScope = scope ?? "RS";
  const lineups = await getLineupRatings(season.seasonCode, lineupScope, {
    clubCode,
    lineupSize: size as 2 | 3 | 5,
    minPossessions,
    limit,
  });
  res.json({ scope: lineupScope, size, minPossessions, lineups });
});

seasonRouter.get("/:seasonCode/players", allowQuery("club", "limit", "offset", "position", "search"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const page = requestedPage(req, res);
  if (!page) return;
  const search = requestedSearch(req, res);
  if (search === null) return;
  const { club, position } = req.query;
  if (club !== undefined && !validIdentity(club)) {
    sendError(res, 400, "INVALID_CLUB_FILTER", "Invalid club filter");
    return;
  }
  if (position !== undefined && !PLAYER_POSITIONS.includes(position as (typeof PLAYER_POSITIONS)[number])) {
    sendError(res, 400, "INVALID_POSITION_FILTER", "Invalid position filter");
    return;
  }
  const result = await getPlayers(season.seasonCode, page.limit, page.offset, {
    search,
    clubCode: club,
    position: position as string | undefined,
  });
  res.json({ players: result.items, pagination: { ...page, hasMore: result.hasMore, total: result.total } });
});

seasonRouter.get("/:seasonCode/players/:personKey", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const personKey = req.params.personKey;
  if (!validIdentity(personKey)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return;
  }
  const player = await getPlayer(season.seasonCode, personKey);
  if (!player) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  res.json({ player });
});

// A season with fewer rounds than this is still early: RAPM and on/off from it are too noisy to trust.
const EARLY_SEASON_ROUNDS = 10;

// Where one player stands on a metric among the players with enough minutes (the same minimum the leaderboards use):
// the rank (1 is the highest value), the percentile (100 is the top) and the spread of the whole group, so a page can
// say whether a value is good without guessing a scale. `rank` is null when the player has no value or too few minutes.
type AdvancedRank = {
  rank: number | null;
  of: number;
  value: number | null;
  percentile: number | null;
  spread: { p10: number; p25: number; p50: number; p75: number; p90: number } | null;
  minMinutes: number;
};

function quantile(sorted: number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

// One metric across the league: the group's values, lowest first, with their spread.
type LeagueMetric = { sorted: number[]; spread: AdvancedRank["spread"]; minMinutes: number };

function leagueMetric(values: number[], minMinutes: number): LeagueMetric {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((x, y) => x - y);
  const spread = sorted.length > 0
    ? { p10: quantile(sorted, 0.1), p25: quantile(sorted, 0.25), p50: quantile(sorted, 0.5), p75: quantile(sorted, 0.75), p90: quantile(sorted, 0.9) }
    : null;
  return { sorted, spread, minMinutes };
}

// `own` is the player's value in the group (null when the player is not in it).
function rankAmong({ sorted, spread, minMinutes }: LeagueMetric, own: number | null, lowerIsBetter = false): AdvancedRank {
  if (own === null || !Number.isFinite(own)) return { rank: null, of: sorted.length, value: null, percentile: null, spread, minMinutes };
  const rank = sorted.filter((value) => (lowerIsBetter ? value < own : value > own)).length + 1;
  const percentile = sorted.length > 1 ? Math.round(((sorted.length - rank) / (sorted.length - 1)) * 100) : 100;
  return { rank, of: sorted.length, value: own, percentile, spread, minMinutes };
}

// A metric together with each player's own value in it.
type RankedMetric = LeagueMetric & { byPlayer: Map<string, number> };

function rankedMetric(rows: { personKey: string; value: number | null }[], minMinutes: number): RankedMetric {
  const byPlayer = new Map<string, number>();
  for (const row of rows) if (row.value !== null) byPlayer.set(row.personKey, Number(row.value));
  return { ...leagueMetric([...byPlayer.values()], minMinutes), byPlayer };
}

const NO_ROUND = "none";

// The league side of every player's ranks in one scope, read once for all of them. PER, Win Shares, usage and the round-table
// rates are the scope's running totals after its last round; RAPM is a whole-season table, so it does not depend on the scope.
// The two game counts are cache keys only. A result within the round changes the scope's ranks, and even a game in
// another phase can change season-wide RAPM.
const leagueAtRound = remembered(async function leagueAtRound(
  seasonCode: string, scope: string, sample: string, lastRound: string, _scopeGames: string, _seasonGames: string,
) {
  const minutesFor = (metric: string) => (sample === "early" ? EARLY_SEASON_MIN_MINUTES : LEADER_DEFAULT_MIN_MINUTES[metric]);
  const round = lastRound === NO_ROUND ? undefined : Number(lastRound);
  const [perRows, wsRows, roundRows, rapmRows, onOffRows] = await Promise.all([
    round === undefined ? [] : getPerLeaders(seasonCode, scope, round, minutesFor("per") * 60, LEADERS_EVERYONE),
    round === undefined ? [] : getWinShareLeaders(seasonCode, scope, round, minutesFor("winSharesPer40") * 60, LEADERS_EVERYONE),
    round === undefined ? [] : getRoundStatRows(seasonCode, scope, round, minutesFor("per") * 60),
    getRapmLeaders(seasonCode, minutesFor("rapm") * 60, LEADERS_EVERYONE),
    getOnOffLeaders(seasonCode, scope, minutesFor("onOff") * 60, LEADERS_EVERYONE),
  ]);
  // The on/off group has a row per club, so a traded player is in it more than once; their own value is from the club they spent
  // most minutes with.
  const ownOnOff = new Map<string, number>();
  for (const row of [...onOffRows].sort((x, y) => Number(y.onSeconds) - Number(x.onSeconds))) {
    if (row.netRatingDiff !== null && !ownOnOff.has(row.personKey)) ownOnOff.set(row.personKey, Number(row.netRatingDiff));
  }
  return {
    ranked: {
      per: rankedMetric(perRows.map((row) => ({ personKey: row.personKey, value: row.per })), minutesFor("per")),
      winShares: rankedMetric(wsRows.map((row) => ({ personKey: row.personKey, value: row.winShares })), minutesFor("winSharesPer40")),
      winSharesPer40: rankedMetric(wsRows.map((row) => ({ personKey: row.personKey, value: row.winSharesPer40 })), minutesFor("winSharesPer40")),
      usgPct: rankedMetric(roundRows.map((row) => ({ personKey: row.personKey, value: row.usgPct })), minutesFor("per")),
      rapm: rankedMetric(rapmRows.map((row) => ({ personKey: row.personKey, value: row.rapm })), minutesFor("rapm")),
      onOffNet: { ...leagueMetric(onOffRows.map((row) => Number(row.netRatingDiff)), minutesFor("onOff")), byPlayer: ownOnOff },
    } satisfies Record<string, RankedMetric>,
    roundPlayers: new Set(roundRows.map((row) => row.personKey)),
    roundMetrics: new Map(ROUND_STAT_METRIC_KEYS.map((key) => [
      key,
      leagueMetric(
        roundRows.map((row) => (row as Record<string, unknown>)[key]).filter((value) => value !== null && value !== undefined).map(Number),
        minutesFor("per"),
      ),
    ])),
  };
});

type LeagueAdvanced = Awaited<ReturnType<typeof leagueAtRound>>;

// The player's rank on PER, Win Shares, Win Shares per 40, usage, RAPM and on/off net rating.
function playerAdvancedRanks(league: LeagueAdvanced, personKey: string): Record<string, AdvancedRank> {
  return Object.fromEntries(
    Object.entries(league.ranked).map(([key, metric]) => [key, rankAmong(metric, metric.byPlayer.get(personKey) ?? null)]),
  );
}

// Per-100 and rate figures that count against a player when high (turnovers) rank lowest first.
const LOWER_IS_BETTER_ROUND_STATS = new Set(["turnoversPer100", "tovPct"]);

// The player's per-100 and rate figures after the scope's last round and where each ranks among the players with enough
// minutes. A value is returned for a player under the minimum too, only without a rank.
function extendedAdvanced(league: LeagueAdvanced, personKey: string, own: Record<string, unknown> | undefined) {
  const inGroup = league.roundPlayers.has(personKey);
  const values: Record<string, number | null> = {};
  const ranks: Record<string, AdvancedRank> = {};
  for (const [key, metric] of league.roundMetrics) {
    const raw = own?.[key];
    values[key] = raw === null || raw === undefined || !Number.isFinite(Number(raw)) ? null : Number(raw);
    ranks[key] = rankAmong(metric, inGroup ? values[key] : null, LOWER_IS_BETTER_ROUND_STATS.has(key));
  }
  return { values, ranks };
}

// Round-by-round PER, Win Shares and USG% for one player in one scope, plus on/off (one row per club, so a
// traded player has several) and the whole-season RAPM. Sample sizes come back with the values; the page
// decides what to hide.
seasonRouter.get("/:seasonCode/players/:personKey/advanced", allowQuery("extended", "scope"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const personKey = req.params.personKey;
  if (!validIdentity(personKey)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return;
  }
  const scopeValue = requestedAdvancedScope(req, res, season.seasonCode);
  if (scopeValue === null) return;
  const [isPlayer, { available, latest }] = await Promise.all([
    hasPlayer(season.seasonCode, personKey),
    getPlayerStatsScopes(season.seasonCode, personKey),
  ]);
  if (!isPlayer) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }

  const scopes = seasonScopes(season.seasonCode).filter((code) => available.has(code));
  const scope = scopeValue ?? scopes[0];
  const seasonStats = latest.get("all");
  const roundsPlayed = seasonStats?.rounds ?? 0;
  const rapmRows = await getPlayerRapm(season.seasonCode, { personKey, limit: 1 });
  const base = { scopes, roundsPlayed, earlySeason: roundsPlayed < EARLY_SEASON_ROUNDS, rapm: rapmRows[0] ?? null };
  if (scope === undefined || !available.has(scope)) {
    res.json({ ...base, scope: scope ?? null, rounds: [], onOff: [] });
    return;
  }

  const scopeStats = latest.get(scope);
  const [stats, ratings, winShares, onOff, teams, league] = await Promise.all([
    getPlayerRoundStats(season.seasonCode, scope, personKey),
    getPlayerRoundRatings(season.seasonCode, scope, personKey),
    getPlayerRoundWinShares(season.seasonCode, scope, personKey),
    getPlayerOnOff(season.seasonCode, scope, { personKey, limit: 10 }),
    getTeams(season.seasonCode),
    leagueAtRound(
      season.seasonCode, scope, base.earlySeason ? "early" : "full",
      String(scopeStats?.round ?? NO_ROUND), String(scopeStats?.games ?? 0), String(seasonStats?.games ?? 0),
    ),
  ]);
  // With `extended=true`: the per-100 and rate figures (and their ranks) the player comparison reads.
  const extended = req.query.extended === "true"
    ? extendedAdvanced(league, personKey, stats[stats.length - 1])
    : undefined;
  const ratingsByRound = new Map(ratings.map((row) => [row.roundNumber, row]));
  const winSharesByRound = new Map(winShares.map((row) => [row.roundNumber, row]));
  const clubs = new Map(teams.map((team) => [team.clubCode, team]));
  res.json({
    ...base,
    scope,
    ranks: playerAdvancedRanks(league, personKey),
    ...(extended ? { extended } : {}),
    rounds: stats.map((row) => {
      const rating = ratingsByRound.get(row.roundNumber);
      const shares = winSharesByRound.get(row.roundNumber);
      return {
        round: row.roundNumber,
        clubCode: row.clubCode,
        gamesPlayed: row.gamesPlayed,
        secondsPlayed: row.secondsPlayed,
        usgPct: row.usgPct,
        per: rating?.per ?? null,
        winShares: shares?.winShares ?? null,
        winSharesPer40: shares?.winSharesPer40 ?? null,
      };
    }),
    onOff: onOff.map((row) => ({
      ...row,
      clubName: clubs.get(row.clubCode)?.name ?? null,
      crestUrl: clubs.get(row.clubCode)?.crestUrl ?? null,
      clubTvCode: clubs.get(row.clubCode)?.tvCode ?? row.clubCode,
    })),
  });
});

seasonRouter.get("/:seasonCode/players/:personKey/registrations", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const personKey = req.params.personKey;
  if (!validIdentity(personKey)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return;
  }
  if (!await hasPlayer(season.seasonCode, personKey)) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  res.json({ registrations: await getPlayerRegistrations(season.seasonCode, personKey) });
});

seasonRouter.get("/:seasonCode/players/:personKey/games", allowQuery("limit", "offset"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const personKey = req.params.personKey;
  if (!validIdentity(personKey)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return;
  }
  if (!await hasPlayer(season.seasonCode, personKey)) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  const page = requestedPage(req, res);
  if (!page) return;
  const result = await getPlayerGameLog(season.seasonCode, personKey, page.limit, page.offset);
  res.json({ games: result.items, pagination: { ...page, hasMore: result.hasMore } });
});

const CAREER_GAMES_LIMIT = 100;

// The loaded seasons the player is in, oldest first, for the Season by season tab's two requests; null (with the error
// sent) for an invalid key.
async function careerSeasonCodes(req: Request, res: Response): Promise<{ personKey: string; seasonCodes: string[] } | null> {
  if (!await requestedSeason(req, res)) return null;
  const personKey = req.params.personKey;
  if (!validIdentity(personKey)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return null;
  }
  const loaded = [...await getSeasons()].sort((a, b) => (a.startYear ?? 0) - (b.startYear ?? 0));
  const playerSeasons = new Set(await getPlayerSeasonCodes(personKey, loaded.map((season) => season.seasonCode)));
  return { personKey, seasonCodes: loaded.map((season) => season.seasonCode).filter((code) => playerSeasons.has(code)) };
}

// The player's Season by season tab in one answer: a card for every loaded season the player is in, oldest first,
// whichever season is in the address. Each card holds what the tab used to fetch per season: the player, his
// registrations, his per-game season statistics for the regular season and for every phase, and his game log.
seasonRouter.get("/:seasonCode/players/:personKey/career", allowQuery(), async (req, res) => {
  const career = await careerSeasonCodes(req, res);
  if (!career) return;
  const { personKey, seasonCodes } = career;
  if (seasonCodes.length === 0) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  const codesPromise = getClubTvCodesForSeasons(seasonCodes);
  const [identities, statsBySeason, gamesBySeason] = await Promise.all([
    getPlayerCareerIdentities(seasonCodes, personKey, codesPromise),
    getPlayerCareerSeasonStats(seasonCodes, personKey),
    getPlayerCareerGameLogs(seasonCodes, personKey, CAREER_GAMES_LIMIT, codesPromise),
  ]);
  const seasons = seasonCodes.flatMap((seasonCode) => {
    const identity = identities.get(seasonCode);
    if (!identity) return [];
    const stats = statsBySeason.get(seasonCode);
    const withPosition = <T extends Record<string, unknown>>(entry: T | null) =>
      entry ? { ...entry, positionName: identity.statsPositionName } : null;
    return [{
      seasonCode,
      player: identity.player,
      registrations: identity.registrations,
      entries: {
        RS: withPosition(stats?.RS ?? null),
        all: withPosition(stats?.all ?? null),
      },
      games: gamesBySeason.get(seasonCode) ?? [],
    }];
  });
  if (seasons.length === 0) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  res.json({ seasons });
});

// The Season by season tab's PER, Win Shares and USG%: the last round of the player's advanced figures in each season,
// for the regular season and for every phase (null where the season has none). Apart from the cards so that a failure
// here leaves the rest of the tab standing, and a failed answer is never cached, so a retry reaches the database.
seasonRouter.get("/:seasonCode/players/:personKey/career/advanced", allowQuery(), async (req, res) => {
  const career = await careerSeasonCodes(req, res);
  if (!career) return;
  const { personKey } = career;
  if (career.seasonCodes.length === 0) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  const bySeason = await getPlayerCareerLastAdvancedRounds(career.seasonCodes, personKey);
  const seasons = career.seasonCodes.map((seasonCode) => ({
    seasonCode,
    advanced: bySeason.get(seasonCode) ?? { RS: null, all: null },
  }));
  res.json({ seasons });
});

seasonRouter.get("/:seasonCode/players/:personKey/shots", allowQuery("phase"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const personKey = req.params.personKey;
  if (!validIdentity(personKey)) {
    sendError(res, 400, "INVALID_PLAYER_KEY", "Invalid player key");
    return;
  }
  const phase = req.query.phase;
  if (typeof phase !== "string" || !FORM_PHASES.includes(phase)) {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return;
  }
  if (!inSeasonFormat(season.seasonCode, phase, res)) return;
  if (!await hasPlayer(season.seasonCode, personKey)) {
    sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found");
    return;
  }
  res.json(await getPlayerShots(season.seasonCode, personKey, phase));
});

// Every field-goal attempt in a phase's games of one club, its own and its opponents': the team Shooting tab.
seasonRouter.get("/:seasonCode/teams/:clubCode/shots", allowQuery("phase"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const clubCode = req.params.clubCode;
  if (!validIdentity(clubCode)) {
    sendError(res, 400, "INVALID_TEAM_CODE", "Invalid team code");
    return;
  }
  const phase = req.query.phase;
  if (typeof phase !== "string" || !FORM_PHASES.includes(phase)) {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return;
  }
  if (!inSeasonFormat(season.seasonCode, phase, res)) return;
  if (!await hasTeam(season.seasonCode, clubCode)) {
    sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
    return;
  }
  res.json(await getTeamShots(season.seasonCode, clubCode, phase));
});

// The season, phase and position (null: everyone) both routes below read. Null when the request has been answered with an error.
async function requestedPositionShots(req: Request, res: Response) {
  const season = await requestedSeason(req, res);
  if (!season) return null;
  const phase = req.query.phase;
  if (typeof phase !== "string" || !FORM_PHASES.includes(phase)) {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return null;
  }
  if (!inSeasonFormat(season.seasonCode, phase, res)) return null;
  const position = req.query.position;
  if (position !== undefined && (typeof position !== "string" || !PLAYER_POSITIONS.includes(position as (typeof PLAYER_POSITIONS)[number]))) {
    sendError(res, 400, "INVALID_POSITION_FILTER", "Invalid position filter");
    return null;
  }
  return { seasonCode: season.seasonCode, phase, position: typeof position === "string" ? position : null };
}

// Every field-goal attempt of a phase by one position's players (or by everyone without `position`), as compact rows:
// the player Shooting tab's comparison side when the whole position is chosen.
seasonRouter.get("/:seasonCode/shots", allowQuery("phase", "position"), async (req, res) => {
  const scope = await requestedPositionShots(req, res);
  if (scope) res.json(await getPositionShots(scope.seasonCode, scope.phase, scope.position));
});

// The same shots counted per shooter and zone: whom the player Shooting tab offers and suggests to compare with.
seasonRouter.get("/:seasonCode/shots/summary", allowQuery("phase", "position"), async (req, res) => {
  const scope = await requestedPositionShots(req, res);
  if (scope) res.json(await getShotSummary(scope.seasonCode, scope.phase, scope.position));
});

function requestedGameStatus(req: Request, res: Response): "played" | "scheduled" | undefined | null {
  const value = req.query.status;
  if (value === undefined) return undefined;
  if (value !== "played" && value !== "scheduled") {
    sendError(res, 400, "INVALID_STATUS", "Invalid status");
    return null;
  }
  return value;
}

function requestedGameOrder(req: Request, res: Response): "asc" | "desc" | null {
  const value = req.query.order;
  if (value === undefined) return "asc";
  if (value !== "asc" && value !== "desc") {
    sendError(res, 400, "INVALID_ORDER", "Invalid order");
    return null;
  }
  return value;
}

seasonRouter.get("/:seasonCode/games", allowQuery("cards", "limit", "offset", "order", "phase", "round", "status"), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const page = requestedPage(req, res);
  if (!page) return;
  const status = requestedGameStatus(req, res);
  if (status === null) return;
  const order = requestedGameOrder(req, res);
  if (order === null) return;

  const phaseValue = req.query.phase;
  if (phaseValue !== undefined && typeof phaseValue !== "string") {
    sendError(res, 400, "INVALID_PHASE", "Invalid phase");
    return;
  }
  const requestedRoundResult = requestedRound(req, res);
  if (!requestedRoundResult) return;
  const round = requestedRoundResult.round;

  if (round !== undefined && phaseValue === undefined) {
    sendError(res, 400, "INVALID_ROUND", "Round requires a phase");
    return;
  }

  let phaseCode: string | undefined;
  if (phaseValue !== undefined) {
    if (!inSeasonFormat(season.seasonCode, phaseValue, res)) return;
    const phases = await getPhases(season.seasonCode);
    if (!phases.some((phase) => phase.code === phaseValue)) {
      sendError(res, 404, "PHASE_NOT_FOUND", "Phase not found");
      return;
    }
    phaseCode = phaseValue;
    if (round !== undefined) {
      const rounds = await getRounds(season.seasonCode, phaseCode);
      if (!rounds.some((r) => r.number === round)) {
        sendError(res, 404, "ROUND_NOT_FOUND", "Round not found");
        return;
      }
    }
  }

  // `cards=true` adds what the Games page's cards show (top scorers, overtimes); every other caller leaves it out.
  const cardsValue = req.query.cards;
  if (cardsValue !== undefined && cardsValue !== "true") {
    sendError(res, 400, "INVALID_CARDS", "Invalid cards");
    return;
  }

  const result = await getGames(season.seasonCode, page.limit, page.offset, status, order, phaseCode, round, cardsValue === "true");
  res.json({ games: result.items, pagination: { ...page, hasMore: result.hasMore, total: result.total } });
});

seasonRouter.get("/:seasonCode/games/:gameCode", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  const [detail, officials] = await Promise.all([
    getGameDetail(season.seasonCode, gameCode),
    getGameOfficials(season.seasonCode, gameCode),
  ]);
  if (!detail) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  res.json({ game: detail.game, officials, venue: detail.venue });
});

seasonRouter.get("/:seasonCode/games/:gameCode/box-score", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  if (!await getGameRound(season.seasonCode, gameCode)) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  res.json(await getBoxScore(season.seasonCode, gameCode));
});

// Season-to-date values come from the `all` scope at the game's own round. They are hidden (null) while the
// player's cumulative minutes are under the same minimum the advanced leaders use.
const GAME_SEASON_SCOPE = "all";
// A team average over fewer games than this is mostly the game itself, so it is hidden.
const MIN_SEASON_GAMES = 3;

seasonRouter.get("/:seasonCode/games/:gameCode/advanced", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  const game = await getGameRound(season.seasonCode, gameCode);
  if (!game) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  const round = game.roundNumber;
  const minSeasonMinutes = round !== null && round < EARLY_SEASON_ROUNDS ? EARLY_SEASON_MIN_MINUTES : LEADER_DEFAULT_MIN_MINUTES.per;
  const { teams, players } = await getGameAdvanced(season.seasonCode, gameCode);
  if (teams.length === 0 && players.length === 0) {
    res.json({ available: false, scope: GAME_SEASON_SCOPE, round, minSeasonMinutes, minSeasonGames: MIN_SEASON_GAMES, teams: [], players: [] });
    return;
  }

  const [seasonToDate, teamsToDate] = round === null
    ? [new Map(), new Map()]
    : await Promise.all([
        getPlayersSeasonToDate(season.seasonCode, round, players.map((row) => row.personKey)),
        getTeamsSeasonToDate(season.seasonCode, round, teams.map((row) => row.clubCode)),
      ]);
  res.json({
    available: true,
    scope: GAME_SEASON_SCOPE,
    round,
    minSeasonMinutes,
    minSeasonGames: MIN_SEASON_GAMES,
    teams: teams.map(({ competitionCode: _competition, seasonCode: _season, gameCode: _game, ...row }) => {
      const cumulative = teamsToDate.get(row.clubCode);
      const hidden = !cumulative || cumulative.gamesPlayed < MIN_SEASON_GAMES;
      return {
        ...row,
        season: cumulative
          ? {
              gamesPlayed: cumulative.gamesPlayed,
              hidden,
              pace: hidden ? null : cumulative.pace,
              offensiveRating: hidden ? null : cumulative.offensiveRating,
              defensiveRating: hidden ? null : cumulative.defensiveRating,
              netRating: hidden ? null : cumulative.netRating,
              efgPct: hidden ? null : cumulative.efgPct,
              tovPct: hidden ? null : cumulative.tovPct,
              orbPct: hidden ? null : cumulative.orbPct,
              drbPct: hidden ? null : cumulative.drbPct,
              ftRate: hidden ? null : cumulative.ftRate,
              oppEfgPct: hidden ? null : cumulative.oppEfgPct,
              oppTovPct: hidden ? null : cumulative.oppTovPct,
              oppFtRate: hidden ? null : cumulative.oppFtRate,
              trueShootingPct: hidden ? null : cumulative.trueShootingPct,
              assistRatio: hidden ? null : cumulative.assistRatio,
            }
          : null,
      };
    }),
    players: players.map(({ competitionCode: _competition, seasonCode: _season, gameCode: _game, ...row }) => {
      const cumulative = seasonToDate.get(row.personKey);
      const hidden = !cumulative || cumulative.secondsPlayed === null || cumulative.secondsPlayed < minSeasonMinutes * 60;
      return {
        ...row,
        season: cumulative
          ? {
              secondsPlayed: cumulative.secondsPlayed,
              hidden,
              per: hidden ? null : cumulative.per,
              usgPct: hidden ? null : cumulative.usgPct,
              winShares: hidden ? null : cumulative.winShares,
            }
          : null,
      };
    }),
  });
});

// Score flow, shot splits and counted possessions of one game, straight from the pipeline's per-game team tables.
seasonRouter.get("/:seasonCode/games/:gameCode/team-flow", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  if (!await getGameRound(season.seasonCode, gameCode)) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  const teams = await getGameTeamFlow(season.seasonCode, gameCode);
  res.json({ available: teams.length > 0, teams });
});

// Each player's on-court intervals and the game's five-man units, straight from the pipeline's per-game tables.
seasonRouter.get("/:seasonCode/games/:gameCode/lineups", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  if (!await getGameRound(season.seasonCode, gameCode)) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  res.json(await getGameLineups(season.seasonCode, gameCode));
});

seasonRouter.get("/:seasonCode/games/:gameCode/play-by-play", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  if (!await getGameRound(season.seasonCode, gameCode)) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  res.json(await getPlayByPlay(season.seasonCode, gameCode));
});

seasonRouter.get("/:seasonCode/games/:gameCode/shots", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const gameCode = requestedGameCode(req.params.gameCode, res);
  if (gameCode === null) return;
  if (!await getGameRound(season.seasonCode, gameCode)) {
    sendError(res, 404, "GAME_NOT_FOUND", "Game not found");
    return;
  }
  res.json(await getShots(season.seasonCode, gameCode));
});

// The season's competition format (stages, groups, qualification, win targets, exceptions) with each stage's loaded data and
// any place where the data contradicts the format.
seasonRouter.get("/:seasonCode/format", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const format = await getSeasonFormat(season.seasonCode);
  if (!format) {
    sendError(res, 404, "SEASON_NOT_FOUND", "Season not found");
    return;
  }
  res.json({ format });
});

const HOME_GAMES = 10;
const HOME_ROUND_GAMES = 100;
const HOME_FORM_GAMES = 5;

// The round Home's Round in review shows, as `finishedRound` in frontend/src/dashboard/RoundInReview.jsx picks it: the latest
// played game's, or the one before while the next game is in that same round.
function finishedRound(latest: Game | undefined, next: Game | undefined): { phaseCode: string; roundNumber: number } | null {
  if (!latest?.phaseCode || latest.roundNumber === null) return null;
  const underWay = next?.phaseCode === latest.phaseCode && next.roundNumber === latest.roundNumber;
  const roundNumber = underWay ? latest.roundNumber - 1 : latest.roundNumber;
  return roundNumber >= 1 ? { phaseCode: latest.phaseCode, roundNumber } : null;
}

// Everything Home's widgets ask for at first, in one answer. Each section holds what its own route above answers, under the
// phase and round it was read for; a section that route would refuse, or that Home does not need, is null or left out. The
// standings race is not here: it is slower and the scores must not wait for it. One failed read fails the whole answer, so a
// failure is never cached as an empty section.
seasonRouter.get("/:seasonCode/home", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  const { seasonCode } = season;

  const latestRounds = new Map<string, Promise<number | null>>();
  const latestRound = (phaseCode: string) => {
    const round = latestRounds.get(phaseCode) ?? getLatestStandingsRound(seasonCode, phaseCode);
    latestRounds.set(phaseCode, round);
    return round;
  };
  const phases = getPhases(seasonCode);
  // A warehouse row can name a stage the season never held. Only seed keys their own routes would serve.
  const held = async (phaseCode: string) =>
    STAGE_CODES.includes(phaseCode) && allowedByFormat(seasonCode, phaseCode) && (await phases).some((phase) => phase.code === phaseCode);
  const roundsOf = async (phaseCode: string) => (await held(phaseCode)) ? getRounds(seasonCode, phaseCode) : null;
  const hasRound = async (phaseCode: string, roundNumber: number) =>
    roundNumber > 0 && (await roundsOf(phaseCode))?.some((round) => round.number === roundNumber);
  const gamesPage = async (limit: number, order: "asc" | "desc", status?: "played" | "scheduled", phaseCode?: string, round?: number) => {
    const { items, hasMore, total } = await getGames(seasonCode, limit, 0, status, order, phaseCode, round, status === "played");
    return { games: items, pagination: { limit, offset: 0, hasMore, total } };
  };
  const standingsOf = async (phaseCode: string) => {
    if (!(await held(phaseCode))) return null;
    const round = await latestRound(phaseCode);
    return { phaseCode, round, standings: round === null ? [] : await getStandingsSummary(seasonCode, phaseCode, round) };
  };
  const formOf = async (phaseCode: string) => {
    const { players } = await playerForm(seasonCode, phaseCode, String(HOME_FORM_GAMES));
    return { phaseCode, games: HOME_FORM_GAMES, ...getFormHighlights(players, HOME_FORM_GAMES) };
  };

  const format = getSeasonFormat(seasonCode, latestRound);
  const scheduled = gamesPage(HOME_GAMES, "asc", "scheduled");
  const recent = gamesPage(HOME_GAMES, "desc", "played");
  const next = scheduled.then(({ games }) => games.at(0));
  const latest = recent.then(({ games }) => games.at(0));
  const reviewed = Promise.all([latest, next]).then((games) => finishedRound(...games));
  const tableStage = format.then((value) => (value ? summaryTableStage(value) : "RS"));

  const upcomingRound = next.then(async (game) => {
    if (!game?.phaseCode || game.roundNumber === null || !(await hasRound(game.phaseCode, game.roundNumber))) return null;
    const { phaseCode, roundNumber } = game;
    return { phaseCode, roundNumber, ...(await gamesPage(HOME_ROUND_GAMES, "asc", undefined, phaseCode, roundNumber)) };
  });
  const regularSeasonResults = next.then(async (game) =>
    game && (await held("RS")) ? { results: await getPhaseResults(seasonCode, "RS") } : null);
  const standings = Promise.all([
    standingsOf("RS"),
    tableStage.then((stage) => (stage === "RS" ? null : standingsOf(stage))),
  ]);
  const teamStats = tableStage.then(async (stage) => ((await held(stage)) ? getLeagueTeamStats(seasonCode, stage) : null));
  const roundHighs = reviewed.then(async (round) =>
    round && (await hasRound(round.phaseCode, round.roundNumber)) ? { ...round, ...(await getSeasonHighs(seasonCode, round)) } : null);
  // The names of the rounds shown. A regular-season game carries its own, so the header needs none for it.
  const roundLists = Promise.all([next, reviewed]).then(async ([game, round]) => {
    const codes = new Set([game?.phaseCode === "RS" ? null : game?.phaseCode, round?.phaseCode].filter((code) => code != null));
    const lists = await Promise.all([...codes].map(async (phaseCode) => {
      const rounds = await roundsOf(phaseCode);
      return rounds === null ? null : { phaseCode, rounds };
    }));
    return lists.filter((list) => list !== null);
  });
  // The stage being played, and the regular season when that stage is too young for anyone to have enough games.
  const form = latest.then(async (game) => {
    const phaseCode = game?.phaseCode ?? "RS";
    if (!FORM_PHASES.includes(phaseCode) || !allowedByFormat(seasonCode, phaseCode)) return [];
    const current = await formOf(phaseCode);
    return current.phaseCode === "RS" || current.hasEligiblePlayers ? [current] : [current, await formOf("RS")];
  });

  // Every read is awaited here, so whichever fails first answers for all of them.
  const sections = await Promise.all([
    format, scheduled, recent, upcomingRound, regularSeasonResults, standings, teamStats, roundHighs, roundLists, form, phases,
  ]);
  res.json({
    format: sections[0],
    scheduled: sections[1],
    recent: sections[2],
    upcomingRound: sections[3],
    regularSeasonResults: sections[4],
    standings: sections[5].filter((table) => table !== null),
    teamStats: sections[6],
    roundHighs: sections[7],
    rounds: sections[8],
    form: sections[9],
  });
});

seasonRouter.get("/:seasonCode/postseason-series", allowQuery(), async (req, res) => {
  const season = await requestedSeason(req, res);
  if (!season) return;
  res.json(await getPostseasonSeries(season.seasonCode));
});

seasonRouter.use((_req, res) => {
  sendError(res, 404, "ROUTE_NOT_FOUND", "Season catalog route not found");
});

// A malformed %-encoding never gets here: responseCache refuses any `%` in the path before the router runs.
seasonRouter.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof CatalogDatabaseError) {
    sendError(res, 503, "DATABASE_UNAVAILABLE", "Database unavailable");
    return;
  }
  sendError(res, 500, "INTERNAL_ERROR", "Unexpected server error");
});
