import { formatPercentage } from "../lib/format";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { countWithoutLocation, summarizeZones } from "../lib/shotZones";
import { sideStart } from "./shootingControls";
import { Pair, RateCell, ScrollRegion, SideName } from "./TeamShotTable";

const DASH = "—";

// Below this many attempts on either side a better FG% is luck, so neither side is highlighted (here and in the tables under it).
export const MIN_HIGHLIGHT_ATTEMPTS = 3;

// The index of the team with the higher FG% in a zone or group, or -1 when a team has fewer than the highlight minimum of
// attempts there (one make in one shot says little) or they are level.
function betterTeam(lines) {
  if (lines.some((row) => !row || row.attempts < MIN_HIGHLIGHT_ATTEMPTS)) return -1;
  const [first, second] = lines.map((row) => row.made / row.attempts);
  if (first === second) return -1;
  return first > second ? 0 : 1;
}

// The zones in three groups, each closed by its subtotal. Backcourt heaves count with the threes.
const ZONE_GROUPS = [
  { title: "Paint", zones: ["Restricted area", "In the paint"] },
  {
    title: "Mid-range",
    zones: ["Left corner mid-range", "Left wing mid-range", "Central mid-range", "Right wing mid-range", "Right corner mid-range"],
  },
  { title: "Threes", zones: ["Left corner 3", "Left wing 3", "Top of the key 3", "Right wing 3", "Right corner 3", "Deep 3", "Backcourt"] },
];

const sumRows = (rows) => rows.reduce((sum, row) => ({ attempts: sum.attempts + row.attempts, made: sum.made + row.made }), { attempts: 0, made: 0 });

const MID_RANGE = " mid-range";
const zoneLabel = (zone) =>
  zone.endsWith(MID_RANGE) ? (
    <>
      {zone.slice(0, -MID_RANGE.length)}
      <span className="zone-suffix">{MID_RANGE}</span>
    </>
  ) : (
    zone
  );

// One line of the table, a zone or a group's subtotal: the label is a row header and the counts have a column of their own where there is room.
function ZoneRow({ label, lines, teams, subtotal = false }) {
  const better = betterTeam(lines);
  return (
    <tr className={subtotal ? "zone-total" : undefined}>
      <th scope="row">{label}</th>
      {teams.flatMap(({ team, located }, teamIndex) => {
        const { attempts = 0, made = 0 } = lines[teamIndex] ?? {};
        return [
          <td key={`${team?.clubCode}-share`} className={`text-right tabular-nums${sideStart(teamIndex)}`}>
            {attempts > 0 ? formatPercentage((attempts / located) * 100) : DASH}
          </td>,
          <RateCell key={`${team?.clubCode}-fg`} made={made} attempts={attempts} better={better === teamIndex} teamIndex={teamIndex} />,
        ];
      })}
    </tr>
  );
}

function ZoneTable({ teams, groups, unlocated }) {
  if (groups.length === 0 && !unlocated) return <p className="muted text-sm">No attempts match these filters.</p>;
  return (
    <>
      <p className="muted mb-3 text-xs">
        Share is the part of a side's attempts with a known location. The higher FG% is shaded where both sides took at least{" "}
        {MIN_HIGHLIGHT_ATTEMPTS} shots.
      </p>
      <ScrollRegion label="Zone comparison">
        <table className="shot-table zone-table">
          <thead>
            <tr>
              <th rowSpan={2} scope="col">Zone</th>
              {teams.map(({ team }, teamIndex) => (
                <th key={team?.clubCode ?? "tbd"} colSpan={2} scope="colgroup" className={`side-heading${sideStart(teamIndex)}`}>
                  <SideName team={team} />
                </th>
              ))}
            </tr>
            <tr>
              {teams.flatMap(({ team }, teamIndex) => [
                <th key={`${team?.clubCode}-share`} scope="col" className={`text-right${sideStart(teamIndex)}`}>Share</th>,
                <th key={`${team?.clubCode}-fg`} scope="col" className="text-right"><Pair value="FG%" detail="FG" /></th>,
              ])}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.title}>
              <tr>
                <th colSpan={5} scope="rowgroup" className="zone-group">
                  <span className="micro-label">{group.title}</span>
                </th>
              </tr>
              {group.zones.map((zone) => (
                <ZoneRow key={zone} label={zoneLabel(zone)} lines={teams.map(({ rows }) => rows.get(zone))} teams={teams} />
              ))}
              <ZoneRow
                label={`${group.title} total`}
                lines={teams.map(({ rows }) => sumRows(group.zones.map((zone) => rows.get(zone))))}
                teams={teams}
                subtotal
              />
            </tbody>
          ))}
          {unlocated ? (
            <tbody>
              <tr>
                <th scope="row">Location unknown</th>
                {teams.map(({ team, unlocated: count }, teamIndex) => (
                  <td key={team?.clubCode ?? teamIndex} colSpan={2} className={`text-right tabular-nums${sideStart(teamIndex)}`}>
                    {count === 0 ? DASH : `${count} ${count === 1 ? "attempt" : "attempts"}`}
                  </td>
                ))}
              </tr>
            </tbody>
          ) : null}
        </table>
      </ScrollRegion>
    </>
  );
}

// Each team's share of its located shots and FG% in every zone, for the shots it is given, in three groups with their
// subtotals. A zone neither team shot from is left out, and so is a group with no shots at all; shots without a usable
// location only show in the last row, when there are any.
export default function ZoneComparison({ localTeam, roadTeam, shots }) {
  const teams = [localTeam, roadTeam].map((team) => {
    const own = shots.filter((shot) => shot.clubCode === team?.clubCode);
    const rows = new Map(summarizeZones(own).map((row) => [row.zone, row]));
    const located = [...rows.values()].reduce((sum, row) => sum + row.attempts, 0);
    return { team, rows, located, unlocated: countWithoutLocation(own) };
  });
  const groups = ZONE_GROUPS.map((group) => ({
    ...group,
    zones: group.zones.filter((zone) => teams.some(({ rows }) => rows.get(zone)?.attempts > 0)),
  })).filter((group) => group.zones.length > 0);
  const unlocated = teams.some((team) => team.unlocated > 0);

  return (
    <Panel as="section" className="shot-panel">
      <PanelHeader title="Zone comparison" />
      <ZoneTable teams={teams} groups={groups} unlocated={unlocated} />
    </Panel>
  );
}
