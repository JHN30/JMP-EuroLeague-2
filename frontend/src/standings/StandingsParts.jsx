import { Link } from "react-router";
import Crest from "../lib/Crest";
import { teamPath } from "../lib/pagePaths";
import IconShield from "@tabler/icons-react/dist/esm/icons/IconShield.mjs";
import IconArrowUpRight from "@tabler/icons-react/dist/esm/icons/IconArrowUpRight.mjs";

export function Choices({ options, value, onChange, label, className = "" }) {
  return (
    <div className={"switches " + className} role="group" aria-label={label}>
      {Object.entries(options).map(([id, name]) => (
        <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

export function Picker({ label, value, onChange, options, hiddenLabel = false, describedBy }) {
  return (
    <label className="picker">
      <span className={hiddenLabel ? "sr-only" : ""}>{label}</span>
      <select aria-label={label} aria-describedby={describedBy} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Badge({ row, size = 26, fallback = <b>{row.tv}</b> }) {
  return (
    <span className="team-logo" style={{ width: size, height: size }}>
      <Crest url={row.crestUrl} className="size-full" animate={false} fallback={fallback} />
    </span>
  );
}

export function Club({ row, size, full = false }) {
  return (
    <span className="club-id" title={row.clubName}>
      <Badge row={row} size={size} />
      <span className="club-word">{full ? row.clubName : row.short}</span>
      <span className="code">{row.tv}</span>
    </span>
  );
}

export function Profile({ row, year }) {
  return (
    <Link className="go" to={teamPath(year, { clubCode: row.clubCode, name: row.clubName })}>
      Team page <IconArrowUpRight aria-hidden size={15} />
    </Link>
  );
}

export function Tiles({ games, count = 5 }) {
  const results = games.slice(-count).map((g) => (g.pointsFor > g.pointsAgainst ? "W" : "L"));
  return (
    <span className="tiles" role="img" aria-label={results.length ? "Oldest first, " + results.join(", ") : "No results"}>
      {results.map((r, i) => (
        <span key={i} className={r === "W" ? "win" : "loss"}>
          {r}
        </span>
      ))}
    </span>
  );
}

export function Delta({ value }) {
  if (!value)
    return (
      <span className="dim" aria-label={value === 0 ? "No change" : "Not available"}>
        –
      </span>
    );
  return (
    <span className={value > 0 ? "up" : "down"} aria-label={(value > 0 ? "Up " : "Down ") + Math.abs(value)}>
      <svg aria-hidden width="10" height="10" viewBox="0 0 10 10">
        <path fill="currentColor" d={value > 0 ? "M0 8L5 1L10 8Z" : "M0 2L5 9L10 2Z"} />
      </svg>{" "}
      {Math.abs(value)}
    </span>
  );
}

export function TeamLink({ row, year }) {
  return (
    <Link
      className="team-link"
      to={teamPath(year, { clubCode: row.clubCode, name: row.clubName })}
      aria-label={(row.clubName || row.clubCode) + " team page"}
    >
      {/* The club button beside it already shows the name or code. */}
      <Badge row={row} size={26} fallback={<IconShield aria-hidden size={22} />} />
    </Link>
  );
}
