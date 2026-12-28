import { tvCode } from "../lib/teams.js";
import { chartShots } from "../lib/shots.js";
import { countWithoutLocation, isFieldGoal, summarizeZones } from "../lib/zones.js";
import { ShotCourt } from "./ShotCourt.jsx";
import { ZoneCourt } from "./ZoneCourt.jsx";

const COLOR = { home: "var(--color-primary)", away: "var(--color-secondary)" };

/** The shot chart's markers, drawn as on the court: a dot for a make, a cross for a miss. */
function Marker({ made, color }) {
  return (
    <svg viewBox="0 0 12 12" className="mr-1 inline-block size-2.5 align-[-0.1em]" aria-hidden="true">
      {made ? (
        <circle cx="6" cy="6" r="4.5" fill={color} />
      ) : (
        <path d="M 2,2 L 10,10 M 2,10 L 10,2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function ShotLegend({ side }) {
  return (
    <span className="shot-legend" data-testid="shooting-legend">
      <span><Marker made color={COLOR[side]} />made</span>
      <span><Marker made={false} color={COLOR[side]} />missed</span>
    </span>
  );
}

/**
 * One team's field goals as a zone heat map, or as a shot chart. A click on the court or the buttons asks the dashboard
 * to switch, and it switches both teams together.
 */
export function ShootingPanel({
  game,
  side,
  view,
  onView,
  turn = false,
}) {
  const set = onView;

  const h = game.sides;
  const code = (side === "home" ? h?.homeCode : h?.awayCode) ?? "";
  const mine = (game.data.points ?? []).filter((s) => isFieldGoal(s) && s.team === code);
  const missing = countWithoutLocation(mine);
  const shots = h ? chartShots(mine, h) : [];
  // Filtered by club code, labelled by TV code.
  const team = tvCode(h, code) || (side === "home" ? "Home" : "Away");
  const unlocated = missing ? `${missing} without a location not shown` : "";
  // Before the first shot the court is drawn empty, so the dashboard keeps its in-game layout.
  const waiting = !shots.length && !missing;
  const caption = waiting ? "Shots appear once they are recorded." : unlocated;

  return (
    <div className="shooting-panel flex flex-col gap-2 pt-2 lg:min-h-0 lg:flex-1" data-testid="shooting-panel" data-view={view}>
      {caption && <span className="text-[0.7rem] leading-snug text-base-content/65">{caption}</span>}
      {/* The shared buttons are the keyboard route; a click anywhere on the court is the mouse shortcut. The court is as tall as its width
          allows; on a desktop it shrinks, keeping its shape, when the column is too short for it. */}
      <div
        className="shooting-court cursor-pointer lg:min-h-0 lg:flex-1"
        onClick={() => set(view === "zones" ? "shots" : "zones")}
        data-testid="shooting-court"
      >
        {view === "zones" ? (
          <ZoneCourt key={game.key} team={team} rows={summarizeZones(mine)} fill animate turn={turn} away={side === "away"} />
        ) : (
          <ShotCourt key={game.key} team={team} shots={shots} fill animate gameKey={game.key} turn={turn} />
        )}
      </div>
    </div>
  );
}
