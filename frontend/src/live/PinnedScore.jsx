import { useEffect, useState } from "react";
import { useMediaQuery } from "../lib/useMediaQuery";
import { fixtureStatus } from "./fixtureStatus";
import { groupFor } from "./gameDay";

function short(team, fallback) {
  return team?.tvCode || team?.clubCode || team?.abbreviatedName || fallback;
}

export default function PinnedScore({ board, game, view, now }) {
  const compact = useMediaQuery("(width < 64rem)");
  const [above, setAbove] = useState(false);
  useEffect(() => {
    if (!compact) return;
    const header = document.querySelector(".app-nav");
    const section = board.current;
    function measure() {
      setAbove(section.getBoundingClientRect().bottom <= (header?.getBoundingClientRect().bottom ?? 0));
    }
    const resize = new ResizeObserver(measure);
    resize.observe(section);
    if (header) resize.observe(header);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", measure);
    };
  }, [board, compact]);

  // Before the game the board shows its time, not a score.
  if (!compact || !above || !view?.score || groupFor(game, view, now) === "Upcoming") return null;
  const [home, away] = view.score;
  // The narrow bar leaves out "Live". Every other state keeps the words the cards use.
  const status = fixtureStatus(view)?.replace("Live · ", "");
  return (
    <button type="button" data-pinned-score className="fixed inset-x-0 top-[var(--app-nav-height)] z-20 flex h-12 items-center justify-center gap-2 border-b border-base-300 bg-base-100 px-3 text-sm shadow-sm lg:hidden"
      onClick={() => {
        board.current.focus({ preventScroll: true });
        board.current.scrollIntoView({ block: "start", behavior: "instant" });
      }}>
      <span className="sr-only">Back to the scoreboard, </span>
      <span className="min-w-0 truncate font-semibold">{short(game.localTeam, "Home")}</span>
      <strong className="shrink-0 whitespace-nowrap tabular-nums">{home} – {away}</strong>
      <span className="min-w-0 truncate font-semibold">{short(game.roadTeam, "Away")}</span>
      {status && <span className="muted shrink-0 text-xs tabular-nums">{status}</span>}
      <span aria-hidden="true">↑</span>
    </button>
  );
}
