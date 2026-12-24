import { SkeletonPageHeader, SkeletonPanel } from "../lib/Skeleton";

// Home's skeletons, shared by each panel (while its data loads) and the whole Home page (while its code loads), so the two
// always match. This file imports none of Home's code, so the page skeleton stays out of Home's bundle.

// Upcoming games and Latest scores show this many games on a phone before "Show more".
export const VISIBLE_ON_MOBILE = 5;

// A round's games, and the height of a loaded game card.
const ROUND_GAMES = 10;

// Five stacked cards below sm (the rest wait behind "Show more"), all ten in the grid from sm, as in the loaded panel.
export function UpcomingGamesSkeleton() {
  return (
    <div className="games-row" aria-hidden="true">
      {Array.from({ length: VISIBLE_ON_MOBILE }, (_, index) => <div key={index} className="match-card skeleton h-[13.25rem]" />)}
      <div className="contents max-sm:hidden">
        {Array.from({ length: ROUND_GAMES - VISIBLE_ON_MOBILE }, (_, index) => <div key={index} className="match-card skeleton h-[13.25rem]" />)}
      </div>
    </div>
  );
}

// The table's rows as the loaded snapshot draws them: a rank, the club and its record, 1.75rem tall with a 0.25rem gap.
export function LeagueTableSkeleton() {
  return (
    <div className="flex flex-col gap-1" aria-hidden="true">
      {Array.from({ length: 20 }, (_, index) => (
        <div key={index} className="flex h-7 items-center gap-3">
          <div className="skeleton size-6 flex-none rounded-full" />
          <div className="skeleton h-4 flex-1" />
          <div className="skeleton h-4 w-12 flex-none" />
        </div>
      ))}
    </div>
  );
}

export function LatestScoresSkeleton() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: ROUND_GAMES }, (_, index) => (
        <div key={index} className={`skeleton h-14 ${index >= VISIBLE_ON_MOBILE ? "max-sm:hidden" : ""}`} />
      ))}
    </div>
  );
}

export function HighlightRowsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="skeleton h-14" />)}
    </div>
  );
}

export default function HomeSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6 lg:gap-4">
      <SkeletonPageHeader description />
      <SkeletonPanel><UpcomingGamesSkeleton /></SkeletonPanel>
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-4">
        <SkeletonPanel><LatestScoresSkeleton /></SkeletonPanel>
        <SkeletonPanel><LeagueTableSkeleton /></SkeletonPanel>
        <SkeletonPanel><HighlightRowsSkeleton /></SkeletonPanel>
        <SkeletonPanel><HighlightRowsSkeleton /></SkeletonPanel>
      </div>
      <SkeletonPanel><div className="skeleton h-24" /></SkeletonPanel>
    </div>
  );
}
