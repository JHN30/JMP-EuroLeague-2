import Crest from "../lib/Crest";
import { formatDateTime, formatTimeOfDay } from "../lib/format";
import { groupFor, published, stale, unavailable } from "./gameDay";
import { gameSituation } from "./fixtureStatus";

function Club({ team, side, large }) {
  const name = team?.abbreviatedName || team?.name || side;
  const code = team?.tvCode || team?.clubCode || name.slice(0, 3).toUpperCase();
  return (
    <div className="grid min-w-0 self-start justify-items-center gap-2 text-center">
      {team?.crestUrl ? (
        <Crest url={team.crestUrl} header={large} keepSlot animate={false} className={large ? "size-12 sm:size-24" : "size-10 sm:size-14"} />
      ) : (
        <span aria-hidden="true" className={`grid place-items-center rounded-full border border-base-300 bg-base-200 font-bold text-base-content/75 ${large ? "size-12 sm:size-24 sm:text-2xl" : "size-10 text-xs sm:size-14 sm:text-sm"}`}>
          {code}
        </span>
      )}
      <span className={`max-w-full leading-tight font-semibold wrap-anywhere ${large ? "text-sm sm:text-xl" : "text-xs sm:text-sm"}`}>{name}</span>
    </div>
  );
}

export function LiveMatch({ game, view, now, large = false, showDate = false }) {
  const group = groupFor(game, view, now);
  const changed = unavailable(game);
  const held = !changed && !published(game) && stale(view);
  const playing = group === "Live";
  const finished = group === "Finished";
  const upcoming = group === "Upcoming";
  const scheduled = view?.scheduled ? new Date(view.opensAt + 300_000).toISOString() : game.scheduledAt;
  const score = published(game) ? [game.localScore, game.roadScore] : changed ? null : view?.score;
  const status = changed ? (game.status === "postponed" ? "Postponed" : "Cancelled")
    : finished ? (game.gameStatus === "Walkover" ? "Forfeit" : "Final")
    : held ? "Last score" : playing ? "Live" : view?.phase === "finalizing" ? "Finalizing"
    : upcoming && view?.phase === "pregame" ? "Pregame" : !scheduled ? "Time to be confirmed"
    : upcoming ? "Upcoming" : view?.done ? "Awaiting result" : "Awaiting update";
  const clock = (playing || held) && gameSituation(view);
  const phase = game.phaseName || game.phaseCode;
  const round = game.roundName || (game.roundNumber != null ? `Round ${game.roundNumber}` : "");
  const context = [phase, round].filter(Boolean).join(" · ");
  const updated = large && view?.delayed && score && !published(game) ? view.validAt : null;
  const time = upcoming && scheduled ? formatTimeOfDay(scheduled) : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-3 py-2 sm:px-5 sm:py-3">
        <span role="status" className={`inline-flex items-center gap-1.5 text-xs font-bold ${playing ? "text-primary" : "text-base-content/80"}`}>
          {playing && <span aria-hidden="true" className="size-2 rounded-full bg-primary" />}
          {status}
        </span>
        <span className="muted text-xs">{context}</span>
      </div>
      <div className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2 sm:gap-5 sm:px-5 ${large ? "py-8 sm:py-12" : "py-5"}`}>
        <Club team={game.localTeam} large={large} side="Home" />
        <div className="grid justify-items-center gap-2 text-center">
          <strong aria-live={large ? "polite" : undefined} aria-atomic={large ? "true" : undefined} className={`stat-value leading-none font-bold whitespace-nowrap tabular-nums ${large ? "text-[clamp(1.5rem,8vw,2rem)] sm:text-6xl lg:text-7xl" : "text-2xl sm:text-4xl"}`}>
            {time || (score ? <>{score[0] ?? "–"}<span className="mx-1 font-normal text-base-content/45">–</span>{score[1] ?? "–"}</> : "vs")}
          </strong>
          {clock && <span className="rounded-md bg-base-200 px-2 py-1 text-xs font-semibold whitespace-nowrap tabular-nums sm:text-sm">{clock}</span>}
          {finished && view?.period?.startsWith("OT") && <span className="muted text-xs">{view.period}</span>}
        </div>
        <Club team={game.roadTeam} large={large} side="Away" />
      </div>
      {(showDate || large) && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-base-300 px-3 py-2 text-center text-xs">
          {scheduled && <time className="muted" dateTime={scheduled}>{formatDateTime(scheduled)}</time>}
          {updated && <span role="status" className="muted">Last updated <time dateTime={updated}>{formatTimeOfDay(updated)}</time></span>}
        </div>
      )}
    </>
  );
}
