import { useEffect, useState } from "react";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useMediaQuery } from "../lib/useMediaQuery";
import { fixtureStatus } from "./fixtureStatus";
import { groupFor } from "./gameDay";

function short(team, fallback) {
  return team?.tvCode || team?.clubCode || team?.abbreviatedName || fallback;
}

// The bar's height. A view that opens right under the bar leaves the scoreboard's last rows behind it.
const BAR = 48;

// `replay` names a recording. `warning` says which feeds are behind while the full notice is out of view.
// `title` names the open view and leaves room for the scoreboard's Game views button, which joins the bar. `wide` is for the
// compact header: the bar works on desktop too, and shows as soon as that button would scroll away.
export default function PinnedScore({ board, game, view, now, replay = false, warning = "", title, wide = false }) {
  const narrow = useMediaQuery("(width < 64rem)");
  const compact = narrow || wide;
  const [above, setAbove] = useState(false);
  useEffect(() => {
    if (!compact) return;
    const header = document.querySelector(".app-nav");
    const section = board.current;
    function measure() {
      // The site header is not shown in fullscreen, where the dashboard scrolls instead of the page.
      const top = document.fullscreenElement?.contains(section) ? 0 : header?.getBoundingClientRect().bottom ?? 0;
      setAbove(wide ? section.querySelector(".views").getBoundingClientRect().top < top
        : section.getBoundingClientRect().bottom <= top + (title ? BAR : 0));
    }
    const resize = new ResizeObserver(measure);
    resize.observe(section);
    if (header) resize.observe(header);
    window.addEventListener("scroll", measure, { passive: true, capture: true });
    document.addEventListener("fullscreenchange", measure);
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", measure, { capture: true });
      document.removeEventListener("fullscreenchange", measure);
    };
  }, [board, compact, title, wide]);

  // Before the game the board shows its time, not a score.
  if (!compact || !above || !view?.score || groupFor(game, view, now) === "Upcoming") return null;
  const [home, away] = view.score;
  // The narrow bar leaves out "Live". Every other state keeps the words the cards use.
  const situation = fixtureStatus(view)?.replace("Live · ", "");
  const status = replay ? ["Replay", situation].filter(Boolean).join(" · ") : situation;
  const alert = warning && <span className="shrink-0 text-warning"><IconAlertTriangle size={16} aria-hidden /><span className="sr-only">{warning}</span></span>;
  return (
    <button type="button" data-pinned-score className={`fixed inset-x-0 top-[var(--app-nav-height)] z-20 flex h-12 border-b border-base-300 bg-base-100 px-3 text-sm shadow-sm ${title ? "pinned-views flex-col items-start justify-center sm:flex-row sm:items-center sm:justify-start sm:gap-3" : "items-center justify-center gap-2 lg:hidden"}`}
      onClick={() => {
        board.current.focus({ preventScroll: true });
        board.current.scrollIntoView({ block: "start", behavior: "instant" });
      }}>
      <span className="sr-only">Back to the scoreboard, </span>
      <span className={title ? "flex max-w-full items-center gap-2" : "contents"}>
        {title && <span aria-hidden="true">↑</span>}
        <span className="min-w-0 truncate font-semibold">{short(game.localTeam, "Home")}</span>
        <strong className="shrink-0 whitespace-nowrap tabular-nums">{home} – {away}</strong>
        <span className="min-w-0 truncate font-semibold">{short(game.roadTeam, "Away")}</span>
        {title && alert}
      </span>
      <span className={title ? "muted flex max-w-full min-w-0 gap-2 text-xs" : "contents"}>
        {status && <span className="muted shrink-0 text-xs tabular-nums">{status}</span>}
        {title && <span className="min-w-0 truncate">{title}</span>}
      </span>
      {!title && <>{alert}<span aria-hidden="true">↑</span></>}
    </button>
  );
}
