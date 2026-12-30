import { formatCount, formatDecimal, formatMissing, formatPercentage, formatPeriod } from "../lib/format";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { shotZone } from "../lib/shotZones";
import { displayName } from "../lib/playerName";
import { periodNumberForMinute, teamName } from "./gameUtils";
import { sideStart } from "./shootingControls";
import { Better, Pair, RateCell, ScrollRegion, SideName } from "./TeamShotTable";
import { MIN_HIGHLIGHT_ATTEMPTS } from "./ZoneComparison";

// The Shooting tab's tables under the zone comparison: by quarter, by play context and by player. Each is given the shots
// the tab's filters leave, except the filter that is its own dimension (the quarter table ignores the period, and so on).

const isMade = (shot) => shot.actionCode.endsWith("M");
const isThree = (shot) => shot.actionCode.startsWith("3");

function shotCounts(shots) {
  const made = shots.filter(isMade);
  return { attempts: shots.length, made: made.length, points: made.reduce((sum, shot) => sum + Number(shot.points ?? (isThree(shot) ? 3 : 2)), 0) };
}

const fgPct = (counts) => (counts.attempts > 0 ? (counts.made / counts.attempts) * 100 : null);

// The index of the side with the higher FG%, or -1 when either side is below the attempts minimum or they are level.
function betterShooter(sides) {
  if (sides.some((counts) => counts.attempts < MIN_HIGHLIGHT_ATTEMPTS)) return -1;
  const [first, second] = sides.map(fgPct);
  if (first === second) return -1;
  return first > second ? 0 : 1;
}

// A two-sided table: one heading, a cue when a filter doesn't reach the table (it is the
// table's own dimension), and row headers. `columns` are the two columns under each side and `rows` hold their cells.
function TeamComparisonTable({ title, first, teams, columns, rows, cue, note }) {
  return (
    <Panel as="section" className="shot-panel">
      <PanelHeader title={title} />
      {cue ? <p className="muted mb-3 text-xs">{cue}</p> : null}
      {rows.length === 0 ? (
        <p className="muted text-sm">No attempts match these filters.</p>
      ) : (
        <ScrollRegion label={title}>
          <table className="shot-table">
            <thead>
              <tr>
                <th rowSpan={2} scope="col">{first}</th>
                {teams.map((team, teamIndex) => (
                  <th key={team?.clubCode ?? "tbd"} colSpan={columns.length} scope="colgroup" className={`side-heading${sideStart(teamIndex)}`}>
                    <SideName team={team} />
                  </th>
                ))}
              </tr>
              <tr>
                {teams.flatMap((team, teamIndex) =>
                  columns.map(({ key, label }, index) => (
                    <th key={`${team?.clubCode}-${key}`} scope="col" className={`text-right${index === 0 ? sideStart(teamIndex) : ""}`}>
                      {label}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, label, cells }) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  {cells}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
      {note ? <p className="muted mt-3 text-xs">{note}</p> : null}
    </Panel>
  );
}

// FG% and 3PT per period for each team, over the shots the other filters leave. `ignoredFilter` names
// the chosen period this table doesn't follow.
export function ShootingByQuarter({ shots, localTeam, roadTeam, ignoredFilter = null }) {
  const teams = [localTeam, roadTeam];
  const periods = [...new Set(shots.map((shot) => periodNumberForMinute(shot.minute)))].sort((a, b) => a - b);
  const countsFor = (team, period, test = () => true) =>
    shotCounts(shots.filter((shot) => shot.clubCode === team?.clubCode && periodNumberForMinute(shot.minute) === period && test(shot)));

  const rows = periods.map((period) => {
    const fg = teams.map((team) => countsFor(team, period));
    const better = betterShooter(fg);
    return {
      key: period,
      label: period === 0 ? "Not recorded" : formatPeriod(period),
      cells: teams.flatMap((team, teamIndex) => {
        const threes = countsFor(team, period, isThree);
        return [
          <RateCell key={`${team?.clubCode}-fg`} {...fg[teamIndex]} better={better === teamIndex} teamIndex={teamIndex} className={sideStart(teamIndex)} />,
          <td key={`${team?.clubCode}-3`} className="text-right tabular-nums">
            {threes.attempts === 0 ? formatMissing(null) : `${threes.made}-${threes.attempts}`}
          </td>,
        ];
      }),
    };
  });
  return (
    <TeamComparisonTable
      title="Shooting by quarter"
      first="Period"
      teams={teams}
      columns={[{ key: "fg", label: <Pair value="FG%" detail="FG" /> }, { key: "3", label: "3PT" }]}
      rows={rows}
      cue={ignoredFilter ? `Shows every period, not only ${ignoredFilter}.` : null}
    />
  );
}

const PLAY_CONTEXTS = [
  { key: "fastbreak", label: "Fast breaks", test: (shot) => shot.fastbreak },
  { key: "secondChance", label: "Second chances", test: (shot) => shot.secondChance },
  { key: "offTurnover", label: "Off turnovers", test: (shot) => shot.pointsOffTurnover },
];

// How each team scored on fast breaks, second chances and after the opponent's turnovers: the baskets and the points they
// were worth, over the shots the other filters leave. The feed marks only made baskets with their context, so a miss is
// never in one and an FG% here would always be 100%.
// `countScale` multiplies each side's baskets and points (the player page shows them per game). Without `roadReady` the road
// side's shots are not in yet: its cells are dashes, not zeros, and neither side is shaded.
export function PlayContextComparison({ shots, localTeam, roadTeam, countScale = [1, 1], ignoredFilter = null, roadReady = true }) {
  const teams = [localTeam, roadTeam];
  const perGame = countScale.some((scale) => scale !== 1);
  const format = (value, teamIndex) => (teamIndex === 1 && !roadReady ? formatMissing(null) : perGame ? formatDecimal(value, 1) : formatCount(value));
  const rows = PLAY_CONTEXTS.map((context) => {
    const counts = teams.map((team, teamIndex) => {
      const { made, points } = shotCounts(shots.filter((shot) => shot.clubCode === team?.clubCode && context.test(shot) && isMade(shot)));
      return { made: made * countScale[teamIndex], points: points * countScale[teamIndex] };
    });
    return {
      key: context.key,
      label: context.label,
      cells: teams.flatMap((team, teamIndex) => [
        <td key={`${team?.clubCode}-made`} className={`text-right tabular-nums${sideStart(teamIndex)}`}>
          {format(counts[teamIndex].made, teamIndex)}
        </td>,
        <td key={`${team?.clubCode}-pts`} className="text-right tabular-nums">
          <Better better={roadReady && counts[teamIndex].points > counts[1 - teamIndex].points} teamIndex={teamIndex} word="more">
            {format(counts[teamIndex].points, teamIndex)}
          </Better>
        </td>,
      ]),
    };
  });
  return (
    <TeamComparisonTable
      title="Scoring by play context"
      first="Context"
      teams={teams}
      columns={[{ key: "made", label: "Baskets" }, { key: "pts", label: "Pts" }]}
      rows={shots.length === 0 ? [] : rows}
      cue={ignoredFilter ? `Shows every context, not only ${ignoredFilter.toLowerCase()}.` : null}
      note={`${perGame ? "Per game. " : ""}Made field goals only, without free throws. The side with more points is shaded.`}
    />
  );
}

// The zone a player made the most shots from; a tie goes to the better FG% there, then to the zone list's order.
function bestZone(shots) {
  const byZone = new Map();
  for (const shot of shots) {
    const zone = shotZone(shot);
    if (!zone) continue;
    const entry = byZone.get(zone) ?? { zone, made: 0, attempts: 0 };
    entry.attempts += 1;
    if (isMade(shot)) entry.made += 1;
    byZone.set(zone, entry);
  }
  return [...byZone.values()].filter((entry) => entry.made > 0).sort((a, b) => b.made - a.made || b.made / b.attempts - a.made / a.attempts)[0] ?? null;
}

// "104-232 (44.8%)": the count over its percentage where the table is narrow.
function MadeOf({ counts }) {
  return (
    <td className="text-right tabular-nums">
      {counts.attempts === 0 ? (
        <Pair value={formatMissing(null)} detail="" />
      ) : (
        <Pair value={`${counts.made}-${counts.attempts}`} detail={`(${formatPercentage(fgPct(counts))})`} />
      )}
    </td>
  );
}

function TeamPlayers({ label, shots, activePlayer, onSelectPlayer }) {
  const players = [...new Map(shots.map((shot) => [shot.personCode, shot.playerName])).entries()]
    .filter(([code]) => code)
    .map(([code, name]) => {
      const own = shots.filter((shot) => shot.personCode === code);
      const all = shotCounts(own);
      const threes = shotCounts(own.filter(isThree));
      return { code, name: displayName(name), own, all, threes, efg: all.attempts > 0 ? ((all.made + 0.5 * threes.made) / all.attempts) * 100 : null };
    })
    .sort((a, b) => b.all.attempts - a.all.attempts || b.all.made - a.all.made || a.name.localeCompare(b.name));

  if (players.length === 0) return <p className="muted text-sm">No attempts match these filters.</p>;
  return (
    <ScrollRegion label={label}>
      <table className="shot-table player-table">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col" className="text-right"><Pair value="FG" detail="" /></th>
            <th scope="col" className="text-right"><Pair value="3PT" detail="" /></th>
            <th scope="col" className="text-right">eFG%</th>
            <th scope="col" className="most-made">Most made from</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player) => {
            const active = player.code === activePlayer;
            const best = bestZone(player.own);
            // The count never breaks at its hyphen.
            const zone = best ? <>{best.zone} <span className="whitespace-nowrap">({best.made}-{best.attempts})</span></> : formatMissing(null);
            return (
              <tr key={player.code} className={active ? "is-active" : undefined}>
                <th scope="row">
                  {onSelectPlayer ? (
                    <button
                      type="button"
                      aria-pressed={active}
                      className={`link link-hover text-left ${active ? "font-bold" : ""}`}
                      onClick={() => onSelectPlayer(active ? "all" : player.code)}
                    >
                      {player.name}
                    </button>
                  ) : (
                    player.name
                  )}
                  <span className="most-made-tucked">
                    <span className="sr-only">Most made from </span>
                    {zone}
                  </span>
                </th>
                <MadeOf counts={player.all} />
                <MadeOf counts={player.threes} />
                <td className="text-right tabular-nums">{formatPercentage(player.efg)}</td>
                <td className="most-made">{zone}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

// Every player who took a shot, by team, most attempts first, for the sides in `teamIndexes` (the team page's opponents have
// no table). With `onSelectPlayer(teamIndex, code)` a name picks that player on their team's court, and again the whole team;
// `activePlayers` holds each side's choice. The team page has no player filter, so its names are plain text.
export function PlayerShooting({ shots, localTeam, roadTeam, activePlayers = [], onSelectPlayer = null, teamIndexes = [0, 1] }) {
  const teams = [localTeam, roadTeam];
  return (
    <div>
      <div className={teamIndexes.length > 1 ? "team-shooting-pair" : undefined}>
        {teamIndexes.map((index) => {
          const team = teams[index];
          return (
            <Panel as="section" key={team?.clubCode ?? index} className="shot-panel">
              <PanelHeader title="Each player's shooting" trailing={<span className="text-sm font-semibold"><SideName team={team} /></span>} />
              <TeamPlayers
                label={`Each player's shooting, ${teamName(team)}`}
                shots={shots.filter((shot) => shot.clubCode === team?.clubCode)}
                activePlayer={activePlayers[index]}
                onSelectPlayer={onSelectPlayer ? (code) => onSelectPlayer(index, code) : null}
              />
            </Panel>
          );
        })}
      </div>
      {onSelectPlayer ? <p className="muted mt-2 text-xs">Choose a name to show only that player on their team's court.</p> : null}
    </div>
  );
}
