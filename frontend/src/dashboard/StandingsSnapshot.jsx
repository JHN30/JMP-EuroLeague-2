import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { Link, useParams } from "react-router";
import { homeStandingsOptions, raceOptions, recentGamesOptions, upcomingGamesOptions } from "./homeQueries";
import { listContainer, listItem } from "../lib/motion";
import CompetitionContext from "../lib/CompetitionContext";
import { seasonSlug } from "../lib/seasonSlug";
import { tableTiers, tierForPosition } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { useSummaryTableStage } from "../lib/useSummaryTableStage";
import { groupLabel, groupStandings, isGroupedTable } from "../standings/standingsGroups";
import { WidgetPanel } from "./Dashboard";
import { LeagueTableSkeleton } from "./HomeSkeleton";
import Crest from "../lib/Crest";
import TeamForm from "./TeamForm";
import { teamPath } from "../lib/pagePaths";

const MotionLink = m.create(Link);

// The line under the last place of a tier, in the Standings page's tier colours, with its meaning for screen readers.
const LINE = { postseason: "border-success/70", playin: "border-warning/70" };

// Each row's tier and whether a qualification line runs under it: after the last row of a qualifying tier, unless it is the
// table's last row. No lines when the season's format gives none (unknown, cancelled, or rules this table cannot place).
function tierLines(standings, tiers) {
  const rowTiers = standings.map((entry) => tierForPosition(entry.basic?.position, tiers));
  return rowTiers.map((tier, index) => (LINE[tier] && index < rowTiers.length - 1 && rowTiers[index + 1] !== tier ? tier : null));
}

// Each club's move since the round before the latest one ("up" is a positive number of places), within its group in a grouped
// table; nothing for the first round, a club whose group changed, or a race that did not load.
function placeMoves(raceRounds) {
  const latest = raceRounds?.at(-1);
  const previous = raceRounds?.at(-2);
  if (!latest || !previous) return { moves: new Map(), since: null };
  const before = new Map(previous.standings.map((entry) => [entry.clubCode, entry]));
  const moves = new Map();
  for (const entry of latest.standings) {
    const earlier = before.get(entry.clubCode);
    if (earlier?.position == null || entry.position == null || (earlier.groupName ?? null) !== (entry.groupName ?? null)) continue;
    moves.set(entry.clubCode, earlier.position - entry.position);
  }
  return { moves, since: previous.round };
}

// A club's move: "▲2" up, "▼1" down, a muted "–" when it held its place. The slot keeps its width, so every row's record lines up.
function PlaceMove({ by, since }) {
  const slot = "w-7 max-[380px]:w-6 flex-none text-center text-xs font-bold tabular-nums";
  // No comparison (first round, a group change, no race): blank. Held its place: a quiet dash, as the big tables mark it.
  if (by == null) return <span className={slot} />;
  if (by === 0) {
    return (
      <span className={`${slot} opacity-40`}>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{`no change${since != null ? ` since Round ${since}` : ""}`}</span>
      </span>
    );
  }
  const places = Math.abs(by) + (Math.abs(by) === 1 ? " place" : " places");
  return (
    <span className={`${slot} ${by > 0 ? "text-success" : "text-error"}`}>
      <span aria-hidden="true">{(by > 0 ? "▲" : "▼") + Math.abs(by)}</span>
      <span className="sr-only">{(by > 0 ? "up " : "down ") + places + (since != null ? ` since Round ${since}` : "")}</span>
    </span>
  );
}

function StandingRow({ entry, shortNames, seasonCode, line = null, labels, move = null, since = null }) {
  return (
    <m.li variants={listItem} className={`flex items-center gap-1 sm:gap-3 ${line ? `border-b-2 pb-1 ${LINE[line]}` : ""}`}>
      <span className={`rank ${entry.basic?.position === 1 ? "rank-1" : ""}`}>
        {entry.basic?.position ?? "-"}
      </span>
      <Link to={teamPath(seasonCode, { clubCode: entry.clubCode, name: entry.clubName })} className="link-hover flex min-w-0 flex-1 items-center gap-1 text-xs font-medium wrap-anywhere sm:gap-2 sm:text-base">
        <Crest url={entry?.crestUrl} className="size-6 flex-none max-[360px]:hidden max-[380px]:size-5" animate={false} />
        <span className="relative min-w-0">
          <span aria-hidden="true" className="sm:max-lg:hidden min-[1400px]:hidden">
            {shortNames.get(entry.clubCode) ?? entry.clubName ?? entry.clubTvCode ?? entry.clubCode}
          </span>
          <span className="max-sm:sr-only lg:max-[1400px]:sr-only">{entry.clubName ?? entry.clubCode}</span>
        </span>
      </Link>
      <TeamForm entry={entry} />
      <PlaceMove by={move} since={since} />
      <span className="muted min-w-9 flex-none text-right text-sm font-semibold tabular-nums sm:min-w-[2.6rem] sm:text-base">
        {entry.basic?.gamesWon ?? "-"}-{entry.basic?.gamesLost ?? "-"}
      </span>
      {line ? <span className="sr-only">Last {labels[line]} place</span> : null}
    </m.li>
  );
}

export default function StandingsSnapshot() {
  const { seasonCode } = useParams();
  const phaseCode = useSummaryTableStage(seasonCode);
  const query = useQuery(homeStandingsOptions(seasonCode, phaseCode));

  const standings = query.data?.standings ?? [];
  // The table after every round (the Standings page's Race view request), for each club's move since the previous round.
  const raceQuery = useQuery(raceOptions(seasonCode, phaseCode));
  const recent = useQuery(recentGamesOptions(seasonCode));
  const upcoming = useQuery(upcomingGamesOptions(seasonCode));
  const shortNames = new Map();
  for (const game of [...(recent.data?.games ?? []), ...(upcoming.data?.games ?? [])]) {
    for (const team of [game.localTeam, game.roadTeam]) {
      if (team?.abbreviatedName) shortNames.set(team.clubCode, team.abbreviatedName);
    }
  }
  const { moves, since } = placeMoves(raceQuery.data?.rounds);
  // Grouped tables repeat positions, so each group is its own list under its heading and no overall order is implied.
  const grouped = isGroupedTable(standings);
  const format = useSeasonFormat(seasonCode).data;
  const stage = format?.stages.find((entry) => entry.code === phaseCode);
  const stageName = stage?.name ?? "Regular Season";
  // The season's own qualification lines: Playoffs and Play-In now, the top eight or the Top 16 places in older formats, and
  // per group in a grouped table.
  const tiers = tableTiers(format, phaseCode, grouped ? "group" : "table");
  const labels = { postseason: { TS: "Top 16", FF: "Final Four" }[stage?.qualification[0]?.to] ?? "Playoff", playin: "Play-In" };
  const shownTiers = Object.keys(LINE).filter((tier) => tiers?.some((entry) => entry.tier === tier));

  return (
    <WidgetPanel
      compact
      className="lg:h-full"
      title={grouped ? "Group tables" : "League table"}
      isLoading={query.isLoading}
      isError={query.isError}
      onRetry={() => query.refetch()}
      isEmpty={query.isSuccess && standings.length === 0}
      emptyMessage="Standings not available yet."
      skeleton={<LeagueTableSkeleton />}
    >
      {grouped ? (
        <m.div
          className="min-h-0 flex-1 space-y-4 lg:flex lg:flex-col lg:justify-between"
          variants={listContainer}
          initial="hidden"
          animate="show"
        >
          <p className="muted text-xs">{stageName} · positions are within each group; there is no overall table.</p>
          {groupStandings(standings).map((group) => (
            <section key={group.name ?? "none"} aria-label={groupLabel(group.name)}>
              <h3 className="micro-label mb-2">{groupLabel(group.name)}</h3>
              <ol className="space-y-1">
                {tierLines(group.standings, tiers).map((line, index) => (
                  <StandingRow shortNames={shortNames} key={group.standings[index].clubCode} entry={group.standings[index]} seasonCode={seasonCode} line={line} labels={labels} move={moves.get(group.standings[index].clubCode)} since={since} />
                ))}
              </ol>
            </section>
          ))}
        </m.div>
      ) : (
        <m.ol
          className="min-h-0 flex-1 space-y-1 lg:flex lg:flex-col lg:justify-between"
          variants={listContainer}
          initial="hidden"
          animate="show"
        >
          {tierLines(standings, tiers).map((line, index) => (
            <StandingRow shortNames={shortNames} key={standings[index].clubCode} entry={standings[index]} seasonCode={seasonCode} line={line} labels={labels} move={moves.get(standings[index].clubCode)} since={since} />
          ))}
        </m.ol>
      )}
      {shownTiers.length > 0 ? (
        <p className="muted mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-hidden="true">
          {shownTiers.map((tier) => (
            <span key={tier} className="flex items-center gap-1.5">
              <span className={`w-4 border-b-2 ${LINE[tier]}`} />
              {labels[tier]} places
            </span>
          ))}
        </p>
      ) : null}
      {seasonSlug(seasonCode) !== "2021" && <CompetitionContext seasonCode={seasonCode} phaseCode={phaseCode} roundNumber={query.data?.round} className="mt-4 mb-4" />}
      <MotionLink
        to={`/${seasonCode}/standings`}
        className="panel-link mt-4 inline-block"
        whileHover={{ x: 3 }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: "spring", stiffness: 420, damping: 28 }}
      >
        View full standings &rarr;
      </MotionLink>
    </WidgetPanel>
  );
}
