import { useEffect, useRef } from "react";
import { Link } from "react-router";
import IconArrowRight from "@tabler/icons-react/dist/esm/icons/IconArrowRight.mjs";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import IconMapPin from "@tabler/icons-react/dist/esm/icons/IconMapPin.mjs";
import Crest from "../lib/Crest";
import { formatTimeOfDay } from "../lib/format";
import { displayName, nameParts, readableName } from "../lib/playerName";
import { gameSituation } from "../live/fixtureStatus";
import { published, unavailable } from "../live/gameDay";
import { FormCell } from "../standings/standingsCells";
import { groupPositionLabel } from "../standings/standingsGroups";
import { shortTeamName } from "./gameUtils";

function Club({ team, entry, scorer, form, showGroup, won }) {
  const rank = showGroup ? groupPositionLabel(entry) : null;
  const code = team?.tvCode || team?.clubCode || shortTeamName(team).slice(0, 3);
  const last = form ? [...(entry?.form ?? [])].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5) : [];
  const name = scorer?.personName ?? scorer?.personKey;
  return (
    <div className="game-club">
      <Crest url={team?.crestUrl} animate={false} className="game-crest"
        fallback={<span className="game-crest" aria-hidden="true">{code}</span>} />
      <span className="game-name">
        <strong className={won ? "win" : undefined}>{shortTeamName(team)}</strong>
        {entry?.basic && <span title={rank ?? undefined} className="game-record">
          {entry.basic.gamesWon}–{entry.basic.gamesLost}
          {rank && <span className="sr-only"> ({rank})</span>}
        </span>}
      </span>
      {scorer && <span className="fixture-scorer" title={displayName(name)}>
        {nameParts(name).last} <b>{scorer.points} pts</b>
      </span>}
      {last.length > 0 && <span className="fixture-form"><FormCell form={last} /></span>}
    </div>
  );
}

function Venue({ name }) {
  return name && <span className="fixture-venue" title={name}>
    <IconMapPin size={14} aria-hidden />{readableName(name)}
  </span>;
}

// Only a change to an already visible live score deserves a cue. Clock ticks,
// initial values and the transition to an official result stay still.
function Score({ points, live, className }) {
  const number = useRef(null);
  const previous = useRef(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = live ? points : null;
    if (!live || before == null || points == null || before === points ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = number.current.animate(
      [{ backgroundColor: "color-mix(in srgb, var(--color-primary) 18%, transparent)" }, { backgroundColor: "transparent" }],
      { duration: 380, easing: "ease-out" },
    );
    return () => animation.cancel();
  }, [points, live]);
  return <span ref={number} className={className}>{points ?? "–"}</span>;
}

function labelFor({ game, view, status, state, tip }, cancelled) {
  if (state === "final") {
    if (game.gameStatus === "Walkover") return "Forfeit";
    const ot = published(game) ? game.overtimes : Number(view.period?.match(/^OT(\d+)$/)?.[1]);
    return ot ? "Final · " + (ot > 1 ? ot : "") + "OT" : "Final";
  }
  if (cancelled) return "Not played";
  if (unavailable(game)) return game.status === "postponed" ? "Postponed" : "Cancelled";
  if (state === "pending") return status || (tip ? "Scheduled" : "Time to be confirmed");
  return status || (tip ? "Upcoming" : "Time to be confirmed");
}

export default function GameCard({ row, featured, standings, cancelled, showGroup, caption }) {
  const { game, link, state, view, tip } = row;
  const final = state === "final";
  const official = published(game);
  const upcoming = state === "next";
  const score = official ? [game.localScore, game.roadScore] : view?.scheduled ? null : view?.score;
  const decided = score?.every(Number.isFinite) && score[0] !== score[1];
  const situation = (state === "live" || state === "last") && gameSituation(view);
  const label = labelFor(row, cancelled);
  const time = tip && (upcoming || final || label === "Scheduled") ? formatTimeOfDay(tip) : null;
  const teams = [game.localTeam, game.roadTeam];
  const action = final || cancelled ? "Overview" : upcoming && !row.open ? "Preview" : "Game details";
  const clubs = teams.map((team, i) => (
    <Club key={i} team={team} entry={standings.get(team?.clubCode)} showGroup={showGroup}
      scorer={official && game.gameStatus !== "Walkover" ? game.topScorers?.[i ? "road" : "local"] : null}
      form={upcoming} won={final && decided && score[i] > score[1-i]} />
  ));
  const scoreLabel = score && (label === "Forfeit" ? "Forfeit awarded" : final ? "Final score" : "Score") +
    " " + (score[0] ?? "-") + " to " + (score[1] ?? "-");
  const scoreBlock = score && <span className="score-pill" aria-label={scoreLabel}>
    {score.map((n, i) => {
      const ahead = decided && n > score[1-i];
      return <Score key={i} points={n} live={state === "live"}
        className={ahead && final ? "win" : ahead && state === "live" ? "leading" : undefined} />;
    })}
  </span>;
  const details = "game-details-" + game.gameCode;
  const name = [teams.map(shortTeamName).join(" vs "), scoreLabel, label, time, caption, action].filter(Boolean).join(", ");

  return (
    <Link {...link} id={"match-" + game.gameCode} aria-label={name} aria-describedby={details}
      className={"fixture-card " + state + (featured ? " featured" : "")}>
      {caption && <span className="game-caption">{caption}</span>}
      <div className="fixture-center">
        <span className="fixture-date">
          {situation ? <>
            <span className="game-signal">{state === "live" ? "Live" : "Last"}</span>
            <span className="sr-only"> · </span>
            <span className="game-clock">{situation}</span>
          </> : label}
          {time && <><span className="sr-only"> · </span>
            <time className="fixture-time" dateTime={tip}>{time}</time></>}
        </span>
        {featured && scoreBlock}
        {cancelled && !final && <small>Season cancelled</small>}
      </div>
      <div className="game-sides" id={details}>
        {clubs}
        {!featured && scoreBlock}
      </div>
      {featured ? <div className="game-foot"><Venue name={game.venueName} />
        <span>{action} <IconArrowRight size={16} aria-hidden /></span>
      </div> : <>
        {upcoming && <Venue name={game.venueName} />}
        <IconChevronRight className="game-arrow" size={18} aria-hidden />
      </>}
    </Link>
  );
}
