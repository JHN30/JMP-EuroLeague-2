import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";
import { focusManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useConfirmedGames, useFinalGames, useKnownResults } from "../live/useLive";
import { inWindow } from "../live/gameDay";
import { confirmedInRound } from "../live/fixtureStatus";
import { hasGameStillToFinishToday } from "../live/liveWindow";
import AsyncState from "../lib/AsyncState";
import { formatSeasonLabel } from "../lib/format";
import { sectionContainer, sectionItem } from "../lib/motion";
import { hasLoadingIssues, LOADING_ISSUES_NOTE, seasonStatusText, stageRoundLabel } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import Panel from "../lib/Panel";
import PageHeader from "../lib/PageHeader";
import PanelHeader from "../lib/PanelHeader";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import KpiStrip from "./KpiStrip";
import HotRightNow from "./HotRightNow";
import RecentResults from "./RecentResults";
import RoundInReview from "./RoundInReview";
import StandingsSnapshot from "./StandingsSnapshot";
import { roundProgress, roundStatus } from "./roundStatus";
import UpcomingGames from "./UpcomingGames";
import { homeStandingsOptions, roundsOptions, startHome, upcomingGamesOptions, upcomingRoundOptions } from "./homeQueries";

// `skeleton` stands in for the content while it loads (see `AsyncState`).
export function WidgetPanel({ kicker, title, trailing, compact = false, isLoading, isError, onRetry, isEmpty, emptyMessage, skeleton = null, className = "", children }) {
  const status = isLoading ? "loading" : isError ? "error" : isEmpty ? "empty" : "ready";
  return (
    <Panel as="section" className={`flex flex-col p-4 sm:p-5 lg:p-6 ${className}`}>
      <PanelHeader kicker={kicker} title={title} trailing={trailing} compact={compact} />
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={status}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <AsyncState
            status={status}
            message={isError ? "Could not load this section." : emptyMessage}
            onRetry={onRetry}
            errorClassName=""
            compact
            skeleton={skeleton}
          >
            {children}
          </AsyncState>
        </m.div>
      </AnimatePresence>
    </Panel>
  );
}

// The current time, refreshed every minute, so the header's round line moves on ("in 3 days", "tomorrow", "under way") without a reload.
function useNow(intervalMs) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export default function Dashboard() {
  useDocumentTitle("Home");
  const { seasonCode } = useParams();
  // Before any query below or in a widget mounts. The page mounts anew for each season.
  const client = useQueryClient();
  useState(() => startHome(client, seasonCode));
  // Back on the tab, React Query refreshes each stale widget just after telling its listeners, so the combined request is under
  // way by then and the widgets wait for it.
  useEffect(() => focusManager.subscribe((focused) => {
    if (focused) startHome(client, seasonCode);
  }), [client, seasonCode]);
  const standingsQuery = useQuery(homeStandingsOptions(seasonCode, "RS"));
  const round = standingsQuery.data?.round ?? null;

  // The current round is the round of the next unplayed game (the first of Upcoming games' own query); its games, under the key the
  // Compare page uses for the same request, say where it stands.
  const now = useNow(60_000);
  const nextQuery = useQuery(upcomingGamesOptions(seasonCode));
  const nextGame = nextQuery.data?.games?.[0] ?? null;
  const roundQuery = useQuery(upcomingRoundOptions(seasonCode, nextGame?.phaseCode, nextGame?.roundNumber));
  const hasPlayed = (standingsQuery.data?.standings ?? []).some((entry) => (entry.basic?.gamesPlayed ?? 0) > 0);

  // The season's format says which stage the next round belongs to and, when no game is scheduled, whether the season finished, was
  // cancelled or is waiting for its next stage's fixtures: an empty schedule alone cannot prove the season is over.
  const formatQuery = useSeasonFormat(seasonCode);
  const format = formatQuery.data ?? null;
  const finishedWithNoGames = formatQuery.isSuccess && format?.status === "completed" && nextQuery.isSuccess && nextQuery.data?.games?.length === 0;
  const nextStage = format?.stages.find((stage) => stage.code === nextGame?.phaseCode) ?? null;
  // Outside the regular season a round's own name ("Game 2", "Semifinal") comes from the phase's rounds, the same request as Games.
  const stageRoundsQuery = useQuery({
    ...roundsOptions(seasonCode, nextGame?.phaseCode),
    enabled: Boolean(nextGame?.phaseCode) && nextGame?.phaseCode !== "RS",
  });
  const stageRoundName = stageRoundsQuery.data?.rounds?.find((entry) => entry.number === nextGame?.roundNumber)?.name ?? null;

  const isCurrent = useDefaultSeasonCode().data === seasonCode;
  const confirmed = useConfirmedGames();
  const finals = useFinalGames();
  const roundGames = (roundQuery.data?.games ?? []).map(useKnownResults(seasonCode));
  const activeSeason = isCurrent && !["cancelled", "completed"].includes(format?.status) ? seasonCode : null;
  const progress = roundProgress(roundGames, now, activeSeason, confirmed, finals);
  const live = activeSeason ? confirmedInRound(confirmed, seasonCode, progress.games) : 0;
  // The header ticks once a minute. Reserve the count line before cards enter the window between ticks.
  const reserveCount = isCurrent && roundGames.some(game => inWindow(game, now.getTime()) || inWindow(game, now.getTime() + 60_000));
  let title = round != null ? `Round ${round}` : "Season overview";
  let statusLine = null;
  if (nextQuery.isPending || (nextGame && roundQuery.isPending)) {
    // Until the games arrive the latest played round would be the wrong one to name.
    title = "Season overview";
  } else if (nextGame && roundQuery.isSuccess) {
    const roundName = nextGame.phaseCode === "RS" ? (nextGame.roundName ?? `Round ${nextGame.roundNumber}`) : (stageRoundName ?? nextGame.roundName);
    title = nextStage ? stageRoundLabel(nextStage, roundName) : (nextGame.roundName ?? `Round ${nextGame.roundNumber}`);
    statusLine = roundStatus(progress.games, now, live, progress.partial)?.line ?? null;
  } else if (nextQuery.isSuccess && !nextGame) {
    title = "Season overview";
    if (format) {
      statusLine = seasonStatusText(format, { hasScheduledGame: false });
    } else if (formatQuery.isError && hasPlayed) {
      statusLine = "Season status is unavailable.";
    }
  }
  // A scheduled game can link to Live. Only confirmed scores contribute to the count.
  const gameDay = activeSeason && roundQuery.isSuccess && (live > 0 || hasGameStillToFinishToday(progress.games, now));
  if (hasLoadingIssues(format)) statusLine = statusLine ? `${statusLine} ${LOADING_ISSUES_NOTE}` : LOADING_ISSUES_NOTE;

  return (
    <m.div className="flex flex-col gap-6 lg:gap-4" variants={sectionContainer} initial="hidden" animate="show">
      <m.div variants={sectionItem}>
        <PageHeader
          stacked
          compact
          kicker={formatSeasonLabel(seasonCode)}
          title={title}
          description={
            statusLine ? (
              <p className={`muted mt-1 text-sm ${reserveCount ? "min-h-[3lh] min-[400px]:min-h-[2lh] lg:min-h-0" : ""}`}>
                {statusLine}
                {gameDay ? (
                  <>
                    {" · "}
                    <Link to={`/${seasonCode}/live`} className="link link-primary font-semibold no-underline hover:underline">
                      Follow live &rarr;
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null
          }
        >
          <nav aria-label="Home shortcuts" className="mt-2 flex w-full flex-wrap gap-2 sm:hidden">
            <a className="btn btn-sm btn-outline min-h-11 flex-1" href="#latest-scores">Latest scores</a>
            <a className="btn btn-sm btn-outline min-h-11 flex-1" href="#standings">Standings</a>
          </nav>
        </PageHeader>
      </m.div>
      {!finishedWithNoGames && (
        <m.div variants={sectionItem}>
          <UpcomingGames pageTitle={title} />
        </m.div>
      )}
      <m.div variants={sectionItem} className="grid gap-6 lg:grid-cols-2 lg:gap-4">
        <div id="latest-scores" tabIndex={-1} className="min-w-0 scroll-mt-[calc(var(--app-nav-height)+1rem)]">
          <RecentResults />
        </div>
        <div id="standings" tabIndex={-1} className="min-w-0 scroll-mt-[calc(var(--app-nav-height)+1rem)]">
          <StandingsSnapshot />
        </div>
      </m.div>
      <m.div variants={sectionItem} className="grid gap-6 lg:grid-cols-2 lg:gap-4">
        <RoundInReview />
        <HotRightNow />
      </m.div>
      <m.div variants={sectionItem}>
        <KpiStrip />
      </m.div>
    </m.div>
  );
}
