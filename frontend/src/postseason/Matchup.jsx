import { clubScore } from "./bracketModel";
import Crest from "../lib/Crest";

// "Best of 5" for a stage that needs 3 wins, "One game" for a single game, from the stage's win target.
const formatLabel = (slot) => ((slot.winTarget ?? 1) > 1 ? "Best of " + (2 * slot.winTarget - 1) : "One game");

// A projected seed's move since an earlier round: "▲2" up, "▼1" down, nothing when it held its place.
function SeedMove({ by, since }) {
  if (!by) return null;
  const places = Math.abs(by) + (Math.abs(by) === 1 ? " place" : " places");
  return (
    <span className={"flex-none text-[0.65rem] font-bold tabular-nums " + (by > 0 ? "text-success" : "text-error")}>
      <span aria-hidden="true">{(by > 0 ? "▲" : "▼") + Math.abs(by)}</span>
      <span className="sr-only">{(by > 0 ? "up " : "down ") + places + (since ? " since Round " + since : "")}</span>
    </span>
  );
}

function TeamRow({ slot, side, dialog, onSelect, onFocusClub, move, movesSince }) {
  // Only a club that has reached the win target has won; a series leader has not.
  const winnerCode = slot.winnerClubCode ?? null;
  const decided = Boolean(winnerCode);
  const won = decided && winnerCode === side.clubCode;
  const score = clubScore(slot, side.clubCode);
  return (
    <button
      type="button"
      onClick={() => onSelect(slot.id)}
      onPointerEnter={event => { if (event.pointerType === "mouse") onFocusClub(side.clubCode); }}
      onFocus={() => onFocusClub(side.clubCode)}
      onBlur={() => onFocusClub(null)}
      aria-haspopup={dialog ? "dialog" : undefined}
      aria-description={score != null ? (won ? "Winner, " : "") + score + (slot.winTarget > 1 ? " series wins" : " points") : undefined}
      aria-label={side.name + ", " + slot.label}
      className={
        "flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-base-200 sm:min-h-0 " +
        (won ? (dialog ? "font-bold text-rank-leader" : "bg-success/10 font-bold") : "")
      }
    >
      <span className="muted w-6 flex-none text-right text-xs font-bold tabular-nums" title={side.seedLabel ? "Top 16 group place" : "Regular-season place"}>
        {side.seedLabel ?? side.seed ?? ""}
      </span>
      <Crest url={side?.crestUrl} keepSlot className="h-6 w-6 flex-none" />
      <span className={dialog ? "min-w-0 flex-1 text-sm font-semibold wrap-anywhere" : "min-w-0 flex-1 text-sm max-sm:line-clamp-2 max-sm:wrap-break-word sm:truncate"}>{side.short}</span>
      {slot.state === "projected" ? <SeedMove by={move} since={movesSince} /> : null}
      <span className="min-w-5 flex-none text-right text-base font-bold tabular-nums">{score ?? ""}</span>
    </button>
  );
}

// One matchup of the bracket: the two sides with their regular-season places, and the score once there is one. Hovering a club
// lets the rest of the bracket pick out where that club plays.
export default function Matchup({ slot, selected, dialog, focusClub, onSelect, onFocusClub, moves = null, movesSince = null }) {
  const involved = focusClub ? slot.participants.some((side) => side.clubCode === focusClub) : true;
  const inSeries = slot.state === "live";
  return (
    <div
      role="group"
      aria-label={slot.label}
      onMouseLeave={() => onFocusClub(null)}
      className={
        "w-full overflow-hidden rounded-box border bg-base-100 transition-colors " +
        (selected ? "border-primary shadow-lg shadow-primary/10 " : "border-base-300 ") +
        (slot.state === "projected" ? "border-dashed " : "") +
        (involved && focusClub ? "ring-1 ring-primary" : "")
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-base-300 px-3 py-1">
        <span className="muted text-xs font-bold uppercase tracking-wide">{slot.label}</span>
        <span className="flex items-center gap-1.5 text-xs">
          {inSeries && dialog ? <span className="text-xs font-semibold">{slot.winTarget > 1 ? "Series open" : "Pending"}</span> : null}
          {slot.state === "projected" ? <span className="badge badge-ghost badge-xs">Projected</span> : null}
          {(!inSeries || !dialog) && <span className="muted">{dialog && slot.series ? (slot.winTarget > 1 ? "Series" : "Score") : formatLabel(slot)}</span>}
        </span>
      </div>
      {slot.participants.map((side, index) =>
        side.clubCode ? (
          <TeamRow dialog={dialog} key={side.clubCode} slot={slot} side={side} onSelect={onSelect} onFocusClub={onFocusClub} move={moves?.get(side.clubCode)} movesSince={movesSince} />
        ) : (
          <div key={"placeholder-" + index} className="muted flex min-h-11 items-center gap-2 px-3 py-2 text-sm italic sm:min-h-0">
            <span className="w-6 flex-none" />
            <span className="h-6 w-6 flex-none rounded-full border border-dashed border-base-300" />
            <span className="min-w-0 max-sm:wrap-break-word sm:truncate">{side.placeholder}</span>
          </div>
        ),
      )}
    </div>
  );
}
