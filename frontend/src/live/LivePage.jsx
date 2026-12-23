import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { lazy, useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useParams } from "react-router";
import UpcomingGames from "../dashboard/UpcomingGames";
import { getLiveStatus, getLiveUrl, getSeasonGames } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { formatSeasonLabel } from "../lib/format";
import { sectionContainer, sectionItem } from "../lib/motion";
import PageHeader from "../lib/PageHeader";
import Panel from "../lib/Panel";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";
import { hasGameStillToFinishToday } from "./liveWindow";

// How often the page asks whether the live app is awake, and after how long it offers to go anyway.
const POLL_MS = 3000;
const SLOW_MS = 90_000;
// How often the open page looks at the clock again, so it enters a game day after the viewer's midnight and leaves it once
// the last game has run its course, without a reload.
const CLOCK_MS = 30_000;

// The current time, refreshed every `CLOCK_MS` while the page is mounted and at once when the viewer returns to the tab, with
// a way to refresh it on demand.
function useNow() {
  const [now, setNow] = useState(() => new Date());
  const tick = useCallback(() => setNow(new Date()), []);
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    const timer = setInterval(tick, CLOCK_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [tick]);
  return [now, tick];
}

// The live address with the theme this site is showing (the viewer's choice, or their system's), so the live app matches it.
function liveAddress(url) {
  const address = new URL(url);
  address.searchParams.set("theme", document.documentElement.dataset.theme === "light-euroleague" ? "light" : "dark");
  return address.href;
}

// Replacing this page's history entry, not adding one, so Back from the live app returns to the page before Live instead of
// landing here and being sent straight back.
const openLiveApp = (url) => window.location.replace(liveAddress(url));

// Shown while the free Render service wakes, in place of Render's own waiting page. After a long wait it offers a way through.
function OpeningLiveGames({ url, slow }) {
  return (
    <Panel as="section" className="flex flex-col items-center gap-4 px-4 py-12 text-center">
      <div role="status" className="flex flex-col items-center gap-2">
        <span aria-hidden="true" className="loading loading-spinner loading-lg mb-2 text-primary" />
        <p className="text-base font-semibold">Opening live games…</p>
        <p className="muted text-sm">The live scores service is starting up. This can take up to a minute.</p>
        {slow ? <p className="muted text-sm">This is taking longer than usual.</p> : null}
      </div>
      {slow && url ? (
        <a
          href={liveAddress(url)}
          className="link link-primary text-sm"
          onClick={(event) => {
            event.preventDefault();
            openLiveApp(url);
          }}
        >
          Go to live games anyway
        </a>
      ) : null}
    </Panel>
  );
}

// A game day's wait for the live app, mounted only while the day lasts: each game day starts with a fresh readiness check
// and a fresh "taking longer" timer, and leaving it stops both.
function LiveGameDay({ liveUrlQuery, scheduledGames, refreshNow }) {
  const liveUrl = liveUrlQuery.data ?? null;
  const [slow, setSlow] = useState(false);
  // Asked again every few seconds until the live app is awake. Not kept once the game day ends or the page goes: an old
  // "ready" could be stale.
  const statusQuery = useQuery({
    queryKey: ["live-status"],
    queryFn: getLiveStatus,
    gcTime: 0,
    retry: false,
    refetchInterval: (query) => (query.state.data?.ready ? false : POLL_MS),
  });
  const ready = statusQuery.data?.ready === true;

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);

  // The game day is only as fresh as the page's last clock tick, so a reply is checked against the actual time before the
  // page leaves: one that lands after the window ended is ignored, and the clock is refreshed so the page returns to the
  // schedule at once.
  useEffect(() => {
    if (!liveUrl || !ready) return;
    if (hasGameStillToFinishToday(scheduledGames ?? [], new Date())) openLiveApp(liveUrl);
    else refreshNow();
  }, [liveUrl, ready, scheduledGames, refreshNow]);

  if (liveUrlQuery.isError) {
    return <AsyncState status="error" message="Could not open live games." onRetry={() => liveUrlQuery.refetch()} />;
  }
  return <OpeningLiveGames url={liveUrl} slow={slow} />;
}

const NativeLivePage = import.meta.env.DEV ? lazy(() => import("./NativeLivePage")) : null;

export default function LivePage() {
  const { search } = useLocation();
  if (NativeLivePage && new URLSearchParams(search).get("native") === "1") return <NativeLivePage />;
  return <ExternalLivePage />;
}

// The current season's Live tab: on a day with a game still to finish it hands the tab to the separate live-games app;
// otherwise it shows the upcoming games. An older season's address goes to the current season's.
function ExternalLivePage() {
  useDocumentTitle("Live");
  const { seasonCode } = useParams();
  const [now, refreshNow] = useNow();
  const defaultSeasonQuery = useDefaultSeasonCode();
  const currentSeason = defaultSeasonQuery.data;
  const isCurrent = currentSeason != null && currentSeason === seasonCode;

  // The same query, key and limit as Home's Upcoming games, so both pages share one answer.
  const gamesQuery = useQuery({
    queryKey: ["games", seasonCode, "scheduled", "asc"],
    queryFn: () => getSeasonGames(seasonCode, { status: "scheduled", order: "asc", limit: 10 }),
    enabled: isCurrent,
  });
  const gameDay = gamesQuery.isSuccess && hasGameStillToFinishToday(gamesQuery.data.games ?? [], now);
  // Loaded before a game day starts, so the page can leave as soon as the live app is awake.
  const liveUrlQuery = useQuery({
    queryKey: ["live-url"],
    queryFn: getLiveUrl,
    staleTime: Infinity,
    enabled: isCurrent,
  });

  if (defaultSeasonQuery.isError || (defaultSeasonQuery.isSuccess && !currentSeason)) {
    return (
      <AsyncState
        status="error"
        message="Could not load seasons. Check your connection and try again."
        onRetry={() => defaultSeasonQuery.refetch()}
      />
    );
  }
  if (defaultSeasonQuery.isSuccess && !isCurrent) return <Navigate replace to={`/${currentSeason}/live`} />;
  if (gamesQuery.isError) {
    return <AsyncState status="error" message="Could not load today's games." onRetry={() => gamesQuery.refetch()} />;
  }
  if (!gamesQuery.isSuccess) return <AsyncState status="loading" label="Loading today's games" />;

  if (gameDay) {
    return <LiveGameDay liveUrlQuery={liveUrlQuery} scheduledGames={gamesQuery.data.games} refreshNow={refreshNow} />;
  }

  return (
    <m.div className="flex flex-col gap-6 lg:gap-4" variants={sectionContainer} initial="hidden" animate="show">
      <m.div variants={sectionItem}>
        <PageHeader
          stacked
          compact
          kicker={formatSeasonLabel(seasonCode)}
          title="Live"
          description={<p className="muted mt-1 text-sm">No games today. Live scores open here on game days.</p>}
        />
      </m.div>
      <m.div variants={sectionItem}>
        <UpcomingGames />
      </m.div>
    </m.div>
  );
}
