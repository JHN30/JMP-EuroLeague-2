import { useLayoutEffect, useState } from "react";
import { formatDayHeading, formatTimeOfDay } from "../lib/format";
import { useLiveSearchParams } from "../lib/useLiveSearchParams";
import { fixtureDetails, useFixtureScores, useFixtureView } from "../live/useFixtureScores";
import { published, scoreWindow } from "../live/gameDay";
import { groupLabel } from "../standings/standingsGroups";
import { eliminationStageLabel } from "../postseason/eliminationBracket";
import GameCard from "./GameCard";
import { gameState, rankLive, sectionsFor } from "./roundOrder";

// Keep each subscription mounted when its link moves from the schedule to Live
// or back. Only visible links and visible score shortcuts request a Header.
function WatchScore({ game, scores, report }) {
  const view = useFixtureView(game, scores);
  const code = game.gameCode;
  useLayoutEffect(() => {
    report(old => old[code] === view ? old : { ...old, [code]: view });
  }, [code, view, report]);
  return null;
}

const filters = { all: "All", live: "Live", last: "Last", next: "Upcoming", final: "Final",
  pending: "Pending", changed: "Not played" };

function Shortcuts({ rows }) {
  return <nav aria-label="Jump to game" className="score-jumps">
    {rows.map(({ game, view, state, tip }) => {
      const code = game.gameCode;
      const value = view?.score && !view.scheduled ? view.score.join("–") : formatTimeOfDay(tip);
      const label = state === "next" ? "Scheduled" : filters[state];
      return <button key={code} data-score-jump={code} className={state} type="button"
        aria-label={[game.localTeam?.name, value, game.roadTeam?.name, label].join(" ")}
        onClick={() => document.getElementById("match-" + code)?.focus()}>
        <span>{game.localTeam?.tvCode || game.localTeam?.clubCode}</span>
        <b>{value}</b>
        <span>{game.roadTeam?.tvCode || game.roadTeam?.clubCode}</span>
        <small>{state === "live" ? view.period || label : label}</small>
      </button>;
    })}
  </nav>;
}

function Section({ section, standings, format, stageMode, groupedPhase }) {
  const { rows, key } = section;
  const live = key === "live";
  const title = live ? "Live now" : formatDayHeading(rows[0].tip);
  return <section aria-labelledby={"fixtures-" + key} className={live ? "featured-games" : "day-games"}>
    <h2 className="fixture-day-heading" id={"fixtures-" + key}>
      {title}<span>{rows.length === 1 ? "1 game" : rows.length + " games"}</span>
    </h2>
    {rows.map((row, index) => <GameCard key={row.game.gameCode} row={row} featured={live && index < 2}
      standings={standings} cancelled={format?.status === "cancelled"} showGroup={groupedPhase}
      caption={stageMode ? eliminationStageLabel(format, row.game) : groupedPhase ? row.game.groupName : null} />)}
  </section>;
}

export default function RoundBoard({ games, season, format, standings, stageMode, groupedPhase, group, note }) {
  const [params, setParams] = useLiveSearchParams();
  const [views, report] = useState({});
  const filter = params.get("show");
  const layout = [filter, ...games.map(g => gameState(g, views[g.gameCode]))].join(",");
  const { observe, ...scores } = useFixtureScores(season, games, format, games, undefined, layout);
  const rows = games.map(raw => {
    const game = scores.resolve(raw);
    const view = scores.season && !published(game) ? views[game.gameCode] : null;
    const details = fixtureDetails(game, season, scores, view);
    const state = gameState(game, view, format?.status === "cancelled", scores.now);
    return { game, state, ...details };
  });
  const [ranking, setRanking] = useState(() => rankLive(rows));
  const ranked = rankLive(rows, ranking);
  if (ranked !== ranking) setRanking(ranked);

  const choices = Object.entries(filters).map(([id, label]) => ({
    id, label, rows: id === "all" ? rows : rows.filter(row => row.state === id),
  })).filter(choice => choice.rows.length);
  const current = choices.find(c => c.id === filter) ?? choices[0];
  const sections = sectionsFor(current.rows, ranked.order);
  const candidates = sections.flatMap(section => section.rows).filter(r => r.open && scoreWindow(r.game, scores.now) === "score" && r.state !== "final");
  const jump = candidates.length > 2 || (candidates.length > 0 && current.rows.indexOf(candidates[0]) > 1);
  function select(id) {
    setParams(next => {
      if (id === "all") next.delete("show");
      else next.set("show", id);
      return next;
    }, { preventScrollReset: true });
  }

  return <div ref={observe} className="round-board">
    {rows.map(({ game }) => !published(game) &&
      <WatchScore key={game.gameCode} game={game} scores={scores} report={report} />)}
    <div className="game-filters">
      {choices.length > 2 ? <div role="group" aria-label="Game status">
        {choices.map(c => <button type="button" key={c.id} aria-pressed={current.id === c.id}
          onClick={() => select(c.id)}>{c.label} <span>{c.rows.length}</span></button>)}
      </div> : <strong>{games.length} {games.length === 1 ? "game" : "games"}{group && " · " + groupLabel(group)}</strong>}
      <span>Local time</span>
    </div>
    {jump && <Shortcuts rows={candidates} />}
    <div className="fixture-days">
      {sections.map((section, index) => <Section key={index === 0 ? "first" : section.key}
        section={section} standings={standings} format={format} stageMode={stageMode} groupedPhase={groupedPhase} />)}
    </div>
    {note && <p className="game-note">{note}</p>}
  </div>;
}
