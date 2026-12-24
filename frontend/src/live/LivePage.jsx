import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";
import { getSeasonGames } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { gamePath } from "../lib/pagePaths";
import Panel from "../lib/Panel";
import { formatDate, formatSeasonLabel, formatShortDate, formatTimeOfDay } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useCardReturn } from "./useCardReturn";
import LiveCards from "./LiveCards";
import { gameDay, sharedContext } from "./gameDay";
import { useGameClock } from "./useGameClock";
import { useKnownResults } from "./useLive";

const ReplayLab = import.meta.env.DEV ? lazy(() => import("./ReplayLab")) : null;
const empty = [];
const loading = <AsyncState status="loading" label="Loading live games" skeleton={
  <div className="grid grid-cols-1 gap-4"><div className="skeleton h-28" /><div className="skeleton h-44" /></div>
} />;

// No day filter on the season API. Read bounded pages including results and schedule changes.
// The first response supplies the season size. Never poll the warehouse for score changes.
async function schedule(season) {
  const limit = 100;
  const page = offset => getSeasonGames(season, { order: "asc", limit, offset });
  const first = await page(0);
  const rows = [...first.games];
  const batchSize = 3;
  for (let offset = limit; offset < first.pagination.total; offset += batchSize * limit) {
    const count = Math.min(batchSize, Math.ceil((first.pagination.total - offset) / limit));
    const batch = await Promise.all(Array.from({ length: count }, (_, i) => page(offset + i * limit)));
    for (const result of batch) rows.push(...result.games);
  }
  return [...new Map(rows.map(game => [game.gameCode, game])).values()];
}

function LiveList({ season }) {
  const query = useQuery({
    queryKey: ["live-schedule", season],
    queryFn: () => schedule(season),
    retry: false,
  });
  const { remember } = useCardReturn(Boolean(query.data));
  const resolve = useKnownResults(season);
  const games = (query.data ?? empty).map(resolve);
  const now = useGameClock(games);
  const { today, recent, next } = gameDay(games, now);
  const tip = next[0];
  const todayContext = sharedContext(today);
  return (
    <div className="grid grid-cols-1 gap-5">
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="page-title"><span id="live-heading" tabIndex={-1}>Live</span></h1>
            <span className="muted text-sm font-semibold">{todayContext || formatSeasonLabel(season)}</span>
          </div>
          <p className="mt-1 text-sm">{formatDate(now, { dateStyle: "full" })}</p>
        </div>
        {tip && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {!today.length && <p role="status" className="muted text-sm">No games today.</p>}
            <Link to={gamePath(season, tip)} state={{ fixtureFrom: { pathname: `/${season}/live` } }}
              onClick={event => remember(event, tip.gameCode)}
              className="group grid min-w-0 gap-0.5 py-1 text-sm wrap-anywhere">
              <span className="font-semibold">
                <span className="mr-2 text-(--primary-text)">Next tip</span>
                <time dateTime={tip.scheduledAt}>{formatShortDate(tip.scheduledAt)} · {formatTimeOfDay(tip.scheduledAt)}</time>
              </span>
              <span className="font-bold group-hover:underline">
                {tip.localTeam?.abbreviatedName || tip.localTeam?.name || "Home"} vs {tip.roadTeam?.abbreviatedName || tip.roadTeam?.name || "Away"} →
              </span>
            </Link>
          </div>
        )}
      </header>
      {query.isPending && loading}
      {query.isError && <AsyncState compact status="error" message={query.data ? "Schedule updates delayed." : "Could not load the schedule."} onRetry={() => query.refetch()} />}
      {query.data && !today.length && !tip && (
        <Panel className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p role="status">No upcoming games scheduled.</p>
          <Link className="panel-link" to={`/${season}/games`}>View season games →</Link>
        </Panel>
      )}
      {today.length > 0 && <LiveCards remember={remember} season={season} games={today} now={now} todayContext={todayContext} />}
      {tip && <LiveCards remember={remember} season={season} games={next} now={now} fallback />}
      {recent.length > 0 && <LiveCards remember={remember} season={season} games={recent} now={now} recent />}
    </div>
  );
}

export default function LivePage() {
  useDocumentTitle("Live");
  const { seasonCode } = useParams();
  const [params] = useSearchParams();
  const current = useDefaultSeasonCode();
  if (current.isPending) return loading;
  if (!current.data) return <AsyncState status="error" message="Could not load seasons." onRetry={() => current.refetch()} />;
  if (seasonCode !== current.data) return <Navigate replace to={`/${current.data}/live`} />;
  if (ReplayLab && params.get("replay") === "1") return <Suspense fallback={loading}><ReplayLab /></Suspense>;
  return <>
    <LiveList season={seasonCode} />
    {ReplayLab && <Link to="?replay=1" className="btn btn-outline btn-sm mt-5">Replay lab</Link>}
  </>;
}
