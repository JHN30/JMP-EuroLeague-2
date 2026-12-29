import { useSearchParams } from "react-router";
import { SkeletonPanelHead } from "../lib/Skeleton";

// Compare's skeletons: the landing's upcoming games, an opened comparison's sections, and the whole page (while its code, its
// phases or its teams load), so the page and its parts always match. This file imports none of the page's code, so the page
// skeleton stays out of its bundle.

const range = (length) => Array.from({ length }, (_, index) => index);

// The featured pair and the day's compact fixtures.
export function UpcomingGamesSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="skeleton mb-3 h-6 w-32 max-w-full" />
      <div className="grid gap-4 lg:grid-cols-2">
        {range(2).map(index => <div key={index} className="skeleton h-44 sm:h-52" />)}
        {range(2).map(index => (
          <div key={index} className="panel space-y-3 p-4">
            <div className="skeleton h-5 w-24 max-w-full" />
            {range(4).map(row => <div key={row} className="skeleton h-14" />)}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- An opened comparison ----

// A list of `rows` rows, each a face or crest, a name with a line under it and a figure.
function ListRows({ rows, rowClassName = "h-13" }) {
  return range(rows).map((index) => (
    <div key={index} className={`flex items-center gap-3 border-b border-base-300 last:border-0 ${rowClassName}`}>
      <div className="skeleton size-8 flex-none rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="skeleton h-4 w-36 max-w-full" />
        <div className="skeleton h-3 w-20" />
      </div>
      <div className="skeleton h-4 w-24" />
    </div>
  ));
}

// One side of the pair header: the crest or portrait over the name and a line under it.
function PairSide({ players, alignEnd = false }) {
  if (!players) {
    // A club: the crest over its name and place below sm, beside them from sm, mirrored on the road side.
    return (
      <div className={`flex flex-col items-center gap-1 sm:gap-3 ${alignEnd ? "sm:flex-row-reverse" : "sm:flex-row"}`}>
        <div className="skeleton size-9 flex-none rounded-box sm:size-12" />
        <div className={`flex min-w-0 flex-col items-center gap-1.5 sm:flex-1 ${alignEnd ? "sm:items-end" : "sm:items-start"}`}>
          <div className="skeleton h-5 w-24 max-w-full sm:w-48" />
          <div className="skeleton h-3 w-16" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`skeleton flex-none ${players ? "h-24 w-20 rounded-box sm:h-28 sm:w-24" : "size-16 rounded-box sm:size-20"}`} />
      <div className="skeleton h-5 w-28 max-w-full sm:w-40" />
      <div className="skeleton h-3 w-20" />
    </div>
  );
}

// The top of an opened comparison: the way back, the pair header (two clubs or players either side), then the section tabs
// beside the selects.
function OpenedTop({ players }) {
  return (
    <>
      <div className="mb-1 flex h-8 items-center max-sm:hidden">
        <div className="skeleton h-4 w-16" />
      </div>
      <div className={`panel relative mb-6 overflow-hidden p-4 ${players ? "sm:p-5" : ""}`}>
        <div className="absolute inset-x-0 top-0 h-0.5 bg-primary" />
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
          <PairSide players={players} />
          <div className="skeleton h-6 w-8" />
          <PairSide players={players} alignEnd />
        </div>
        {players ? null : (
          <div className="mt-3 flex justify-center border-t border-base-300 pt-3">
            <div className="skeleton h-8 w-48" />
          </div>
        )}
      </div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="skeleton h-11 w-96 max-w-full" />
        <div className="skeleton h-14 w-44 max-sm:w-full" />
      </div>
    </>
  );
}

// A panel heading with the line of explanation under it, as most comparison panels have.
function HeadWithNote({ title }) {
  return (
    <>
      <SkeletonPanelHead title={title} />
      <div className="skeleton -mt-2 mb-4 h-3.5 w-80 max-w-full" />
    </>
  );
}

// The team Overview's recent form panel body: each club's last five games over its home and away record.
export function TeamFormBodySkeleton() {
  return (
    <div aria-hidden="true">
      <SkeletonPanelHead title="w-48" />
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {range(2).map((side) => (
          <div key={side} className="flex flex-col gap-2.5">
            <div className="skeleton h-5 w-40" />
            {range(5).map((index) => (
              <div key={index} className="flex h-6 items-center gap-2">
                <div className="skeleton size-5 rounded-full" />
                <div className="skeleton h-3.5 w-28" />
                <div className="skeleton ml-auto h-3.5 w-12" />
              </div>
            ))}
            <div className="skeleton h-4 w-36" />
          </div>
        ))}
      </div>
    </div>
  );
}

// The team Overview's players to watch panel body: the heading beside the compare button, then each club's three top scorers.
export function TeamWatchBodySkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <HeadWithNote title="w-32" />
        </div>
        <div className="skeleton h-8 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 sm:grid-cols-2">
        {range(2).map((side) => (
          <div key={side}>
            <div className="skeleton mb-2 h-5 w-32" />
            <ListRows rows={3} rowClassName="h-11" />
          </div>
        ))}
      </div>
    </div>
  );
}

// The matchup panel: each club's measures ranked higher, side by side.
export function TeamMatchupSkeleton() {
  return (
    <div aria-hidden="true" className="overview-summary">
      <div className="panel min-w-0 p-4">
        <SkeletonPanelHead title="w-32" />
        <MirroredRows rows={8} />
      </div>
      <div className="panel min-w-0 p-4">
        <SkeletonPanelHead title="w-28" />
        <div className="skeleton mx-auto aspect-square w-60 max-w-full rounded-full" />
      </div>
    </div>
  );
}

export function TeamOverviewSkeleton() {
  return (
    <div aria-hidden="true" className="grid min-w-0 grid-cols-1 gap-4">
      <TeamMatchupSkeleton />
      <div className="overview-secondary">
        <div className="panel p-4"><TeamFormBodySkeleton /></div>
        <div className="panel p-4"><TeamWatchBodySkeleton /></div>
      </div>
    </div>
  );
}

export function ComparisonStatsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-3 flex items-center justify-between">
        <div className="skeleton h-6 w-24" />
        <div className="skeleton h-10 w-32" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {range(2).map((side) => <div key={side} className="skeleton h-28" />)}
      </div>
      <div className="my-4 flex justify-between gap-2">
        <div className="skeleton h-11 w-36" />
        <div className="skeleton h-11 w-44" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {range(2).map((side) => (
          <div key={side} className="panel p-4">
            {range(6).map((row) => (
              <div key={row} className="flex h-12 items-center justify-between gap-3">
                <div className="skeleton h-4 w-1/5" />
                <div className="skeleton h-4 w-1/4" />
                <div className="skeleton h-4 w-1/5" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// The two impact rosters while their numbers load.
export function ImpactRowsSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      {range(2).map((side) => (
        <div key={side} className="panel p-3">
          <div className="skeleton mb-3 h-9 w-40" />
          <div className="skeleton h-8 w-full" />
          <ListRows rows={5} rowClassName="h-12 max-sm:h-10" />
        </div>
      ))}
    </div>
  );
}

export function RostersSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="skeleton h-10 w-48 max-w-full" />
      <div className="panel grid grid-cols-2 items-center gap-4 p-4 md:grid-cols-3">
        {range(2).map((side) => (
          <div key={side} className="flex flex-col items-center gap-3">
            <div className="skeleton size-24 max-w-full rounded-full" />
            <div className="skeleton h-7 w-44 max-w-full" />
            <div className="skeleton h-10 w-32 max-w-full" />
          </div>
        ))}
        <div className="col-span-2 md:col-span-1 md:col-start-2 md:row-start-1">
          <MirroredRows rows={6} />
          <div className="skeleton mx-auto mt-4 h-11 w-36 max-w-full" />
        </div>
        <div className="skeleton col-span-full h-16" />
      </div>
      <div className="skeleton h-10 w-48 max-w-full" />
      <div className="panel p-4"><MirroredRows rows={5} /></div>
    </div>
  );
}

// Shared team and player Trends layout, with the comparisons above the phase breakdowns.
export function TrendsSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4">
      <div className="skeleton h-11 w-full" />
      <div className="panel p-4">
        <div className="skeleton mb-3 h-9 w-full" />
        {range(3).map((index) => (
          <div key={index} className="grid grid-cols-3 items-center gap-4 border-t border-base-300 py-5">
            <div className="skeleton h-14" />
            <div className="skeleton mx-auto h-5 w-20 max-w-full" />
            <div className="skeleton h-14" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {range(2).map((index) => <div className="panel p-4" key={index}><MirroredRows rows={6} /></div>)}
      </div>
    </div>
  );
}

export function PlayerFormBodySkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {range(2).map((side) => (
        <div key={side} className="flex flex-col gap-2.5">
          <div className="skeleton h-5 w-44" />
          <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-4">
            <div className="grid grid-cols-4 gap-2 lg:grid-cols-2 lg:gap-y-3">
              {range(4).map((index) => (
                <div key={index} className="flex flex-col gap-1.5">
                  <div className="skeleton h-3 w-8" />
                  <div className="skeleton h-5 w-14" />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {range(5).map((index) => (
                <div key={index} className="flex h-5 items-center gap-2 max-sm:h-11">
                  <div className="skeleton size-5 rounded-full" />
                  <div className="skeleton h-3.5 w-24" />
                  <div className="skeleton ml-auto h-3.5 w-28" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// A row of two aligned halves with a label between them, as the season line and the season highs lay them out.
function MirroredRows({ rows }) {
  return range(rows).map((index) => (
    <div key={index} className="flex h-9 items-center gap-3 border-b border-base-300 last:border-0">
      <div className="skeleton h-3.5 w-10" />
      <div className="skeleton h-2 flex-1" />
      <div className="skeleton h-2 flex-1" />
      <div className="skeleton h-3.5 w-10" />
    </div>
  ));
}

// The player Overview's "When they met" body while the game logs load.
export function PlayerMeetingsBodySkeleton() {
  return (
    <div aria-hidden="true">
      <MirroredRows rows={2} />
    </div>
  );
}

// The player Overview's "Season highs" body while the game logs load: one row per stat (PTS, REB, AST, STL, BLK, PIR).
export function PlayerHighsBodySkeleton() {
  return (
    <div aria-hidden="true">
      <MirroredRows rows={6} />
    </div>
  );
}

export function PlayerOverviewSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <TeamMatchupSkeleton />
      <div className="panel p-4">
        <SkeletonPanelHead title="w-32" />
        <PlayerFormBodySkeleton />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="panel p-4">
          <SkeletonPanelHead title="w-32" />
          <PlayerMeetingsBodySkeleton />
        </div>
        <div className="panel p-4">
          <SkeletonPanelHead title="w-28" />
          <PlayerHighsBodySkeleton />
        </div>
      </div>
    </div>
  );
}

// The whole page, laid out as `ComparisonsPage` lays it out: the landing (the header, the Teams and Players tabs, then the
// pickers above suggestions), or, with both sides in the address, the opened
// comparison's top over its Overview.
export default function CompareSkeleton() {
  const [searchParams] = useSearchParams();
  const players = searchParams.get("view") === "players";
  const opened = players
    ? searchParams.get("playerA") && searchParams.get("playerB")
    : searchParams.get("teamA") && searchParams.get("teamB");
  if (opened) {
    return (
      <div aria-hidden="true">
        <OpenedTop players={players} />
        {players ? <PlayerOverviewSkeleton /> : <TeamOverviewSkeleton />}
      </div>
    );
  }

  return (
    <div aria-hidden="true">
      <div className="mb-4 flex flex-wrap justify-between gap-2">
        <div className="skeleton h-12 w-32 max-w-full" />
        <div className="skeleton h-12 w-44 max-w-full" />
      </div>
      <div className="skeleton mb-6 h-24 w-full max-w-3xl sm:h-12" />
      <UpcomingGamesSkeleton />
    </div>
  );
}
