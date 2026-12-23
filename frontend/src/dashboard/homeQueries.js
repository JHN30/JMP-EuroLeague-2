import { getSeasonGames, getSeasonStandings } from "../lib/api";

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
