import { Link } from "react-router";
import Crest from "../lib/Crest";
import { teamCode } from "../games/gameUtils";
import { gamePath } from "../lib/pagePaths";

// One Phase story card's result lines, from the builders in phaseStoryResults.js.

// A crest in a fixed slot (so a club without one keeps the line aligned) and the TV code; screen readers get the full name.
function ClubTag({ team, dimmed = false, strong = false }) {
  return (
    <>
      <span className="flex h-5 w-5 flex-none items-center justify-center">
        <Crest url={team?.crestUrl} animate={false} className="h-5 w-5" />
      </span>
      <span className="sr-only">{team?.name ?? teamCode(team)}</span>
      <span aria-hidden="true" className={`w-9 flex-none truncate ${strong ? "font-semibold" : ""} ${dimmed ? "opacity-60" : ""}`}>
        {teamCode(team)}
      </span>
    </>
  );
}

function GameLine({ seasonCode, label, game }) {
  const localWon = game.localScore > game.roadScore;
  const [winner, loser] = localWon ? [game.localTeam, game.roadTeam] : [game.roadTeam, game.localTeam];
  const [winScore, loseScore] = localWon ? [game.localScore, game.roadScore] : [game.roadScore, game.localScore];
  return (
    <li>
      <Link to={gamePath(seasonCode, game)} className="flex items-center gap-1.5 rounded text-sm hover:text-primary">
        {label ? <span className="muted w-14 flex-none text-xs">{label}</span> : null}
        <ClubTag team={winner} strong />
        <span className="flex flex-none tabular-nums">
          <span className="w-[3ch] text-right font-semibold">{winScore}</span>-<span className="w-[3ch] opacity-60">{loseScore}</span>
        </span>
        <ClubTag team={loser} dimmed />
      </Link>
    </li>
  );
}

export function PhaseResult({ seasonCode, result }) {
  if (!result) return null;

  if (result.kind === "table") {
    return (
      <div className="mt-2">
        <ul className="flex flex-col gap-1">
          {result.lines.map((line) => (
            <li key={line.team.clubCode} className="flex items-center gap-1.5 text-sm">
              <span className={`muted flex-none text-xs ${result.grouped ? "w-14" : "w-7"}`}>{line.label}</span>
              <ClubTag team={line.team} strong />
              <span className="ml-auto font-semibold tabular-nums">{line.won}-{line.lost}</span>
            </li>
          ))}
        </ul>
        {result.progress ? (
          <div className="mt-2">
            <progress
              className="progress progress-primary block h-1.5 w-full"
              value={result.progress.played}
              max={result.progress.total}
              aria-label={`${result.progress.played} of ${result.progress.total} games played`}
            />
            <p className="muted mt-1 text-xs tabular-nums">
              Round {result.progress.round} of {result.progress.rounds} · {result.progress.played} of {result.progress.total} games
            </p>
          </div>
        ) : null}
      </div>
    );
  }

  if (result.kind === "through") {
    return (
      <div className="mt-2">
        <p className="muted mb-1 text-xs">Went through</p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {result.clubs.map((team) => (
            <li key={team.clubCode} className="flex items-center gap-1.5 text-sm">
              <ClubTag team={team} strong />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (result.kind === "series") {
    return (
      <div className="mt-2">
        <ul className="flex flex-col gap-1">
          {result.lines.map((line) => (
            <li key={`${line.ahead.clubCode}-${line.behind.clubCode}`} className="flex items-center gap-1.5 text-sm">
              <ClubTag team={line.ahead} strong />
              <span className="w-8 flex-none text-center font-semibold tabular-nums">{line.aheadWins}-{line.behindWins}</span>
              <ClubTag team={line.behind} dimmed />
              {line.stageName ? <span className="muted ml-auto truncate text-xs">{line.stageName}</span> : null}
            </li>
          ))}
        </ul>
        {result.more > 0 || result.distanceNote ? (
          <p className="muted mt-1 text-xs">
            {[result.more > 0 ? `+${result.more} more series` : null, result.distanceNote].filter(Boolean).join(" · ")}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <ul className="mt-2 flex flex-col gap-1">
      {result.games.map(({ label, game }) => (
        <GameLine key={game.gameCode} seasonCode={seasonCode} label={label} game={game} />
      ))}
    </ul>
  );
}
