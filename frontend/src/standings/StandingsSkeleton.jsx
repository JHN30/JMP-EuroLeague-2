import { SkeletonBlock, SkeletonPageHeader, SkeletonRankedRows, SkeletonTabs } from "../lib/Skeleton";

// Standings' skeletons, shared by each view (while its data loads) and the whole page (while its code or its phases load), so
// the two always match. This file imports none of the page's code, so the page skeleton stays out of its bundle.

// A phase's clubs: 20 in the modern league.
const CLUBS = 20;

// The table in its panel, as `StandingsTable` draws it: the header row, then a row per club.
export function StandingsTableSkeleton({ columns = 8 }) {
  return (
    <div aria-hidden="true" className="panel p-2">
      <div className="flex h-12 items-center border-b border-base-300 px-2">
        <div className="skeleton h-3.5 w-1/3" />
      </div>
      <SkeletonRankedRows rows={CLUBS} columns={columns} rowClassName="h-13" />
    </div>
  );
}

export function StandingsBodySkeleton({ showControls = true }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {showControls && <SkeletonTabs className="w-full sm:w-96" />}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <StandingsTableSkeleton />
        <div className="grid grid-cols-2 gap-3 max-xl:row-start-1 xl:grid-cols-1">
          <SkeletonBlock className="h-36" />
          <SkeletonBlock className="h-36" />
        </div>
      </div>
    </div>
  );
}

// The Advanced display: its scope, round and view switches over the table.
export function AdvancedStandingsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <SkeletonTabs className="w-full sm:w-96" />
      <SkeletonTabs className="w-full sm:w-80" />
      <StandingsTableSkeleton columns={10} />
    </div>
  );
}

// The Race display: the playback bar and selectors, then the chart beside the round's table from lg.
export function RaceSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <SkeletonBlock className="h-16" />
      <SkeletonTabs className="w-full" />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[2fr_1fr]">
        <SkeletonBlock className="h-112" />
        <div className="panel p-2">
          <SkeletonRankedRows rows={CLUBS} columns={2} rowClassName="h-[1.3rem]" />
        </div>
      </div>
    </div>
  );
}

// The whole page while its code or its phases load, laid out as `StandingsPage` lays out the Table display.
export default function StandingsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-6">
        <SkeletonPageHeader />
      </div>
      <SkeletonTabs className="mb-4 w-72" />
      <StandingsBodySkeleton />
    </div>
  );
}
