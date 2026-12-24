import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { upcomingGamesOptions } from "../dashboard/homeQueries";
import { shortTeamName } from "../games/gameUtils";
import { formatTimeOfDay } from "../lib/format";
import { published, unavailable } from "../live/gameDay";
import FixtureScore from "../live/FixtureScore";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import { useDefaultSeasonCode } from "./useDefaultSeasonCode";

function Game({ season, game, scores }) {
  const fixture = useCompactScore(game, season, scores);
  if (!fixture.open && fixture.view?.phase !== "final") return null;
  return (
    <Link {...fixture.link} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-field border border-base-300 bg-base-200 px-3 py-2 text-sm font-semibold hover:border-primary">
      <span className="text-right wrap-anywhere">{shortTeamName(game.localTeam)}</span>
      <FixtureScore fixture={fixture}>
        <span className="muted text-xs">{formatTimeOfDay(fixture.tip)}</span>
      </FixtureScore>
      <span className="wrap-anywhere">{shortTeamName(game.roadTeam)}</span>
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
      <div className="grid gap-2 lg:grid-cols-2">
        {games.map(game => <Game key={game.gameCode} season={season} game={game} scores={scores} />)}
      </div>
    </section>
  );
}
