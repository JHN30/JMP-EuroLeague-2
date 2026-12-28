import { useEffect, useState } from "react";
import { countdown } from "../live/lib/overview";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { IconArrowRight, IconChevronRight } from "@tabler/icons-react";
import { getSeasonGames, getSeasonStandings } from "../lib/api";
import { formatDate, formatTimeOfDay } from "../lib/format";
import { gamePath, teamPath } from "../lib/pagePaths";
import { readableName } from "../lib/playerName";
import { gameRoundLabel } from "../lib/phaseSummary";
import Crest from "../lib/Crest";
import { shortTeamName, teamName } from "./gameUtils";

const perGame = (value, games) => (games && Number.isFinite(value) ? (value / games).toFixed(1) : null);
const facts = [
  ["Record", s => `${s.gamesWon}–${s.gamesLost}`],
  ["Home", s => s.homeRecord],
  ["Away", s => s.awayRecord],
  ["Last 10", s => s.lastTenRecord],
  ["Points per game", s => perGame(s.pointsFor, s.gamesPlayed)],
  ["Allowed per game", s => perGame(s.pointsAgainst, s.gamesPlayed)],
];

function Recent({ team, games, season }) {
  const results = games
    .filter(g => g.localTeam?.clubCode === team.clubCode || g.roadTeam?.clubCode === team.clubCode)
    .slice(0, 5);
  return (
    <section className="panel recent">
      <h3>
        <Crest url={team.crestUrl} />
        {shortTeamName(team)}
        {results.length > 0 && <span>Last {results.length}</span>}
      </h3>
      {results.length === 0 && <p className="muted py-3 text-sm">No recent results available.</p>}
      {results.map(g => {
        const local = g.localTeam?.clubCode === team.clubCode;
        const opponent = local ? g.roadTeam : g.localTeam;
        const [own, other] = local ? [g.localScore, g.roadScore] : [g.roadScore, g.localScore];
        const won = own > other;
        return (
          <Link key={g.gameCode} to={gamePath(season, g)}>
            <span className={won ? "win" : "loss"}>{won ? "W" : "L"}</span>
            <small>{local ? "vs" : "at"}</small>
            {shortTeamName(opponent)}
            <b>
              {own}–{other}
            </b>
            <IconChevronRight size={14} />
          </Link>
        );
      })}
    </section>
  );
}

function Tipoff({ scheduledAt }) {
  const [now, setNow] = useState(Date.now);
  const start = Date.parse(scheduledAt);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p data-testid="overview-result">
      {formatDate(scheduledAt, { dateStyle: "full" })}
      {start > now && start - now < 86_400_000 && ` · ${countdown(start - now)}`}
    </p>
  );
}

export default function UpcomingGame({ game, venue, season, back, pregame }) {
  const teams = [game.localTeam, game.roadTeam];
  const known = teams.every(t => t?.clubCode);
  const { data: table } = useQuery({
    queryKey: ["standings", season, "RS"],
    queryFn: () => getSeasonStandings(season, "RS"),
    enabled: known,
  });
  const { data: recent } = useQuery({
    queryKey: ["recent-results", season, "RS", 100],
    queryFn: () => getSeasonGames(season, { phase: "RS", status: "played", order: "desc", limit: 100 }),
    enabled: known,
  });
  const results = (recent?.games ?? []).filter(
    g =>
      g.gameCode !== game.gameCode &&
      Number.isFinite(g.localScore) &&
      Number.isFinite(g.roadScore) &&
      g.localScore !== g.roadScore,
  );
  const records = teams.map(team => table?.standings?.find(s => s.clubCode === team?.clubCode)?.basic);
  const compare = known && new URLSearchParams({ teamA: teams[0].clubCode, teamB: teams[1].clubCode, game: game.gameCode });
  function side(i) {
    const team = teams[i],
      record = records[i];
    if (!team?.clubCode) return <b>{team?.name || "TBD"}</b>;
    return (
      <Link className="before-team" to={teamPath(season, team)}>
        <Crest
          url={team.crestUrl}
          header
          eager
          animate={false}
          fallback={
            <b className="team-code" aria-hidden="true">
              {team.tvCode || team.clubCode}
            </b>
          }
        />
        <strong>{shortTeamName(team)}</strong>
        {record && (
          <span>
            #{record.position} · {record.gamesWon}–{record.gamesLost}
          </span>
        )}
      </Link>
    );
  }
  return (
    <div className="upcoming-game">
      {back}
      <section className="panel face" aria-label="Game scoreboard">
        <h1 className="sr-only">
          {teamName(teams[0])} vs {teamName(teams[1])}
        </h1>
        <div className="matchup">
          {side(0)}
          <div className="start">
            <small>
              {pregame ? "Pregame" : "Upcoming"} · {gameRoundLabel(game)}
            </small>
            <time dateTime={game.scheduledAt || undefined}>
              {game.scheduledAt ? formatTimeOfDay(game.scheduledAt) : "TBD"}
            </time>
            {game.scheduledAt && <span>Local time</span>}
          </div>
          {side(1)}
        </div>
        {game.scheduledAt && <Tipoff scheduledAt={game.scheduledAt} />}
        <div className="before-info">
          <span>{venue?.name && readableName(venue.name)}</span>
          {known ? (
            <Link
              to={`/${season}/compare?${compare}`}
              state={{ fromGame: game.gameCode }}
              aria-label={`Compare ${teamName(teams[0])} and ${teamName(teams[1])}`}
            >
              Compare teams <IconArrowRight size={18} />
            </Link>
          ) : (
            <p>The teams for this game aren’t known yet.</p>
          )}
          <span>{game.phaseName}</span>
        </div>
      </section>
      {records.every(Boolean) && (
        <>
          <div className="pre-title">
            <h2>Before tipoff</h2>
            {table.round && <span>Through Round {table.round}</span>}
          </div>
          <div className="pregame">
            {teams.map(team => (
              <Recent key={team.clubCode} team={team} games={results} season={season} />
            ))}
            <section className="panel headtohead">
              <h3>Season comparison</h3>
              <div>
                <strong>{teams[0].tvCode || teams[0].clubCode}</strong>
                <small>Regular season</small>
                <strong>{teams[1].tvCode || teams[1].clubCode}</strong>
              </div>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <b>{value(records[0]) ?? "–"}</b>
                  <span>{label}</span>
                  <b>{value(records[1]) ?? "–"}</b>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
      <p className="notice">Live coverage starts at tipoff.</p>
    </div>
  );
}
