import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";
import { getSeasonGames } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import PageHeader from "../lib/PageHeader";
import Panel from "../lib/Panel";
import { formatSeasonLabel } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useCardReturn } from "./useCardReturn";
import LiveCards from "./LiveCards";
import { gameDay } from "./gameDay";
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
  for (let offset = limit; offset < first.pagination.total; offset += limit) {
    const result = await page(offset);
    rows.push(...result.games);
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
  if (query.isPending) return loading;
  if (query.isError && !query.data) {
    return <AsyncState status="error" message="Could not load the schedule." onRetry={() => query.refetch()} />;
  }
  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader stacked compact title={<span id="live-heading" tabIndex={-1}>Live</span>} kicker={formatSeasonLabel(season)}
        description={<p className="muted mt-1 text-sm">{new Date(now).toLocaleDateString(undefined, { dateStyle: "full" })}</p>} />
      {query.isError && <AsyncState status="error" message="Schedule updates delayed." onRetry={() => query.refetch()} />}
      {!today.length && <p role="status" className="muted">No games today.</p>}
      {today.length > 0 && <LiveCards remember={remember} season={season} games={today} now={now} />}
      {recent.length > 0 && <LiveCards remember={remember} season={season} games={recent} now={now} recent />}
      {next.length > 0 && <LiveCards remember={remember} season={season} games={next} now={now} fallback />}
      {!today.length && !next.length && <Panel className="p-5">No upcoming games scheduled.</Panel>}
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
