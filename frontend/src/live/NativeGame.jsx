import { lazy, Suspense, useEffect, useMemo, useRef } from "react";
import UpcomingGame from "../games/UpcomingGame";
import LiveAnalysis from "./LiveAnalysis";
import GameScoreboard from "./GameScoreboard";
import { inWindow, unavailable } from "./gameDay";
import { useGameClock } from "./useGameClock";
import { useLiveGame } from "./useLive";
import { useRetainedGame } from "./useRetainedGame";

const SourceHealth = import.meta.env.DEV ? lazy(() => import("./SourceHealth")) : null;

export default function NativeGame({ game, season, report, back }) {
  const games = useMemo(() => [game], [game]);
  const now = useGameClock(games);
  const open = inWindow(game, now);
  const latest = useLiveGame(season, game.gameCode, open);
  const { view, past, loading, error, retry } = useRetainedGame(season, game, now, open, latest);
  const { refetch, isFetching, isError } = report;
  const awaiting = open && (view?.done || view?.phase === "final" || (view?.delayed && now >= Date.parse(game.scheduledAt)));
  const checked = useRef(false);
  useEffect(() => {
    if (!awaiting || document.hidden || checked.current) return;
    checked.current = true;
    refetch({ cancelRefetch: false });
  }, [awaiting, refetch, now]);

  // Only a visible open game awaiting publication needs another warehouse check.
  // Match the server's ten-minute cache. Never poll an archived game.
  useEffect(() => {
    if (!awaiting) return;
    const timer = setInterval(() => {
      if (!document.hidden) refetch({ cancelRefetch: false });
    }, 600_000);
    return () => clearInterval(timer);
  }, [awaiting, refetch]);

  const started = now >= Date.parse(game.scheduledAt) && !view?.scheduled;
  const upcoming = !past && !unavailable(game) && now < Date.parse(game.scheduledAt) &&
    (!open || !view || view.scheduled || (view.phase === "pregame" && !view.done));
  if (upcoming) return <UpcomingGame game={game} season={season} venue={report.data.venue} back={back} pregame={view?.phase === "pregame"} />;
  const scoreboard = (
    <GameScoreboard back={back} season={season} game={game} view={view} now={now}>
      {past && <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        <p role="status">
          {loading ? "Checking for a saved result…" : error ? "Could not load the saved game."
            : view?.phase === "final" && view.score ? "Final score · Awaiting the published report"
            : view?.score ? "Last recorded score · Final result unavailable"
            : "No saved result. Awaiting the published report."}
        </p>
        {error && <button type="button" className="btn btn-sm" onClick={() => retry()}>Retry saved game</button>}
      </div>}
      {(past || awaiting || isError) && <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        {isError && <span role="status">Could not refresh the game report.</span>}
        <button type="button" disabled={isFetching} className="btn btn-sm btn-outline" onClick={() => refetch()}>
          {isFetching ? "Checking report…" : "Check for published report"}
        </button>
      </div>}
    </GameScoreboard>
  );
  const analysis = !unavailable(game) && (!past || view?.score || view?.data?.boxscore);
  return <>
    {analysis ? <LiveAnalysis fixture={game} view={view} season={season} started={started} scoreboard={scoreboard}
      back={open && !awaiting && !isError ? back : null} /> : scoreboard}
    {SourceHealth && view && <Suspense fallback={null}><SourceHealth view={view} /></Suspense>}
  </>;
}
