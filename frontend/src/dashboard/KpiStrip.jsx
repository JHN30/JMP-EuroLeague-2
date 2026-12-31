import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import AsyncState from "../lib/AsyncState";
import Crest from "../lib/Crest";
import { PHASE_NAMES } from "../lib/phaseSummary";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { formatPerGame } from "../lib/format";
import { WidgetPanel } from "./Dashboard";
import { useSummaryTableStage } from "../lib/useSummaryTableStage";
import { homeStandingsOptions, leagueTeamStatsOptions } from "./homeQueries";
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

function TeamHighlight({ seasonCode, label, entry, value, note, tied = 0 }) {
  if (!entry) {
    return <p className="muted text-sm">{label} unavailable</p>;
  }
  return (
    <Link
      className="team-highlight group block py-2 sm:px-4 sm:even:border-l sm:even:border-base-300 xl:not-first:border-l xl:not-first:border-base-300"
      to={teamPath(seasonCode, { clubCode: entry.clubCode, name: entry.clubName })}
    >
      <div className="flex items-center justify-between gap-2 sm:mb-1">
        <h3 className="text-sm font-bold">{label}</h3>
        <span className="team-value font-display text-2xl font-bold tabular-nums">{value}</span>
      </div>
      <div className="flex items-center gap-2 text-sm font-semibold group-hover:underline">
        <Crest url={entry.crestUrl} className="size-6 shrink-0" />
        <span className="team-name wrap-anywhere">{entry.clubName ?? entry.clubCode}{tied > 0 && ` +${tied} tied`}</span>
      </div>
      <p className="muted mt-1 text-xs">{note}</p>
    </Link>
  );
}

export default function KpiStrip() {
  const { seasonCode } = useParams();

  const phaseCode = useSummaryTableStage(seasonCode);
  const standingsQuery = useQuery(homeStandingsOptions(seasonCode, phaseCode));
  const standings = standingsQuery.data?.standings ?? [];
  // Best offense and defense come from the pipeline's team totals, which count overtime. The official standings' points
  // are regulation time only, so they would pick the wrong club when overtime games differ between clubs.
  // They wait for the format, which names the table stage, so a grouped season never asks for the wrong one.
  const formatQuery = useSeasonFormat(seasonCode);
  const teamStatsQuery = useQuery({ ...leagueTeamStatsOptions(seasonCode, phaseCode), enabled: !formatQuery.isPending });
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
    if (team.own?.points != null && Number.isFinite(scored)) {
      const ppg = scored / gamesPlayed;
      if (bestOffense === null || ppg > bestOffense.ppg) bestOffense = { entry, ppg };
    }
    if (team.opponent?.points != null && Number.isFinite(allowed)) {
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
    if (team.own?.points != null && Number.isFinite(points) && games > 0) {
      leaguePoints += points;
      leagueGames += games;
    }
  }
  const leagueAverage = leagueGames > 0 ? ` · League avg ${formatPerGame(leaguePoints / leagueGames)}` : "";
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

  const recordText = (record) => `${record.won}-${record.lost}`;
  const stage = formatQuery.data?.stages.find(item => item.code === phaseCode);
  const stageName = stage?.name ?? PHASE_NAMES[phaseCode] ?? phaseCode;
  const scoringStatus = teamStatsQuery.isPending ? "loading" : teamStatsQuery.isError ? "error" : "ready";

  return (
    <WidgetPanel
      compact
      title="Team highlights"
      trailing={<span className="muted text-sm font-semibold">{stageName}</span>}
      isLoading={standingsQuery.isLoading}
      isError={standingsQuery.isError}
      onRetry={() => standingsQuery.refetch()}
      isEmpty={!standings.some(entry => entry.basic?.gamesPlayed > 0)}
      emptyMessage="Team highlights appear after the first games."
      skeleton={<div className="skeleton h-24" />}
    >
      <div data-testid="home-kpi-strip" className="grid divide-y divide-base-300 sm:grid-cols-2 sm:divide-y-0 sm:-mx-4 sm:gap-y-3 xl:grid-cols-4">
        <TeamHighlight
          seasonCode={seasonCode}
          label={clutch ? "Clutch team" : grouped ? "Most wins" : "Leader in wins"}
          entry={clutch?.entry ?? leader}
          value={clutch ? recordText(clutch.record) : leader && `${leader.basic.gamesWon}-${leader.basic.gamesLost}`}
          note={clutch ? "Games decided by 5 points or fewer" : grouped ? "Across all groups" : "Win-loss record"}
          tied={clutch?.tied ?? mostWins?.tied}
        />
        <TeamHighlight
          seasonCode={seasonCode}
          label={comeback ? "Comeback wins" : "In-form team"}
          entry={comeback?.entry ?? inForm?.entry}
          value={comeback ? recordText(comeback.record) : inForm?.entry.basic.lastTenRecord}
          note={comeback ? "Record when trailing at halftime" : "Last 10 games"}
          tied={comeback?.tied}
        />
        {scoringStatus === "ready" ? (
          <>
            <TeamHighlight
              seasonCode={seasonCode}
              label="Best offense"
              entry={bestOffense?.entry}
              value={bestOffense && formatPerGame(bestOffense.ppg)}
              note={`Points per game${leagueAverage}`}
            />
            <TeamHighlight
              seasonCode={seasonCode}
              label="Best defense"
              entry={bestDefense?.entry}
              value={bestDefense && formatPerGame(bestDefense.papg)}
              note={`Allowed per game${leagueAverage}`}
            />
          </>
        ) : (
          <div className="py-2 sm:col-span-2">
            <AsyncState
              compact
              status={scoringStatus}
              message="Could not load scoring averages."
              onRetry={() => teamStatsQuery.refetch()}
              skeleton={<div className="skeleton h-20" />}
            />
          </div>
        )}
      </div>
    </WidgetPanel>
  );
}
