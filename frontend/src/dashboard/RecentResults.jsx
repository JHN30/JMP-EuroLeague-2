import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { getSeasonGames, getStandingsRace } from "../lib/api";
import { homeStandingsOptions } from "./homeQueries";
import { cardHover, listContainer, listItem } from "../lib/motion";
import { isForfeit } from "../lib/forfeit";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { roundLabel } from "./roundLabel";
import { displayName, nameParts } from "../lib/playerName";
import { ordinal } from "../teams/teamLeague";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { WidgetPanel } from "./Dashboard";
import { LatestScoresSkeleton, VISIBLE_ON_MOBILE } from "./HomeSkeleton";
import Crest from "../lib/Crest";
import { useFixtureScore } from "../live/useFixtureScores";

const MotionLink = m.create(Link);

const LIST_ID = "latest-scores-list";

function TeamLine({ team, entry, won, score }) {
  return (
    <div className={`game-team${won ? " win" : ""}`}>
      <Crest url={team?.crestUrl} className="h-6 w-6 flex-none" keepSlot animate={false} />
      <span className="min-w-0 flex-1 leading-tight wrap-anywhere">{shortTeamName(team)}</span>
      <span className="record match-card-record">{entry?.basic ? `${entry.basic.gamesWon}-${entry.basic.gamesLost}` : ""}</span>
      <span className="score">{score ?? "-"}</span>
    </div>
  );
}

function MatchCard({ game, standingByClubCode, seasonCode, className, footer }) {
  const format = useSeasonFormat(seasonCode).data;
  const { link } = useFixtureScore(game, seasonCode);
  const scored = game.localScore != null && game.roadScore != null;
  return (
    <MotionLink {...link} className={`match-card ${className}`} variants={listItem} {...cardHover}>
      <div className="match-card-head">
        <span>{roundLabel(game, format)}</span>
        <span className="status-chip final">{isForfeit(game) ? "Forfeit" : "Final"}</span>
      </div>
      <div className="game-teams">
        <TeamLine team={game.localTeam} entry={standingByClubCode.get(game.localTeam?.clubCode)}
          won={scored && game.localScore > game.roadScore} score={game.localScore} />
        <TeamLine team={game.roadTeam} entry={standingByClubCode.get(game.roadTeam?.clubCode)}
          won={scored && game.roadScore > game.localScore} score={game.roadScore} />
      </div>
      <div className="match-card-foot">{footer}</div>
    </MotionLink>
  );
}

// Upset: the winner sat at least this many places below the loser in the regular-season table before the round; a big upset, at
// least this many more.
const UPSET_PLACES = 5;
const BIG_UPSET_PLACES = 10;
// A blowout: a win by at least this many points.
const BIG_MARGIN = 20;

// The game's top scorer and their club: the higher of the two sides' top scorers, the winner's on a tie.
function topScorer(game) {
  const { local = null, road = null } = game.topScorers ?? {};
  const localFirst = !road || (local && (local.points !== road.points ? local.points > road.points : game.localScore >= game.roadScore));
  if (localFirst) return local ? { scorer: local, team: game.localTeam } : null;
  return { scorer: road, team: game.roadTeam };
}

// One tag per result that says everything notable at once: an upset (regular season only, against the table after the previous
// round, clubs in the same group) or else a blowout, then overtime, then a blowout's margin. "Upset", "Big upset in OT",
// "Blowout +25", "Upset +21", "2OT". `racePositions` maps a round to each club's place and group after it.
function resultTag(game, racePositions) {
  if (game.localScore == null || game.roadScore == null || game.localScore === game.roadScore) return null;
  const localWon = game.localScore > game.roadScore;
  const before = game.phaseCode === "RS" && game.roundNumber > 1 ? racePositions.get(game.roundNumber - 1) : null;
  const winner = before?.get((localWon ? game.localTeam : game.roadTeam)?.clubCode);
  const loser = before?.get((localWon ? game.roadTeam : game.localTeam)?.clubCode);
  const gap = winner?.position != null && loser?.position != null && (winner.groupName ?? null) === (loser.groupName ?? null)
    ? winner.position - loser.position
    : 0;
  const upset = gap >= BIG_UPSET_PLACES ? "Big upset" : gap >= UPSET_PLACES ? "Upset" : null;
  const margin = Math.abs(game.localScore - game.roadScore);
  const blowout = margin >= BIG_MARGIN;
  const overtime = game.overtimes > 1 ? `${game.overtimes}OT` : game.overtimes === 1 ? "OT" : null;
  if (!upset && !blowout && !overtime) return null;

  const lead = upset ?? (blowout ? "Blowout" : null);
  const text = [lead, overtime && (lead ? `in ${overtime}` : overtime), blowout && `+${margin}`].filter(Boolean).join(" ");
  const overtimeWords = game.overtimes > 1 ? `${game.overtimes} overtimes` : "overtime";
  const heading = lead ? `${lead}${overtime ? ` in ${overtimeWords}` : ""}` : overtimeWords[0].toUpperCase() + overtimeWords.slice(1);
  const details = [upset && `${ordinal(winner.position)} beat ${ordinal(loser.position)}`, blowout && `won by ${margin}`].filter(Boolean);
  return { text, spoken: details.length ? `${heading}: ${details.join(", ")}` : heading, tone: upset ? "upset" : "" };
}

// A result's last line: its top scorer (the surname, the full name in the tooltip and for screen readers) and its tag.
function ResultFooter({ game, racePositions }) {
  if (isForfeit(game)) return null;
  const { scorer = null, team = null } = topScorer(game) ?? {};
  const tag = resultTag(game, racePositions);
  const full = scorer ? displayName(scorer.personName ?? scorer.personKey) : null;
  const club = shortTeamName(team);
  return (
    <>
      {scorer ? (
        <span className="match-card-scorer" title={`Top scorer: ${full} (${club}), ${scorer.points} points`}>
          <span aria-hidden="true">
            {nameParts(scorer.personName ?? scorer.personKey).last || full} <span className="opacity-70">{teamCode(team)}</span> <b>{scorer.points} PTS</b>
          </span>
          <span className="sr-only">Top scorer: {full} ({club}), {scorer.points} points</span>
        </span>
      ) : null}
      {tag ? (
        <span className={`match-card-tag ${tag.tone ?? ""}`} title={tag.spoken}>
          <span aria-hidden="true">{tag.text}</span>
          <span className="sr-only">{tag.spoken}</span>
        </span>
      ) : null}
    </>
  );
}

export default function RecentResults() {
  const { seasonCode } = useParams();
  // With `cards`, each game carries its top scorers and overtimes.
  const query = useQuery({
    queryKey: ["games", seasonCode, "played", "desc", "cards"],
    queryFn: () => getSeasonGames(seasonCode, { status: "played", order: "desc", limit: 10, cards: true }),
  });
  // The regular-season table after every round (the Standings page's Race view request), for the upsets. Its trouble only
  // leaves the upset tags out.
  const raceQuery = useQuery({
    queryKey: ["standings-race", seasonCode, "RS"],
    queryFn: () => getStandingsRace(seasonCode, "RS"),
  });
  const standingsQuery = useQuery(homeStandingsOptions(seasonCode, "RS"));
  const [showAll, setShowAll] = useState(false);
  const games = query.data?.games ?? [];
  const hiddenOnMobile = Math.max(0, games.length - VISIBLE_ON_MOBILE);
  const standingByClubCode = new Map(
    (standingsQuery.data?.standings ?? []).map((entry) => [entry.clubCode, entry]),
  );
  const racePositions = new Map(
    (raceQuery.data?.rounds ?? []).map(({ round, standings }) => [round, new Map(standings.map((entry) => [entry.clubCode, entry]))]),
  );

  return (
    <WidgetPanel
      compact
      title="Latest scores"
      isLoading={query.isLoading || !(standingsQuery.isSuccess || standingsQuery.isError) || raceQuery.isLoading}
      isError={query.isError}
      onRetry={() => query.refetch()}
      isEmpty={query.isSuccess && games.length === 0}
      emptyMessage="No results yet."
      skeleton={<LatestScoresSkeleton />}
    >
      <div className="games-list-box">
        <m.div id={LIST_ID} className="games-list" variants={listContainer} initial="hidden" animate="show">
          {games.map((game, index) => (
            <MatchCard
              key={game.gameCode}
              game={game}
              standingByClubCode={standingByClubCode}
              seasonCode={seasonCode}
              footer={<ResultFooter game={game} racePositions={racePositions} />}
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
      </div>
    </WidgetPanel>
  );
}
