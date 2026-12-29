import ComparisonStatus from "./ComparisonStatus";
import AsyncState from "../lib/AsyncState";
import EmptyText from "../lib/EmptyText";
import ForfeitStatsNote from "../lib/ForfeitStatsNote";
import { formatTeamValue, UNADJUSTED_NOTE, usable, useTeamRows } from "../leaders/teamData";
import useClubEntities from "./useClubEntities";
import { TEAM_STAT_TIPS } from "./statTips";
import { STAT_FAMILY_ORDER, directionOf, placeOn, statsOfFamily } from "./teamCompare";
import ComparisonStats from "./ComparisonStats";
import { comparisonRow } from "./comparisonRow";

function comparisonGroups(rows, entityA, entityB, include) {
  return STAT_FAMILY_ORDER.map((family) => ({
    title: family,
    rows: statsOfFamily(family, include).map((stat) => {
      const side = (entity) => {
        const place = placeOn(rows, stat, entity.id);
        return { place, value: place?.value ?? null, shown: formatTeamValue(stat, place?.value, "perGame") };
      };
      return comparisonRow({
        key: stat.key,
        label: stat.label,
        tip: stat.tip ?? TEAM_STAT_TIPS[stat.key],
        direction: directionOf(stat),
        a: side(entityA),
        b: side(entityB),
      });
    }).filter((row) => row.a.place || row.b.place),
  })).filter((group) => group.rows.length > 0);
}

function sample(entity, games) {
  if (games == null) return `${entity.label} game count unavailable`;
  return `${entity.label} ${games} ${Number(games) === 1 ? "game" : "games"}`;
}

function postseasonStats(rows, entityA, entityB) {
  if (!rows.length) return null;
  const games = (entity) => rows.find((row) => row.clubCode === entity.id)?.advanced.gamesPlayed;
  return {
    groups: comparisonGroups(rows, entityA, entityB, (stat) => stat.needs === "advanced"),
    heading: (
      <div className="mb-3">
        <h2 className="panel-title">Postseason ratings</h2>
        <p className="text-sm">These ratings cover the full postseason. The phase tally above excludes them.</p>
        <p className="muted text-sm">
          {sample(entityA, games(entityA))} · {sample(entityB, games(entityB))} · {rows.length} postseason clubs
        </p>
      </div>
    ),
  };
}

export default function CompareTeamStats({ seasonCode, phaseCode, phaseName, entityA: pickedA, entityB: pickedB }) {
  const [entityA, entityB] = useClubEntities(seasonCode, pickedA, pickedB);
  const source = useTeamRows(seasonCode, phaseCode, { separatePostseason: true });
  if (source.isLoading) return <ComparisonStats key={phaseCode} loading />;
  if (source.isError) return <AsyncState status="error" message="Could not load the comparison." onRetry={source.refetch} />;

  const rowA = source.rows.find((row) => row.clubCode === entityA.id);
  const rowB = source.rows.find((row) => row.clubCode === entityB.id);
  if (!rowA || !rowB) return <EmptyText>These clubs have no statistics in this phase yet.</EmptyText>;

  const groups = comparisonGroups(source.rows, entityA, entityB, (stat) => usable(stat, source));
  const all = groups.flatMap((group) => group.rows);
  const count = (side) => all.filter((row) => row.better === side).length;
  const level = count("level");

  const side = (entity) => ({ name: entity.label, short: entity.tvCode ?? entity.id });
  return (
    <>
      <ComparisonStats key={phaseCode} groups={groups} unit="clubs"
        pair={{ a: side(entityA), b: side(entityB) }}
        postseason={postseasonStats(source.postseasonRows, entityA, entityB)}>
        <div className="stat-context">
          <ComparisonStatus ratings={source.phaseRatings} standings={source.phaseStandings}>
            <p data-testid="stats-summary">
              <b>{entityA.label}</b> better on <b>{count("a")}</b>
              {" · "}<b>{entityB.label}</b> better on <b>{count("b")}</b>
              {level ? ` · ${level} level` : ""}
            </p>
          </ComparisonStatus>
          <p className="muted">{phaseName} · Per game · {sample(entityA, rowA.stats.gamesPlayed)} · {sample(entityB, rowB.stats.gamesPlayed)}</p>
        </div>
        <ForfeitStatsNote seasonCode={seasonCode} phaseCode={phaseCode} clubCodes={[entityA.id, entityB.id]} className="muted text-sm" />
        {source.unadjusted && <p className="muted text-sm">{UNADJUSTED_NOTE}</p>}
      </ComparisonStats>
      <ComparisonStatus postseason={source.postseasonRatings} />
      <p className="muted mt-3 text-sm">Ranks among {source.rows.length} clubs in the selected phase. Overtime included.</p>
    </>
  );
}
