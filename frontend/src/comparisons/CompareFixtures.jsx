import { teamCode } from "../games/gameUtils";
import { gameRoundLabel } from "../lib/phaseSummary";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getSeasonStandings } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { UpcomingGamesSkeleton } from "./CompareSkeleton";
import { useUpcomingRound } from "./useUpcomingRound";
import { formatDateTime } from "../lib/format";
import Panel from "../lib/Panel";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import FixtureScore from "../live/FixtureScore";
import CompareRound from "./CompareRound";

// A completed season has no upcoming round. Its manual selectors remain available.
export default function CompareFixtures({ seasonCode, onPick }) {
  const { nextQuery, gamesQuery, nextGame, phaseCode, games } = useUpcomingRound(seasonCode);
  // The records under the clubs are the regular-season ones, as on the Games page.
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, "RS"],
    queryFn: () => getSeasonStandings(seasonCode, "RS"),
    enabled: phaseCode === "RS",
  });
  const standingByClubCode = new Map(phaseCode === "RS" ? (standingsQuery.data?.standings ?? []).map((entry) => [entry.clubCode, entry]) : []);

  if (nextQuery.isLoading || (nextGame && gamesQuery.isLoading)) {
    return <AsyncState status="loading" label="Loading games" skeleton={<UpcomingGamesSkeleton />} />;
  }
  if (nextQuery.isError || gamesQuery.isError) {
    return (
      <Panel className="p-4">
        <AsyncState
          status="error"
          message="Could not load games."
          inline
          onRetry={() => {
            if (nextQuery.isError) nextQuery.refetch();
            else gamesQuery.refetch();
          }}
        />
      </Panel>
    );
  }
  if (!nextGame || games.length === 0) return null;

  return <CompareRound games={games} seasonCode={seasonCode} standings={standingByClubCode} onPick={onPick} />;
}

function ComparisonGame({ seasonCode, game, overview }) {
  const { observe, ...scores } = useFixtureList(seasonCode, [game], "compare-game");
  const fixture = useCompactScore(game, seasonCode, scores);
  return (
    <span ref={observe} className="inline-flex">
      <Link {...fixture.link} className="btn btn-outline btn-sm h-auto min-h-8 py-1">
        {fixture.status && !game.played && (overview && fixture.points ? (
          <span className="score-clubs">
            <b>{teamCode(game.localTeam)}</b>
            <FixtureScore fixture={fixture} />
            <b>{teamCode(game.roadTeam)}</b>
          </span>
        ) : <FixtureScore fixture={fixture} />)}
        {game.played || fixture.official ? "Game overview" : fixture.status ? "Game details" : "Game preview"}
      </Link>
    </span>
  );
}

// What an opened comparison is about, for the page header: when it was opened from a game, which one (round, date and listed home side), with the
// ways on to that game and, for two clubs, to their all-time record. `centred` puts it all on one centred line (wrapping when narrow),
// under the two clubs of the team header.
export function ComparisonContext({ seasonCode, game, headToHeadTo, centred = false, overview = false }) {
  if (!game && !headToHeadTo) return null;
  const when = game ? `${gameRoundLabel(game)} · ${formatDateTime(game.scheduledAt)}` : null;
  const listedHome = game?.localTeam?.abbreviatedName ?? game?.localTeam?.name ?? game?.localTeam?.clubCode;
  const links = (
    <>
      {game ? <ComparisonGame seasonCode={seasonCode} game={game} overview={overview} /> : null}
      {headToHeadTo ? (
        <Link to={headToHeadTo} className="btn btn-outline btn-sm">
          All-time head-to-head
        </Link>
      ) : null}
    </>
  );
  if (centred) {
    return (
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-base-300 pt-3 text-center">
        {game ? (
          <p className="muted text-sm">
            {when}{listedHome ? ` · Listed home team: ${listedHome}` : null}
          </p>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">{links}</div>
      </div>
    );
  }
  return (
    <div className="mt-2">
      {game ? (
        <>
          <p className="muted text-sm">{when}</p>
          {listedHome ? <p className="muted text-sm">Listed home team: {listedHome}</p> : null}
        </>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">{links}</div>
    </div>
  );
}
