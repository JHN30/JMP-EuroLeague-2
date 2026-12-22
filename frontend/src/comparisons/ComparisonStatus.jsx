import AsyncState from "../lib/AsyncState";

// Each tally waits only for sources that can contribute to it.
export default function ComparisonStatus({ ratings, standings, postseason, children }) {
  const sources = [
    [ratings, "advanced measures"],
    [standings, "wins and win percentage"],
    [postseason, "postseason ratings"],
  ];
  const failed = sources.filter(([query]) => query?.isError && !query.isFetching);
  const names = (entries) => entries.map(([, name]) => name).join(" and ");
  if (failed.length) {
    return (
      <AsyncState
        status="error"
        compact
        message={`Could not load ${names(failed)}.${postseason ? "" : " The comparison is incomplete."}`}
        onRetry={() => failed.forEach(([query]) => query.refetch())}
      />
    );
  }
  const pending = sources.filter(([query]) => query?.isPending || query?.isError);
  if (pending.length) return <p role="status" className="muted text-sm">Loading {names(pending)}...</p>;
  return children;
}
