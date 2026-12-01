import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { getSeasonGames, getSeasonStandings, getStandingsRace } from "../lib/api";
import { formatDateTime as formatTime } from "../lib/format";
import { cardHover, listContainer, listItem } from "../lib/motion";
import { isForfeit } from "../lib/forfeit";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { eliminationStageLabel } from "../postseason/eliminationBracket";
import { displayName, nameParts } from "../lib/playerName";
import ShortLabel from "../lib/ShortLabel";
import { ordinal } from "../teams/teamLeague";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { WidgetPanel } from "./Dashboard";
import { LatestScoresSkeleton, VISIBLE_ON_MOBILE } from "./HomeSkeleton";
import Crest from "../lib/Crest";
import { gamePath } from "../lib/pagePaths";

const MotionLink = m.create(Link);

function roundLabel(game, format) {
  const stage = eliminationStageLabel(format, game);
  if (stage) return stage;
  if (game.phaseCode && game.phaseCode !== "RS") {
    return game.phaseName ?? game.phaseCode;
  }
  return game.roundName ?? (game.roundNumber ? `Round ${game.roundNumber}` : game.phaseName);
}

const LIST_ID = "latest-scores-list";

const FORM_WORD = { W: "win", L: "loss" };

// One club's line on a card: crest and name, then (Upcoming games) its last five results and table position, its record and
// (Latest scores) its score.
function TeamLine({ team, entry, won, score, showScore, showForm, showPosition }) {
  const form = showForm ? [...(entry?.form ?? [])].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5) : [];
  const position = showPosition ? entry?.basic?.position : null;
  return (
    <div className={`game-team${won ? " win" : ""}`}>
      <Crest url={team?.crestUrl} className="h-6 w-6 flex-none" animate={false} />
      <span className="min-w-0 flex-1 truncate">
        <ShortLabel short={teamCode(team)} full={shortTeamName(team)} />
      </span>
      {form.length > 0 ? (
        <span className="match-card-form" role="img" aria-label={`Last ${form.length}: ${form.map((f) => FORM_WORD[f.result] ?? "unknown").join(", ")}`}>
          {form.map((f) => <i key={f.resultOrdinal} className={f.result === "W" ? "is-win" : f.result === "L" ? "is-loss" : ""} />)}
        </span>
      ) : null}
      {/* Fixed-width, right-aligned columns, so the form, places, records and scores line up from row to row. */}
      {showPosition ? <span className="record match-card-place">{position != null ? ordinal(position) : ""}</span> : null}
      <span className="record match-card-record">{entry?.basic ? `${entry.basic.gamesWon}-${entry.basic.gamesLost}` : ""}</span>
      {showScore ? <span className="score">{score ?? "-"}</span> : null}
    </div>
  );
}

// `featuredReason` (Upcoming games only) marks the card as Game of the round: a highlighted card whose header shows the badge in
// place of the round (every card in that panel is the same round), with the reason in its tooltip and for screen readers, so the
// card stays as tall as the others in the grid. `footer` fills the card's last line, which every card has, empty or not, so the
// cards stay the same height.
export function MatchCard({ game, standingByClubCode, seasonCode, showScore, className = "", featuredReason = null, showForm = false, showPosition = false, footer = null }) {
  const format = useSeasonFormat(seasonCode).data;
  const localEntry = game.localTeam?.clubCode ? standingByClubCode.get(game.localTeam.clubCode) : null;
  const roadEntry = game.roadTeam?.clubCode ? standingByClubCode.get(game.roadTeam.clubCode) : null;
  const localWon = showScore && game.localScore != null && game.roadScore != null && game.localScore > game.roadScore;
  const roadWon = showScore && game.localScore != null && game.roadScore != null && game.roadScore > game.localScore;
  const lineProps = { showScore, showForm, showPosition };

  return (
    <MotionLink to={gamePath(seasonCode, game)} className={`match-card ${featuredReason ? "match-card-featured" : ""} ${className}`}
      data-testid={featuredReason ? "game-of-the-round" : undefined}
      variants={listItem}
      {...cardHover}
    >
      <div className="match-card-head">
        {featuredReason ? (
          // "Top game" is short enough to sit beside the date on the narrowest card; the tooltip and screen readers get it in full.
          <span className="match-card-featured-label" title={`Game of the round: ${featuredReason}`}>
            <span aria-hidden="true">★ Top game</span>
            <span className="sr-only">Game of the round: {featuredReason}</span>
          </span>
        ) : (
          <span>{roundLabel(game, format)}</span>
        )}
        <span className={`status-chip ${showScore ? "final" : "upcoming"}`}>
          {showScore ? (isForfeit(game) ? "Forfeit" : "Final") : formatTime(game.scheduledAt)}
        </span>
      </div>
      <div className="game-teams">
        <TeamLine team={game.localTeam} entry={localEntry} won={localWon} score={game.localScore} {...lineProps} />
        <TeamLine team={game.roadTeam} entry={roadEntry} won={roadWon} score={game.roadScore} {...lineProps} />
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
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, "RS"],
    queryFn: () => getSeasonStandings(seasonCode, "RS"),
  });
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
      kicker="RESULTS"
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
              showScore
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
