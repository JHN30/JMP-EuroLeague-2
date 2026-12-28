import { SkeletonPanelHead } from "../lib/Skeleton";

// The team page's skeletons: the whole page (while its code or the team loads) and each tab and Overview panel (while its data
// loads), so the two always match. Each mirrors the loaded markup's grid, gaps and paddings. This file imports none of the
// page's code, so the page skeleton stays out of its bundle.

const range = (length) => Array.from({ length }, (_, index) => index);

// A label over a value, as the snapshot and roster facts draw them.
function FactSkeleton({ value = "h-5 w-12" }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="skeleton h-3 w-16" />
      <div className={`skeleton ${value}`} />
    </div>
  );
}

function TeamTopSkeleton() {
  return (
    <>
      <div className="mb-1 flex h-8 items-center max-sm:hidden">
        <div className="skeleton h-4 w-16" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div className="skeleton size-14 flex-none rounded-full sm:size-18" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="skeleton h-4 w-48 max-w-full" />
          <div className="skeleton h-8 w-96 max-w-full" />
          <div className="skeleton h-4 w-80 max-w-full" />
        </div>
        <div className="skeleton h-12 w-40 max-md:w-full" />
      </div>
      <div className="skeleton mb-4 h-11 w-[34rem] max-w-full" />
    </>
  );
}

export function SnapshotSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-4 gap-y-4 pb-6 md:grid-cols-8">
      {range(8).map((index) => <FactSkeleton key={index} value="h-7 w-12" />)}
    </div>
  );
}

export function TeamLeadersSkeleton() {
  return (
    <div aria-hidden="true" className="panel flex flex-col gap-4 p-4">
      <div className="skeleton h-6 w-28" />
      {range(2).map((index) => (
        <div key={index} className="flex flex-1 flex-wrap items-center gap-4 py-4">
          <div className="skeleton size-14 rounded-full" />
          <div className="skeleton h-9 w-36 max-w-full" />
          <div className="skeleton h-14 w-full sm:ml-auto sm:w-1/2" />
        </div>
      ))}
    </div>
  );
}

// Where the club ranks: two columns of groups, each a heading over ranked lines with a bar under each.
export function LeagueProfileSkeleton() {
  return (
    <div aria-hidden="true" className="panel p-4">
      <SkeletonPanelHead title="w-64" />
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {[5, 5].map((rows, group) => (
          <div key={group}>
            <div className="skeleton mb-1 h-3 w-20" />
            {range(rows).map((index) => (
              <div key={index} className="py-2">
                <div className="mb-1 flex h-5 items-center justify-between gap-2">
                  <div className="skeleton h-3.5 w-32" />
                  <div className="skeleton h-3.5 w-16" />
                </div>
                <div className="skeleton h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="skeleton mt-3 h-4 w-3/4" />
    </div>
  );
}

// A panel of compact game lines (recent form, upcoming games): round, opponent, then the result or the time.
function GameLinesSkeleton({ rows = 5 }) {
  return (
    <div className="panel flex flex-col p-4">
      <SkeletonPanelHead title="w-32" />
      <div className="flex flex-col gap-2">
        {range(rows).map((index) => (
          <div key={index} className="flex h-[2.375rem] items-center gap-3 rounded-field border border-base-300 bg-base-200 px-3 max-sm:h-14">
            <div className="skeleton h-3 w-12 flex-none max-sm:hidden" />
            <div className="skeleton h-4 w-28" />
            <div className="skeleton ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

// The quick comparison: the tabs, the two clubs, then the comparison rows.
export function QuickCompareSkeleton() {
  return (
    <div aria-hidden="true" className="panel flex flex-col p-4">
      <SkeletonPanelHead title="w-36" />
      <div className="skeleton mb-3 h-9 w-56 max-w-full" />
      <div className="mb-1 grid grid-cols-2 gap-4">
        <div className="skeleton ml-auto h-6 w-24" />
        <div className="skeleton h-6 w-24" />
      </div>
      {range(5).map((index) => (
        <div key={index} className="grid h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-base-300">
          <div className="skeleton h-5 w-full" />
          <div className="skeleton h-3 w-20" />
          <div className="flex flex-col gap-2">
            <div className="skeleton h-4 w-12" />
            <div className="skeleton h-1.5 w-full rounded-full" />
          </div>
        </div>
      ))}
      <div className="skeleton mt-3 h-4 w-3/4" />
    </div>
  );
}

// The Overview tab, as `OverviewSection` lays it out.
export function TeamOverviewSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6 lg:gap-4">
      <SnapshotSkeleton />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="skeleton h-24" />
        <div className="skeleton h-24" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(22rem,1fr)]">
        <TeamLeadersSkeleton />
        <QuickCompareSkeleton />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <GameLinesSkeleton />
        <GameLinesSkeleton />
      </div>
      <LeagueProfileSkeleton />
    </div>
  );
}

// League highlights followed by the six comparison tables.
export function TeamStatisticsSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4">
      <div className="skeleton h-7 w-44 max-w-full" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="skeleton h-36" />
        <div className="skeleton h-36" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {[[13, 7], [5, 5, 5, 4]].map((column) => (
          <div key={column[0]} className="grid content-start gap-4">
            {column.map((rows, group) => (
              <div key={group} className="panel p-4">
                <div className="skeleton mb-3 h-6 w-24" />
                {range(rows).map((index) => (
                  <div key={index} className="flex h-11 items-center gap-3 border-t border-base-300">
                    <div className="skeleton h-4 w-1/3" />
                    {range(4).map((cell) => <div key={cell} className="skeleton h-4 flex-1" />)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// The Roster tab: the squad facts, the view tabs, then the players by position as portrait cards.
export function TeamRosterSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="roster-toolbar mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="roster-facts">
          {range(4).map((index) => <FactSkeleton key={index} value="h-6 w-12 max-w-full" />)}
        </div>
        <div className="skeleton h-11 w-36" />
      </div>
      <div className="skeleton mb-3 h-6 w-28" />
      <div className="roster-grid">
        {range(8).map((index) => (
          <div key={index} className="roster-card min-h-42 overflow-hidden rounded-box border border-base-300 bg-base-100">
            <div className="skeleton rounded-none" />
            <div className="roster-bio flex min-w-0 flex-col justify-center gap-2">
              <div className="skeleton h-3 w-14 max-w-full" />
              <div className="skeleton h-5 w-24 max-w-full" />
              <div className="skeleton h-3 w-full" />
              <div className="skeleton h-10 w-full" />
              <div className="skeleton h-1.5 w-full rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Rows of a list on the Games tab.
export function GameRowsSkeleton() {
  return (
    <div aria-hidden="true">
      {range(8).map((index) => (
        <div key={index} className="flex min-h-17 items-center gap-3 border-t border-base-300 first:border-0">
          <div className="skeleton h-8 w-12" />
          <div className="skeleton size-8 flex-none rounded-full" />
          <div className="skeleton h-4 w-28 max-w-full" />
          <div className="skeleton ml-auto h-6 w-16" />
        </div>
      ))}
    </div>
  );
}

// The Games tab's featured game: two crests around the time or score.
export function FeaturedGameSkeleton() {
  return (
    <div aria-hidden="true" className="panel p-4">
      <SkeletonPanelHead title="w-32" />
      <div className="flex min-h-48 items-center justify-around">
        <div className="skeleton size-20 rounded-full" />
        <div className="skeleton h-14 w-28" />
        <div className="skeleton size-20 rounded-full" />
      </div>
    </div>
  );
}

// The Games tab: the featured game beside the last five, the margins, then the two lists.
export function TeamGamesSkeleton() {
  return (
    <div aria-hidden="true" className="team-games">
      <div className="skeleton h-10 w-56 max-w-full" />
      <div className="games-opening has-results">
        <FeaturedGameSkeleton />
        <div className="panel p-4">
          <SkeletonPanelHead title="w-28" />
          <div className="skeleton h-40 w-full" />
        </div>
      </div>
      <div className="panel p-4">
        <SkeletonPanelHead title="w-40" />
        <div className="skeleton h-44 w-full" />
      </div>
      <div className="games-columns is-paired">
        <div className="panel p-4">
          <SkeletonPanelHead title="w-32" />
          <GameRowsSkeleton />
        </div>
        <div className="panel is-off p-4">
          <SkeletonPanelHead title="w-28" />
          <GameRowsSkeleton />
        </div>
      </div>
    </div>
  );
}

// Lineup rows: five faces and the lineup's names, then its figures and net-rating bar.
export function LineupRowsSkeleton({ rows = 5 }) {
  return (
    <div aria-hidden="true" className="panel p-4">
      {range(rows).map((index) => (
        <div
          key={index}
          className="grid items-center gap-x-10 gap-y-2 border-b border-base-300 py-3 last:border-0 lg:grid-cols-[24rem_minmax(0,1fr)]"
        >
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {range(5).map((face) => (
                <div key={face} className="skeleton size-9 rounded-full border-2 border-base-100" />
              ))}
            </div>
            <div className="skeleton h-4 w-32" />
          </div>
          <div className="flex items-center gap-3">
            <div className="skeleton h-4 w-20" />
            <div className="skeleton h-2 flex-1 rounded-full" />
            <div className="skeleton h-4 w-12" />
          </div>
        </div>
      ))}
    </div>
  );
}

// The Advanced tab: the jumps, the four headline ratings, the ratings chart beside the league ranks, then the form table and the
// league benchmarks. `withStages` adds the stage tabs over it, for a first load that has no selector yet.
export function TeamAdvancedSkeleton({ withStages = false }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {withStages ? <div className="skeleton h-8 w-56 max-w-full" /> : null}
      <div className="skeleton h-8 w-96 max-w-full" />
      <div className="panel grid grid-cols-2 gap-4 p-4 lg:grid-cols-4">
        {range(4).map((index) => <FactSkeleton key={index} value="h-9 w-32 max-w-full" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="panel p-4 lg:col-span-2">
          <SkeletonPanelHead title="w-44" />
          <div className="skeleton h-80 w-full" />
        </div>
        <div className="panel p-4">
          <SkeletonPanelHead title="w-32" />
          <div className="skeleton h-72 w-full" />
        </div>
      </div>
      <div className="mt-3">
        <SkeletonPanelHead title="w-64" />
        <div className="skeleton h-64 w-full" />
      </div>
      <LeagueProfileSkeleton />
    </div>
  );
}

// The whole page while its code or the team loads: the page top over the Overview tab, where a team page opens.
export default function TeamPageSkeleton() {
  return (
    <div aria-hidden="true">
      <TeamTopSkeleton />
      <TeamOverviewSkeleton />
    </div>
  );
}
