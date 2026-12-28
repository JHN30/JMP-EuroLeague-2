import { useId, useLayoutEffect, useRef, useState } from "react";
import { formatPeriod } from "../lib/format";
import LabelledSelect from "../lib/LabelledSelect";
import { TabStrip } from "../lib/TabStrip";
import { usePrefersReducedMotion } from "../lib/usePrefersReducedMotion";
import { PLAY_CONTEXT_FILTERS, RESULT_FILTERS, SHOT_TYPE_FILTERS, useQuarterPlayback } from "./shootingControls";

const PRESENTATION_MODES = [
  { key: "zones", label: "Shooting zones" },
  { key: "map", label: "Shot map" },
];

const labelOf = (filters, key) => filters.find((filter) => filter.key === key)?.label;

// Whether the period buttons, 2.75rem each with a 0.25rem gap, and Play fit one row of the controls. Overtimes and enlarged
// text both use the room up, so it is measured rather than tied to a breakpoint.
function useButtonsFit(ref, count) {
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setFits(el.clientWidth >= count * 3 * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, count]);

  return fits;
}

// The Shooting tab's one place to control the comparison: the view, the period and the play context, plus the shot type and the
// result on the shot map. Where the controls are narrow all but the view and the period sit behind Filters, which counts and
// names what is chosen there. The studio owns every value; `onClear` puts them all back, also the players chosen over the
// courts (`playerChosen`).
export default function TeamShootingControls({
  mode,
  onModeChange,
  periodOptions,
  period,
  onPeriodChange,
  playing,
  onPlayingChange,
  context,
  onContextChange,
  shotType,
  onShotTypeChange,
  result,
  onResultChange,
  onClear,
  playerChosen = false,
  barRef,
}) {
  const reducedMotion = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rowRef = useRef(null);
  const periodRef = useRef(null);
  const showsMapFilters = mode === "map";
  const fits = useButtonsFit(rowRef, periodOptions.length + (reducedMotion ? 0 : 1));
  useQuarterPlayback({ periodOptions, activeOption: period, onSelect: onPeriodChange, playing, onPlayingChange, reducedMotion });

  function choosePeriod(option) {
    onPlayingChange(false);
    onPeriodChange(option);
  }

  // Clear removes its own button, so the focus moves to the period control instead of being lost.
  function clear() {
    onClear();
    periodRef.current?.querySelector("button, select")?.focus({ preventScroll: true });
  }

  const chosen = [
    context !== "all" && labelOf(PLAY_CONTEXT_FILTERS, context),
    showsMapFilters && shotType !== "all" && labelOf(SHOT_TYPE_FILTERS, shotType),
    showsMapFilters && result !== "all" && `${labelOf(RESULT_FILTERS, result)} markers`,
  ].filter(Boolean);

  return (
    <div ref={barRef} className="team-shooting-bar">
      <div ref={rowRef} className="team-shooting-row">
        <TabStrip
          ariaLabel="Shooting presentation"
          panelId="shooting-presentation-panel"
          activeKey={mode}
          onChange={onModeChange}
          scrolling
          className="shooting-switch"
          tabs={PRESENTATION_MODES}
        />
        <button
          type="button"
          className="btn btn-sm btn-outline touch-target shooting-filters-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          {chosen.length > 0 ? `Filters · ${chosen.length}` : "Filters"}
          <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>

        <div ref={periodRef} className="shooting-period">
          {fits ? (
            <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
              {periodOptions.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-label={option === "all" ? "All periods" : undefined}
                  aria-pressed={option === period}
                  className={`btn btn-sm touch-target ${option === period ? "btn-primary" : "btn-outline"}`}
                  onClick={() => choosePeriod(option)}
                >
                  {option === "all" ? "All" : formatPeriod(Number(option))}
                </button>
              ))}
            </div>
          ) : (
            <label className="shooting-period-select">
              <span>Period</span>
              <select className="select select-bordered select-sm touch-target" value={period} onChange={(event) => choosePeriod(event.target.value)}>
                {periodOptions.map((option) => (
                  <option key={option} value={option}>
                    {option === "all" ? "All periods" : formatPeriod(Number(option))}
                  </option>
                ))}
              </select>
            </label>
          )}
          {reducedMotion ? null : (
            <button
              type="button"
              className="btn btn-sm btn-ghost touch-target shooting-play"
              aria-label={playing ? "Pause the periods" : "Play the periods one by one"}
              onClick={() => {
                if (!playing && period === periodOptions.at(-1)) onPeriodChange(periodOptions[0]);
                onPlayingChange(!playing);
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="currentColor">
                <path d={playing ? "M3 2h4v12H3zM9 2h4v12H9z" : "M4 2l10 6-10 6z"} />
              </svg>
            </button>
          )}
        </div>

        <div id={panelId} className={`shooting-selects${open ? " is-open" : ""}`}>
          <LabelledSelect label="Play context" className="touch-target" value={context} onChange={(event) => onContextChange(event.target.value)}>
            {PLAY_CONTEXT_FILTERS.map((filter) => (
              <option key={filter.key} value={filter.key}>
                {filter.label}
              </option>
            ))}
          </LabelledSelect>
          {showsMapFilters ? (
            <>
              <LabelledSelect label="Shot type" className="touch-target" value={shotType} onChange={(event) => onShotTypeChange(event.target.value)}>
                {SHOT_TYPE_FILTERS.map((filter) => (
                  <option key={filter.key} value={filter.key}>
                    {filter.label}
                  </option>
                ))}
              </LabelledSelect>
              <LabelledSelect label="Result (markers only)" className="touch-target" value={result} onChange={(event) => onResultChange(event.target.value)}>
                {RESULT_FILTERS.map((filter) => (
                  <option key={filter.key} value={filter.key}>
                    {filter.label}
                  </option>
                ))}
              </LabelledSelect>
            </>
          ) : null}
        </div>

        {/* A period or a player alone can be undone where it was chosen, so on a narrow row Clear waits for a hidden choice. */}
        {chosen.length > 0 || period !== "all" || playerChosen ? (
          <div className={`shooting-chosen${chosen.length === 0 ? " period-only" : ""}`}>
            {!open && chosen.length > 0 ? <span className="shooting-chosen-names">{chosen.join(" · ")}</span> : null}
            <button type="button" className="btn btn-sm btn-ghost touch-target" onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
