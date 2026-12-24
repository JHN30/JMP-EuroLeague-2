import { getSeasonGames, getSeasonStandings, getStandingsRace } from "../lib/api";

export function homeStandingsOptions(seasonCode, phaseCode) {
  return {
    queryKey: ["standings-summary", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode, { view: "summary" }),
  };
}

export function upcomingGamesOptions(seasonCode) {
  return {
    queryKey: ["games", seasonCode, "scheduled", "asc"],
    queryFn: () => getSeasonGames(seasonCode, { status: "scheduled", order: "asc", limit: 10 }),
  };
}

export function upcomingRoundOptions(seasonCode, phaseCode, roundNumber) {
  return {
    queryKey: ["fixtures", seasonCode, phaseCode, roundNumber],
    queryFn: () => getSeasonGames(seasonCode, { phase: phaseCode, round: roundNumber, limit: 100, order: "asc" }),
    enabled: Boolean(phaseCode) && roundNumber != null,
  };
}

export function recentGamesOptions(seasonCode) {
  return {
    queryKey: ["games", seasonCode, "played", "desc", "cards"],
    queryFn: () => getSeasonGames(seasonCode, { status: "played", order: "desc", limit: 10, cards: true }),
  };
}

export function raceOptions(seasonCode, phaseCode) {
  return {
    queryKey: ["standings-race", seasonCode, phaseCode],
    queryFn: () => getStandingsRace(seasonCode, phaseCode),
    enabled: Boolean(phaseCode),
  };
}
