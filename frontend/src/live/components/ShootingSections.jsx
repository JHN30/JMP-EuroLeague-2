import { playerName } from "../lib/events.js";

import { compactTdClass, compactThClass } from "../lib/styles.js";
import { zoneFill } from "../lib/zoneFill.js";
import { Panel, PanelTitle } from "./ui.jsx";

const tones = ["text-primary", "text-secondary"];
const chips = ["bg-primary/15 text-primary", "bg-secondary/15 text-secondary"];

const percent = ({ made, attempted }) => (attempted ? `${((100 * made) / attempted).toFixed(1)}%` : "-");
const pair = ({ made, attempted }) => (attempted ? `${made}-${attempted}` : "-");
const best = (p) => (p.best ? `${p.best.zone} (${p.best.made}-${p.best.attempted})` : "-");

/** A value, shaded in its team's colour when it is the better one. */
function Shade({ on, side, children }) {
  return on ? <span className={`rounded-sm px-1 font-bold ${chips[side]}`}>{children}</span> : <span className="px-1">{children}</span>;
}

/** FG% shaded when better, then made-attempted in muted text. */
function FieldGoals({ value, best, side }) {
  return (
    <>
      <Shade on={best} side={side}>
        {percent(value)}
      </Shade>
      {/* Phones: under the percentage, smaller, so the table fits a 320 px screen. */}
      {value.attempted > 0 && (
        <span className="ml-1 text-base-content/60 max-sm:ml-0 max-sm:block max-sm:text-[0.7rem]/4">{pair(value)}</span>
      )}
    </>
  );
}

/** A table that scrolls sideways in its own box should it be wider than its panel (phones show one team, so they don't). */
function Scroll({ children }) {
  return <div className="overflow-x-auto">{children}</div>;
}

/** Phones show only the team the switch picks: the other team's cells are hidden below 640 px. */
const only = (side, team) => (side === team ? "" : "max-sm:hidden");
// The tables' text size, as elsewhere in the app.
const table = "w-full border-collapse whitespace-nowrap text-xs sm:text-sm";

// Figures centred under their headings, the first column (names) left.
const th = `${compactThClass} py-1.5 text-center! first:text-left!`;
const td = `${compactTdClass} py-1 text-center! first:text-left!`;
// The second header row starts under a team, so none of its cells is a first column.
const subTh = `${compactThClass} py-1.5 text-center! static! shadow-none!`;

/** A two-level header: the first column's label, then each team's code over its columns. */
function TeamHead({ first, teams, columns, team }) {
  return (
    <thead>
      <tr>
        <th rowSpan={2} className={`${th} align-bottom`}>
          {first}
        </th>
        {teams.map((t, i) => (
          <th key={t} colSpan={columns.length} className={`${th} text-center! ${tones[i]} ${only(i, team)}`}>
            {t}
          </th>
        ))}
      </tr>
      <tr>
        {teams.flatMap((t, i) =>
          columns.map((c) => (
            <th key={`${t}-${c}`} className={`${subTh} ${only(i, team)}`}>
              {c}
            </th>
          )),
        )}
      </tr>
    </thead>
  );
}

/** "Cold [bars] Hot by FG%": the zones' colour scale from 0% to 100%, a bar in each team's colour. */
export function ZoneLegend({ className = "" }) {
  return (
    <p
      className={`mt-3 ${className} flex items-center justify-center gap-2 text-[0.7rem] font-semibold text-base-content/70`}
      data-testid="zone-legend"
    >
      Cold
      <span className="grid w-24 gap-0.5" aria-hidden="true">
        {[false, true].map((away) => (
          <i
            key={String(away)}
            className="h-1.5 rounded-full"
            style={{ background: `linear-gradient(to right, ${zoneFill(0, away)}, ${zoneFill(100, away)})` }}
          />
        ))}
      </span>
      Hot by FG%
    </p>
  );
}

/** Zones grouped Paint, Mid-range, and Threes: each team's share of its located shots and FG% there. */
export function ZoneComparison({ groups, teams, team }) {
  return (
    <Panel className="lg:col-span-2">
      <div data-testid="zone-comparison">
        <PanelTitle
          title="Zone comparison"
          note="Share is the zone's part of the team's shots with a known location. Where both teams took at least 3 shots, the higher FG% is shaded in its team's colour. Zones neither team shot from are left out."
        />
        <Scroll>
          <table className={`${table} sm:min-w-[34rem]`}>
            <TeamHead first="Zone" teams={teams} columns={["Share", "FG%"]} team={team} />
            <tbody>
              {groups.map((g) => [
                <tr key={g.group}>
                  <td colSpan={5} className={`${td} micro-label pt-2.5`}>
                    {g.group}
                  </td>
                </tr>,
                ...g.rows.map((r) => (
                  <tr key={r.label} className={r.total ? "bg-base-200/60 font-bold" : undefined} data-testid="zone-row">
                    <td className={`${td} max-sm:whitespace-normal`}>{r.label}</td>
                    {r.teams.flatMap((t, i) => [
                      <td key={`s${i}`} className={`${td} ${only(i, team)}`}>
                        {t.attempted && t.share !== null ? `${t.share.toFixed(1)}%` : "-"}
                      </td>,
                      <td key={`f${i}`} className={`${td} ${only(i, team)}`}>
                        <FieldGoals value={t} best={r.better === i} side={i} />
                      </td>,
                    ])}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </Scroll>
      </div>
    </Panel>
  );
}

/** Each period's field goals and threes for both teams. */
export function QuarterShooting({ rows, teams, team }) {
  return (
    <Panel>
      <div data-testid="quarter-shooting">
        <PanelTitle title="Shooting by quarter" note="Field goals in each period; the higher FG% is shaded in its team's colour" />
        <Scroll>
          <table className={`${table} sm:min-w-[22rem]`}>
            <TeamHead first="Period" teams={teams} columns={["FG%", "3PT"]} team={team} />
            <tbody>
              {rows.map((r) => (
                <tr key={r.period} data-testid="quarter-row">
                  <td className={td}>{r.period}</td>
                  {r.teams.flatMap((t, i) => [
                    <td key={`f${i}`} className={`${td} ${only(i, team)}`}>
                      <FieldGoals value={t.fg} best={r.better === i} side={i} />
                    </td>,
                    <td key={`t${i}`} className={`${td} ${only(i, team)}`}>
                      {pair(t.three)}
                    </td>,
                  ])}
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </div>
    </Panel>
  );
}

/** Baskets and points on fast breaks, second chances, and off turnovers. */
export function PlayContext({ rows, teams, team }) {
  return (
    <Panel>
      <div data-testid="play-context">
        <PanelTitle
          title="Fast breaks, second chances, and turnovers"
          note="Made field goals only: free throws aren't counted. The more points in each context are shaded in the team's colour"
        />
        <Scroll>
          <table className={`${table} sm:min-w-[22rem]`}>
            <TeamHead first="Context" teams={teams} columns={["Baskets", "Pts"]} team={team} />
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} data-testid="context-row">
                  <td className={td}>{r.label}</td>
                  {r.teams.flatMap((t, i) => [
                    <td key={`b${i}`} className={`${td} ${only(i, team)}`}>
                      {t.baskets}
                    </td>,
                    <td key={`p${i}`} className={`${td} ${only(i, team)}`}>
                      <Shade on={r.better === i} side={i}>
                        {t.points}
                      </Shade>
                    </td>,
                  ])}
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </div>
    </Panel>
  );
}

/**
 * Both teams' shooters, side by side from lg: FG, FG%, 3PT, eFG%, and the zone each made the most from. A name is a button that shows only
 * that player's shots on the team's court (again for the whole team).
 */
export function PlayersShooting({
  lists,
  teams,
  chosen,
  onChoose,
  team,
}) {
  return (
    <Panel className="lg:col-span-2">
      <div data-testid="players-shooting">
        <PanelTitle
          title="Each player's shooting"
          note="Choose a player to show only their shots on their team's court; choose them again for the whole team"
        />
        <div className="grid gap-4 lg:grid-cols-2">
          {lists.map((list, side) => (
            <div key={side} className={`min-w-0 ${only(side, team)}`} data-testid="players-table">
              <h3 className={`mb-1 text-sm font-extrabold ${tones[side]}`}>{teams[side]}</h3>
              <Scroll>
                <table className={`${table} sm:min-w-[24rem]`}>
                  <thead>
                    <tr>
                      {["Player", "FG", "FG%", "3PT", "eFG%", "Most made from"].map((c) => (
                        <th key={c} className={`${th} last:text-left! ${c === "Most made from" || c === "FG%" ? "max-sm:hidden" : ""}`}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.player} className={chosen[side] === p.player ? "bg-base-200 font-bold" : undefined}>
                        <td className={`${td} py-0`}>
                          <button
                            type="button"
                            className="min-h-10 w-full text-left hover:underline focus-visible:outline-2 focus-visible:outline-primary xl:min-h-7"
                            aria-pressed={chosen[side] === p.player}
                            onClick={() => onChoose(side, chosen[side] === p.player ? null : p.player)}
                            data-testid="player-shooting"
                          >
                            {playerName(p.player)}
                          </button>
                          {/* Phones: where they made the most, under the name, in place of its column. */}
                          <span className="-mt-2 block pb-1 text-[0.7rem] text-base-content/60 sm:hidden">{best(p)}</span>
                        </td>
                        <td className={td}>
                          {pair(p)}
                          {/* Phones: FG% under the count, in place of its column. */}
                          <span className="block text-[0.7rem]/4 text-base-content/60 sm:hidden">{percent(p)}</span>
                        </td>
                        <td className={`${td} max-sm:hidden`}>{percent(p)}</td>
                        <td className={td}>{pair(p.three)}</td>
                        <td className={td}>{p.efg === null ? "-" : `${p.efg.toFixed(1)}%`}</td>
                        <td className={`${td} text-left! max-sm:hidden`}>{best(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroll>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}
