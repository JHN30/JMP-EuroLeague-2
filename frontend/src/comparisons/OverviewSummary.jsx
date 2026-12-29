import { useState } from "react";
import Panel from "../lib/Panel";
import HeaderTip from "../lib/HeaderTip";
import CompareRadar from "./CompareRadar";
import "./compareOverview.css";

export function OverviewSwitch({ label, choices, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="overview-switch">
      {choices.map((choice) => (
        <button type="button" key={choice} aria-pressed={value === choice} onClick={() => onChange(choice)}>
          {choice}
        </button>
      ))}
    </div>
  );
}

function Value({ result, name, better, percent, precision, ranks, bars, side }) {
  const { value, rank, of, percentile } = result ?? {};
  const amount = value == null ? "—" : value.toFixed(precision) + (percent ? "%" : "");
  const place = rank ? `#${rank}` : "—";
  return (
    <span className={`summary-value side-${side}${better ? " leading-value" : ""}`}>
      <span className="sr-only">{name} {better && "(better)"} {ranks ? "rank" : "value"} </span>
      <b>{ranks ? place : amount}</b>
      <small title={rank ? `Rank ${rank} of ${of}` : "No league rank"}>
        <span className="sr-only">{ranks ? "Value " : "Rank "}</span>{ranks ? amount : place}
      </small>
      {bars && percentile != null && (
        <span className="summary-track" aria-hidden="true" title={`League percentile · ${percentile}`}>
          <span style={{ width: `${percentile}%` }} />
        </span>
      )}
    </span>
  );
}

function Measure({ row, names, mode }) {
  const { label, tip, a, b, low, neutral, percent } = row;
  const gap = mode === "Biggest gaps" ? Math.abs(a.rank - b.rank) : null;
  // Reveal the second decimal when the normal rounding would conceal a difference.
  const precision = a?.value?.toFixed(1) === b?.value?.toFixed(1) && a?.value !== b?.value ? 2 : 1;
  const diff = neutral || a?.value == null || b?.value == null ? 0 :
    (Number(a.value.toFixed(precision)) - Number(b.value.toFixed(precision))) * (low ? -1 : 1);
  const options = { percent, precision, ranks: mode === "Ranks", bars: !!mode && gap == null };
  return (
    <div className={`summary-measure${gap == null ? "" : " show-gap"}`}>
      <Value name={names[0]} result={a} side="a" better={diff > 0} {...options} />
      <span className="measure-name">
        <HeaderTip tip={tip}>{label}{low && <span aria-label="lower is better">&nbsp;↓</span>}</HeaderTip>
        {gap != null && <small>{gap === 0 ? "Same rank" : gap === 1 ? "1 place apart" : `${gap} places apart`}</small>}
      </span>
      <Value name={names[1]} result={b} side="b" better={diff < 0} {...options} />
    </div>
  );
}

function Profile({ axes, names }) {
  const [selection, setSelection] = useState(0);
  const available = ["a", "b"].map((side) => axes.every((axis) => axis[side]?.percentile != null));
  const active = axes[selection] ? selection : 0;
  return (
    <Panel as="section" aria-label="Season profile" className="summary-panel profile-panel">
      <div className="summary-heading">
        <h2 className="panel-title">Season profile</h2>
        <span className="muted text-sm">League percentile · 0–100</span>
      </div>
      <div className="profile-key">
        <strong className="side-a">{names[0]}</strong>
        <strong className="side-b">{names[1]}</strong>
      </div>
      {available.some(Boolean) ? (
        <>
          <CompareRadar axes={axes} available={available} active={active} onSelect={setSelection} />
          <div aria-live="polite" aria-atomic="true"><Measure row={axes[active]} names={names} /></div>
          <p className="summary-note text-center">
            {available.every(Boolean) ? "Select an axis to compare values and ranks." : `Incomplete rankings for ${names[available.indexOf(false)]}. Only one profile is shown.`}
          </p>
        </>
      ) : <p className="muted my-6 text-sm">A full set of rankings is unavailable for either side in this phase.</p>}
    </Panel>
  );
}

export default function OverviewSummary({ names, rows, edges, axes, title, note }) {
  const [mode, setMode] = useState("Averages");
  const [expanded, setExpanded] = useState(false);
  const gaps = mode === "Biggest gaps";
  const ranked = edges.filter(({ a, b }) => a?.rank && b?.rank)
    .sort((x, y) => Math.abs(y.b.rank - y.a.rank) - Math.abs(x.b.rank - x.a.rank));
  const shown = gaps ? ranked.slice(0, expanded ? ranked.length : 6) : rows;
  return (
    <div className="overview-summary">
      <Panel as="section" aria-label="Season comparison" className="summary-panel">
        <div className="summary-heading">
          <h2 className="panel-title">{title}</h2>
          <OverviewSwitch label="Compare measures" choices={["Averages", "Ranks", "Biggest gaps"]} value={mode} onChange={setMode} />
        </div>
        <div className="summary-names">
          <strong className="side-a">{names[0]}</strong>
          <span className="muted text-xs">{gaps ? "League rank" : mode === "Ranks" ? "Rank / value" : "Per game"}</span>
          <strong className="side-b">{names[1]}</strong>
        </div>
        <ul>
          {shown.map((row) => <li key={row.label}><Measure row={row} names={names} mode={mode} /></li>)}
        </ul>
        {!shown.length && <p className="muted my-4 text-sm">Both sides need a league rank to compare gaps.</p>}
        {gaps && ranked.length > 6 && (
          <button type="button" className="text-primary mt-1 min-h-10 text-sm font-bold hover:underline" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Show fewer" : `Show all ${ranked.length} measures`}
          </button>
        )}
        <p className="summary-note">
          {note} {!gaps && <span className="bar-note">Bars show league percentile. </span>}
          {shown.some((row) => row.low) && "↓ Lower is better."}
        </p>
      </Panel>
      <Profile axes={axes} names={names} />
    </div>
  );
}
