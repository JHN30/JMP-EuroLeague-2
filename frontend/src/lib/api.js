import api from "./apiClient";
import { seasonSlug } from "./seasonSlug";

// The heavy and quickly replaced reads take the query's `signal`, so a request nobody waits for any more is aborted.

function normalizeSeasons(seasons) {
  return seasons.map((season) => ({ ...season, seasonCode: seasonSlug(season.seasonCode) }));
}

// The catalog uses year-only codes in the UI, the same form as the site's addresses.
export async function getSeasons() {
  const { data } = await api.get("/seasons");
  return { ...data, seasons: normalizeSeasons(data.seasons) };
}

export async function getDefaultSeason() {
  const { data } = await api.get("/seasons/default");
  return {
    catalog: { seasons: normalizeSeasons(data.seasons) },
    seasonCode: data.seasonCode === null ? null : seasonSlug(data.seasonCode),
  };
}

// `cards: true` adds what the Games page's cards show: each side's top scorer and the overtime count.
export async function getSeasonGames(seasonCode, { limit, offset, status, order, phase, round, cards } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/games`, {
    params: { limit, offset, status, order, phase, round, cards: cards ? "true" : undefined },
  });
  return data;
}

export async function getGame(seasonCode, gameCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}`);
  return data;
}

export async function getBoxScore(seasonCode, gameCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}/box-score`);
  return data;
}

export async function getGameAdvanced(seasonCode, gameCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}/advanced`);
  return data;
}

export async function getGameTeamFlow(seasonCode, gameCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}/team-flow`);
  return data;
}

export async function getGameLineups(seasonCode, gameCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}/lineups`);
  return data;
}

export async function getPlayByPlay(seasonCode, gameCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}/play-by-play`);
  return data;
}

export async function getPostseasonSeries(seasonCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/postseason-series`);
  return data;
}

export async function getPlayerShots(seasonCode, personKey, phaseCode, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}/shots`, { params: { phase: phaseCode }, signal });
  return data;
}

// Every field-goal attempt in a phase's games of one club, its own and its opponents'.
export async function getTeamShots(seasonCode, clubCode, phaseCode, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/shots`, { params: { phase: phaseCode }, signal });
  return data;
}

// Every field-goal attempt of a phase by one position's players (`position` null for everyone), as compact rows.
export async function getPositionShots(seasonCode, phaseCode, position, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/shots`, { params: { phase: phaseCode, position: position ?? undefined }, signal });
  return data;
}

// The same shots counted: each shooter's attempts, in all and from each zone (in SHOT_ZONES order).
export async function getShotSummary(seasonCode, phaseCode, position, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/shots/summary`, { params: { phase: phaseCode, position: position ?? undefined }, signal });
  return data;
}

export async function getShots(seasonCode, gameCode, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/games/${gameCode}/shots`, { signal });
  return data;
}

// The season's competition format with its status, each stage's loaded data and any place where the data contradicts the format.
// What Home shows at first, except the standings race: a section for each of its widgets' own requests.
export async function getHome(seasonCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/home`);
  return data;
}

export async function getSeasonFormat(seasonCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/format`);
  return data.format;
}

export async function getPhases(seasonCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/phases`);
  return data;
}

export async function getRounds(seasonCode, phaseCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/phases/${phaseCode}/rounds`);
  return data;
}

export async function getSeasonStandings(seasonCode, phaseCode, { round, view } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/phases/${phaseCode}/standings`, {
    params: { round, view },
  });
  return data;
}

// Where every club stood, and its record, after each round of the phase that has standings.
export async function getStandingsRace(seasonCode, phaseCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/phases/${phaseCode}/standings/race`);
  return data;
}

export async function getPhaseResults(seasonCode, phaseCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/phases/${phaseCode}/results`);
  return data;
}

export async function getGameFlow(seasonCode, { scope } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/advanced/game-flow`, {
    params: { scope },
  });
  return data;
}

export async function getAdvancedStandings(seasonCode, { scope, round } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/advanced/standings`, {
    params: { scope, round },
  });
  return data;
}

// `offset` and `limit` page through the players who qualify (the response carries their `total`); `order: "asc"` ranks the
// lowest first, for the stats where less is better.
export async function getAdvancedLeaders(seasonCode, { metric, scope, games, limit, offset, order } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/advanced/leaders`, {
    params: { metric, scope, games, limit, offset, order },
  });
  return data;
}

// All 34 advanced leader cards (top 5 each) and available scopes for one scope in a single request.
export async function getAdvancedLeaderCards(seasonCode, { scope } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/advanced/leaders/cards`, {
    params: { scope },
  });
  return data;
}

// Every qualified player's per-game numbers over their last `games` games and over the phase, and their rank on each stat
// now and before the latest round (hot right now, and who has moved).
export async function getLeaderForm(seasonCode, { phase, games, view } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/leaders/form`, { params: { phase, games, view } });
  return data;
}

// `qualified: true` keeps only players who meet the season and phase minimum of games (a leaderboard's default);
// `minGames` keeps players with at least that many games instead. `club` keeps one club's players (traded players included).
export async function getLeaderStats(seasonCode, { phase, mode, limit, offset, sort, order, qualified, minGames, club } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/season-stats`, {
    params: { phase, mode, limit, offset, sort, order, qualified, minGames, club },
  });
  return data;
}

// The qualified leader of each stat in `stats` (sortable season-stats fields): `{ leaders: { <stat>: player or null } }`.
// The API takes the list sorted, so a set of stats has one address however a page orders it.
export async function getSeasonLeaders(seasonCode, { phase, mode, stats }) {
  const { data } = await api.get(`/seasons/${seasonCode}/season-stats/leaders`, {
    params: { phase, mode, stats: [...new Set(stats)].sort().join(",") },
  });
  return data;
}

export async function getSeasonTeams(seasonCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams`);
  return data;
}

// Every club across the loaded seasons, from the latest season each appears in.
export async function getHeadToHeadTeams(seasonCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/head-to-head/teams`);
  return data;
}

// Every meeting of two clubs across the loaded seasons, each game carrying the season it belongs to.
export async function getHeadToHeadGames(seasonCode, teamA, teamB) {
  const { data } = await api.get(`/seasons/${seasonCode}/head-to-head/games`, { params: { teamA, teamB } });
  return data;
}

export async function getTeam(seasonCode, clubCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}`);
  return data;
}

export async function getTeamRoster(seasonCode, clubCode, { limit, offset } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/roster`, {
    params: { limit, offset },
  });
  return data;
}

export async function getTeamPlayersAdvanced(seasonCode, clubCode, { scope } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/players-advanced`, {
    params: { scope },
  });
  return data;
}

export async function getTeamCoaches(seasonCode, clubCode) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/coaches`);
  return data;
}

export async function getTeamGames(seasonCode, clubCode, { limit, offset, status, order } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/games`, {
    params: { limit, offset, status, order },
  });
  return data;
}

export async function getTeamStatsSummary(seasonCode, clubCode, phase) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/team-stats`, {
    params: { phase },
  });
  return data;
}

export async function getLeagueTeamStats(seasonCode, phase) {
  const { data } = await api.get(`/seasons/${seasonCode}/team-stats`, {
    params: { phase },
  });
  return data;
}

export async function getTeamAdvanced(seasonCode, clubCode, { scope } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/advanced`, {
    params: { scope },
  });
  return data;
}

export async function getTeamLineups(seasonCode, clubCode, { scope, size, minPossessions, limit } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/teams/${clubCode}/lineups`, {
    params: { scope, size, minPossessions, limit },
  });
  return data;
}

export async function getSeasonPlayers(seasonCode, { search, club, position, limit, offset, signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/players`, {
    params: { search, club, position, limit, offset },
    signal,
  });
  return data;
}

export async function getPlayer(seasonCode, personKey) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}`);
  return data;
}

export async function getPlayerAdvanced(seasonCode, personKey, { scope, extended } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}/advanced`, {
    params: { scope, extended: extended ? "true" : undefined },
  });
  return data;
}

// One card per loaded season the player is in, oldest first, with what the Season by season tab shows.
export async function getPlayerCareer(seasonCode, personKey, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}/career`, { signal });
  return data;
}

// The Season by season tab's PER, Win Shares and USG%, per season the player is in.
export async function getPlayerCareerAdvanced(seasonCode, personKey, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}/career/advanced`, { signal });
  return data;
}

export async function getPlayerRegistrations(seasonCode, personKey) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}/registrations`);
  return data;
}

export async function getPlayerSeasonStats(seasonCode, personKey, { phase, mode } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/season-stats`, {
    params: { phase, mode, personKey },
  });
  return data;
}

export async function getPlayerGames(seasonCode, personKey, { limit, offset } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/players/${personKey}/games`, {
    params: { limit, offset },
  });
  return data;
}

// `per` is "game" for per-game season records; totals leave it out.
export async function getPlayerSeasonRecords(seasonCode, metric, { per, signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/records/player-seasons`, { params: { metric, ...(per === "game" ? { per } : {}) }, signal });
  return data;
}

export async function getSingleGameRecords(seasonCode, metric, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/records/single-games`, { params: { metric }, signal });
  return data;
}

export async function getTeamSeasonRecords(seasonCode, metric, { per, signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/records/team-seasons`, { params: { metric, ...(per === "game" ? { per } : {}) }, signal });
  return data;
}

// The record book: the headline records of every record type.
// One season's best single game for points, rebounds, assists, steals, blocks and PIR (Overview's season highs).
// With `phase` and `round`, that one round's best games (Home's Round in review).
export async function getSeasonHighs(seasonCode, { phase, round } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/season-highs`, { params: { phase, round } });
  return data;
}

export async function getRecordBook(seasonCode, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/records/book`, { signal });
  return data;
}

export async function getTeamGameRecords(seasonCode, metric, { signal } = {}) {
  const { data } = await api.get(`/seasons/${seasonCode}/records/team-games`, { params: { metric }, signal });
  return data;
}
