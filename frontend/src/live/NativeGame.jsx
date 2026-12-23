import { useMemo, useRef } from "react";
import LiveAnalysis from "./LiveAnalysis";
import BackLink from "../lib/BackLink";
import Panel from "../lib/Panel";
import { formatSeasonLabel } from "../lib/format";
import { inWindow } from "./gameDay";
import { useGameClock } from "./useGameClock";
import { useLiveGame } from "./useLive";
import PinnedScore from "./PinnedScore";
import { LiveMatch } from "./LiveMatch";

export default function NativeGame({ game, season }) {
  const board = useRef(null);
  const games = useMemo(() => [game], [game]);
  const now = useGameClock(games);
  const open = inWindow(game, now);
  const latest = useLiveGame(season, game.gameCode, open);
  const view = open || latest?.phase === "final" ? latest : null;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="max-sm:contents"><BackLink to={`/${season}/live?native=1`} label="Live" action="Back to Live" /></div>
      <h1 className="eyebrow">{formatSeasonLabel(season)} · Scoreboard</h1>
      <PinnedScore board={board} game={game} view={view} />
      <Panel as="section" ref={board} tabIndex={-1} aria-label="Game scoreboard"
        className="min-w-0 scroll-mt-[calc(var(--app-nav-height)+1rem)] overflow-hidden border-t-2 border-t-primary focus-visible:outline-2 focus-visible:outline-primary">
        <LiveMatch game={game} view={view} now={now} large />
      </Panel>
      <LiveAnalysis fixture={game} view={view} season={season} />
    </div>
  );
}
