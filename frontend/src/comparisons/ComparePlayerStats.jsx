import { useQuery } from "@tanstack/react-query";
import { getLeagueTeamStats, getPlayerAdvanced, getPlayerSeasonStats, getSeasonStandings } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import Panel from "../lib/Panel";
import { ADVANCED_STATS } from "../leaders/leaderDefs";
import { formatAdvancedValue } from "../leaders/leaderData";
import { fetchLeagueLeaderboard, leaderboardQueryKey } from "../players/leagueLeaderboard";
import { formatSheetValue, leagueStanding, STAT_GROUPS, statValue } from "../players/playerStatDefs";
import { advancedScopeForPhase, ordinal } from "../teams/teamLeague";
import { chartNames } from "./playerLabels";
import PlayerPairHeader from "./PlayerPairHeader";
import { PLAYER_STAT_TIPS } from "./statTips";
import { toNumber } from "../lib/number";
import usePlayerRows from "./usePlayerRows";
import { comparisonRow } from "./comparisonRow";
import ComparisonStats from "./ComparisonStats";

export function PlayerStatsHeader({ title, seasonCode, phaseCode, entityA, entityB }) {
  const [rowA, rowB] = usePlayerRows(seasonCode, phaseCode, entityA, entityB);
  return (
    <Panel className="overview-players mb-4 p-4">
      <h1 className="sr-only">{title}</h1>
      <PlayerPairHeader compact seasonCode={seasonCode} entityA={entityA} entityB={entityB} rowA={rowA} rowB={rowB} />
    </Panel>
  );
}

// The on/off figure of a player is shown only from this many minutes on the floor, as on the player's Advanced tab.
const ON_OFF_MIN_SECONDS = 300 * 60;
// Which of the advanced endpoint's ranks answers each statistic (the on/off rank is filed under `onOffNet`).
const RANK_KEY = { onOff: "onOffNet" };
// The advanced rates the box score already has (true shooting, effective FG and the three rebound shares).
const RATES_IN_BOX_SCORE = new Set(["tsPct", "efgPct", "trbPct", "orbPct", "drbPct"]);
// Usage is a role, not a level of quality.
const STYLE_ADVANCED = new Set(["usgPct"]);

const ATTEMPTS = { twoPct: "twoPointersAttempted", threePct: "threePointersAttempted", ftPct: "freeThrowsAttempted" };

function boxScoreGroups(rowA, rowB, league, mode) {
  return STAT_GROUPS.map((group) => ({
    title: group.title,
    rows: group.stats.map((stat) => {
      const attempts = ATTEMPTS[stat.key];
      const noAttempts = (entry) => attempts && toNumber(entry?.traditional?.[attempts]) === 0;
      const pool = attempts ? league?.filter((entry) => !noAttempts(entry)) : league;
      const side = (entry) => {
        if (noAttempts(entry)) return { value: null, shown: "—", reason: "No attempts" };
        const value = entry ? statValue(stat, entry, mode) : null;
        return { value, shown: formatSheetValue(stat, value, mode), place: entry && pool ? leagueStanding(stat, pool, entry, mode) : null };
      };
      const perGameTip = PLAYER_STAT_TIPS[stat.field];
      return {
        key: stat.key,
        label: stat.label,
        tip: stat.tip ?? (mode === "perGame" ? perGameTip : null) ?? stat.label,
        direction: stat.direction ?? "higher",
        a: side(rowA),
        b: side(rowB),
      };
    }),
  }));
}

// ---- The advanced numbers ----

function advancedValue(data, key) {
  if (!data) return null;
  const latest = data.rounds[data.rounds.length - 1];
  if (key === "per" || key === "winShares" || key === "winSharesPer40") return latest?.[key] ?? null;
  if (key === "rapm") return data.rapm?.rapm ?? null;
  if (key === "onOff") {
    const main = [...(data.onOff ?? [])].sort((x, y) => (y.onSeconds ?? 0) - (x.onSeconds ?? 0))[0];
    return main && (main.onSeconds ?? 0) >= ON_OFF_MIN_SECONDS ? main.netRatingDiff : null;
  }
  return data.extended?.values?.[key] ?? null;
}

function advancedPlace(data, key) {
  const rank = data?.ranks?.[RANK_KEY[key] ?? key] ?? data?.extended?.ranks?.[key] ?? null;
  return rank?.rank ? { rank: rank.rank, of: rank.of } : null;
}

function advancedRows(family, dataA, dataB) {
  return ADVANCED_STATS.filter((stat) => stat.family === family && !(family === "Rates" && RATES_IN_BOX_SCORE.has(stat.key))).map((stat) => {
    const side = (data) => {
      const raw = advancedValue(data, stat.key);
      return { value: raw === null ? null : Number(raw), shown: formatAdvancedValue(stat, raw), place: advancedPlace(data, stat.key) };
    };
    return {
      key: stat.key,
      label: family === "Per 100 possessions" ? `${stat.label} per 100` : stat.label,
      tip: stat.tip,
      scale: stat.format === "percent" || stat.format === "pie" ? 100 : 1,
      direction: STYLE_ADVANCED.has(stat.key) ? "style" : stat.lowerIsBetter ? "lower" : "higher",
      a: side(dataA),
      b: side(dataB),
    };
    // A number neither player's feed has (the split of Win Shares is kept for teams only) is left out rather than shown as two dashes.
  }).filter((row) => row.a.value !== null || row.b.value !== null);
}

// ---- The club ----

const percent = (value) => (value === null ? "—" : `${value.toFixed(1)}%`);

// The player's club in the phase: its record and place, and the player's share of its minutes, points, rebounds and assists per game.
function clubRows(rowA, rowB, standings, teamStats) {
  const standingOf = (row) => standings.find((entry) => entry.clubCode === row?.clubCode)?.basic ?? null;
  const teamOf = (row) => teamStats.find((entry) => entry.clubCode === row?.clubCode) ?? null;
  const perGame = (row, field) => toNumber(row?.traditional?.[field]);
  const teamPerGame = (team, field) => (team?.gamesPlayed ? toNumber(team.own?.[field]) / team.gamesPlayed : null);
  const share = (row, field, teamField) => {
    const own = perGame(row, field);
    const team = teamPerGame(teamOf(row), teamField);
    return own === null || !team ? null : (own / team) * 100;
  };
  const record = (row) => {
    const basic = standingOf(row);
    return basic ? { value: basic.gamesWon / (basic.gamesPlayed || 1), shown: `${basic.gamesWon}-${basic.gamesLost}`, place: null } : { value: null, shown: "—", place: null };
  };
  const position = (row) => {
    const basic = standingOf(row);
    return basic?.position ? { value: -basic.position, shown: ordinal(basic.position), place: null } : { value: null, shown: "—", place: null };
  };
  const shareRow = (key, label, field, teamField, tip) => ({
    key,
    label,
    tip,
    direction: "higher",
    a: { value: share(rowA, field, teamField), shown: percent(share(rowA, field, teamField)), place: null },
    b: { value: share(rowB, field, teamField), shown: percent(share(rowB, field, teamField)), place: null },
  });
  const minutes = (row) => {
    const value = perGame(row, "minutesPlayed");
    return { value: value === null ? null : (value / 40) * 100, shown: percent(value === null ? null : (value / 40) * 100), place: null };
  };
  return [
    { key: "record", label: "Club record", tip: "The club's wins and losses in the phase", direction: "higher", a: record(rowA), b: record(rowB) },
    { key: "place", label: "Club place", tip: "The club's place in the phase's standings", direction: "higher", a: position(rowA), b: position(rowB) },
    { key: "minShare", label: "Minutes share", tip: "The player's minutes per game out of the 40 a game lasts", direction: "higher", a: minutes(rowA), b: minutes(rowB) },
    shareRow("ptsShare", "Points share", "pointsScored", "points", "The player's points per game as a share of the club's"),
    shareRow("rebShare", "Rebounds share", "totalRebounds", "totalRebounds", "The player's rebounds per game as a share of the club's"),
    shareRow("astShare", "Assists share", "assists", "assistances", "The player's assists per game as a share of the club's"),
  ];
}

export default function ComparePlayerStats({ seasonCode, phaseCode, mode, entityA, entityB }) {
  const scope = advancedScopeForPhase(phaseCode);
  const statsFor = (entity) => ({
    queryKey: ["player-compare-stats", seasonCode, phaseCode, mode, entity.id],
    queryFn: () => getPlayerSeasonStats(seasonCode, entity.id, { phase: phaseCode, mode }),
    enabled: Boolean(phaseCode),
  });
  const advancedFor = (entity) => ({
    queryKey: ["player-advanced", seasonCode, entity.id, scope, "extended"],
    queryFn: () => getPlayerAdvanced(seasonCode, entity.id, { scope, extended: true }),
    enabled: Boolean(phaseCode) && scope !== null,
  });
  const [perGameA, perGameB] = usePlayerRows(seasonCode, phaseCode, entityA, entityB);
  const statsA = useQuery(statsFor(entityA));
  const statsB = useQuery(statsFor(entityB));
  const league = useQuery({ queryKey: leaderboardQueryKey(seasonCode, phaseCode, mode), queryFn: () => fetchLeagueLeaderboard(seasonCode, phaseCode, mode), enabled: Boolean(phaseCode) });
  const advancedA = useQuery(advancedFor(entityA));
  const advancedB = useQuery(advancedFor(entityB));
  const standings = useQuery({ queryKey: ["standings", seasonCode, phaseCode], queryFn: () => getSeasonStandings(seasonCode, phaseCode), enabled: Boolean(phaseCode) });
  const teamStats = useQuery({ queryKey: ["league-team-stats", seasonCode, phaseCode], queryFn: () => getLeagueTeamStats(seasonCode, phaseCode), enabled: Boolean(phaseCode) });

  if (statsA.isPending || statsB.isPending || league.isPending) return <ComparisonStats key={phaseCode} loading />;
  if (statsA.isError || statsB.isError) {
    return (
      <AsyncState
        status="error"
        message="Could not load the comparison."
        onRetry={() => {
          statsA.refetch();
          statsB.refetch();
        }}
      />
    );
  }

  const rowA = statsA.data.players?.[0] ?? null;
  const rowB = statsB.data.players?.[0] ?? null;
  const names = chartNames(rowA?.playerName ?? entityA.label, rowB?.playerName ?? entityB.label);
  const box = boxScoreGroups(rowA, rowB, league.isSuccess ? league.data : null, mode);

  // The advanced groups say inside themselves when their numbers are loading, missing or failed.
  let advancedBody = null;
  if (scope === null) advancedBody = <p className="muted py-2 text-sm">Advanced numbers are not kept for this phase.</p>;
  else if (advancedA.isPending || advancedB.isPending) advancedBody = <div aria-hidden="true" className="skeleton my-2 h-24 w-full" />;
  else if (advancedA.isError || advancedB.isError)
    advancedBody = (
      <div className="py-2">
        <AsyncState
          status="error"
          message="Could not load the advanced numbers."
          inline
          onRetry={() => {
            advancedA.refetch();
            advancedB.refetch();
          }}
        />
      </div>
    );
  else if (!advancedA.data.rounds.length && !advancedB.data.rounds.length) advancedBody = <p className="muted py-2 text-sm">Advanced numbers are not available for these players in this phase yet.</p>;
  const advancedData = advancedBody ? [null, null] : [advancedA.data, advancedB.data];
  const advanced = (title, family) => ({ title, rows: advancedBody ? [] : advancedRows(family, ...advancedData), body: advancedBody });

  // Shares compare per-game figures even when the box score shows accumulated totals.
  let clubBody;
  if (standings.isError || teamStats.isError) {
    clubBody = (
      <AsyncState status="error" inline message="Could not load club statistics."
        onRetry={() => { standings.refetch(); teamStats.refetch(); }} />
    );
  } else if (standings.isPending || teamStats.isPending) {
    clubBody = <p className="muted py-2 text-sm" role="status">Loading club statistics…</p>;
  }
  const club = {
    title: "The club",
    rows: clubBody ? [] : clubRows(perGameA, perGameB, standings.data.standings ?? [], teamStats.data.teams ?? []),
    body: clubBody,
  };
  const groups = [
    ...box, advanced("Impact", "Overall"), advanced("Per 100 possessions", "Per 100 possessions"), advanced("Rates", "Rates"), club,
  ].filter((group) => group.body || group.rows.length)
    .map((group) => ({ ...group, rows: group.rows.map(comparisonRow) }));
  const [a, b] = names.map((name) => ({ name, short: name }));

  return (
    <ComparisonStats key={phaseCode} groups={groups} pair={{ a, b }} unit="players">
      {league.isError && <AsyncState status="error" compact message="Could not load player ranks." onRetry={league.refetch} />}
      {(!rowA || !rowB) && <p className="muted text-sm">No statistics in this phase for {names.filter((_, i) => !(i ? rowB : rowA)).join(" or ")}.</p>}
      {mode === "accumulated" && <p className="muted text-sm">Totals apply to the box score. Club shares use per-game averages.</p>}
    </ComparisonStats>
  );
}
