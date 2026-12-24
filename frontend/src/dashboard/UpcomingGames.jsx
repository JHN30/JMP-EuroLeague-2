import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { useState } from "react";
import { useParams } from "react-router";
import { getPhaseResults } from "../lib/api";
import { listContainer } from "../lib/motion";
import { seasonStatusText } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { resultsByClub } from "../standings/breakdownUtils";
import { isGroupedTable } from "../standings/standingsGroups";
import { gameOfTheRound, REGULAR_SEASON } from "./gameOfTheRound";
import { useFixtureScores } from "../live/useFixtureScores";
import UpcomingCard from "./UpcomingCard";
import { roundLabel } from "./roundLabel";
import { WidgetPanel } from "./Dashboard";
import { UpcomingGamesSkeleton, VISIBLE_ON_MOBILE } from "./HomeSkeleton";
import { homeStandingsOptions, upcomingGamesOptions, upcomingRoundOptions } from "./homeQueries";

const LIST_ID = "upcoming-games-list";

// A club's regular-season record in its home or its road games.
function venueRecord(results, home) {
  const games = (results ?? []).filter((result) => result.home === home);
  const won = games.filter((result) => result.pointsFor > result.pointsAgainst).length;
  return games.length > 0 ? `${won}-${games.length - won}` : null;
}

// The card's last line. Once the two clubs have met this regular season: that meeting, home side first ("Last met R7: OLY 81-77
// PAN"). Before that: the home club's home record and the visitor's road record ("FBT 6-1 at home · CZV 3-4 away"). Nothing when
// the results did not load or neither club has played.
function LastMeeting({ game, standingByClubCode, byClub }) {
  const local = game.localTeam?.clubCode;
  const road = game.roadTeam?.clubCode;
  if (byClub.size === 0 || !local || !road) return null;
  const club = (clubCode) => standingByClubCode.get(clubCode);
  const code = (clubCode) => club(clubCode)?.clubTvCode ?? clubCode;
  const name = (clubCode) => club(clubCode)?.clubName ?? clubCode;
  const meeting = (byClub.get(local) ?? []).findLast((result) => result.opponentCode === road);
  if (!meeting) {
    const atHome = venueRecord(byClub.get(local), true);
    const away = venueRecord(byClub.get(road), false);
    if (!atHome && !away) return null;
    const parts = [atHome && [code(local), name(local), atHome, "at home"], away && [code(road), name(road), away, "away"]].filter(Boolean);
    return (
      <span className="match-card-meeting tabular-nums">
        <span aria-hidden="true">{parts.map(([short, , record, where]) => `${short} ${record} ${where}`).join(" · ")}</span>
        <span className="sr-only">{parts.map(([, full, record, where]) => `${full} ${record} ${where}`).join(", ")}</span>
      </span>
    );
  }
  const [home, away] = meeting.home ? [local, road] : [road, local];
  const [homePoints, awayPoints] = meeting.home ? [meeting.pointsFor, meeting.pointsAgainst] : [meeting.pointsAgainst, meeting.pointsFor];
  const round = meeting.roundNumber != null ? `Round ${meeting.roundNumber}` : null;
  const spoken = `Last met${round ? ` in ${round}` : ""}: ${name(home)} ${homePoints}, ${name(away)} ${awayPoints}`;
  return (
    <span className="match-card-meeting" title={spoken}>
      <span aria-hidden="true">
        Last met{meeting.roundNumber != null ? ` R${meeting.roundNumber}` : ""}: {code(home)} {homePoints}-{awayPoints} {code(away)}
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}

export default function UpcomingGames() {
  const { seasonCode } = useParams();

  const gamesQuery = useQuery(upcomingGamesOptions(seasonCode));
  const standingsQuery = useQuery(homeStandingsOptions(seasonCode, REGULAR_SEASON));
  const allGames = gamesQuery.data?.games ?? [];
  const standings = standingsQuery.data?.standings ?? [];
  const standingByClubCode = new Map(standings.map((entry) => [entry.clubCode, entry]));
  const standingsReady = standingsQuery.isSuccess || standingsQuery.isError;
  // Positions repeat across a grouped table, so a card shows a place only in a single table.
  const grouped = isGroupedTable(standings);
  // The regular season's results (the Standings page's request), for each card's earlier meeting. Their trouble only leaves the
  // meetings out.
  const resultsQuery = useQuery({
    queryKey: ["phase-results", seasonCode, REGULAR_SEASON],
    queryFn: () => getPhaseResults(seasonCode, REGULAR_SEASON),
    enabled: allGames.length > 0,
  });
  const byClub = resultsByClub(resultsQuery.data);
  // The format knows better than the standings: a season can be between stages, or cancelled, with nothing scheduled.
  const formatQuery = useSeasonFormat(seasonCode);
  const format = formatQuery.data ?? null;
  const { observe, ...scores } = useFixtureScores(seasonCode, gamesQuery.data?.games, format);
  const [showAll, setShowAll] = useState(scores.expanded);

  // Game of the round belongs to the current regular-season round (the first upcoming game's) and is picked from all its
  // games, played or not, so it holds for the whole round; the next round gets its pick once this one is finished. It is
  // highlighted where it falls in tip-off order, or nowhere when it has already been played. Its trouble never hides the list.
  const currentRound = allGames[0]?.phaseCode === REGULAR_SEASON ? allGames[0].roundNumber : null;
  const roundQuery = useQuery(upcomingRoundOptions(seasonCode, REGULAR_SEASON, currentRound));
  const featured = roundQuery.data ? gameOfTheRound(roundQuery.data.games.slice(0, 50), standingByClubCode) : null;
  const firstRound = allGames.length ? roundLabel(allGames[0], format) : null;
  const commonRound = firstRound && allGames.every(game => roundLabel(game, format) === firstRound) ? firstRound : null;
  const hiddenOnMobile = Math.max(0, allGames.length - VISIBLE_ON_MOBILE);
  const emptyMessage = !format
    ? "Season status is unavailable."
    : format.status === "completed"
      ? "Season finished."
      : format.status === "cancelled"
        ? "Season cancelled."
        : seasonStatusText(format, { hasScheduledGame: false });

  return (
    <WidgetPanel
      className="upcoming-panel"
      trailing={commonRound && <span className="face-off-context">{commonRound}</span>}
      compact
      title="Upcoming games"
      isLoading={gamesQuery.isLoading || !standingsReady || formatQuery.isLoading || roundQuery.isLoading || resultsQuery.isLoading}
      isError={gamesQuery.isError || formatQuery.isError}
      onRetry={() => { gamesQuery.refetch(); formatQuery.refetch(); }}
      isEmpty={gamesQuery.isSuccess && allGames.length === 0}
      emptyMessage={emptyMessage}
      skeleton={<UpcomingGamesSkeleton />}
    >
      {/* Below sm the first five stack and the rest wait behind a button, as in Latest scores; from sm all show in a grid.
          The cards keep tip-off order; the current round's game of the round is highlighted in place. */}
      <m.div
        ref={observe}
        id={LIST_ID}
        className="games-row"
        role="group"
        aria-label="Upcoming games"
        variants={listContainer}
        initial="hidden"
        animate="show"
      >
        {allGames.map((game, index) => (
          <UpcomingCard
            key={game.gameCode}
            game={scores.resolve(game)}
            standingByClubCode={standingByClubCode}
            seasonCode={seasonCode}
            scores={scores}
            expanded={showAll}
            round={commonRound ? null : roundLabel(game, format)}
            featuredReason={featured?.gameCode === game.gameCode ? featured.reason : null}
            showPosition={!grouped}
            footer={<LastMeeting game={game} standingByClubCode={standingByClubCode} byClub={byClub} />}
            className={index >= VISIBLE_ON_MOBILE && !showAll ? "match-card-extra" : ""}
          />
        ))}
      </m.div>
      {hiddenOnMobile > 0 ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm mt-3 w-full sm:hidden"
          aria-expanded={showAll}
          aria-controls={LIST_ID}
          onClick={() => setShowAll((current) => !current)}
        >
          {showAll ? "Show fewer" : `Show ${hiddenOnMobile} more`}
        </button>
      ) : null}
    </WidgetPanel>
  );
}
