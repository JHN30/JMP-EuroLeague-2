import { hashKey } from "@tanstack/react-query";
import { freshTime } from "../lib/freshness";
import { getHome, getLeaderForm, getLeagueTeamStats, getPhaseResults, getRounds, getSeasonGames, getSeasonHighs, getSeasonStandings, getStandingsRace } from "../lib/api";
import { seasonFormatOptions } from "../lib/useSeasonFormat";

// The Leaders page's form window: only players who played all of their last five games count.
export const FORM_GAMES = 5;

// The Home answers on their way, by season: each resolves to its sections by query key, or to null when the request failed.
const loading = new Map();

// Each widget keeps its own query. While Home's combined answer is on its way the query waits for its section of it; without
// one (no such request, a failed one, or a section left out) it makes its own request, so it can always fail and retry alone.
function widgetOptions({ queryKey, queryFn, ...options }) {
  const [, seasonCode] = queryKey;
  return {
    ...options,
    queryKey,
    queryFn: async () => (await loading.get(seasonCode))?.get(hashKey(queryKey)) ?? queryFn(),
  };
}

export function homeStandingsOptions(seasonCode, phaseCode) {
  return widgetOptions({
    queryKey: ["standings-summary", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode, { view: "summary" }),
  });
}

export function upcomingGamesOptions(seasonCode) {
  return widgetOptions({
    queryKey: ["games", seasonCode, "scheduled", "asc"],
    queryFn: () => getSeasonGames(seasonCode, { status: "scheduled", order: "asc", limit: 10 }),
  });
}

export function upcomingRoundOptions(seasonCode, phaseCode, roundNumber) {
  return widgetOptions({
    queryKey: ["fixtures", seasonCode, phaseCode, roundNumber],
    queryFn: () => getSeasonGames(seasonCode, { phase: phaseCode, round: roundNumber, limit: 100, order: "asc" }),
    enabled: Boolean(phaseCode) && roundNumber != null,
    refetchOnWindowFocus: () => !loading.has(seasonCode),
  });
}

export function recentGamesOptions(seasonCode) {
  return widgetOptions({
    queryKey: ["games", seasonCode, "played", "desc", "cards"],
    queryFn: () => getSeasonGames(seasonCode, { status: "played", order: "desc", limit: 10, cards: true }),
  });
}

export function phaseResultsOptions(seasonCode, phaseCode) {
  return widgetOptions({
    queryKey: ["phase-results", seasonCode, phaseCode],
    queryFn: () => getPhaseResults(seasonCode, phaseCode),
    refetchOnWindowFocus: () => !loading.has(seasonCode),
  });
}

export function roundsOptions(seasonCode, phaseCode) {
  return widgetOptions({
    queryKey: ["rounds", seasonCode, phaseCode],
    queryFn: () => getRounds(seasonCode, phaseCode),
    enabled: Boolean(phaseCode),
  });
}

// The latest played round, or the preceding one when that round is still under way.
export function finishedRound(latest, next) {
  if (!latest?.phaseCode || latest.roundNumber == null) return null;
  const underWay = next?.phaseCode === latest.phaseCode && next?.roundNumber === latest.roundNumber;
  const roundNumber = underWay ? latest.roundNumber - 1 : latest.roundNumber;
  return roundNumber >= 1 ? { phaseCode: latest.phaseCode, roundNumber } : null;
}

export function roundHighsOptions(seasonCode, phaseCode, roundNumber) {
  return widgetOptions({
    queryKey: ["season-highs", seasonCode, phaseCode, roundNumber],
    queryFn: () => getSeasonHighs(seasonCode, { phase: phaseCode, round: roundNumber }),
    enabled: Boolean(phaseCode) && roundNumber != null,
    refetchOnWindowFocus: () => !loading.has(seasonCode),
  });
}

export function leagueTeamStatsOptions(seasonCode, phaseCode) {
  return widgetOptions({
    queryKey: ["league-team-stats", seasonCode, phaseCode],
    queryFn: () => getLeagueTeamStats(seasonCode, phaseCode),
  });
}

export function formOptions(seasonCode, phaseCode) {
  return widgetOptions({
    queryKey: ["leaders-form-highlights", seasonCode, phaseCode, FORM_GAMES],
    queryFn: () => getLeaderForm(seasonCode, { phase: phaseCode, games: FORM_GAMES, view: "highlights" }),
  });
}

// Not in Home's combined answer: the history is slower, and the scores must not wait for it.
export function raceOptions(seasonCode, phaseCode) {
  return {
    queryKey: ["standings-race", seasonCode, phaseCode],
    queryFn: () => getStandingsRace(seasonCode, phaseCode),
    enabled: Boolean(phaseCode),
  };
}

// Home's combined answer as [query key, data] pairs, each in the shape that query's own request answers with.
function homeSections(seasonCode, home) {
  const sections = [
    [seasonFormatOptions(seasonCode), home.format],
    [upcomingGamesOptions(seasonCode), home.scheduled],
    [recentGamesOptions(seasonCode), home.recent],
    [phaseResultsOptions(seasonCode, "RS"), home.regularSeasonResults],
    [leagueTeamStatsOptions(seasonCode, home.teamStats?.phaseCode), home.teamStats],
    ...(home.standings ?? []).map(({ phaseCode, ...table }) => [homeStandingsOptions(seasonCode, phaseCode), table]),
    ...(home.rounds ?? []).map(({ phaseCode, ...list }) => [roundsOptions(seasonCode, phaseCode), list]),
    ...(home.form ?? []).map(({ phaseCode, games, ...form }) => [formOptions(seasonCode, phaseCode), games === FORM_GAMES ? form : null]),
  ];
  if (home.upcomingRound) {
    const { phaseCode, roundNumber, ...page } = home.upcomingRound;
    sections.push([upcomingRoundOptions(seasonCode, phaseCode, roundNumber), page]);
  }
  if (home.roundHighs) {
    const { phaseCode, roundNumber, ...highs } = home.roundHighs;
    sections.push([roundHighsOptions(seasonCode, phaseCode, roundNumber), highs]);
  }
  return sections.filter(([, data]) => data != null).map(([{ queryKey }, data]) => [queryKey, data]);
}

// Nothing fresh is cached for the key and no request for it is under way.
function isMissing(client, queryKey) {
  const query = client.getQueryCache().find({ queryKey });
  return !query || (query.state.fetchStatus === "idle" && query.isStaleByTime(freshTime(client, queryKey)));
}

// Fixtures, previous meetings and round highs depend on the refreshed schedule and recent games.
// On focus, wait for those answers before fetching any missing sections for active widgets.
function refreshMissingGameSections(client, seasonCode, home) {
  const refresh = ({ queryKey }) => {
    // A suspended tab can resume before the observer's stale timer runs. Check elapsed time directly.
    if (!isMissing(client, queryKey)) return;
    void client.refetchQueries({ queryKey, exact: true, type: "active" }, { cancelRefetch: false });
  };
  const scheduled = home?.scheduled ?? client.getQueryData(upcomingGamesOptions(seasonCode).queryKey);
  const next = scheduled?.games[0];
  if (next) {
    if (!home?.upcomingRound) refresh(upcomingRoundOptions(seasonCode, next.phaseCode, next.roundNumber));
    if (!home?.regularSeasonResults) refresh(phaseResultsOptions(seasonCode, "RS"));
  }
  if (!home?.roundHighs) {
    const recent = home?.recent ?? client.getQueryData(recentGamesOptions(seasonCode).queryKey);
    const round = finishedRound(recent?.games[0], next);
    if (round) refresh(roundHighsOptions(seasonCode, round.phaseCode, round.roundNumber));
  }
}

// Starts Home's combined request, unless the cache can already open the page. Called before the widgets mount, or before they
// refresh on the way back to the tab, so their queries find it under way. It is asked for once: after a failure every widget
// falls back to its own request.
export function startHome(client, seasonCode) {
  if (loading.has(seasonCode)) return;
  const first = [seasonFormatOptions, upcomingGamesOptions, recentGamesOptions, (code) => homeStandingsOptions(code, "RS")];
  if (!first.some((options) => isMissing(client, options(seasonCode).queryKey))) return;

  const sections = getHome(seasonCode)
    .then((home) => {
      const pairs = homeSections(seasonCode, home);
      // The widgets that only learn what to ask for from these answers find theirs in the cache.
      for (const [queryKey, data] of pairs) if (isMissing(client, queryKey)) client.setQueryData(queryKey, data);
      refreshMissingGameSections(client, seasonCode, home);
      return new Map(pairs.map(([queryKey, data]) => [hashKey(queryKey), data]));
    })
    .catch(() => {
      refreshMissingGameSections(client, seasonCode, null);
      return null;
    })
    .finally(() => loading.delete(seasonCode));
  loading.set(seasonCode, sections);

  // Every page shares the format's query, so it is started here with its section. `retry` is the default of a mounted query.
  client.prefetchQuery({ ...widgetOptions(seasonFormatOptions(seasonCode)), retry: 3 });
}
