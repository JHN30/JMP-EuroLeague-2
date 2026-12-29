import Crest from "../lib/Crest";
import { formatDate, formatDateTime, formatTimeOfDay } from "../lib/format";
import { groupFor, matchContext, published, stale, unavailable } from "./gameDay";
import { gameSituation } from "./fixtureStatus";
import { ScoreGain } from "./components/ScoreGain";

function Club({ team, side, large, result, children }) {
  const name = team?.abbreviatedName || team?.name || side;
  const code = team?.tvCode || team?.clubCode || name.slice(0, 3).toUpperCase();
  const size = large ? "size-12 sm:size-24" : "live-crest";
  const fallback = (
    <span aria-hidden="true" className={`${size} grid place-items-center rounded-full border border-base-300 bg-base-200 text-xs font-bold text-base-content/75 ${large ? "sm:text-2xl" : ""}`}>
      {code}
    </span>
  );
  return (
    <div className={large ? "relative grid min-w-0 self-start justify-items-center gap-2 text-center" : "live-club"}>
      <Crest url={team?.crestUrl} header={large} fallback={fallback} animate={false} className={size} />
      <span className={`max-w-full leading-tight wrap-anywhere ${large ? "text-sm font-semibold sm:text-xl" : "live-name"} ${result || ""}`}>{name}</span>
      {children}
    </div>
  );
}

function Score({ score, winner }) {
  return (
    <>
      <span className={winner === 0 ? "text-(--primary-text)" : ""}>{score[0] ?? "–"}</span>
      <span className="mx-1 font-normal text-base-content/60">–</span>
      <span className={winner === 1 ? "text-(--primary-text)" : ""}>{score[1] ?? "–"}</span>
    </>
  );
}

export function LiveMatch({ game, view, now, large = false, showContext = false }) {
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
    : upcoming ? "Upcoming" : view?.done ? "Awaiting result" : score ? "Last score" : "Scheduled";
  const clock = (playing || held) && gameSituation(view);
  const context = matchContext(game);
  const updated = view?.delayed && score && !published(game) ? view.validAt : null;
  const time = (upcoming || status === "Scheduled") && scheduled ? formatTimeOfDay(scheduled) : null;
  const overtime = finished && view?.period?.startsWith("OT") && view.period;

  if (!large) {
    const decided = finished && score?.every(Number.isFinite) && score[0] !== score[1];
    const winner = decided ? (score[0] > score[1] ? 0 : 1) : null;
    const result = side => winner == null ? "" : winner === side ? "font-bold" : "muted font-medium";
    const pending = group === "Awaiting update";
    const label = pending ? (score ? "Last score" : "Scheduled") : status;
    const showTip = scheduled && (upcoming || (pending && !score));
    return (
      <div className={playing ? "live-match live-board" : "live-match"}>
        <div className={showContext ? "live-context" : "sr-only"}>{context}</div>
        {scheduled && <span className="sr-only">{formatDate(scheduled)}</span>}
        <Club team={game.localTeam} side="Home" result={result(0)} />
        <div className="live-center">
          <span className={label === "Upcoming" || label === "Scheduled" ? "sr-only" : "live-status"}>
            {label}{overtime && ` · ${overtime}`}
          </span>
          {(showTip || score) && (
            <strong className="stat-value">
              {showTip ? <time dateTime={scheduled}>{formatTimeOfDay(scheduled)}</time> : <Score score={score} winner={winner} />}
            </strong>
          )}
          {playing && clock && <span className="live-clock">{clock}</span>}
        </div>
        <Club team={game.roadTeam} side="Away" result={result(1)} />
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-3 py-2 sm:px-5 sm:py-3">
        <span role="status" className={`inline-flex items-center gap-1.5 text-xs font-bold ${playing ? "text-primary" : "text-base-content/80"}`}>
          {playing && <span aria-hidden="true" className="size-2 rounded-full bg-primary" />}
          {status}
        </span>
        <span className="muted text-xs">{context}</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2 py-8 sm:gap-5 sm:px-5 sm:py-12">
        <Club team={game.localTeam} large side="Home">
          {playing && score && <ScoreGain key={view.key} score={score} side={0} />}
        </Club>
        <div className="grid justify-items-center gap-2 text-center">
          <strong aria-live="polite" aria-atomic="true" className="stat-value text-[clamp(1.5rem,8vw,2rem)] leading-none font-bold whitespace-nowrap tabular-nums sm:text-6xl lg:text-7xl">
            {time || (score ? <Score score={score} /> : "vs")}
          </strong>
          {clock && <span className="rounded-md bg-base-200 px-2 py-1 text-xs font-semibold whitespace-nowrap tabular-nums sm:text-sm">{clock}</span>}
          {overtime && <span className="muted text-xs">{overtime}</span>}
        </div>
        <Club team={game.roadTeam} large side="Away">
          {playing && score && <ScoreGain key={view.key} score={score} side={1} />}
        </Club>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-base-300 px-3 py-2 text-center text-xs">
        {scheduled && <time className="muted" dateTime={scheduled}>{formatDateTime(scheduled)}</time>}
        {updated && <span role="status" className="muted">Last updated <time dateTime={updated}>{formatTimeOfDay(updated)}</time></span>}
      </div>
    </>
  );
}
