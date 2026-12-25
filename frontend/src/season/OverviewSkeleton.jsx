import { SkeletonPanel } from "../lib/Skeleton";

export function SummarySkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4">
      <div className="skeleton h-48" />
      <div className="skeleton h-24" />
    </div>
  );
}

export default function OverviewSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4">
      <div className="skeleton h-9 w-56" />
      <SummarySkeleton />
      <SkeletonPanel>
        <div className="skeleton h-64" />
      </SkeletonPanel>
    </div>
  );
}
