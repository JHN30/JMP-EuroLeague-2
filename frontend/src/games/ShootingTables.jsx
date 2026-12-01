import { formatCount, formatDecimal, formatMissing, formatPercentage, formatPeriod } from "../lib/format";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { shotZone } from "../lib/shotZones";
import { periodNumberForMinute } from "./gameUtils";
import { MIN_HIGHLIGHT_ATTEMPTS, TeamHeading } from "./ZoneComparison";

// The Shooting tab's tables under the zone comparison: by quarter, by play context and by player. Each is given the shots
// the tab's filters leave, except the filter that is its own dimension (the quarter table ignores the period, and so on).

const isMade = (shot) => shot.actionCode.endsWith("M");
const isThree = (shot) => shot.actionCode.startsWith("3");

// The two teams' own colours, as on the shot map and the zone comparison.
const TEAM_SHADES = ["bg-primary/15 text-primary", "bg-secondary/15 text-secondary"];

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

// "52.9%" over "9-17" on a phone, and beside it from sm, where the count has a fixed slot so every percentage lines up (a
// missing one too). The percentage is shaded in the team's colour when it is the better one.
const COUNT_SLOT = "muted ml-2 text-xs max-sm:ml-0 max-sm:block sm:inline-block sm:min-w-[2.75rem] sm:text-right";

function FgCell({ counts, better, teamIndex }) {
  if (counts.attempts === 0) {
    return (
      <td className="text-right tabular-nums">
        <span className="inline-block px-1">{formatMissing(null)}</span>
        <span className={COUNT_SLOT} />
      </td>
    );
  }
  return (
    <td className="text-right tabular-nums">
      <span className={`inline-block rounded px-1${better ? ` font-bold ${TEAM_SHADES[teamIndex]}` : ""}`}>
        {formatPercentage(fgPct(counts))}
        {better ? <span className="sr-only"> (higher)</span> : null}
      </span>
      <span className={COUNT_SLOT}>
        {counts.made}-{counts.attempts}
      </span>
    </td>
  );
}

const TABLE = "table table-sm w-full max-sm:[&_td]:px-1 max-sm:[&_th]:px-1 max-sm:[&_td]:text-xs [&_td]:py-1.5 [&_th]:py-1.5";

function TeamHeaderRow({ teams, columns }) {
  return (
    <>
      <tr>
        <th rowSpan={2}>{columns.first}</th>
        {teams.map((team) => (
          <th key={team?.clubCode ?? "tbd"} colSpan={columns.each.length} className="text-center">
            <TeamHeading team={team} />
          </th>
        ))}
      </tr>
      <tr>
        {teams.flatMap((team) =>
          columns.each.map((label) => (
            <th key={`${team?.clubCode}-${label}`} className="text-right">
              {label}
            </th>
          )),
        )}
      </tr>
    </>
  );
}

// FG% and 3PT per period for each team, over the shots the other filters leave.
export function ShootingByQuarter({ shots, localTeam, roadTeam }) {
  const teams = [localTeam, roadTeam];
  const periods = [...new Set(shots.map((shot) => periodNumberForMinute(shot.minute)))].sort((a, b) => a - b);
  const countsFor = (team, period, test = () => true) =>
    shotCounts(shots.filter((shot) => shot.clubCode === team?.clubCode && periodNumberForMinute(shot.minute) === period && test(shot)));

  return (
    <Panel className="p-3 sm:p-4">
      <PanelHeader kicker="BY QUARTER" title="Shooting by quarter" compact />
      {periods.length === 0 ? (
        <p className="muted text-sm">No shots match these filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <TeamHeaderRow teams={teams} columns={{ first: "Period", each: ["FG%", "3PT"] }} />
            </thead>
            <tbody>
              {periods.map((period) => {
                const fg = teams.map((team) => countsFor(team, period));
                const better = betterShooter(fg);
                return (
                  <tr key={period}>
                    <td>{formatPeriod(period)}</td>
                    {teams.flatMap((team, teamIndex) => {
                      const threes = countsFor(team, period, isThree);
                      return [
                        <FgCell key={`${team?.clubCode}-fg`} counts={fg[teamIndex]} better={better === teamIndex} teamIndex={teamIndex} />,
                        <td key={`${team?.clubCode}-3`} className="text-right tabular-nums">
                          {threes.attempts === 0 ? formatMissing(null) : `${threes.made}-${threes.attempts}`}
                        </td>,
                      ];
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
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
// `countScale` multiplies each side's baskets and points (the player Shooting tab shows them per game).
export function PlayContextComparison({ shots, localTeam, roadTeam, countScale = [1, 1] }) {
  const teams = [localTeam, roadTeam];
  return (
    <Panel className="p-3 sm:p-4">
      <PanelHeader kicker="PLAY CONTEXT" title="Fast breaks, second chances and turnovers" compact />
      <div className="overflow-x-auto">
        <table className={TABLE}>
          <thead>
            <TeamHeaderRow teams={teams} columns={{ first: "Context", each: ["Baskets", "Pts"] }} />
          </thead>
          <tbody>
            {PLAY_CONTEXTS.map((context) => {
              const counts = teams.map((team, teamIndex) => {
                const raw = shotCounts(shots.filter((shot) => shot.clubCode === team?.clubCode && context.test(shot) && isMade(shot)));
                return { made: raw.made * countScale[teamIndex], points: raw.points * countScale[teamIndex] };
              });
              const morePoints = counts[0].points === counts[1].points ? -1 : counts[0].points > counts[1].points ? 0 : 1;
              return (
                <tr key={context.key}>
                  <td>{context.label}</td>
                  {teams.flatMap((team, teamIndex) => [
                    <td key={`${team?.clubCode}-made`} className="text-right tabular-nums">
                      {countScale[teamIndex] === 1 ? formatCount(counts[teamIndex].made) : formatDecimal(counts[teamIndex].made, 1)}
                    </td>,
                    <td key={`${team?.clubCode}-pts`} className="text-right tabular-nums">
                      <span className={`inline-block rounded px-1${morePoints === teamIndex ? ` font-bold ${TEAM_SHADES[teamIndex]}` : ""}`}>
                        {countScale[teamIndex] === 1 ? formatCount(counts[teamIndex].points) : formatDecimal(counts[teamIndex].points, 1)}
                        {morePoints === teamIndex ? <span className="sr-only"> (more)</span> : null}
                      </span>
                    </td>,
                  ])}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted mt-2 text-xs">Made field goals only: free throws aren't counted. The more points in each context are shaded in the team's colour.</p>
    </Panel>
  );
}

// The zone a player made the most shots from; a tie goes to the better FG% there, then to the zone list's order.
function mostMadeZone(shots) {
  const byZone = new Map();
  for (const shot of shots) {
    const zone = shotZone(shot);
    if (!zone) continue;
    const entry = byZone.get(zone) ?? { zone, made: 0, attempts: 0 };
    entry.attempts += 1;
    if (isMade(shot)) entry.made += 1;
    byZone.set(zone, entry);
  }
  const best = [...byZone.values()].filter((entry) => entry.made > 0).sort((a, b) => b.made - a.made || b.made / b.attempts - a.made / a.attempts)[0];
  return best ? `${best.zone} (${best.made}-${best.attempts})` : formatMissing(null);
}

function TeamPlayers({ team, shots, activePlayer, onSelectPlayer }) {
  const players = [...new Map(shots.map((shot) => [shot.personCode, shot.playerName])).entries()]
    .filter(([code]) => code)
    .map(([code, name]) => {
      const own = shots.filter((shot) => shot.personCode === code);
      const all = shotCounts(own);
      const threes = shotCounts(own.filter(isThree));
      const efg = all.attempts > 0 ? ((all.made + 0.5 * threes.made) / all.attempts) * 100 : null;
      return { code, name, own, all, threes, efg };
    })
    .sort((a, b) => b.all.attempts - a.all.attempts || b.all.made - a.all.made || (a.name ?? "").localeCompare(b.name ?? ""));

  return (
    <Panel className="p-3 sm:p-4">
      <div className="mb-2 font-semibold">
        <TeamHeading team={team} />
      </div>
      {players.length === 0 ? (
        <p className="muted text-sm">No shots match these filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                <th>Player</th>
                <th className="text-right">FG</th>
                <th className="text-right">FG%</th>
                <th className="text-right">3PT</th>
                <th className="text-right">eFG%</th>
                <th className="max-sm:hidden">Most made from</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => {
                const active = player.code === activePlayer;
                return (
                  <tr key={player.code} className={active ? "bg-primary/10" : undefined}>
                    <td>
                      {onSelectPlayer ? (
                        <button
                          type="button"
                          aria-pressed={active}
                          className={`link text-left link-hover ${active ? "font-bold text-primary" : ""}`}
                          onClick={() => onSelectPlayer(active ? "all" : player.code)}
                        >
                          {player.name}
                        </button>
                      ) : (
                        player.name
                      )}
                    </td>
                    <td className="text-right tabular-nums">
                      {player.all.made}-{player.all.attempts}
                    </td>
                    <td className="text-right tabular-nums">{formatPercentage(fgPct(player.all))}</td>
                    <td className="text-right tabular-nums">{player.threes.attempts === 0 ? formatMissing(null) : `${player.threes.made}-${player.threes.attempts}`}</td>
                    <td className="text-right tabular-nums">{formatPercentage(player.efg)}</td>
                    <td className="text-xs max-sm:hidden">{mostMadeZone(player.own)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// Every player who took a shot, by team, most attempts first. A name picks that player in their team's player filter
// (again: the whole team); `activePlayers` and `onSelectPlayer(teamIndex, code)` are per team, home first. `teamIndexes`
// (the team page's opponents side has no table) lists the sides that get one, and `selectableTeams` the sides whose names
// pick a player (the team page has no player filter, so its names are plain text).
export function PlayerShooting({ shots, localTeam, roadTeam, activePlayers, onSelectPlayer, teamIndexes = [0, 1], selectableTeams = [0, 1] }) {
  const teams = [localTeam, roadTeam];
  const selectable = teamIndexes.some((index) => selectableTeams.includes(index));
  return (
    <section>
      <PanelHeader kicker="PLAYERS" title="Each player's shooting" compact />
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 ${teamIndexes.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {teamIndexes.map((index) => (
          <TeamPlayers
            key={teams[index]?.clubCode ?? index}
            team={teams[index]}
            shots={shots.filter((shot) => shot.clubCode === teams[index]?.clubCode)}
            activePlayer={activePlayers[index]}
            onSelectPlayer={selectableTeams.includes(index) ? (code) => onSelectPlayer(index, code) : null}
          />
        ))}
      </div>
      {selectable ? (
        <p className="muted mt-2 text-xs">Choose a player to show only their shots on their team's court above; choose them again for the whole team.</p>
      ) : null}
    </section>
  );
}
