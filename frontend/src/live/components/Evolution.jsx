import { useId, useState } from "react";

import { useElementSize } from "../element-size.js";
import { useSeriesTween } from "../series-tween.js";
import { currentScore, extendEvolution, headerMinute, lastScoringPlay, playMinute } from "../lib/scoring.js";
import { leadPoints, leadScale } from "../lib/lead-chart.js";
import { sideCodes } from "../lib/teams.js";
import { gameFlow } from "../lib/flow.js";
import { Empty } from "./ui.jsx";

export function Evolution({ game, fill = false, animate = false }) {
  const [box, size] = useElementSize();
  const id = useId();
  const [selection, setSelection] = useState(null);
  const scoring = lastScoringPlay(game.data.playbyplay?.plays);
  // The score belongs to the latest minute any feed reports, not to the last one a late series has.
  const minute = Math.max((scoring && playMinute(scoring)) ?? 0, headerMinute(game.data.header) ?? 0);
  const series = extendEvolution(game.data.evolution, game.score ?? currentScore(game.data, game.phase), minute, game.phase === "final");
  const tween = useSeriesTween(series, game.key, animate);
  if (!series?.minutes.length || !tween?.minutes.length) return <Empty text="Not available yet." />;
  const actual = leadPoints(series), drawn = leadPoints(tween);
  const { bound, step, last, minuteStep } = leadScale(series);
  const measured = fill && size;
  // A stacked dashboard has no height to fill, so the chart takes a readable share of its width. A phone on its side
  // has little room under the pinned score, so there it stays short enough to see whole.
  const stacked = !window.matchMedia("(min-width: 64rem)").matches;
  // Scale the plot and axes together on large monitors, including the chart margins.
  const scale = measured && !stacked ? Math.max(1, Math.min(size.width / 780, size.height / 290)) : 1;
  const width = measured ? Math.max(200, size.width / scale) : 600;
  const height = !measured ? 250 : stacked ? Math.min(window.matchMedia("(max-height: 500px)").matches ? 200 : 320, Math.max(200, size.width * 0.5)) : Math.max(110, size.height / scale - 28);
  const x = (minute) => 44 + minute / last * (width - 60);
  const y = (lead) => 20 + (bound - lead) / (2 * bound) * (height - 50);
  const line = drawn.map(p => `${x(p.minute)},${y(p.lead)}`).join(" ");
  const area = `${x(drawn[0].minute)},${y(0)} ${line} ${x(drawn.at(-1).minute)},${y(0)}`;
  const codes = sideCodes(game.sides);
  const index = selection?.key === game.key ? actual.reduce((best, p, i) =>
    Math.abs(p.minute - selection.minute) < Math.abs(actual[best].minute - selection.minute) ? i : best, 0) : actual.length - 1;
  const point = actual[index];
  const lead = point.lead === 0 ? "Tied" : `${codes[point.lead > 0 ? 0 : 1]} leads by ${Math.abs(point.lead)}`;
  function explore(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    setSelection({ key: game.key, minute: ((event.clientX - rect.left) / rect.width * width - 44) / (width - 60) * last });
  }
  const readout = `${point.minute} min: ${codes[0]} ${point.home}, ${codes[1]} ${point.away}. ${lead}`;
  // At rest the caption gives the leads from the plays, once they tell the whole game so far. Otherwise, and while
  // the chart is pointed at or focused, it shows the minute readout.
  const flow = scoring && !game.partial && !game.playsLate ? gameFlow(game.data.playbyplay.plays, game.phase === "final") : null;
  const biggest = flow?.leads.flatMap((m, i) => (m ? [`${codes[i]} +${m.size} (${m.period})`] : [])) ?? [];
  // Each fact stays whole; a narrow chart wraps between them.
  const factParts = flow && [`Biggest lead ${biggest.join(" · ")}`, `Lead changes ${flow.changes}`, `Ties ${flow.ties}`];
  const facts = factParts?.join(" · ");
  const reading = selection?.key === game.key || !facts;
  const ticks = Array.from({ length: 2 * bound / step + 1 }, (_, i) => -bound + i * step);
  const periods = Array.from({ length: last <= 40 ? Math.ceil(last / 10) : 4 + Math.ceil((last - 40) / 5) }, (_, i) => ({
    label: i < 4 ? `Q${i + 1}` : `OT${i - 3}`, from: i < 4 ? i * 10 : 40 + (i - 4) * 5,
  }));
  return (
    <div ref={box} className={`min-w-0 rounded-field border border-base-300 bg-base-100/60 p-2 ${fill ? "lg:min-h-0 lg:flex-1" : ""}`}>
      <svg viewBox={`0 0 ${width} ${height}`} className={`viz-svg ${fill ? "lg:h-[calc(100%_-_2rem)]" : ""}`}
        role="slider" tabIndex={0} aria-label="Score evolution: home lead above zero, away lead below. Use arrow keys for recorded minutes."
        aria-valuemin={actual[0].minute} aria-valuemax={actual.at(-1).minute} aria-valuenow={point.minute} aria-valuetext={readout}
        data-testid="lead-chart"
        onKeyDown={event => {
          const next = event.key === "Home" ? 0 : event.key === "End" ? actual.length - 1 :
            event.key === "ArrowLeft" ? Math.max(0, index - 1) : event.key === "ArrowRight" ? Math.min(actual.length - 1, index + 1) : null;
          if (next !== null) { event.preventDefault(); setSelection({ key: game.key, minute: actual[next].minute }); }
        }}
        onFocus={() => setSelection(s => s?.key === game.key ? s : { key: game.key, minute: actual.at(-1).minute })}
        onBlur={() => setSelection(null)}
        onPointerLeave={event => { if (document.activeElement !== event.currentTarget) setSelection(null); }}
        // A finger leaves the chart as soon as it lifts. Focus keeps its minute until the next tap elsewhere.
        onPointerDown={event => { explore(event); event.currentTarget.focus({ preventScroll: true }); }}
        onPointerCancel={event => event.currentTarget.blur()}
        onPointerMove={explore}>
        <defs>
          <clipPath id={`${id}-home`}><rect x="0" y="0" width={width} height={y(0)} /></clipPath>
          <clipPath id={`${id}-away`}><rect x="0" y={y(0)} width={width} height={height - y(0)} /></clipPath>
        </defs>
        {ticks.map(tick => <g key={tick}>
          <line x1="44" x2={width - 16} y1={y(tick)} y2={y(tick)} className="guide" />
          <text x="38" y={y(tick) + 4} textAnchor="end">{tick > 0 ? `+${tick}` : tick}</text>
        </g>)}
        {Array.from({ length: Math.floor(last) }, (_, i) => i + 1).filter(m => !periods.some(p => p.from === m)).map(m =>
          <line key={m} className="minute-line" aria-hidden="true" x1={x(m)} x2={x(m)} y1="16" y2={height - 30} />)}
        <line x1="44" x2={width - 16} y1={y(0)} y2={y(0)} stroke="currentColor" opacity="0.6" />
        {Array.from({ length: Math.floor(last / minuteStep) + 1 }, (_, i) => i * minuteStep).map(m =>
          <text key={m} x={x(m)} y={height - 6} textAnchor="middle">{m}</text>)}
        {periods.map(p => <g key={p.label} data-testid="evolution-period">
          {p.from > 0 && <line className="period-divider" x1={x(p.from)} x2={x(p.from)} y1="16" y2={height - 30} />}
          <text x={x(p.from) + 4} y="12">{p.label}</text>
        </g>)}
        {(["home", "away"]).map(side => <g key={side} clipPath={`url(#${id}-${side})`}>
          <polygon points={area} fill={`var(--color-${side === "home" ? "primary" : "secondary"})`} opacity="0.3" />
          <polyline points={line} className={`line line-${side}`} />
        </g>)}
        <circle cx={x(point.minute)} cy={y(point.lead)} r="4" fill="currentColor" />
      </svg>
      {reading
        ? <p className="mt-1 truncate text-xs text-base-content/70" data-testid="lead-readout" title={readout}>{readout}</p>
        : <p className="lead-facts mt-1 text-xs text-base-content/70" data-testid="lead-facts">
          {factParts.map((part, i) => <span key={i}>{i > 0 && " · "}<span className="whitespace-nowrap">{part}</span></span>)}
        </p>}
    </div>
  );
}

export function EvolutionLegend({ game }) {
  const codes = sideCodes(game.sides);
  return <p className="mt-2 flex flex-wrap justify-center gap-x-4 text-xs text-base-content/70">
    <span className="text-primary">+ {codes[0]} lead</span><span>0 tied</span><span className="text-secondary">- {codes[1]} lead</span>
  </p>;
}
