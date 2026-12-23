import { useEffect, useState } from "react";
import { endpoints, paths } from "../../../backend/src/live/model";
import { stamp } from "./lib/format";

function Source({ name, source, now, final }) {
  const valid = Date.parse(source.validAt);
  const stale = now - valid > (final ? 150_000 : 45_000);
  const status = source.status ?? "waiting";
  const recent = source.recent ?? [];
  const fields = [
    ["Checked", stamp(source.checkedAt)], ["Valid", stamp(source.validAt)],
    ["Changed", stamp(source.changedAt)], ["Next check", stamp(source.nextCheckAt)],
    ["Latency", source.ms == null ? "-" : source.ms + " ms"],
    ["Failures", source.failed == null ? "-" : source.failed + " of " + source.total],
  ];
  return <section aria-label={paths[name]} className="min-w-0 rounded-box border border-base-300 p-3">
    <h3 className="flex flex-wrap justify-between gap-1 font-semibold">
      {paths[name]}
      <span className={stale || !["waiting", "ok"].includes(status) ? "text-warning" : "muted"}>
        {status === "ok" ? "OK" : status}{stale && " · stale"}
      </span>
    </h3>
    <dl className="mt-2 grid grid-cols-2 gap-1 tabular-nums">
      {fields.map(([label, value]) => <div key={label}><dt className="muted">{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {recent.length > 0 && <details className="mt-2">
      <summary className="cursor-pointer font-medium">Recent checks · {recent.at(-1).outcome}</summary>
      <ol className="mt-1 tabular-nums">{recent.toReversed().map(({ at, outcome }, i) =>
        <li key={i}>{stamp(at)} · {outcome}</li>)}</ol>
    </details>}
  </section>;
}

export default function SourceHealth({ view, position }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!open || position != null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, position]);
  return <details className="min-w-0 rounded-box bg-base-200 p-3 text-sm"
    onToggle={event => {
      if (event.target !== event.currentTarget) return;
      setNow(Date.now());
      setOpen(event.currentTarget.open);
    }}>
    <summary className="cursor-pointer font-semibold">Source health</summary>
    {open && <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {endpoints.map(name => <Source key={name} name={name} source={view?.sources?.[name] ?? {}}
        now={position ?? now} final={view?.phase === "final"} />)}
    </div>}
  </details>;
}
