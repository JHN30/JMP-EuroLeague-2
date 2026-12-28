import { useQuery } from "@tanstack/react-query";
import { getLeagueTeamStats } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { TeamStatisticsSkeleton } from "./TeamPageSkeleton";
import EmptyText from "../lib/EmptyText";
import ForfeitStatsNote from "../lib/ForfeitStatsNote";
import HeaderTip from "../lib/HeaderTip";
import { formatPercentage } from "../lib/format";
import Panel from "../lib/Panel";
import { ordinal, rankTier } from "./teamLeague";
import { hasScoringContext, leagueRank, STAT_GROUPS } from "./teamStatDefs";

// Subtract the displayed tenths so the difference always agrees with the two columns.
function Difference({ stat, value, against }) {
  if (value == null || against == null) return "—";
  const diff = Math.round((Number(value.toFixed(1)) - Number(against.toFixed(1))) * 10) / 10;
  const favourable = (diff > 0) === stat.higherIsBetter;
  const tone = stat.style || !diff ? "muted" : favourable ? "text-success" : "text-error";
  return (
    <span className={tone}>
      {diff > 0 ? "+" : ""}{diff.toFixed(1)}{stat.format === formatPercentage ? " pp" : ""}
    </span>
  );
}

function Rank({ row }) {
  const { standing, stat } = row;
  if (!standing) return "—";
  return (
    <span className={stat.style ? "muted" : rankTier(standing).text} title={`${ordinal(standing.rank)} of ${standing.of} clubs`}>
      {ordinal(standing.rank)}
    </span>
  );
}

function RankHighlights({ title, rows }) {
  return (
    <Panel as="section" className="stat-highlights p-4">
      <h3 className="panel-title">{title}</h3>
      <dl>
        {rows.map((row) => (
          <div key={row.stat.key}>
            <dt className="muted text-sm">{row.stat.label}</dt>
            <dd className="flex items-baseline gap-2 text-sm font-bold">
              <span className="stat-value text-3xl">{row.stat.format(row.value)}</span>
              <Rank row={row} />
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function StatGroup({ group, teamTag, teamName }) {
  return (
    <Panel as="section" aria-label={group.title} className="team-stat-group">
      <table aria-label={group.title} className="w-full text-right tabular-nums">
        <thead>
          <tr>
            <th scope="col"><h3 className="panel-title">{group.title}</h3></th>
            <th scope="col" title={teamName}>{teamTag}</th>
            <th scope="col"><HeaderTip tip="What opponents averaged against this club">Opp.</HeaderTip></th>
            <th scope="col"><HeaderTip tip="Club minus opponents, in percentage points (pp) for rates">Diff.</HeaderTip></th>
            <th scope="col"><HeaderTip tip="Club rank in the selected stage">Rank</HeaderTip></th>
          </tr>
        </thead>
        <tbody>
          {group.rows.map((row) => {
            const { stat, value, against } = row;
            return (
              <tr key={stat.key}>
                <th scope="row">{stat.tip ? <HeaderTip tip={stat.tip}>{stat.label}</HeaderTip> : stat.label}</th>
                <td className="font-bold">{stat.format(value)}</td>
                <td className="muted">{stat.format(against)}</td>
                <td className="font-semibold"><Difference stat={stat} value={value} against={against} /></td>
                <td className="font-bold"><Rank row={row} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

export default function TeamStatisticsSection({ seasonCode, phaseCode, stageName, clubCode, team, teamStatsSummaryQuery }) {
  const leagueQuery = useQuery({
    queryKey: ["league-team-stats", seasonCode, phaseCode],
    queryFn: () => getLeagueTeamStats(seasonCode, phaseCode),
    enabled: Boolean(phaseCode),
  });

  if (teamStatsSummaryQuery.isPending) return <AsyncState status="loading" label="Loading team statistics" skeleton={<TeamStatisticsSkeleton />} />;
  if (teamStatsSummaryQuery.isError) {
    return (
      <AsyncState
        status="error"
        message="Could not load team statistics."
        onRetry={() => teamStatsSummaryQuery.refetch()}
      />
    );
  }
  const { gamesPlayed, own, opponent } = teamStatsSummaryQuery.data;
  if (!gamesPlayed) {
    return <EmptyText>{`No games played in the ${stageName} yet.`}</EmptyText>;
  }

  const teamName = team.abbreviatedName ?? team.name ?? clubCode;
  const leagueTeams = (leagueQuery.data?.teams ?? []).filter((entry) => entry.gamesPlayed > 0);
  const groups = STAT_GROUPS.map((group) => ({
    ...group,
    rows: group.stats.map((stat) => {
      const value = stat.compute(own, opponent, gamesPlayed);
      return {
        stat,
        value,
        against: stat.compute(opponent, own, gamesPlayed),
        standing: value == null ? null : leagueRank(stat, leagueTeams, clubCode),
      };
    }).filter(({ stat, value }) => !stat.needsSplits || value != null),
  })).filter((group) => group.rows.length);
  const partialContext = hasScoringContext(own) && own.contextGames < own.splitGames;

  // Style measures describe shot selection. Neither end of that ranking is a strength or weakness.
  const ranked = groups.flatMap((group) => group.rows)
    .filter(({ stat, standing }) => !stat.style && standing?.of > 1)
    .sort((a, b) => a.standing.rank - b.standing.rank);
  const highest = ranked.slice(0, 3);
  const lowest = ranked.slice(-3).reverse();
  const showHighlights = ranked.length >= 6 && highest[2].standing.rank < lowest[2].standing.rank;

  return (
    <div className="team-statistics grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="panel-title">Team statistics</h2>
        <span className="muted text-sm">
          Per game · {gamesPlayed} {gamesPlayed === 1 ? "game" : "games"}
          {leagueTeams.length > 0 && ` · ${leagueTeams.length} clubs`}
        </span>
      </div>
      <ForfeitStatsNote seasonCode={seasonCode} phaseCode={phaseCode} clubCodes={[clubCode]} className="muted text-sm" />
      {leagueQuery.isError && (
        <AsyncState status="error" compact message="Could not load league ranks." onRetry={() => leagueQuery.refetch()} />
      )}
      {showHighlights && (
        <div className="grid gap-4 md:grid-cols-2">
          <RankHighlights title="Highest league ranks" rows={highest} />
          <RankHighlights title="Lowest league ranks" rows={lowest} />
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {["left", "right"].map((side) => (
          <div key={side} className="flex min-w-0 flex-col gap-4">
            {groups.filter((group) => group.column === side).map((group) => (
              <StatGroup key={group.title} group={group} teamTag={team.tvCode || clubCode} teamName={teamName} />
            ))}
          </div>
        ))}
      </div>
      <p className="muted text-sm">
        Opp. shows what opponents averaged against {teamName}. Diff. is the club’s figure minus its opponents’ figure.
        Rate differences are in percentage points (pp). Fewer turnovers, fouls committed and shots blocked by opponents rank higher.
        {partialContext && ` Fast-break, second-chance and off-turnover points are averaged over the ${own.contextGames} games that recorded them.`}
      </p>
    </div>
  );
}
