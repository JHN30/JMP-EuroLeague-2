import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { Link } from "react-router";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { getPlayerGames, getTeamGames } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { PlayerFormBodySkeleton, PlayerHighsBodySkeleton, PlayerMeetingsBodySkeleton, PlayerOverviewSkeleton } from "./CompareSkeleton";
import { formatDate, formatDateTime, formatPerGame } from "../lib/format";
import { sectionContainer, sectionItem } from "../lib/motion";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { displayName } from "../lib/playerName";
import ShortLabel from "../lib/ShortLabel";
import { fetchLeagueLeaderboard, leaderboardQueryKey } from "../players/leagueLeaderboard";
import { PROFILE_AXES, SEASON_LINE, rankPlayer } from "../players/playerOverview";
import { playedLog, seasonHighGames, viewGame } from "../players/gameLog";
import OverviewSummary, { OverviewSwitch } from "./OverviewSummary";
import { chartNames } from "./playerLabels";
import HeaderTip from "../lib/HeaderTip";
import PlayerPairHeader from "./PlayerPairHeader";
import ResultBadge from "../lib/ResultBadge";
import { gamePath } from "../lib/pagePaths";
import { toNumber } from "../lib/number";

// Each player's colour, as on the radar: A is the primary colour, B the accent.
const SIDE_TEXT = { a: "text-primary", b: "text-secondary" };

// The six numbers of a game line, with the season per-game field each is compared with.
const LINE_STATS = [
  { label: "PTS", key: "pts", full: "Points", field: "pointsScored" },
  { label: "REB", key: "reb", full: "Rebounds", field: "totalRebounds" },
  { label: "AST", key: "ast", full: "Assists", field: "assists" },
  { label: "STL", key: "stl", full: "Steals", field: "steals" },
  { label: "BLK", key: "blk", full: "Blocks", field: "blocks" },
  { label: "PIR", key: "pir", full: "Performance index rating", field: "pir" },
];
const LINE_KEYS = LINE_STATS.map((stat) => stat.key);

const nameOf = (player, fallback) => {
  if (!player) return fallback;
  return displayName(player.playerName);
};

// The short names of the two players across the tab, as the radar names them: their last names, or their full names when the last
// names are the same.
const shortNames = (entityA, entityB, playerA, playerB) => chartNames(playerA?.playerName ?? entityA.label, playerB?.playerName ?? entityB.label);

// Both players' season game logs as played games, oldest first. The Recent form, When they met and Season highs panels read the
// same two queries, so they load once.
function usePairGames(seasonCode, entityA, entityB) {
  const gamesA = useQuery({ queryKey: ["player-games", seasonCode, entityA.id], queryFn: () => getPlayerGames(seasonCode, entityA.id, { limit: 100 }) });
  const gamesB = useQuery({ queryKey: ["player-games", seasonCode, entityB.id], queryFn: () => getPlayerGames(seasonCode, entityB.id, { limit: 100 }) });
  const status = gamesA.isPending || gamesB.isPending ? "loading" : gamesA.isError || gamesB.isError ? "error" : "ready";
  const views = useMemo(
    () => (status === "ready" ? [playedLog(gamesA.data.games ?? []).map(viewGame), playedLog(gamesB.data.games ?? []).map(viewGame)] : [[], []]),
    [status, gamesA.data, gamesB.data],
  );
  return {
    status,
    viewsA: views[0],
    viewsB: views[1],
    retry: () => {
      gamesA.refetch();
      gamesB.refetch();
    },
  };
}

// The loading or error state of a panel that reads the game logs, inside the panel.
function GamesState({ games, skeleton }) {
  if (games.status === "loading") return <AsyncState status="loading" label="Loading the games" skeleton={skeleton} />;
  return <AsyncState status="error" message="Could not load the games." inline onRetry={games.retry} />;
}

// ---- Header ----

// Who has the better number on more of the season line, minutes left out.
function leadLine(pool, entityA, entityB, nameA, nameB) {
  let a = 0;
  let b = 0;
  let level = 0;
  const counted = SEASON_LINE.filter((stat) => stat.label !== "MIN");
  for (const stat of counted) {
    const valueA = rankPlayer(pool, entityA.id, stat).value;
    const valueB = rankPlayer(pool, entityB.id, stat).value;
    if (valueA === null || valueB === null) continue;
    if (valueA > valueB) a += 1;
    else if (valueB > valueA) b += 1;
    else level += 1;
  }
  if (a + b + level === 0) return null;
  return `${nameA} ahead in ${a} of ${counted.length} · ${nameB} in ${b}${level ? ` · ${level} level` : ""}`;
}

function usePairStats(seasonCode, phaseCode, entityA, entityB) {
  const leaderboard = useQuery({
    queryKey: leaderboardQueryKey(seasonCode, phaseCode),
    queryFn: () => fetchLeagueLeaderboard(seasonCode, phaseCode),
    enabled: Boolean(phaseCode),
  });
  const pool = leaderboard.data ?? [];
  const playerA = pool.find((player) => player.personKey === entityA.id);
  const playerB = pool.find((player) => player.personKey === entityB.id);
  return { leaderboard, pool, playerA, playerB };
}

export function PlayerOverviewHeader({ seasonCode, phaseCode, entityA, entityB }) {
  const { pool, playerA, playerB } = usePairStats(seasonCode, phaseCode, entityA, entityB);
  const lead = leadLine(pool, entityA, entityB, ...shortNames(entityA, entityB, playerA, playerB));
  return (
    <Panel className="overview-players mb-4 p-4">
      <h1 className="sr-only">Compare {nameOf(playerA, entityA.label)} and {nameOf(playerB, entityB.label)}</h1>
      <PlayerPairHeader compact seasonCode={seasonCode} entityA={entityA} entityB={entityB} rowA={playerA} rowB={playerB} />
      {lead ? <p className="border-base-300 mt-3 border-t pt-2 text-center text-sm font-semibold">{lead}</p> : null}
    </Panel>
  );
}

const PROFILE_LABELS = { scoring: "Scoring", valuation: "PIR", rebounding: "Rebounds", playmaking: "Assists", steals: "Steals", shooting: "Shooting" };

function PlayerSummary({ pool, entityA, entityB, playerA, playerB }) {
  function measure(stat) {
    const percent = stat.field === "trueShootingPercentage";
    const label = percent ? "True shooting %" : stat.field === "pir" ? "PIR" : stat.title.replace(" per game", "");
    return {
      field: stat.field, label, percent,
      tip: percent ? "Points per shooting possession, including threes and free throws" : stat.title,
      low: stat.lowerIsBetter,
      neutral: stat.field === "minutesPlayed",
      a: rankPlayer(pool, entityA.id, stat, { qualifiedOnly: true }),
      b: rankPlayer(pool, entityB.id, stat, { qualifiedOnly: true }),
    };
  }
  const rows = SEASON_LINE.map(measure);
  const axes = PROFILE_AXES.map((def) => ({
    ...(rows.find((row) => row.field === def.field) ?? measure(def)),
    axis: PROFILE_LABELS[def.key],
  }));
  const edges = [
    ...rows.filter((row) => !row.neutral),
    axes.find((row) => row.percent),
    measure({ title: "Turnovers per game", field: "turnovers", group: "traditional", lowerIsBetter: true }),
  ];
  return (
    <OverviewSummary
      title="Season line"
      names={shortNames(entityA, entityB, playerA, playerB)}
      rows={rows}
      edges={edges}
      axes={axes}
      note="Ranks include players with enough games in this phase."
    />
  );
}

// ---- Recent form ----

function Change({ value, season }) {
  if (value === null || season === null) return null;
  const change = value - season;
  const shown = Math.abs(change) < 0.05 ? "0.0" : `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}`;
  return (
    <span className={`text-xs tabular-nums ${change >= 0.05 ? "text-success" : change <= -0.05 ? "text-error" : "muted"}`} title="Change on the season per-game average">
      {shown}
    </span>
  );
}

function FormList({ views, player, label, side, seasonCode, count }) {
  const last = views.slice(-count).reverse();
  const average = (key) => (last.length ? last.reduce((sum, view) => sum + view[key], 0) / last.length : null);
  return (
    <div className="overview-form min-w-0">
      <p className={`mb-1.5 font-semibold ${SIDE_TEXT[side]}`}>{label}</p>
      {last.length === 0 ? (
        <p className="muted text-sm">No games played yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <dl>
            {LINE_STATS.map((stat) => (
              <div key={stat.key} className="min-w-0">
                <dt className="muted text-xs">
                  <HeaderTip tip={`${stat.full} per game over these ${last.length} games, and the change on the season average`}>{stat.label}</HeaderTip>
                </dt>
                <dd className="flex flex-wrap items-baseline gap-1">
                  <span className="inline-block text-lg font-bold tabular-nums">{formatPerGame(average(stat.key))}</span>
                  <Change value={average(stat.key)} season={toNumber(player?.traditional?.[stat.field])} />
                </dd>
              </div>
            ))}
          </dl>
          <div className="min-w-0">
          <div aria-hidden="true" className="player-form-row muted text-xs">
            {LINE_STATS.map((stat, index) => (
              <span key={stat.key} className={`text-end ${index === 0 ? "col-start-3" : ""}`}>
                {stat.label}
              </span>
            ))}
          </div>
          <ul className="flex flex-col">
            {last.map((view) => (
              <li key={view.game.gameCode}>
                <Link
                  to={gamePath(seasonCode, view.game)}
                  aria-label={`${view.won ? "Won" : view.won === false ? "Lost" : "Played"} ${view.home ? "vs" : "at"} ${shortTeamName(view.opponent)}: ${Math.round(view.pts)} points, ${Math.round(view.reb)} rebounds, ${Math.round(view.ast)} assists, ${Math.round(view.stl)} steals, ${Math.round(view.blk)} blocks, PIR ${Math.round(view.pir)}`}
                  className="player-form-row rounded-field hover:bg-base-200 text-sm"
                >
                  <ResultBadge won={view.won ?? null} className="w-6" />
                  <span className="form-opponent">
                    <span className="muted me-1 text-xs">{view.home ? "vs" : "at"}</span>
                    {teamCode(view.opponent)}
                  </span>
                  {LINE_STATS.map((stat) => (
                    <span key={stat.key} data-label={stat.label} className={`form-figure text-end tabular-nums ${stat.key === "pir" ? "font-semibold" : ""}`}>
                      {Math.round(view[stat.key])}
                    </span>
                  ))}
                </Link>
              </li>
            ))}
          </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function FormPanel({ games, phaseCode, entityA, entityB, playerA, playerB, seasonCode }) {
  const [formWindow, setFormWindow] = useState("Last 5");
  const count = formWindow === "Last 5" ? 5 : 10;
  return (
    <Panel className="p-4">
      <div className="summary-heading">
        <h2 className="panel-title">Recent form</h2>
        <OverviewSwitch label="Recent form" choices={["Last 5", "Last 10"]} value={formWindow} onChange={setFormWindow} />
      </div>
      {games.status !== "ready" ? (
        <GamesState games={games} skeleton={<PlayerFormBodySkeleton />} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
          <FormList count={count} views={games.viewsA.filter(({ game }) => game.phaseCode === phaseCode)} player={playerA} label={nameOf(playerA, entityA.label)} side="a" seasonCode={seasonCode} />
          <FormList count={count} views={games.viewsB.filter(({ game }) => game.phaseCode === phaseCode)} player={playerB} label={nameOf(playerB, entityB.label)} side="b" seasonCode={seasonCode} />
        </div>
      )}
    </Panel>
  );
}

// ---- When they met ----

const roundOf = (game) => game.roundName ?? (game.roundNumber ? `Round ${game.roundNumber}` : game.phaseName ?? "");

// The games both played this season: as opponents (on different sides of the game) and as teammates (on the same side).
function sharedGames(viewsA, viewsB) {
  const byGame = new Map(viewsB.map((view) => [view.game.gameCode, view]));
  const met = [];
  let together = 0;
  for (const viewA of viewsA) {
    const viewB = byGame.get(viewA.game.gameCode);
    if (!viewB) continue;
    if (viewA.home === viewB.home) together += 1;
    else met.push({ a: viewA, b: viewB });
  }
  return { met: met.reverse(), together };
}

// The games still to play between the two players' clubs this season, from A's club's schedule, soonest first. Nothing shows for
// players without a club in the phase or on the same club.
function UpcomingMeetings({ seasonCode, playerA, playerB, title }) {
  const clubA = playerA?.clubCode ?? null;
  const clubB = playerB?.clubCode ?? null;
  const enabled = Boolean(clubA && clubB && clubA !== clubB);
  const schedule = useQuery({
    queryKey: ["team-games", seasonCode, clubA, "scheduled"],
    queryFn: () => getTeamGames(seasonCode, clubA, { status: "scheduled", limit: 100, order: "asc" }),
    enabled,
  });
  if (!enabled) return null;
  let body;
  if (schedule.isPending) {
    body = <div aria-hidden="true" className="skeleton h-9 w-full" />;
  } else if (schedule.isError) {
    body = <AsyncState status="error" message="Could not load the schedule." inline onRetry={() => schedule.refetch()} />;
  } else {
    const games = (schedule.data.games ?? []).filter((game) => !game.played && (game.localTeam?.clubCode === clubB || game.roadTeam?.clubCode === clubB));
    body = games.length ? (
      <ul className="divide-base-300 divide-y">
        {games.map((game) => {
          const aHome = game.localTeam?.clubCode === clubA;
          const [teamA, teamB] = aHome ? [game.localTeam, game.roadTeam] : [game.roadTeam, game.localTeam];
          return (
            <li key={game.gameCode}>
              <Link
                to={gamePath(seasonCode, game)}
                className="rounded-field hover:bg-base-200 flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-1 py-1.5 text-sm"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">
                    <span className={SIDE_TEXT.a}>{teamCode(teamA)}</span> <span className="muted font-normal">{aHome ? "vs" : "at"}</span>{" "}
                    <span className={SIDE_TEXT.b}>{teamCode(teamB)}</span>
                  </span>
                  <span className="muted block text-xs">{roundOf(game)}</span>
                </span>
                <span className="muted text-end text-xs tabular-nums">{formatDateTime(game.scheduledAt)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="muted text-sm">No meeting left on the schedule.</p>
    );
  }
  return (
    <div className="border-base-300 mt-3 border-t pt-2">
      <p className="mb-1 text-sm font-semibold">{title}</p>
      {body}
    </div>
  );
}

function MeetingsPanel({ games, entityA, entityB, playerA, playerB, seasonCode }) {
  const [nameA, nameB] = shortNames(entityA, entityB, playerA, playerB);
  let body;
  if (games.status !== "ready") {
    body = <GamesState games={games} skeleton={<PlayerMeetingsBodySkeleton />} />;
  } else {
    const { met, together } = sharedGames(games.viewsA, games.viewsB);
    const pirOf = (side) => met.reduce((sum, meeting) => sum + meeting[side].pir, 0) / met.length;
    const wonByA = met.filter((meeting) => meeting.a.won).length;
    body = (
      <>
        {together ? <p className="mb-2 text-sm">Teammates: played {together} {together === 1 ? "game" : "games"} together this season.</p> : null}
        {met.length ? (
          <>
            <p className="mb-2 text-sm font-semibold">
              Met {met.length} {met.length === 1 ? "time" : "times"} &middot; {nameA}&rsquo;s side won {wonByA} &middot; PIR{" "}
              <span className={SIDE_TEXT.a}>{formatPerGame(pirOf("a"))}</span> vs <span className={SIDE_TEXT.b}>{formatPerGame(pirOf("b"))}</span>
            </p>
            <ul className="divide-base-300 divide-y">
              {met.map(({ a, b }) => {
                const clubA = a.home ? a.game.localTeam : a.game.roadTeam;
                const clubB = b.home ? b.game.localTeam : b.game.roadTeam;
                return (
                  <li key={a.game.gameCode} className="py-2">
                    <Link to={gamePath(seasonCode, a.game)} className="hover:bg-base-200 flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-field px-1 text-sm">
                      <span className="muted">{formatDate(a.game.scheduledAt)} · {roundOf(a.game)}</span>
                      <b>{teamCode(clubA)} {a.clubScore}-{b.clubScore} {teamCode(clubB)}</b>
                    </Link>
                    <div className="overflow-x-auto">
                      <table className="meeting-lines">
                        <caption className="sr-only">Player stats for {roundOf(a.game)}</caption>
                        <thead>
                          <tr><th scope="col">Player</th>{LINE_STATS.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}</tr>
                        </thead>
                        <tbody>
                          {[a, b].map((view, i) => (
                            <tr key={i}>
                              <th scope="row" className={i ? SIDE_TEXT.b : SIDE_TEXT.a}>{i ? nameB : nameA}</th>
                              {LINE_STATS.map(({ key }) => (
                                <td key={key} className={view[key] > (i ? a : b)[key] ? "font-bold" : "muted"}>{Math.round(view[key])}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : together ? null : (
          <p className="muted text-sm">Their clubs have not met this season.</p>
        )}
        {together ? null : <UpcomingMeetings seasonCode={seasonCode} playerA={playerA} playerB={playerB} title={met.length ? "Next meeting" : "Scheduled"} />}
      </>
    );
  }
  return (
    <Panel className="p-4">
      <PanelHeader title="When they met" />
      {body}
    </Panel>
  );
}

// ---- Season highs ----

function HighValue({ view, stat, seasonCode, side }) {
  if (!view) return <span className={`muted ${side === "a" ? "text-end" : ""}`}>&mdash;</span>;
  const label = `${Math.round(view[stat.key])} ${stat.full.toLowerCase()} ${view.home ? "vs" : "at"} ${shortTeamName(view.opponent)}, ${formatDate(view.game.scheduledAt)}`;
  return (
    <Link
      to={gamePath(seasonCode, view.game)}
      title={label}
      aria-label={label}
      className={`rounded-field hover:bg-base-200 flex flex-wrap items-baseline gap-1.5 px-1 py-0.5 max-sm:min-h-11 max-sm:items-center ${side === "a" ? "justify-end" : ""}`}
    >
      {side === "b" ? <span className={`text-lg font-bold tabular-nums ${SIDE_TEXT.b}`}>{Math.round(view[stat.key])}</span> : null}
      <span className="muted text-xs">
        {view.home ? "vs" : "at"} <ShortLabel short={teamCode(view.opponent)} full={shortTeamName(view.opponent)} />
      </span>
      {side === "a" ? <span className={`text-lg font-bold tabular-nums ${SIDE_TEXT.a}`}>{Math.round(view[stat.key])}</span> : null}
    </Link>
  );
}

function HighsPanel({ games, entityA, entityB, playerA, playerB, seasonCode }) {
  const [nameA, nameB] = shortNames(entityA, entityB, playerA, playerB);
  let body;
  if (games.status !== "ready") {
    body = <GamesState games={games} skeleton={<PlayerHighsBodySkeleton />} />;
  } else {
    const highsA = seasonHighGames(games.viewsA, LINE_KEYS);
    const highsB = seasonHighGames(games.viewsB, LINE_KEYS);
    body = (
      <>
        <div aria-hidden="true" className="muted grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] gap-x-3 px-1 text-xs font-semibold">
          <span className={`text-end ${SIDE_TEXT.a}`}>{nameA}</span>
          <span />
          <span className={SIDE_TEXT.b}>{nameB}</span>
        </div>
        <ul className="divide-base-300 divide-y">
          {LINE_STATS.map((stat) => (
            <li key={stat.key} className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] items-center gap-x-3 py-1">
              <HighValue view={highsA[stat.key]} stat={stat} seasonCode={seasonCode} side="a" />
              <span className="text-center micro-label text-base-content">
                <HeaderTip tip={`Most ${stat.full.toLowerCase()} in a game this season`}>{stat.label}</HeaderTip>
              </span>
              <HighValue view={highsB[stat.key]} stat={stat} seasonCode={seasonCode} side="b" />
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <Panel className="p-4">
      <PanelHeader title="Season highs" />
      {body}
    </Panel>
  );
}

export default function ComparePlayerOverview({ seasonCode, phaseCode, entityA, entityB }) {
  const { leaderboard, pool, playerA, playerB } = usePairStats(seasonCode, phaseCode, entityA, entityB);
  const games = usePairGames(seasonCode, entityA, entityB);
  if (leaderboard.isPending) return <AsyncState status="loading" label="Loading the players" skeleton={<PlayerOverviewSkeleton />} />;
  if (leaderboard.isError) return <AsyncState status="error" message="Could not load the players." onRetry={() => leaderboard.refetch()} />;
  const gameProps = { games, entityA, entityB, playerA, playerB, seasonCode };
  return (
    <m.div className="flex min-w-0 flex-col gap-4 wrap-anywhere" variants={sectionContainer} initial="hidden" animate="show">
      <m.div variants={sectionItem}>
        <PlayerSummary key={phaseCode} pool={pool} entityA={entityA} entityB={entityB} playerA={playerA} playerB={playerB} />
      </m.div>
      <m.div variants={sectionItem}>
        <FormPanel {...gameProps} phaseCode={phaseCode} />
      </m.div>
      <m.div variants={sectionItem} className="overview-secondary">
        <HighsPanel {...gameProps} />
        <MeetingsPanel {...gameProps} />
      </m.div>
    </m.div>
  );
}
