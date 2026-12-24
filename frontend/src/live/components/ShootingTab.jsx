import { useState } from "react";

import { FIT_SCREEN_WIDTH } from "../lib/court.js";
import { playerName } from "../lib/events.js";
import { lagging } from "../lib/sources.js";
import {
  areaRows,
  chartShots,
  fieldGoalCounts,
  freeThrows,
  playContext,
  playerShooting,
  quarterShooting,
  selectShots,
  shooters,
  shootingFigures,
  shotPeriods,
  zoneComparison,

} from "../lib/shots.js";
import { switchClass, toggleClass } from "../lib/styles.js";
import { sideCodes } from "../lib/teams.js";
import { countWithoutLocation, hasLocation, isFieldGoal, summarizeZones } from "../lib/zones.js";
import { Compare } from "./charts.jsx";
import { PlayContext, PlayersShooting, QuarterShooting, ZoneComparison, ZoneLegend } from "./ShootingSections.jsx";
import { ShotCourt } from "./ShotCourt.jsx";
import { TeamShooting } from "./TeamShooting.jsx";
import { Empty, Panel, PanelTitle } from "./ui.jsx";
import { ZoneCourt } from "./ZoneCourt.jsx";

const shootingViews = ["Zones", "Chart"];

/** The filters and picks of one game: period, each team's player, the team shown on phones, and the picked shot. */

const tones = ["text-primary", "text-secondary"];

const ratio = ({ made, attempted }) => (attempted ? `${Math.round((100 * made) / attempted)}%` : "-");

/**
 * One team's shooters as a small table: name, FG, FG %, and 3PT. The first row is the team ("All players"); every row is
 * a button that shows only that player's shots on the team's court, or all of them again.
 */
function ShooterTable({
  side,
  code,
  list,
  total,
  chosen,
  onChoose,
}) {
  const columns = "grid grid-cols-[minmax(0,1fr)_2.75rem_2.25rem_2.25rem] items-center gap-x-2";
  const row = `${columns} min-h-10 w-full min-w-0 rounded-field px-1.5 py-px text-left text-xs leading-[1.125rem] tabular-nums xl:min-h-0 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-base-200 aria-pressed:font-bold`;
  const cells = (s) => (
    <>
      <span className="text-right">
        {s.made}/{s.attempted}
      </span>
      <span className="text-right">{ratio(s)}</span>
      <span className="text-right">
        {s.three.made}/{s.three.attempted}
      </span>
    </>
  );
  return (
    <div className="min-w-0" role="group" aria-label={`${code} shooters`} data-testid="shooter-list">
      <div
        className={`${columns} px-1.5 text-right text-[0.6rem] font-extrabold uppercase tracking-[0.1em] text-base-content/60`}
        aria-hidden="true"
      >
        <span />
        <span>FG</span>
        <span>FG%</span>
        <span>3PT</span>
      </div>
      <button type="button" className={`${row} font-semibold ${tones[side]}`} aria-pressed={!chosen} onClick={() => onChoose(null)}>
        <span className="truncate">{code} · All players</span>
        {cells(total)}
      </button>
      {list.map((s) => (
        <button
          type="button"
          key={s.player}
          className={`${row}${s.attempted ? "" : " text-base-content/40"}`}
          aria-pressed={chosen === s.player}
          onClick={() => onChoose(chosen === s.player ? null : s.player)}
          data-testid="shooter"
          data-player={s.player}
        >
          <span className="truncate" title={playerName(s.player)}>
            {playerName(s.player)}
          </span>
          {cells(s)}
        </button>
      ))}
    </div>
  );
}

/** PAR | CZV: which team's court (phones) and shooters (every width) show. */
function TeamSwitch({
  teams,
  team,
  onTeam,
  className,
}) {
  return (
    <div className={`${switchClass} ${className}`} role="group" aria-label="Team" data-testid="shooting-team">
      {([0, 1]).map((i) => (
        <button className={toggleClass} aria-pressed={team === i} key={i} onClick={() => onTeam(i)}>
          {teams[i]}
        </button>
      ))}
    </div>
  );
}

/**
 * The Shooting tab, also the dashboard's Shooting detail view: zone heat maps or the shot chart behind a switch, home
 * and away courts either side of a centre column (shooting by area, then one team's shooters behind a team switch). A
 * period filter acts on both courts, a player filter on that player's court; phones show one court, the one the team
 * switch picks. In Chart a shot can be picked to name it under its court. All of it resets when another game opens.
 */
export function Shooting({ game, view, onView, boxLate }) {
  const fresh = {
    key: game.key,
    period: null,
    players: [null, null],
    team: 0,
    shot: null,
  };
  const [choice, setChoice] = useState(fresh);
  const h = game.sides;
  const fieldGoals = (game.data.points ?? []).filter(isFieldGoal);
  const periods = shotPeriods(fieldGoals);
  const codes = [h?.homeCode ?? "", h?.awayCode ?? ""];
  const teams = sideCodes(h);
  const lists = codes.map((code) => shooters(fieldGoals, code, null));

  // A choice belongs to one game; after a seek back, a period or player not reached yet counts as no choice.
  const own = choice.key === game.key ? choice : fresh;
  const period = own.period && periods.includes(own.period) ? own.period : null;
  const players = own.players.map((p, i) => (p && lists[i].some((s) => s.player === p) ? p : null));
  const team = own.team;
  // Any other change clears the picked shot.
  const update = (next) => setChoice({ key: game.key, period, players, team, shot: null, ...next });
  const choosePlayer = (side, player) =>
    update({
      players: (side ? [players[0], player] : [player, players[1]]),
    });

  const chosen = codes.map((code, i) => selectShots(fieldGoals, code, period, players[i]));
  const teamShots = codes.map((code) => selectShots(fieldGoals, code, period, null));
  const byPeriod = teamShots.map((shots) => shots.filter(hasLocation));
  const centreLists = codes.map((code) => shooters(fieldGoals, code, period));
  const markers = chosen.map((shots) => (h ? chartShots(shots, h) : []));
  const picked = view === "Chart" ? markers.flat().find((m) => m.id === own.shot) : undefined;
  const missing = countWithoutLocation(chosen.flat());
  // The totals normally come from the box score. While it is late or absent, count the shots on the court instead.
  const counted = boxLate || !game.data.boxscore;
  // A count needs every play so far.
  const plays = game.partial ? [] : game.data.playbyplay?.plays;
  const freeThrowsLate = (counted || period || players.some(Boolean)) && plays?.length > 0 && game.playsLate;

  const selection = [period, ...players.map((p, i) => p && `${playerName(p)} (${teams[i]})`)].filter(Boolean).join(", ");
  const note = [
    view === "Zones" ? "Field goals by zone, free throws excluded" : "Field goals at their recorded position, free throws excluded",
    view === "Chart" && "Dot made, cross missed; tap a shot to name it",
    missing && `${missing} without a location not shown`,
    selection && `Showing ${selection}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const ready = h && fieldGoals.length > 0;

  const controls = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className={switchClass} role="group" aria-label="Period" data-testid="shooting-periods">
        {[null, ...periods].map((p) => (
          <button className={toggleClass} aria-pressed={period === p} key={p ?? "All"} onClick={() => update({ period: p })}>
            {p ?? "All"}
          </button>
        ))}
      </div>
      <div className={switchClass} role="group" aria-label="Shooting view" data-testid="shooting-switch">
        {shootingViews.map((v) => (
          <button className={toggleClass} aria-pressed={view === v} key={v} onClick={() => onView(v)}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );

  // Phones show the court the team switch picks, first; from 640 px both, either side of the centre. The figures span
  // the column; the court keeps the width that fits the screen.
  const court = (i) => (
    <div className={`min-w-0 ${team === i ? "max-sm:order-first" : "max-sm:hidden"}`} data-testid="shooting-court-column">
      {/* The figures may be a little wider than the court, so they stay one row, but no wider. */}
      <div className="mx-auto w-full" style={{ maxWidth: `max(${FIT_SCREEN_WIDTH}, 24rem)` }}>
        <TeamShooting
          game={game}
          side={i}
          figures={
            period || players[i] || counted
              ? {
                  ...shootingFigures(chosen[i]),
                  ft: plays?.length ? freeThrows(plays, codes[i], period, players[i]) : "-",
                }
              : undefined
          }
        />
      </div>
      <div className="mx-auto w-full min-w-0" style={{ maxWidth: FIT_SCREEN_WIDTH }}>
        {view === "Zones" ? (
          <>
            <ZoneCourt team={teams[i]} rows={summarizeZones(chosen[i])} away={i === 1} />
            <ZoneLegend className="sm:hidden" />
          </>
        ) : (
          <>
            <ShotCourt
              team={teams[i]}
              shots={markers[i]}
              picked={own.shot}
              onPick={(id) =>
                setChoice({
                  key: game.key,
                  period,
                  players,
                  team,
                  shot: own.shot === id ? null : id,
                })
              }
            />
            <p
              className="mt-1 h-5 truncate text-center text-[0.7rem]/5 font-semibold text-base-content/70"
              data-testid="picked-shot"
              aria-live="polite"
            >
              {picked?.side === (i ? "away" : "home") ? <span className={tones[i]}>{picked.label}</span> : "Tap a shot to name it"}
            </p>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="shooting-tab">
      <Panel className="lg:col-span-2">
        <PanelTitle title={view === "Zones" ? "Shot zones" : "Shot chart"} note={note}>
          {controls}
        </PanelTitle>
        {game.data.points && lagging(game, "points") &&
          <p role="status" className="text-sm text-warning">Shot updates delayed.</p>}
        {freeThrowsLate && <p role="status" className="text-sm text-warning">Free throw updates delayed.</p>}
        {missing > 0 && <p className="mb-2 text-sm text-base-content/75">
          {missing} {missing === 1 ? "shot has" : "shots have"} no recorded location. Only located shots appear on the court.
        </p>}
        {ready ? (
          <>
            <TeamSwitch teams={teams} team={team} onTeam={(t) => update({ team: t })} className="mb-2 sm:hidden" />
            <div
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)_minmax(0,1fr)]"
              data-testid={view === "Zones" ? "zone-courts" : "shot-chart"}
            >
              {court(0)}
              <div
                className="flex min-w-0 flex-col gap-3 sm:order-last sm:col-span-2 xl:order-none xl:col-span-1"
                data-testid="shooting-centre"
              >
                <div data-testid="shooting-areas">
                  <div className="mb-1 grid grid-cols-[1fr_auto_1fr] text-[0.65rem] font-extrabold uppercase tracking-[0.1em] max-sm:hidden">
                    <span className={tones[0]}>{teams[0]}</span>
                    <span className="text-base-content/60">By area</span>
                    <span className={`text-right ${tones[1]}`}>{teams[1]}</span>
                  </div>
                  <Compare rows={areaRows(byPeriod[0], byPeriod[1])} compact wide codes={[teams[0], teams[1]]} />
                </div>
                {/* Room for the longer list (rows are 20 px from xl), so switching teams doesn't move the page. */}
                <div
                  className="min-w-0 xl:min-h-(--rows)"
                  style={
                    {
                      "--rows": `${(Math.max(lists[0].length, lists[1].length) + 2) * 20 + 44}px`,
                    }
                  }
                >
                  <TeamSwitch teams={teams} team={team} onTeam={(t) => update({ team: t })} className="mb-1 max-sm:hidden" />
                  <ShooterTable
                    key={team}
                    side={team}
                    code={teams[team]}
                    list={centreLists[team]}
                    total={fieldGoalCounts(teamShots[team])}
                    chosen={players[team]}
                    onChoose={(p) => choosePlayer(team, p)}
                  />
                </div>
              </div>
              {court(1)}
            </div>
            {/* Under both courts; a phone shows it under its one court instead. */}
            {view === "Zones" && <ZoneLegend className="max-sm:hidden" />}
          </>
        ) : (
          <Empty
            text={!h && fieldGoals.length && game.missing?.header ? game.missing.header : view === "Zones" ? "Shot zones appear once shots are recorded." : "The shot chart appears once shots are recorded."}
          />
        )}
      </Panel>
      {!!ready && (
        <>
          {/* Phones: the tables below show one team, the one this switch (and the one above the court) picks. */}
          <TeamSwitch teams={teams} team={team} onTeam={(t) => update({ team: t })} className="sm:hidden" />
          <ZoneComparison groups={zoneComparison(byPeriod[0], byPeriod[1])} teams={teams} team={team} />
          <QuarterShooting rows={quarterShooting(fieldGoals, codes)} teams={teams} team={team} />
          <PlayContext rows={playContext(teamShots.flat(), codes)} teams={teams} team={team} />
          <PlayersShooting
            lists={codes.map((code) => playerShooting(fieldGoals, code, period))}
            teams={teams}
            chosen={players}
            onChoose={choosePlayer}
            team={team}
          />
        </>
      )}
    </div>
  );
}
