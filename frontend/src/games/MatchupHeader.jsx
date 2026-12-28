import { Fragment } from "react";
import { gameRoundLabel } from "../lib/phaseSummary";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getSeasonStandings } from "../lib/api";
import Panel from "../lib/Panel";
import { formatCount } from "../lib/format";
import { displayName, readableName } from "../lib/playerName";
import { groupedStageCodes } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { eliminationStageLabel } from "../postseason/eliminationBracket";
import { groupPositionLabel } from "../standings/standingsGroups";
import { shortTeamName, teamName } from "./gameUtils";
import Crest from "../lib/Crest";
import { teamPath } from "../lib/pagePaths";

// The badge of a game not yet played, from the warehouse's derived status (the source's own label can still say "Confirmed").
const STATUS_LABELS = { scheduled: "Scheduled", awaiting_result: "Awaiting result", postponed: "Postponed", cancelled: "Cancelled" };

const DATE_FORMAT ={ weekday: "short", day: "numeric", month: "short", year: "numeric" };

function formatGameDate(scheduledAt) {
  return scheduledAt ? new Date(scheduledAt).toLocaleDateString(undefined, DATE_FORMAT) : "TBD";
}

function formatTipOff(scheduledAt) {
  return scheduledAt ? new Date(scheduledAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "TBD";
}

// A known club's crest and name open its team page; a side still to be set (TBD) is plain.
function Side({ team, seasonCode, position, groupPlace, won }) {
  const linked = Boolean(team?.clubCode && seasonCode);
  const Root = linked ? Link : "div";
  return (
    <Root
      {...(linked ? { to: teamPath(seasonCode, team) } : {})}
      className={`flex min-w-0 flex-col items-center gap-1 text-center sm:gap-2${linked ? " group rounded-field" : ""}`}
    >
      <Crest url={team?.crestUrl} header animate={false} keepSlot className="h-12 w-12 flex-none sm:h-20 sm:w-20 lg:h-16 lg:w-16" />
      <p className={`max-w-full text-sm max-[23rem]:text-xs leading-tight wrap-anywhere font-bold sm:text-2xl ${won ? "text-primary" : ""}${linked ? " group-hover:underline" : ""}`} title={team ? teamName(team) : undefined}>
        {shortTeamName(team)}
        {position != null ? (
          <span className="muted ms-1 inline-block font-normal">
            <span aria-hidden="true">({position})</span>
            <span className="sr-only">, {groupPlace ? `${groupPlace} position` : `league position ${position}`}</span>
          </span>
        ) : null}
      </p>
    </Root>
  );
}

// The facts about the game itself, as EuroLeague's match information box gives them: a small label over each value, side by side from sm.
// Below sm they take two columns (the arena beside the crowd, the officials across the width) in smaller type. A fact the game does
// not have is left out, and with none there is no strip at all.
function MatchInfo({ items }) {
  const shown = items.filter((item) => item.value);
  if (shown.length === 0) return null;
  // A half-width fact left without a partner (the arena of a game with no crowd figure) takes the whole row too.
  const halves = shown.filter((item) => !item.wide);
  const spans = (item) => item.wide || (halves.length % 2 === 1 && item === halves.at(-1));
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-base-300 pt-3 text-center sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
      {shown.map((item) => (
        <div key={item.label} className={`min-w-0${spans(item) ? " max-sm:col-span-2" : ""}`}>
          <dt className="micro-label">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold wrap-break-word sm:text-base">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// The arena as the Arena entry reads: the feed writes most names in capitals ("BELGRADE ARENA"), so those read in title case and a
// name with its own lower-case letters is left as it is. Its capacity (only when the crowd is not shown) and the feed's neutral-venue
// flag go in small lines under it.
function arenaValue(venue, showCapacity) {
  if (!venue?.name) return null;
  return (
    <>
      {readableName(venue.name)}
      {showCapacity && venue.capacity ? <span className="muted block text-xs font-normal">Capacity {formatCount(venue.capacity)}</span> : null}
      {venue.neutral ? <span className="muted block text-xs font-normal">Neutral venue</span> : null}
    </>
  );
}

function SeasonComparisonLink({ game, seasonCode }) {
  const teamA = game.localTeam?.clubCode;
  const teamB = game.roadTeam?.clubCode;
  if (!game.played || !teamA || !teamB) return null;

  const params = new URLSearchParams({ teamA, teamB, game: game.gameCode });
  if (game.phaseCode) params.set("phase", game.phaseCode);
  return (
    <div className="mt-3 flex justify-center">
      <Link
        to={`/${seasonCode}/compare?${params}`}
        state={{ fromGame: game.gameCode }}
        className="btn btn-sm btn-outline touch-target h-auto max-w-full py-1.5 text-center whitespace-normal"
      >
        Compare these teams this season
      </Link>
    </div>
  );
}

// The game page's header, laid out like EuroLeague's: each club's crest, short name and current league position at its end of the
// card, the score (or the tip-off time) in the middle and the round and date in one line under them. The position is the
// club's place in the latest regular-season standings, shown for a regular-season game once those have loaded; without it
// the brackets are left out, with no error and no placeholder.
export default function MatchupHeader({ game, overtime, officials = [], venue = null, seasonCode, localWon, roadWon }) {
  const format = useSeasonFormat(seasonCode).data;
  const cancelled = format?.status === "cancelled";
  // In a grouped table stage the bracket is the club's place within its own group, from that stage's table.
  const groupedStage = groupedStageCodes(format).has(game.phaseCode);
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, groupedStage ? game.phaseCode : "RS"],
    queryFn: () => getSeasonStandings(seasonCode, groupedStage ? game.phaseCode : "RS"),
    enabled: game.phaseCode === "RS" || groupedStage,
  });
  const entries = new Map((standingsQuery.data?.standings ?? []).map((entry) => [entry.clubCode, entry]));
  const positionOf = (team) => ((game.phaseCode === "RS" || groupedStage) && team?.clubCode ? (entries.get(team.clubCode)?.basic?.position ?? null) : null);
  const groupPlaceOf = (team) => (groupedStage && team?.clubCode ? groupPositionLabel(entries.get(team.clubCode)) : null);
  const attendance = game.played && venue?.attendance ? formatCount(venue.attendance) : null;
  const round = eliminationStageLabel(format, game) ?? gameRoundLabel(game);

  return (
    <Panel as="section" className="match-header relative mb-6 overflow-hidden p-4 sm:p-5">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-primary" />
      <h1 className="sr-only">
        {teamName(game.localTeam)} vs {teamName(game.roadTeam)}
      </h1>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 sm:gap-6">
        <Side team={game.localTeam} seasonCode={seasonCode} position={positionOf(game.localTeam)} groupPlace={groupPlaceOf(game.localTeam)} won={localWon} />
        <div className="flex flex-col items-center gap-1 text-center">
          {game.played ? (
            <>
              <p className="stat-value text-3xl sm:text-5xl">
                <span className={localWon ? "text-primary" : ""}>{game.localScore ?? "-"}</span>
                <span className="muted px-1 font-normal sm:px-2"> - </span>
                <span className={roadWon ? "text-primary" : ""}>{game.roadScore ?? "-"}</span>
              </p>
              <p className="micro-label">{game.gameStatus === "Walkover" ? "Forfeit" : overtime ? "Final · OT" : "Final"}</p>
            </>
          ) : cancelled ? (
            <span className="stat-badge stat-badge-neutral inline-flex">Not played</span>
          ) : (
            <>
              <p className="stat-value text-3xl sm:text-5xl">{formatTipOff(game.scheduledAt)}</p>
              <span className="stat-badge stat-badge-neutral inline-flex">{STATUS_LABELS[game.status] ?? "Scheduled"}</span>
            </>
          )}
        </div>
        <Side team={game.roadTeam} seasonCode={seasonCode} position={positionOf(game.roadTeam)} groupPlace={groupPlaceOf(game.roadTeam)} won={roadWon} />
      </div>
      <p className="muted mt-3 text-center text-sm">
        {groupedStage && game.groupName ? `${game.groupName} · ` : ""}{round} · {cancelled && !game.played ? "Originally scheduled: " : ""}{formatGameDate(game.scheduledAt)}
      </p>
      <SeasonComparisonLink game={game} seasonCode={seasonCode} />
      <MatchInfo
        items={[
          { label: "Arena", value: arenaValue(venue, !attendance) },
          { label: "Attendance", value: attendance },
          {
            label: "Officials",
            wide: true,
            value: officials.length > 0 && officials.map((official, index) => (
              <Fragment key={official.number}>
                {index > 0 ? " " : null}
                <span className="inline-block max-w-full wrap-anywhere">
                  {displayName(official.name)}{index < officials.length - 1 ? "," : ""}
                </span>
              </Fragment>
            )),
          },
        ]}
      />
    </Panel>
  );
}
