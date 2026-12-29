import { useId, useState } from "react";
import { flushSync } from "react-dom";
import AsyncState from "../lib/AsyncState";
import { ComparisonStatsSkeleton } from "./CompareSkeleton";
import Panel from "../lib/Panel";
import { ordinal, rankTier } from "../teams/teamLeague";
import { OverviewSwitch } from "./OverviewSummary";
import "./comparisonStats.css";

const SIDES = ["a", "b"];

function rankLabel(place, unit) {
  return place?.rank ? `${ordinal(place.rank)} of ${place.of} ${unit}` : null;
}

function Rank({ entry, neutral, unit }) {
  const { place, reason } = entry;
  if (!place?.rank) {
    const note = reason ?? (place?.unqualified ? "Unranked" : null);
    return note && <small className="muted">{note}</small>;
  }
  return (
    <small className={neutral ? "muted" : rankTier(place).text} title={rankLabel(place, unit)}>
      {ordinal(place.rank)}
    </small>
  );
}

function Highlights({ groups, pair, unit, jump }) {
  const [end, setEnd] = useState("Highest");
  const rows = groups.flatMap((group) => group.rows).filter((row) => !row.neutral);
  const picks = SIDES.map((side) => rows
    .filter((row) => row[side].place?.rank && row[side].place.of > 1)
    .sort((x, y) => (x[side].place.rank - y[side].place.rank) * (end === "Highest" ? 1 : -1))
    .slice(0, 3));
  if (!picks.some((list) => list.length)) return null;
  return (
    <section aria-label="League ranks" className="stat-highs">
      <div className="stat-toolbar">
        <h2 className="panel-title">League ranks</h2>
        <OverviewSwitch label="League ranks" choices={["Highest", "Lowest"]} value={end} onChange={setEnd} />
      </div>
      <div className="stat-pair">
        {SIDES.map((side, index) => (
          <Panel key={side} className={`stat-picks side-${side}`}>
            <strong>{pair[side].name}</strong>
            {picks[index].length ? (
              <div key={end}>
                {picks[index].map((row) => (
                  <button key={row.id} type="button" onClick={() => jump(row.id)}
                    aria-label={`Go to ${row.label}, ${pair[side].name} ${row[side].shown}, ${rankLabel(row[side].place, unit)}`}>
                    <span className="muted">{row.label}</span>
                    <span><b>{row[side].shown}</b><Rank entry={row[side]} unit={unit} /></span>
                  </button>
                ))}
              </div>
            ) : <p className="muted text-sm">No league ranks available.</p>}
          </Panel>
        ))}
      </div>
    </section>
  );
}

function StatValue({ row, side, table, unit }) {
  const entry = row[side];
  const { place } = entry;
  const bar = !table && !row.neutral && place?.rank && place.of > 1;
  return (
    <span className={`stat-reading side-${side}${row.better === side ? " stat-leading" : ""}`}>
      <b>{entry.shown}</b>
      <Rank entry={entry} neutral={row.neutral} unit={unit} />
      {bar && (
        <span className="stat-track">
          <span style={{ width: `${100 * (place.of - place.rank) / (place.of - 1)}%` }} />
        </span>
      )}
    </span>
  );
}

function resultText(row, pair) {
  if (!row.valid) return "No comparison available.";
  if (row.neutral) return "For context only. Neither side is scored.";
  if (row.better === "level") return "Both sides are level.";
  const margin = row.key === "record" ? "on win percentage" : "by " + row.gap;
  return `${pair[row.better].name} leads ${margin}. ${row.lower ? "Lower" : "Higher"} is better.`;
}

function StatRow({ row, pair, table, unit, open, toggle }) {
  const readings = SIDES.map((side) => {
    const { shown, place, reason } = row[side];
    const rank = place?.unqualified ? "below the game minimum" : rankLabel(place, unit);
    return [pair[side].name, reason ?? shown, rank].filter(Boolean).join(" · ");
  });
  const result = resultText(row, pair);
  const label = <span className="stat-label">{row.label}{row.lower && " ↓"}</span>;
  return (
    <li data-better={row.better ?? undefined}>
      <button id={row.id} type="button" className="stat-grid" aria-expanded={open}
        aria-label={[row.label, ...readings, table && `Difference ${row.difference}`, result].filter(Boolean).join(", ")}
        onClick={toggle} onKeyDown={(event) => { if (open && event.key === "Escape") toggle(); }}>
        {table && label}
        <StatValue row={row} side="a" table={table} unit={unit} />
        {!table && label}
        <StatValue row={row} side="b" table={table} unit={unit} />
        {table && <span className={`stat-delta side-${row.better}`}>{row.difference}</span>}
      </button>
      {open && (
        <div className="stat-explanation">
          {row.tip && row.tip !== row.label && <p>{row.tip}</p>}
          <p>{result}</p>
          {readings.map((reading, index) => <p className="muted" key={index}>{reading}</p>)}
        </div>
      )}
    </li>
  );
}

function StatGroup({ group, pair, table, unit, opened, setOpened }) {
  const title = <h2 className="panel-title">{group.title}</h2>;
  const heading = (side) => (
    <strong className={`side-${side}`}>
      {!table && <span className="stat-name">{pair[side].name}</span>}
      <span className={table ? "" : "stat-short"}>{pair[side].short}</span>
    </strong>
  );
  return (
    <Panel as="section" aria-label={group.title} className={`stat-sheet ${table ? "stat-table" : "stat-mirror"}`}>
      <div className="stat-grid stat-key">
        {table && title}
        {heading("a")}
        {!table && title}
        {heading("b")}
        {table && <span className="muted">Diff.</span>}
      </div>
      {group.body ?? (
        <ul>
          {group.rows.map((row) => (
            <StatRow key={row.key} row={row} pair={pair} table={table} unit={unit}
              open={opened === row.id} toggle={() => setOpened(opened === row.id ? null : row.id)} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

// Split at the category boundary nearest halfway. A heading and the gap
// below its panel take about one and a half rows. Phones keep the menu order.
function Sheets({ groups, ...props }) {
  const sizes = groups.map((group) => group.rows.length + 1.5);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  let left = 0;
  let split = 0;
  while (split < sizes.length && left + sizes[split] / 2 <= total / 2) {
    left += sizes[split];
    split++;
  }
  const columns = [groups.slice(0, split), groups.slice(split)];
  return (
    <div className={`stat-pair stat-sheets${groups.length === 1 ? " stat-single" : ""}`}>
      {columns.map((column, index) => column.length > 0 && (
        <div key={index}>
          {column.map((group) => <StatGroup key={group.title} group={group} {...props} />)}
        </div>
      ))}
    </div>
  );
}

export default function ComparisonStats({ groups, pair, unit, postseason, children, loading }) {
  const prefix = useId();
  const [category, setCategory] = useState("");
  const [layout, setLayout] = useState("Head-to-head");
  const [opened, setOpened] = useState(null);
  // Keep the chosen layout and category mounted while fetching another box-score mode.
  if (loading) return <AsyncState status="loading" label="Loading the comparison" skeleton={<ComparisonStatsSkeleton />} />;

  const identify = (list, scope) => list.map((group) => ({
    ...group,
    rows: group.rows.map((row) => ({ ...row, id: encodeURIComponent([prefix, scope, group.title, row.key].join("-")) })),
  }));
  const main = identify(groups, "phase");
  const additional = identify(postseason?.groups ?? [], "postseason");
  const titles = [...new Set([...main, ...additional].map((group) => group.title))];
  const selected = (group) => !titles.includes(category) || group.title === category;
  const table = layout === "Table";
  const props = { pair, table, unit, opened, setOpened };
  function jump(id) {
    // The target may be outside the current category. Mount it before moving focus.
    flushSync(() => {
      setCategory("");
      setOpened(id);
    });
    const button = document.getElementById(id);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <div className="comparison-stats">
      <section aria-label="Statistics compared">
        {children}
        <Highlights groups={main} pair={pair} unit={unit} jump={jump} />
        <div className="stat-toolbar">
          <select className="select" aria-label="Category" value={titles.includes(category) ? category : ""}
            onChange={(event) => { setCategory(event.target.value); setOpened(null); }}>
            <option value="">All categories</option>
            {titles.map((title) => <option key={title}>{title}</option>)}
          </select>
          <OverviewSwitch label="Statistics layout" choices={["Head-to-head", "Table"]} value={layout} onChange={setLayout} />
        </div>
        <p className="muted stat-guide">
          {table ? `Diff. = ${pair.a.short} minus ${pair.b.short} · pp = percentage points` : "Longer bars mean higher league ranks"}
          {" · ↓ Lower is better · Select a row for details"}
        </p>
        {main.some(selected) && <Sheets groups={main.filter(selected)} {...props} />}
      </section>
      {additional.some(selected) && (
        <section aria-label="Postseason ratings" className="stat-postseason">
          {postseason.heading}
          <Sheets groups={additional.filter(selected)} {...props} />
        </section>
      )}
    </div>
  );
}
