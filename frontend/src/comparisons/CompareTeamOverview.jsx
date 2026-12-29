import { TEAM_STAT_TIPS } from "./statTips";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import OverviewSummary, { OverviewSwitch } from "./OverviewSummary";
import { gameRoundLabel } from "../lib/phaseSummary";
import ComparisonStatus from "./ComparisonStatus";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { Link } from "react-router";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { getSeasons, getTeamGames } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { TeamFormBodySkeleton, TeamMatchupSkeleton, TeamWatchBodySkeleton } from "./CompareSkeleton";
import { formatSeasonLabel, formatShortDate } from "../lib/format";
import { sectionContainer, sectionItem } from "../lib/motion";
import Panel from "../lib/Panel";
import { displayName as fullName } from "../lib/playerName";
import { isForfeit } from "../lib/forfeit";
import ShortLabel from "../lib/ShortLabel";
import { Avatar } from "../leaders/LeaderParts";
import { statByKey, useTeamRows } from "../leaders/teamData";
import { fetchTeamRosterStats } from "../teams/teamRosterStats";
import { absentFromSeason, EDGE_KEYS, placeOn } from "./teamCompare";
import useClubEntities from "./useClubEntities";
import ResultBadge from "../lib/ResultBadge";
import Crest from "../lib/Crest";
import { gamePath, playerPath } from "../lib/pagePaths";
import { toNumber } from "../lib/number";

const GAMES_LIMIT = 100;

const CORE = ["points", "oppPoints", "rebounds", "assists", "threePct", "turnovers", "ortg", "drtg"];
const PROFILE = [
  ["Offense", "ortg", "points"],
  ["Shooting", "efgPct", "threePct"],
  ["Assists", "assists"],
  ["Defense", "drtg", "oppPoints"],
  ["Off. boards", "orbPct", "offensiveRebounds"],
  ["Ball security", "tovPct", "turnovers"],
];

function percentile(place) {
  if (!place || place.of < 2) return place;
  return { ...place, percentile: Math.round((place.of - place.rank) * 100 / (place.of - 1)) };
}

function TeamSummary({ source, phaseName, entityA, entityB }) {
  const measures = new Map();
  function measure(key) {
    if (measures.has(key)) return measures.get(key);
    const stat = statByKey(key);
    const row = {
      label: stat.label,
      tip: stat.tip ?? TEAM_STAT_TIPS[key],
      low: stat.lowerIsBetter,
      percent: stat.kind === "percent",
      a: percentile(placeOn(source.rows, stat, entityA.id)),
      b: percentile(placeOn(source.rows, stat, entityB.id)),
    };
    measures.set(key, row);
    return row;
  }
  // Some phases have traditional numbers only. Never borrow a rating from a broader postseason.
  const rows = CORE.map(measure).filter((row) => row.a || row.b);
  if (!rows.length) return <Panel className="muted p-4">No statistics for these clubs in this phase yet.</Panel>;
  const edges = EDGE_KEYS.map(measure).filter((row) => row.a && row.b);
  const axes = PROFILE.map(([axis, key, fallback]) => {
    const row = measure(key);
    return { ...(fallback && (!row.a || !row.b) ? measure(fallback) : row), axis };
  });
  const note = `${phaseName} rankings across ${source.rows.length} clubs on ${edges.length} measures.` +
    (source.unadjusted ? " Clubs played in separate groups. Rankings are unadjusted for schedule." : "");
  return (
    <OverviewSummary
      title="Where each club is stronger"
      names={[entityA.label, entityB.label]}
      rows={rows}
      edges={edges}
      axes={axes}
      note={note}
    />
  );
}

// ---- Form and venue ----

function playedGames(games, phaseCode) {
  return games.filter((game) => game.played && game.phaseCode === phaseCode && game.localScore != null && game.roadScore != null);
}

function resultFor(game, clubCode) {
  const home = game.localTeam?.clubCode === clubCode;
  const own = home ? game.localScore : game.roadScore;
  const other = home ? game.roadScore : game.localScore;
  return { home, own, other, won: own > other, opponent: home ? game.roadTeam : game.localTeam };
}

function venueRecord(games, clubCode, home) {
  const results = games.map((game) => resultFor(game, clubCode)).filter((result) => result.home === home);
  const wins = results.filter((result) => result.won).length;
  return { wins, losses: results.length - wins };
}

// The run of the same result the club is on, from its latest game back: "W5", "L1".
function currentStreak(results) {
  if (results.length === 0) return null;
  const won = results.at(-1).won;
  let length = 0;
  for (let index = results.length - 1; index >= 0 && results[index].won === won; index -= 1) length += 1;
  return { won, length };
}

function StreakBadge({ streak }) {
  const noun = streak.won ? (streak.length === 1 ? "win" : "wins") : streak.length === 1 ? "loss" : "losses";
  return (
    <ResultBadge won={streak.won} count={streak.length} aria-label={`Streak: ${streak.length} ${noun}`} className="ms-auto flex-none" />
  );
}

function VenueRecord({ label, record }) {
  return (
    <span>
      {label} <span className="tabular-nums">{record.wins + record.losses === 0 ? "—" : `${record.wins}-${record.losses}`}</span>
    </span>
  );
}

function FormList({ games, club, seasonCode, count }) {
  const clubCode = club.id;
  const last = games.slice(-count).reverse();
  const streak = currentStreak(games.map((game) => resultFor(game, clubCode)));
  const home = venueRecord(games, clubCode, true);
  const away = venueRecord(games, clubCode, false);
  const results = last.map((game) => resultFor(game, clubCode));
  const wins = results.filter((game) => game.won).length;
  const margins = results.filter((_, i) => !isForfeit(last[i])).map(({ own, other }) => own - other);
  const margin = margins.length ? margins.reduce((sum, diff) => sum + diff, 0) / margins.length : null;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        <strong>{club.label}</strong>
        {streak && <StreakBadge streak={streak} />}
      </div>
      {last.length > 0 && (
        <p className="my-2 flex flex-wrap items-center gap-x-2">
          <b className="font-display text-3xl">{wins}–{last.length - wins}</b>
          {margin != null && <span className="muted text-xs">{margin > 0 ? "+" : ""}{margin.toFixed(1)} avg margin</span>}
        </p>
      )}
      {last.length === 0 ? (
        <p className="muted text-sm">No games played yet.</p>
      ) : (
        <ul className="divide-base-300 divide-y border-y border-base-300">
          {last.map((game, index) => {
            const result = results[index];
            return (
              <li key={game.gameCode}>
                <Link
                  to={gamePath(seasonCode, game)}
                  className="overview-result"
                  aria-label={`${result.won ? "Won" : "Lost"} ${result.home ? "vs" : "at"} ${shortTeamName(result.opponent)} ${result.own}-${result.other}${isForfeit(game) ? " by forfeit" : ""}`}
                >
                  <Crest url={result.opponent?.crestUrl} animate={false} className="h-6 w-6 flex-none" />
                  <span>{result.home ? "vs" : "at"} <span className="result-team">{shortTeamName(result.opponent)}</span><b className="result-code">{teamCode(result.opponent)}</b></span>
                  <span className="ms-auto font-semibold">
                    {isForfeit(game) && <small className="muted block">Forfeit</small>}
                    {result.own}–{result.other}
                  </span>
                  <ResultBadge won={result.won} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted mt-3 flex flex-wrap gap-x-3 text-sm">
        <VenueRecord label="Home" record={home} /> <VenueRecord label="Away" record={away} />
      </p>
    </div>
  );
}

function FormPanel({ seasonCode, phaseCode, entityA, entityB, formWindow, setFormWindow }) {
  const gamesA = useQuery({ queryKey: ["team-games", seasonCode, entityA.id], queryFn: () => getTeamGames(seasonCode, entityA.id, { limit: GAMES_LIMIT, order: "asc" }) });
  const gamesB = useQuery({ queryKey: ["team-games", seasonCode, entityB.id], queryFn: () => getTeamGames(seasonCode, entityB.id, { limit: GAMES_LIMIT, order: "asc" }) });
  if (gamesA.isPending || gamesB.isPending) return <Panel className="h-full p-4"><AsyncState status="loading" label="Loading recent form" skeleton={<TeamFormBodySkeleton />} /></Panel>;
  if (gamesA.isError || gamesB.isError) {
    return (
      <Panel className="h-full p-4">
        <AsyncState status="error" message="Could not load recent form." inline onRetry={() => { gamesA.refetch(); gamesB.refetch(); }} />
      </Panel>
    );
  }
  const playedA = playedGames(gamesA.data.games ?? [], phaseCode);
  const playedB = playedGames(gamesB.data.games ?? [], phaseCode);
  return (
    <Panel className="summary-panel">
      <div className="summary-heading">
        <h2 className="panel-title">Recent results</h2>
        <OverviewSwitch label="Recent results" choices={["Last 5", "Last 10"]} value={formWindow} onChange={setFormWindow} />
      </div>
      <div className="overview-results">
        {[entityA, entityB].map((club, i) => (
          <FormList key={club.id} games={i ? playedB : playedA} club={club} seasonCode={seasonCode} count={formWindow === "Last 5" ? 5 : 10} />
        ))}
      </div>
      <p className="muted mt-4 text-xs">Latest first · Home and away records cover the selected phase.</p>
    </Panel>
  );
}

const LEADER_FIELD = { PTS: "pointsScored", REB: "totalRebounds", AST: "assists" };

function leaders(stats, field) {
  return [...stats.values()]
    .filter(({ traditional }) => Number(traditional?.gamesPlayed) > 0 && toNumber(traditional[field]) != null)
    .sort((a, b) => b.traditional[field] - a.traditional[field])
    .slice(0, 3);
}

function Leader({ player, seasonCode, field }) {
  if (!player) return <span className="muted">—</span>;
  return (
    <Link className="overview-leader" to={playerPath(seasonCode, player.personKey, player.playerName)}>
      <Avatar imageUrl={player.playerImageUrl} size="size-11 flex-none" />
      <span>{fullName(player.playerName)}</span>
      <b>{Number(player.traditional[field]).toFixed(1)}</b>
    </Link>
  );
}

function WatchPanel({ seasonCode, phaseCode, entityA, entityB }) {
  const [stat, setStat] = useState("PTS");
  const statsA = useQuery({ queryKey: ["team-roster-stats", seasonCode, phaseCode, entityA.id], queryFn: () => fetchTeamRosterStats(seasonCode, phaseCode, entityA.id), enabled: Boolean(phaseCode) });
  const statsB = useQuery({ queryKey: ["team-roster-stats", seasonCode, phaseCode, entityB.id], queryFn: () => fetchTeamRosterStats(seasonCode, phaseCode, entityB.id), enabled: Boolean(phaseCode) });
  if (statsA.isPending || statsB.isPending) return <Panel className="p-4"><AsyncState status="loading" label="Loading the players" skeleton={<TeamWatchBodySkeleton />} /></Panel>;
  if (statsA.isError || statsB.isError) {
    return (
      <Panel className="p-4">
        <AsyncState status="error" message="Could not load the players." inline onRetry={() => { statsA.refetch(); statsB.refetch(); }} />
      </Panel>
    );
  }
  const field = LEADER_FIELD[stat];
  const playersA = leaders(statsA.data, field);
  const playersB = leaders(statsB.data, field);
  const count = Math.max(playersA.length, playersB.length);
  if (!count) return null;
  return (
    <Panel className="summary-panel">
      <div className="summary-heading">
        <h2 className="panel-title">Team leaders</h2>
        <OverviewSwitch label="Leader category" choices={Object.keys(LEADER_FIELD)} value={stat} onChange={setStat} />
      </div>
      <div className="summary-names">
        <strong className="text-primary">{entityA.label}</strong>
        <strong className="text-secondary">{entityB.label}</strong>
      </div>
      <ul>
        {Array.from({ length: count }, (_, i) => {
          const a = playersA[i];
          const b = playersB[i];
          const compare = a && b && a.personKey !== b.personKey;
          return (
            <li className="leader-pair" key={i}>
              <Leader player={a} seasonCode={seasonCode} field={field} />
              {compare && (
                <Link
                  to={`/${seasonCode}/compare?view=players&playerA=${encodeURIComponent(a.personKey)}&playerB=${encodeURIComponent(b.personKey)}&phase=${encodeURIComponent(phaseCode)}`}
                  className="text-primary"
                  aria-label={`Compare ${fullName(a.playerName)} and ${fullName(b.playerName)}`}
                >
                  Compare
                </Link>
              )}
              <Leader player={b} seasonCode={seasonCode} field={field} />
            </li>
          );
        })}
      </ul>
      <p className="summary-note">
        {stat === "PTS" ? "Top three scorers per team by points per game" : `Top three per team by ${stat === "REB" ? "rebounds" : "assists"} per game`}
      </p>
    </Panel>
  );
}

// ---- Meetings, this season and last ----

const meetingsOf = (games, otherClubCode) => (games ?? []).filter((game) => game.localTeam?.clubCode === otherClubCode || game.roadTeam?.clubCode === otherClubCode);

// One season's meetings under its name and the series score. `gameCode` is the game the comparison was opened from, marked
// "This game".
function MeetingList({ seasonCode, title, meetings, entityA, entityB, gameCode = null }) {
  const played = meetings.filter((game) => game.played && game.localScore != null && game.roadScore != null);
  const winsA = played.filter((game) => resultFor(game, entityA.id).won).length;
  const thisGame = <span className="badge badge-primary badge-sm mx-1 align-middle">This game</span>;
  return (
    <div>
      <h4 className="subhead flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        {title}
        <span className="muted text-xs font-normal">{played.length ? `${entityA.label} ${winsA}-${played.length - winsA} ${entityB.label}` : "Not played yet."}</span>
      </h4>
      <ul className="flex flex-col">
        {meetings.map((game) => {
          // The game being previewed takes the badge in place of its "vs", or beside its date once it has a score.
          const current = gameCode != null && String(game.gameCode) === String(gameCode);
          return (
            <li key={game.gameCode} className="border-b border-base-300 last:border-0">
              <Link to={gamePath(seasonCode, game)} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-field px-1 py-2 hover:bg-base-200">
                <span className="muted text-sm">
                  {gameRoundLabel(game)} · {formatShortDate(game.scheduledAt)}
                  {current && game.played ? thisGame : null}
                </span>
                <span className="text-sm">
                  <ShortLabel short={teamCode(game.localTeam)} full={shortTeamName(game.localTeam)} />{" "}
                  {isForfeit(game) ? <span className="muted me-1 text-xs">Forfeit</span> : null}
                  {current && !game.played ? thisGame : <b className="tabular-nums">{game.played ? `${game.localScore}-${game.roadScore}` : "vs"}</b>}{" "}
                  <ShortLabel short={teamCode(game.roadTeam)} full={shortTeamName(game.roadTeam)} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// This season's meetings, then last season's: the season before this one in the catalog, where club A may not have played (a
// 404 there means no meetings, not a failure). Last season's list waits quietly; this season's shows as soon as it is known.
function MeetingsPanel({ seasonCode, entityA, entityB, gameCode, stacked }) {
  const gamesA = useQuery({ queryKey: ["team-games", seasonCode, entityA.id], queryFn: () => getTeamGames(seasonCode, entityA.id, { limit: GAMES_LIMIT, order: "asc" }) });
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });
  const seasons = seasonsQuery.data?.seasons ?? [];
  // The catalog lists the newest season first.
  const index = seasons.findIndex((season) => season.seasonCode === seasonCode);
  const previous = index >= 0 ? (seasons[index + 1] ?? null) : null;
  const lastGamesA = useQuery({
    queryKey: ["team-games", previous?.seasonCode, entityA.id],
    queryFn: () =>
      getTeamGames(previous.seasonCode, entityA.id, { limit: GAMES_LIMIT, order: "asc" }).catch((error) => {
        if (absentFromSeason(error)) return { games: [] };
        throw error;
      }),
    enabled: Boolean(previous),
    retry: false,
  });
  const meetings = meetingsOf(gamesA.data?.games, entityB.id);
  const lastMeetings = meetingsOf(lastGamesA.data?.games, entityB.id);
  if (meetings.length === 0 && lastMeetings.length === 0) return null;
  return (
    <Panel className="meetings-panel col-span-full p-4 wrap-anywhere">
      <h2 className="panel-title mb-3">MEETINGS</h2>
      <div className={`grid grid-cols-1 gap-5 ${!stacked && meetings.length && lastMeetings.length ? "lg:grid-cols-2" : ""}`}>
        {meetings.length ? <MeetingList seasonCode={seasonCode} title="This season" meetings={meetings} entityA={entityA} entityB={entityB} gameCode={gameCode} /> : null}
        {lastMeetings.length ? (
          <MeetingList seasonCode={previous.seasonCode} title={formatSeasonLabel(previous.seasonCode)} meetings={lastMeetings} entityA={entityA} entityB={entityB} />
        ) : null}
      </div>
    </Panel>
  );
}

export default function CompareTeamOverview({ seasonCode, phaseCode, phaseName, entityA: pickedA, entityB: pickedB, gameCode }) {
  const [entityA, entityB] = useClubEntities(seasonCode, pickedA, pickedB);
  const source = useTeamRows(seasonCode, phaseCode, { separatePostseason: true });
  const pair = { seasonCode, phaseCode, entityA, entityB };
  const [formWindow, setFormWindow] = useState("Last 5");
  const stacked = formWindow === "Last 10";
  const requestedWindow = useRef(formWindow);

  function changeWindow(next) {
    // A second click can arrive before the browser captures the first change.
    if (next === requestedWindow.current) return;
    requestedWindow.current = next;
    if (!document.startViewTransition || !CSS.supports("selector(:active-view-transition-type(compare-results))")
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFormWindow(next);
      return;
    }
    // Capture the final grid in one React commit, including the two season lists.
    const transition = document.startViewTransition({
      types: ["compare-results"],
      update: () => flushSync(() => setFormWindow(next)),
    });
    // Superseding a pending snapshot cancels its animation, not the state update.
    transition.ready.catch((error) => {
      if (error.name !== "AbortError") throw error;
    });
  }

  return (
    <m.div className="flex min-w-0 flex-col gap-4" variants={sectionContainer} initial="hidden" animate="show">
      <m.div variants={sectionItem}>
        {source.isLoading ? (
          <AsyncState status="loading" label="Loading the matchup" skeleton={<TeamMatchupSkeleton />} />
        ) : source.isError ? (
          <AsyncState status="error" message="Could not load the matchup." onRetry={source.refetch} />
        ) : (
          <ComparisonStatus ratings={source.phaseRatings}>
            <TeamSummary key={phaseCode} source={source} phaseName={phaseName} entityA={entityA} entityB={entityB} />
          </ComparisonStatus>
        )}
      </m.div>
      <m.div variants={sectionItem} className={`overview-secondary team-history ${stacked ? "lg:items-start" : ""}`}>
        <FormPanel {...pair} formWindow={formWindow} setFormWindow={changeWindow} />
        <div className={stacked ? "stacked-meetings contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4" : "contents"}>
          <WatchPanel {...pair} />
          <MeetingsPanel {...pair} gameCode={gameCode} stacked={stacked} />
        </div>
      </m.div>
    </m.div>
  );
}
