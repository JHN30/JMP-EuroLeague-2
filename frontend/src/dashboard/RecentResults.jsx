import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { recentGamesOptions, raceOptions } from "./homeQueries";
import { formatShortDate, localDayKey } from "../lib/format";
import { gamePath } from "../lib/pagePaths";
import { ELIMINATION_STAGES, eliminationStageOf } from "../postseason/eliminationBracket";
import { isForfeit } from "../lib/forfeit";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { roundLabel } from "./roundLabel";
import { displayName, nameParts } from "../lib/playerName";
import { ordinal } from "../teams/teamLeague";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { WidgetPanel } from "./Dashboard";
import { LatestScoresSkeleton, VISIBLE_ON_MOBILE } from "./HomeSkeleton";
import Crest from "../lib/Crest";
import GameListToggle from "./GameListToggle";

const LIST_ID = "latest-scores-list";

// The TV code on a phone, the short name from sm. Screen readers always get the name.
function Team({ team, won, home }) {
  return (
    <span className={`flex min-w-0 items-center gap-1.5 leading-tight wrap-anywhere ${home ? "flex-row-reverse text-right" : ""} ${won ? "font-bold" : "muted"}`}>
      <Crest url={team?.crestUrl} className="size-6 flex-none" animate={false} />
      <span aria-hidden="true" className="sm:hidden">{teamCode(team)}</span>
      <span className="max-sm:sr-only">{shortTeamName(team)}</span>
    </span>
  );
}

function ResultRow({ game, racePositions, seasonCode }) {
  const scored = game.localScore != null && game.roadScore != null;
  const homeWon = scored && game.localScore > game.roadScore;
  const awayWon = scored && game.roadScore > game.localScore;
  return (
    <Link to={gamePath(seasonCode, game)} className="result-row flex grow flex-col justify-center rounded-field py-2 sm:py-2.5 hover:bg-base-200 focus-visible:bg-base-200">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 text-xs sm:gap-2 sm:text-sm">
        <Team team={game.localTeam} won={homeWon} home />
        <span className="grid grid-cols-[1.6em_auto_1.6em] items-center gap-1 font-display text-[1.375rem] leading-6 font-bold tabular-nums">
          <span className={`text-right ${homeWon ? "result-winner" : ""}`}>{game.localScore ?? "-"}</span>
          <span className="muted text-base">-</span>
          <span className={awayWon ? "result-winner" : ""}>{game.roadScore ?? "-"}</span>
        </span>
        <Team team={game.roadTeam} won={awayWon} />
      </div>
      <div className="match-card-foot mt-1 flex w-fit max-w-full flex-wrap items-center justify-center gap-x-1 self-center text-xs empty:hidden sm:gap-x-2">
        <ResultFooter game={game} racePositions={racePositions} />
      </div>
    </Link>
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

// The surname can shrink to an ellipsis before the tag wraps. Keep the full name in the tooltip and for screen readers.
function ResultFooter({ game, racePositions }) {
  if (isForfeit(game)) return <span className="match-card-tag">Forfeit</span>;
  const { scorer = null, team = null } = topScorer(game) ?? {};
  const tag = resultTag(game, racePositions);
  const full = scorer ? displayName(scorer.personName ?? scorer.personKey) : null;
  const club = shortTeamName(team);
  return (
    <>
      {scorer ? (
        <span className="match-card-scorer max-w-max flex-1" title={`Top scorer: ${full} (${club}), ${scorer.points} points`}>
          <span aria-hidden="true" className="grid grid-cols-[minmax(1em,1fr)_auto] gap-[0.25em]">
            <span className="truncate">{nameParts(scorer.personName ?? scorer.personKey).last || full}</span>
            <span className="whitespace-nowrap">{teamCode(team)} <b>{scorer.points} PTS</b></span>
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

function resultsPath(seasonCode, game, format) {
  const params = new URLSearchParams({ phase: game.phaseCode });
  if (format?.family === "eliminationSeries" && game.phaseCode === "PO") {
    params.set("stage", ELIMINATION_STAGES[eliminationStageOf(game.groupName)]?.id ?? "other");
  } else if (game.roundNumber != null) {
    params.set("round", game.roundNumber);
  }
  return `/${seasonCode}/games?${params}`;
}

export default function RecentResults() {
  const { seasonCode } = useParams();
  const format = useSeasonFormat(seasonCode).data;
  const query = useQuery(recentGamesOptions(seasonCode));
  // Upset tags can arrive later than the scores.
  const raceQuery = useQuery(raceOptions(seasonCode, "RS"));
  const [showAll, setShowAll] = useState(false);
  const games = query.data?.games ?? [];
  const racePositions = new Map(
    (raceQuery.data?.rounds ?? []).map(({ round, standings }) => [round, new Map(standings.map((entry) => [entry.clubCode, entry]))]),
  );

  return (
    <WidgetPanel
      compact
      className="lg:h-full"
      title="Latest scores"
      isLoading={query.isLoading}
      isError={query.isError}
      onRetry={() => query.refetch()}
      isEmpty={query.isSuccess && games.length === 0}
      emptyMessage="No results yet."
      skeleton={<LatestScoresSkeleton />}
    >
      <div id={LIST_ID} className="lg:grid lg:grow">
        {games.map((game, index) => {
          const previous = games[index - 1];
          const label = roundLabel(game, format);
          const start = !previous || localDayKey(previous.scheduledAt) !== localDayKey(game.scheduledAt)
            || previous.roundNumber !== game.roundNumber || roundLabel(previous, format) !== label;
          return (
            <div key={game.gameCode} className={`lg:flex lg:flex-col ${index >= VISIBLE_ON_MOBILE && !showAll ? "max-sm:hidden" : ""}`}>
              {start ? (
                <h3 className="result-date flex items-center justify-between gap-2 rounded-field bg-base-200 px-2 py-1.5 text-xs font-semibold">
                  <span>{game.scheduledAt ? formatShortDate(game.scheduledAt) : "Date unknown"}</span>
                  <span className="muted">{label}</span>
                </h3>
              ) : null}
              <ResultRow seasonCode={seasonCode} game={game} racePositions={racePositions} />
            </div>
          );
        })}
      </div>
      <GameListToggle listId={LIST_ID} hiddenCount={games.length - VISIBLE_ON_MOBILE} expanded={showAll} setExpanded={setShowAll} />
      {games.length > 0 && <Link to={resultsPath(seasonCode, games[0], format)} className="panel-link mt-4 self-start">All results &rarr;</Link>}
    </WidgetPanel>
  );
}
