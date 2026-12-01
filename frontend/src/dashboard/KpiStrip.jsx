import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { getLeagueTeamStats, getSeasonStandings } from "../lib/api";
import CompactMetric from "../lib/CompactMetric";
import { formatPerGame } from "../lib/format";
import HeaderStats from "../lib/HeaderStats";
import { useSummaryTableStage } from "../lib/useSummaryTableStage";
import { teamPath } from "../lib/pagePaths";
import { isGroupedTable, mostWinsEntry } from "../standings/standingsGroups";

function parseWins(record) {
  if (!record) return null;
  const wins = Number(record.split("-")[0]);
  return Number.isFinite(wins) ? wins : null;
}

// A "W-L" record as numbers, or null.
function parseRecord(record) {
  const [won, lost] = (record ?? "").split("-").map(Number);
  return Number.isInteger(won) && Number.isInteger(lost) ? { won, lost } : null;
}

// The club with the best record by `recordOf` and how many other clubs share that record. `byNet` ranks by wins minus losses (a
// 6-0 record beats 7-5), otherwise by wins; then fewest losses, then table position. Null until some club has a win in it.
function bestRecord(standings, recordOf, byNet = false) {
  const score = (record) => (byNet ? record.won - record.lost : record.won);
  const rows = standings
    .map((entry) => ({ entry, record: parseRecord(recordOf(entry)) }))
    .filter((row) => row.record && row.record.won > 0)
    .sort((a, b) => score(b.record) - score(a.record) || a.record.lost - b.record.lost || (a.entry.basic?.position ?? Infinity) - (b.entry.basic?.position ?? Infinity));
  if (rows.length === 0) return null;
  const [best] = rows;
  const tied = rows.filter((row) => row.record.won === best.record.won && row.record.lost === best.record.lost).length - 1;
  return { ...best, tied };
}

export default function KpiStrip() {
  const { seasonCode } = useParams();

  const phaseCode = useSummaryTableStage(seasonCode);
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode),
  });
  const standings = standingsQuery.data?.standings ?? [];
  // Best offense and defense come from the pipeline's team totals, which count overtime. The official standings' points
  // are regulation time only, so they would pick the wrong club when overtime games differ between clubs.
  const teamStatsQuery = useQuery({
    queryKey: ["league-team-stats", seasonCode, phaseCode],
    queryFn: () => getLeagueTeamStats(seasonCode, phaseCode),
  });
  const standingByClub = new Map(standings.map((entry) => [entry.clubCode, entry]));

  // A grouped table has one leader per group, so the strip shows the most wins in any group instead of a league leader.
  const grouped = isGroupedTable(standings);
  const mostWins = grouped ? mostWinsEntry(standings) : null;
  const leader = grouped ? (mostWins?.entry ?? null) : (standings.find((entry) => entry.basic?.position === 1) ?? null);

  let bestOffense = null;
  let bestDefense = null;
  let inForm = null;
  for (const team of teamStatsQuery.data?.teams ?? []) {
    const entry = standingByClub.get(team.clubCode);
    const gamesPlayed = Number(team.gamesPlayed);
    if (!entry || !gamesPlayed) continue;
    const scored = Number(team.own?.points);
    const allowed = Number(team.opponent?.points);
    if (Number.isFinite(scored)) {
      const ppg = scored / gamesPlayed;
      if (bestOffense === null || ppg > bestOffense.ppg) bestOffense = { entry, ppg };
    }
    if (Number.isFinite(allowed)) {
      const papg = allowed / gamesPlayed;
      if (bestDefense === null || papg < bestDefense.papg) bestDefense = { entry, papg };
    }
  }
  // The league's points per game (each game counted once per side), the yardstick for both: a club's own and its opponents'.
  let leaguePoints = 0;
  let leagueGames = 0;
  for (const team of teamStatsQuery.data?.teams ?? []) {
    const points = Number(team.own?.points);
    const games = Number(team.gamesPlayed);
    if (Number.isFinite(points) && games > 0) {
      leaguePoints += points;
      leagueGames += games;
    }
  }
  const leagueAverage = leagueGames > 0 ? `League average: ${formatPerGame(leaguePoints / leagueGames)} points per game` : null;
  for (const entry of standings) {
    const wins = parseWins(entry.basic?.lastTenRecord);
    if (wins !== null && (inForm === null || wins > inForm.wins)) {
      inForm = { entry, wins };
    }
  }
  // The table already shows who leads and who is in form; these two tell what it doesn't: who wins the close games (decided by 5
  // or fewer) and who comes back from behind at half-time. Both are in the standings the page already has.
  const clutch = bestRecord(standings, (entry) => entry.margins?.pointDifference1To5, true);
  const comeback = bestRecord(standings, (entry) => entry.aheadBehind?.half1Behind);

  const teamPage = (entry) => (entry?.clubCode ? teamPath(seasonCode, { clubCode: entry.clubCode, name: entry.clubName }) : undefined);
  const nameOf = (best) => `${best.entry.clubName ?? best.entry.clubCode}${best.tied ? ` +${best.tied} level` : ""}`;
  const recordText = (record) => `${record.won}-${record.lost}`;

  // Until a club has won a close game or come back from a half-time deficit (the first rounds), the leader and the in-form team
  // take those places.
  const firstCard = clutch ? (
    <CompactMetric
      skeleton
      isLoading={standingsQuery.isLoading}
      isError={standingsQuery.isError}
      value={recordText(clutch.record)}
      label="Clutch team"
      note="in close games"
      title="Record in games decided by 5 points or fewer"
      name={nameOf(clutch)}
      imageUrl={clutch.entry.crestUrl}
      to={teamPage(clutch.entry)}
    />
  ) : (
    <CompactMetric
      skeleton
      isLoading={standingsQuery.isLoading}
      isError={standingsQuery.isError}
      value={leader ? `${leader.basic.gamesWon}-${leader.basic.gamesLost}` : "–"}
      label={grouped ? "Most wins · any group" : "Leader in wins"}
      name={leader ? `${leader.clubName ?? leader.clubCode}${mostWins?.tied ? ` +${mostWins.tied} level` : ""}` : undefined}
      imageUrl={leader?.crestUrl}
      to={teamPage(leader)}
    />
  );
  const secondCard = comeback ? (
    <CompactMetric
      skeleton
      isLoading={standingsQuery.isLoading}
      isError={standingsQuery.isError}
      value={comeback.record.won}
      label="Comeback kings"
      note="wins from behind at half"
      title={`Wins after trailing at half-time: ${recordText(comeback.record)} in those games`}
      name={nameOf(comeback)}
      imageUrl={comeback.entry.crestUrl}
      to={teamPage(comeback.entry)}
    />
  ) : (
    <CompactMetric
      skeleton
      isLoading={standingsQuery.isLoading}
      isError={standingsQuery.isError}
      value={inForm ? inForm.entry.basic.lastTenRecord : "–"}
      label="In-form team · Last 10"
      name={inForm?.entry.clubName ?? inForm?.entry.clubCode}
      imageUrl={inForm?.entry.crestUrl}
      to={teamPage(inForm?.entry)}
    />
  );

  return (
    <HeaderStats className="kpi-strip-4 home-chips" data-testid="home-kpi-strip">
      {firstCard}
      {secondCard}
      <CompactMetric
        skeleton
        isLoading={standingsQuery.isLoading || teamStatsQuery.isLoading}
        isError={standingsQuery.isError || teamStatsQuery.isError}
        value={bestOffense ? formatPerGame(bestOffense.ppg) : "–"}
        label="Best offense"
        note="points per game"
        title={leagueAverage ?? undefined}
        name={bestOffense?.entry.clubName ?? bestOffense?.entry.clubCode}
        imageUrl={bestOffense?.entry.crestUrl}
        to={teamPage(bestOffense?.entry)}
      />
      <CompactMetric
        skeleton
        isLoading={standingsQuery.isLoading || teamStatsQuery.isLoading}
        isError={standingsQuery.isError || teamStatsQuery.isError}
        value={bestDefense ? formatPerGame(bestDefense.papg) : "–"}
        label="Best defense"
        note="points allowed per game"
        title={leagueAverage ?? undefined}
        name={bestDefense?.entry.clubName ?? bestDefense?.entry.clubCode}
        imageUrl={bestDefense?.entry.crestUrl}
        to={teamPage(bestDefense?.entry)}
      />
    </HeaderStats>
  );
}
