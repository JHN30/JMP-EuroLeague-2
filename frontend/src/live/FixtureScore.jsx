import { Link } from "react-router";
import { formatTimeOfDay } from "../lib/format";
import { useCompactScore } from "./useFixtureScores";

// Compact rows show the home team first except on a club page, where the club always comes first.
export default function FixtureScore({ fixture, club, children }) {
  const { status, points } = fixture;
  if (!status) return children;
  return (
    <span className="inline-flex max-w-32 flex-none flex-col items-center text-center text-xs leading-tight tabular-nums">
      {points && (
        <strong className="text-sm whitespace-nowrap">
          <span className="sr-only">{club ? `${club} first, score ` : "Home team first, score "}</span>
          {points[0]} - {points[1]}
        </strong>
      )}
      <span className="font-semibold">{status}</span>
    </span>
  );
}

// A sibling link keeps the original Compare control keyboard accessible.
export function FixtureAction({ game, season, scores }) {
  const fixture = useCompactScore(game, season, scores);
  const recentlyPublished = scores.season && !game.played && fixture.official;
  if (!fixture.open && fixture.view?.phase !== "final" && !recentlyPublished) return null;
  const name = team => team?.abbreviatedName || team?.name || team?.clubCode;
  return (
    <Link {...fixture.link} className="flex min-h-11 items-center justify-center gap-3 rounded-field bg-primary/5 px-2 py-1 hover:bg-primary/10">
      <FixtureScore fixture={fixture}>
        <span className="text-xs tabular-nums">{formatTimeOfDay(fixture.tip)}</span>
      </FixtureScore>
      <span className="text-xs font-semibold text-primary">
        Game details <span aria-hidden="true">→</span>
        <span className="sr-only"> for {name(game.localTeam)} vs {name(game.roadTeam)}</span>
      </span>
    </Link>
  );
}
