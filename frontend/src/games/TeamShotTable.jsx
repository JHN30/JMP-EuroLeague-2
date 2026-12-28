import { useLayoutEffect, useRef, useState } from "react";
import { formatMissing, formatPercentage } from "../lib/format";
import { shootingPercentage, shortTeamName, teamCode, teamName } from "./gameUtils";

// The pieces the shooting tables share (shooting.css).

// The two sides' own colours, as on the shot map.
const SIDE_SHADES = ["shade-primary", "shade-secondary"];

// A side's short name, or its code where its table is narrow; screen readers always get the full name.
export function SideName({ team }) {
  return (
    <>
      <span aria-hidden="true" title={teamName(team)}>
        <span className="side-short">{shortTeamName(team)}</span>
        <span className="side-code">{teamCode(team)}</span>
      </span>
      <span className="sr-only">{teamName(team)}</span>
    </>
  );
}

// A percentage and its made-attempts in two fixed slots (one over the other in a narrow table), so a header and its values
// line up whatever their length.
export function Pair({ value, detail }) {
  return (
    <span className="shot-pair">
      <span>{value}</span>
      <span className="shot-pair-detail">{detail}</span>
    </span>
  );
}

// `word` is what a screen reader hears after the better side's value.
export function Better({ better, teamIndex, word = "higher", children }) {
  return (
    <span className={`shot-value${better ? ` ${SIDE_SHADES[teamIndex]}` : ""}`}>
      {children}
      {better ? <span className="sr-only"> ({word})</span> : null}
    </span>
  );
}

export function RateCell({ made, attempts, better, teamIndex, className = "" }) {
  const value = attempts > 0 ? formatPercentage(shootingPercentage(made, attempts)) : formatMissing(null);
  return (
    <td className={`text-right tabular-nums${className}`}>
      <Pair
        value={
          <Better better={better} teamIndex={teamIndex}>
            {value}
          </Better>
        }
        detail={attempts > 0 ? `${made}-${attempts}` : ""}
      />
    </td>
  );
}

// A table's own sideways scroll, for enlarged text: it takes keyboard focus only while there is something to scroll.
export function ScrollRegion({ label, children }) {
  const ref = useRef(null);
  const [scrolls, setScrolls] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className="shot-scroll overflow-x-auto overscroll-x-contain"
      {...(scrolls ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
    >
      {children}
    </div>
  );
}
