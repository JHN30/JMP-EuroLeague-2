import { lazy, Suspense, useEffect, useMemo, useRef } from "react";
import LiveAnalysis from "./LiveAnalysis";
import Panel from "../lib/Panel";
import { formatSeasonLabel } from "../lib/format";
import { inWindow } from "./gameDay";
import { useGameClock } from "./useGameClock";
import { useLiveGame } from "./useLive";
import { useRetainedGame } from "./useRetainedGame";
import PinnedScore from "./PinnedScore";
import { LiveMatch } from "./LiveMatch";

const SourceHealth = import.meta.env.DEV ? lazy(() => import("./SourceHealth")) : null;

export default function NativeGame({ game, season, report, children, back }) {
  const board = useRef(null);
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

  const upcoming = !open && !past && now < Date.parse(game.scheduledAt) &&
    game.status !== "postponed" && game.status !== "cancelled";
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="max-sm:contents">{back}</div>
      <h1 className="eyebrow">{formatSeasonLabel(season)} · Scoreboard</h1>
      <PinnedScore board={board} game={game} view={view} />
      <Panel as="section" ref={board} tabIndex={-1} aria-label="Game scoreboard"
        className="min-w-0 scroll-mt-[calc(var(--app-nav-height)+1rem)] overflow-hidden border-t-2 border-t-primary focus-visible:outline-2 focus-visible:outline-primary">
        <LiveMatch game={game} view={view} now={now} large />
      </Panel>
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
      {SourceHealth && view && <Suspense fallback={null}><SourceHealth view={view} /></Suspense>}
      {upcoming && children}
      {(!past || view?.score || view?.data?.boxscore) && <LiveAnalysis fixture={game} view={view} season={season} />}
    </div>
  );
}
