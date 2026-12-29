import { useState } from "react";
import { Link } from "react-router";
import IconChevronDown from "@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs";
import IconArrowRight from "@tabler/icons-react/dist/esm/icons/IconArrowRight.mjs";
import IconArrowLeft from "@tabler/icons-react/dist/esm/icons/IconArrowLeft.mjs";
import IconArrowUpRight from "@tabler/icons-react/dist/esm/icons/IconArrowUpRight.mjs";
import { Avatar } from "../leaders/LeaderParts";
import Crest from "../lib/Crest";
import { gamePath } from "../lib/pagePaths";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { OverviewSwitch } from "./OverviewSummary";
import { average, formatTrend, plotScale, record, seriesFor, PLAYER_METRICS, TEAM_METRICS } from "./trendMath";
import "./compareTrends.css";

const SIDES = ["left-side", "right-side"];

function Outcome({ game }) {
  if (game.won == null) return null;
  return <b className={game.won ? "result win" : "result loss"}>{game.won ? "W" : "L"}</b>;
}

function Score({ game }) {
  return (
    <span className="game-score">
      <Outcome game={game} />
      {game.forfeit ? "Forfeit" : game.own == null || game.other == null ? "—" : `${game.own}–${game.other}`}
    </span>
  );
}

function Opponent({ game }) {
  return (
    <span className="opponent">
      {game.home ? "vs " : "at "}
      <span className="full-label">{shortTeamName(game.opponent)}</span>
      <span className="short-label">{teamCode(game.opponent)}</span>
    </span>
  );
}

function gameDate(game) {
  return new Date(game.scheduledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function TeamForm({ side, seasonCode }) {
  const last = side.games.at(-1);
  let run = 0;
  for (let i = side.games.length - 1; i >= 0 && side.games[i].won === last.won; i--) run++;
  return (
    <div className="form-strip">
      <small>{run > 0 && `${last.won ? "W" : "L"}${run} streak`}</small>
      <div>
        {side.games.slice(-5).map((game) => (
          <Link key={game.gameCode} to={gamePath(seasonCode, game)}
            aria-label={`${side.label}, ${gameDate(game)}, ${game.won ? "win" : "loss"} against ${shortTeamName(game.opponent)}`}>
            <Outcome game={game} />
          </Link>
        ))}
      </div>
    </div>
  );
}

function SeriesLine({ scale, points, baseline }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {baseline != null && (
        <line x1="0" x2="100" y1={scale.y(baseline)} y2={scale.y(baseline)} strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
      )}
      <path d={scale.line(points)} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MetricPreview({ pair, count, metric, label, open, toggle, full }) {
  const series = seriesFor(pair, metric, count);
  const baselines = pair.map((side) => average(side.games.map((game) => game[metric])));
  const scale = plotScale(series, baselines);
  return (
    <button type="button" className="trend-metric" aria-expanded={open} onClick={toggle}>
      <span className="metric-label">{label}<IconChevronDown aria-hidden="true" size={17} /></span>
      {pair.map((side, i) => {
        const mean = average(series[i]);
        const base = baselines[i];
        const change = mean == null || base == null ? null : mean - base;
        const neutral = change == null || Math.abs(change) < 0.05 || ["usage", "min"].includes(metric);
        const improved = metric === "allowed" ? change < 0 : change > 0;
        const sample = series[i].filter(Number.isFinite).length;
        return (
          <span className={`metric-side ${SIDES[i]}`} key={side.id}>
            <span className="sr-only">{side.label} </span>
            <span className="metric-average">
              <strong>{formatTrend(mean, metric)}</strong>
              {!full && <small>Phase {formatTrend(base, metric)}</small>}
              {sample !== side.recent.length && <small>{sample} with data</small>}
            </span>
            <SeriesLine scale={scale} points={series[i]} baseline={base} />
            {!full && <b className={neutral ? "" : improved ? "win" : "loss"}>
              <span className="sr-only">Change </span>{formatTrend(change, metric, { delta: true })}
            </b>}
          </span>
        );
      })}
    </button>
  );
}

function GameChart({ pair, count, metric, label, seasonCode }) {
  const [ago, setAgo] = useState(0);
  const [mode, setMode] = useState("Per game");
  const rolling = mode === "3-game average";
  const focus = count - 1 - ago;
  const series = seriesFor(pair, metric, count, rolling);
  const scale = plotScale(series);
  const time = ago === 0 ? "Latest" : ago === 1 ? "1 game ago" : ago + " games ago";

  function inspect(event) {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setAgo(Math.round((count - 1) * (1 - ratio)));
  }

  return (
    <div className="game-chart" role="group" aria-label={label + " trend"}>
      <div className="chart-toolbar">
        <div className="trend-legend">
          {pair.map((side, i) => <strong key={side.id} className={SIDES[i]}>{side.short}</strong>)}
        </div>
        <OverviewSwitch label="Chart values" choices={["Per game", "3-game average"]} value={mode} onChange={setMode} />
      </div>
      <div className="trend-plot">
        <div aria-hidden="true">
          {scale.ticks.map((tick) => (
            <div className={tick === 0 ? "tick zero" : "tick"} key={tick} style={{ top: scale.y(tick) + "%" }}>
              <span>{tick}{["ts", "usage"].includes(metric) && "%"}</span>
            </div>
          ))}
          <div className="cursor-line" style={{ left: scale.x(focus) + "%" }} />
          {series.map((points, i) => (
            <div className={`trace ${SIDES[i]}`} key={pair[i].id}>
              <SeriesLine scale={scale} points={points} />
              {points.map((value, j) => value != null && (
                <i key={j} className={j === focus ? "selected-point" : ""} style={{ left: scale.x(j) + "%", top: scale.y(value) + "%" }} />
              ))}
            </div>
          ))}
          <div className="trend-axis"><small>Older</small><small>Latest</small></div>
        </div>
        <input type="range" min="0" max={count - 1} value={focus} aria-label={label + " game to inspect"} aria-valuetext={time}
          onPointerMove={inspect} onChange={(event) => setAgo(count - 1 - Number(event.target.value))} />
      </div>
      <div className="trend-readout">
        <div className="game-stepper">
          <button type="button" aria-label="Older game" disabled={!focus} onClick={() => setAgo(ago + 1)}><IconArrowLeft size={18} /></button>
          <b>{time}</b>
          <button type="button" aria-label="Newer game" disabled={!ago} onClick={() => setAgo(ago - 1)}><IconArrowRight size={18} /></button>
        </div>
        <div className="selected-games" aria-live="polite" aria-atomic="true">
          {pair.map((side, i) => {
            const game = side.games.at(-ago - 1);
            if (!game) return <small className={SIDES[i]} key={side.id}>{side.short} · No game</small>;
            return (
              <Link className={SIDES[i]} key={side.id} to={gamePath(seasonCode, game)}>
                <strong>{side.short} · {label} {formatTrend(series[i][focus], metric, { exact: !rolling })}</strong>
                <span>{gameDate(game)} · <Opponent game={game} /> <IconArrowUpRight size={15} aria-hidden="true" /></span>
                <Score game={game} />
              </Link>
            );
          })}
        </div>
      </div>
      {rolling && <small>Each point averages three games ending on that date. Gaps mean fewer than three consecutive values.</small>}
    </div>
  );
}

function GameLog({ pair, count, metric, seasonCode, label }) {
  const max = Math.max(1, ...pair.flatMap((side) => side.recent.map((game) => Math.abs(game[metric] ?? 0))));
  return (
    <ol className="trend-log" aria-label={label + " by game, latest first"}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <small>{index + 1}</small>
          {pair.map((side, i) => {
            const game = side.recent.at(-1 - index);
            if (!game) return <span key={side.id} className={SIDES[i]}>—</span>;
            const value = game[metric];
            const sign = metric === "margin" || (metric === "pir" && value < 0);
            return (
              <Link key={side.id} className={SIDES[i]} to={gamePath(seasonCode, game)}>
                <span className="sr-only">{side.label} </span>
                <Crest url={game.opponent?.crestUrl} className="size-9" keepSlot />
                <span className="log-opponent"><Opponent game={game} /><small>{gameDate(game)}</small></span>
                <Score game={game} />
                <span className={sign && value ? value > 0 ? "win" : "loss" : ""}>
                  <span className="bar-track" aria-hidden="true"><i style={{ width: (100 * Math.abs(value ?? 0)) / max + "%" }} /></span>
                  <b>{formatTrend(value, metric, { exact: true })}</b>
                </span>
              </Link>
            );
          })}
        </li>
      ))}
    </ol>
  );
}

export default function TrendCharts({ sides, players = false, seasonCode, phaseName }) {
  const [view, setView] = useState("Form");
  const [period, setPeriod] = useState("Last 10");
  const [picked, setPicked] = useState(players ? "pir" : "margin");
  const [open, setOpen] = useState(false);
  const longest = Math.max(...sides.map((side) => side.games.length));
  const short = sides.some((side) => side.games.length < 4);
  const log = view === "Game by game" || short;
  const choices = ["Last 5", "Last 10", "Full phase"];
  const count = Math.min(longest, period === "Last 5" ? 5 : period === "Last 10" ? 10 : longest);
  const pair = sides.map((side) => ({ ...side, recent: side.games.slice(-count) }));
  const metrics = players ? PLAYER_METRICS : TEAM_METRICS;
  const keys = Object.keys(metrics).filter((key) => !players || ["pir", "pts", "reb", "ast", "min"].includes(key) ||
    sides.some((side) => side.games.some((game) => game[key] != null)));
  const metric = keys.includes(picked) ? picked : keys[0];
  const samples = sides.map((side) => side.short + " " + side.games.length).join(" · ");

  return (
    <section aria-label="Recent form">
      <div className="trend-toolbar">
        <h2 className="panel-title">{log ? "Game by game" : "Recent form"}</h2>
        {!short && <OverviewSwitch label="Trends view" choices={["Form", "Game by game"]} value={view} onChange={setView} />}
        {longest > 5 && <OverviewSwitch label="Games shown" choices={choices} value={period} onChange={setPeriod} />}
      </div>
      {short && (
        <p role="status" className="muted mb-3 text-sm">
          Form needs four games each in this phase. {samples}. {longest ? "Available games are shown below." : "Try another phase."}
        </p>
      )}
      {longest > 0 && (
        <div className="panel form-panel">
          <div className="trend-heading">
            {pair.map((side, i) => (
              <div className={SIDES[i]} key={side.id}>
                <div className="side-heading">
                  {players ? <Avatar size="size-10" imageUrl={side.image} /> : <Crest className="size-9" url={side.image} />}
                  <span>
                    <strong><span className="full-label">{side.label}</span><span className="short-label">{side.short}</span></strong>
                    <small>{side.recent.length} {side.recent.length === 1 ? "game" : "games"}{!players && " · " + record(side.recent)}</small>
                  </span>
                </div>
                {!players && <TeamForm side={side} seasonCode={seasonCode} />}
              </div>
            ))}
            {log ? (
              <select aria-label="Game log metric" value={metric} onChange={(event) => { setPicked(event.target.value); setOpen(false); }}>
                {keys.map((key) => <option key={key} value={key}>{metrics[key]}</option>)}
              </select>
            ) : <small>{phaseName} · {period === "Full phase" ? "All games" : "Change from phase average"}</small>}
          </div>
          {log ? (
            <>
              <small className="log-label">Latest first · Select a game for details</small>
              <GameLog {...{ pair, count, metric, seasonCode }} label={metrics[metric]} />
            </>
          ) : (
            <>
              {keys.map((key) => {
                const expanded = open && key === metric;
                return (
                  <div className="metric-row" key={key}>
                    <MetricPreview full={period === "Full phase"} pair={pair} count={count} metric={key} label={metrics[key]} open={expanded}
                      toggle={() => { setPicked(key); setOpen(!expanded); }} />
                    {expanded && <GameChart key={count} {...{ pair, count, metric, seasonCode }} label={metrics[key]} />}
                  </div>
                );
              })}
              <small className="trend-hint">Dashed lines show phase averages. Select a row to inspect games, latest on the right.</small>
            </>
          )}
        </div>
      )}
      {longest > 0 && (
        <div className="trend-notes">
          <small>{players ? "PIR = Performance Index Rating · Rates average games with data." : "Lower points allowed is better. Form shows the last five results, latest on the right."}</small>
          <small>Aligned by recency · {players ? "Appearances only" : "Forfeits excluded from scoring"}</small>
        </div>
      )}
    </section>
  );
}
