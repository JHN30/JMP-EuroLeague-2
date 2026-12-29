import { useQuery } from "@tanstack/react-query";
import { upcomingGamesOptions } from "../dashboard/homeQueries";
import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";

// Series rows have no status. Verify a dated, unscored game against the schedule
// before sending demand. A projected pair or a stale series alone is insufficient.
export function useMatchupFixtures(season, slots) {
  const current = useDefaultSeasonCode();
  const candidates = slots.filter(slot => slot.state === "live").flatMap(slot => {
    const clubs = new Set(slot.participants.map(side => side.clubCode).filter(Boolean));
    return (slot.series?.games ?? []).filter(game =>
      game.localScore == null && game.roadScore == null && clubs.has(game.localClubCode) &&
      clubs.has(game.roadClubCode) && Number.isFinite(Date.parse(game.scheduledAt)))
      .map(game => ({ ...game, stage: slot.stage }));
  });
  const enabled = current.data === season && candidates.length > 0;
  const schedule = useQuery({ ...upcomingGamesOptions(season), enabled });
  return enabled ? (schedule.data?.games ?? []).filter(row =>
    candidates.some(game => row.phaseCode === game.stage && game.gameCode === row.gameCode && game.localClubCode === row.localTeam?.clubCode &&
      game.roadClubCode === row.roadTeam?.clubCode)) : [];
}
