import { useRef } from "react";
import Panel from "../lib/Panel";
import { formatSeasonLabel } from "../lib/format";
import { LiveMatch } from "./LiveMatch";
import PinnedScore from "./PinnedScore";

export default function GameScoreboard({ back, season, game, view, now, children }) {
  const board = useRef(null);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className="max-sm:contents">{back}</div>
      <h1 className="eyebrow">{formatSeasonLabel(season)} · Scoreboard</h1>
      <PinnedScore board={board} game={game} view={view} now={now} />
      <Panel as="section" ref={board} tabIndex={-1} aria-label="Game scoreboard"
        className="min-w-0 scroll-mt-[calc(var(--app-nav-height)+1rem)] overflow-hidden border-t-2 border-t-primary focus-visible:outline-2 focus-visible:outline-primary">
        <LiveMatch game={game} view={view} now={now} large />
      </Panel>
      {children}
    </div>
  );
}
