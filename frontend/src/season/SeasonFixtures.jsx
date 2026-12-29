import { useQuery } from "@tanstack/react-query";
import { IconChevronRight } from "@tabler/icons-react";
import { Link } from "react-router";
import { upcomingGamesOptions } from "../dashboard/homeQueries";
import { shortTeamName } from "../games/gameUtils";
import Crest from "../lib/Crest";
import { formatTimeOfDay } from "../lib/format";
import { published, unavailable } from "../live/gameDay";
import { gameSituation } from "../live/fixtureStatus";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import { useDefaultSeasonCode } from "./useDefaultSeasonCode";

function Club({ team }) {
  return (
    <span className="update-club">
      <Crest url={team?.crestUrl} className="size-9 shrink-0" keepSlot animate={false} />
      <span>{shortTeamName(team)}</span>
    </span>
  );
}

function Game({ season, game, scores }) {
  const { link, open, view, points, status, tip } = useCompactScore(game, season, scores);
  if (!open && view?.phase !== "final") return null;
  const live = status?.startsWith("Live");
  const clock = live ? gameSituation(view) : status;
  const timed = !status || status === "Pregame";
  return (
    <Link {...link} className="game-update">
      <Club team={game.localTeam} />
      <span className="update-center">
        {live && <span className="update-live">Live</span>}
        {points ? (
          <strong className="update-score">
            <span className="sr-only">Home team first, score </span>
            <span className={points[0] > points[1] ? "leading-score" : undefined}>{points[0]}</span>
            <span className="update-dash"> - </span>
            <span className={points[1] > points[0] ? "leading-score" : undefined}>{points[1]}</span>
          </strong>
        ) : timed && <time dateTime={tip}>{formatTimeOfDay(tip)}</time>}
        {clock && <span className="update-clock">{clock}</span>}
      </span>
      <Club team={game.roadTeam} />
      <IconChevronRight className="update-arrow" size={18} aria-hidden="true" />
    </Link>
  );
}

export default function SeasonFixtures({ season, played, phases, checkingResults }) {
  const current = useDefaultSeasonCode().data === season;
  const upcoming = useQuery({ ...upcomingGamesOptions(season), enabled: current });
  // The recap already has knockout games. Keep its published results authoritative over a stale schedule.
  const known = new Map((upcoming.data?.games ?? []).map(game => [game.gameCode, game]));
  for (const phase of phases) {
    for (const game of phase.data?.games ?? []) known.set(game.gameCode, game);
  }
  for (const game of played) known.delete(game.gameCode);
  const games = [...known.values()].filter(game => !published(game) && !unavailable(game));
  const { observe, ...scores } = useFixtureList(season, games, "season-overview");
  if (!current || !games.length) return null;
  // Keep known scores visible, but wait for the initial results before requesting updates for a cached schedule.
  return (
    <section ref={checkingResults ? null : observe} aria-label="Game updates" className="hidden has-[a]:block">
      <h2 className="eyebrow mb-2">Game updates</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {games.map(game => <Game key={game.gameCode} season={season} game={game} scores={scores} />)}
      </div>
    </section>
  );
}
