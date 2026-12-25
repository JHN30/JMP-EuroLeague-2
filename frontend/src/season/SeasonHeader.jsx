import { useState } from "react";
import { Link } from "react-router";
import IconArrowRight from "@tabler/icons-react/dist/esm/icons/IconArrowRight.mjs";
import Panel from "../lib/Panel";
import Crest from "../lib/Crest";
import PlayerPortrait from "../lib/PlayerPortrait";
import { formatDate, formatPerGame } from "../lib/format";
import { nameParts } from "../lib/playerName";
import { gamePath, teamPath } from "../lib/pagePaths";
import { PHASE_NAMES } from "../lib/phaseSummary";
import { stageDescription, stagePlaceholder } from "../lib/seasonFormat";
import { TabStrip, TabPanel } from "../lib/TabStrip";
import { PhaseResult } from "./PhaseResult";
import OverviewScore from "./OverviewScore";

function TeamStat({ seasonCode, entry, label, value, loading }) {
  const Tag = entry?.clubCode ? Link : "div";
  const to = entry?.clubCode ? teamPath(seasonCode, { clubCode: entry.clubCode, name: entry.clubName }) : undefined;
  return (
    <Tag to={to} className="team-stat" aria-busy={loading || undefined}>
      <Crest url={entry?.crestUrl} animate={false} className="h-10 w-10 shrink-0" />
      <span><small className="label">{label}</small><strong>{entry?.clubName ?? (loading ? "Loading…" : "Unavailable")}</strong></span>
      <b className="value">{value}</b>
    </Tag>
  );
}

function Final({ seasonCode, game, champion, series }) {
  const showPlayers = ["local", "road"].every(side => game.topScorers?.[side]?.personName);
  function scorer(side) {
    if (!showPlayers) return null;
    const player = game.topScorers[side];
    return (
      <div className="top-scorer">
        <Crest url={game[side + "Team"]?.crestUrl} header animate={false} className="club-backdrop" />
        <PlayerPortrait className="action-photo" imageUrl={player.headshotUrl} sizes="340px" eager />
        <span>{nameParts(player.personName).last}{player.points != null && " · " + player.points + " pts"}</span>
      </div>
    );
  }
  return (
    <Link to={gamePath(seasonCode, game)} className="marquee">
      {scorer("local")}
      <div className="final-score">
        <h2>{series ? "Final series · Deciding game" : "Championship game"}</h2>
        <small>{formatDate(game.scheduledAt)}</small>
        <OverviewScore game={game} fullNames />
        <strong>{champion.name} win the title</strong>
        <span className="panel-link">Box score <IconArrowRight size={16} aria-hidden /></span>
      </div>
      {scorer("road")}
    </Link>
  );
}

export function SeasonHero({ seasonCode, leader, grouped, format, stats, champion, final, progress }) {
  const status = format?.status;
  if (status === "cancelled") {
    const note = format.exceptions.find(entry => entry.kind === "cancelled")?.note;
    return <Panel className="p-4"><h2>Season cancelled</h2>{note && <p className="muted">{note}</p>}</Panel>;
  }
  if (!status || status === "notStarted" || (!leader && !champion)) {
    return <Panel className="p-4">{status === "notStarted" ? "Season not yet started" : "Season standings unavailable."}</Panel>;
  }
  const completed = status === "completed";
  const label = grouped ? "Most wins · any group" : completed ? "Regular-season winner" : "League leader";
  const record = leader && `${leader.basic.gamesWon}-${leader.basic.gamesLost}`;
  const left = progress && progress.rounds - progress.round;
  return (
    <Panel className={completed ? "arena" : "story"} data-testid="season-hero-kpis">
      {final && champion && <Final seasonCode={seasonCode} champion={champion} game={final} series={format.family === "eliminationSeries"} />}
      {!completed && leader && (
        <Link to={teamPath(seasonCode, { clubCode: leader.clubCode, name: leader.clubName })} className="title-team">
          <Crest url={leader.crestUrl} header eager animate={false} className="shrink-0" />
          <div>
            <h2>{leader.clubName}</h2>
            <strong>{label} · {record}</strong>
            {progress && <p>Round {progress.round} of {progress.rounds} · {left} left</p>}
          </div>
        </Link>
      )}
      <div className="team-strip">
        {completed && leader && <TeamStat seasonCode={seasonCode} entry={leader} label={label} value={record} />}
        {stats.leaders.map(({ label, entry, value }) =>
          <TeamStat key={label} seasonCode={seasonCode} label={label} entry={entry} value={formatPerGame(value)} loading={stats.loading} />
        )}
        {stats.failed && <button type="button" className="btn btn-sm" onClick={stats.retry}>Retry team stats</button>}
      </div>
    </Panel>
  );
}

export function PhaseStory({ seasonCode, phases, format, phaseSummaries, activePhaseCode, results }) {
  const stages = format?.stages ?? phases;
  const [selected, select] = useState(null);
  const name = phase => phase.name ?? PHASE_NAMES[phase.code] ?? phase.code;
  const active = stages.find(phase => phase.code === selected) ?? stages.at(-1);
  const completed = format?.status === "completed";
  const excluded = format?.exceptions?.some(e => e.kind === "excludedClubs") && stages.find(stage => stage.code === "RS");
  function details(phase) {
    const exceptional = format?.status === "cancelled";
    const rules = format && (!(phase.observed?.gamesPlayed > 0) || exceptional);
    return (
      <div className="stage-info">
        <small>{phaseSummaries[phase.code]?.dateRange ?? (format && stagePlaceholder(phase)) ?? "Not yet applicable"}</small>
        {(completed || results[phase.code]?.kind !== "table" || results[phase.code].grouped) && (
          <PhaseResult seasonCode={seasonCode} result={results[phase.code]} />
        )}
        {rules && <p className="muted text-xs">{stageDescription(phase, format)}</p>}
      </div>
    );
  }
  if (!stages.length) return null;
  return (
    <section aria-label="Season timeline">
      {excluded && <p className="muted mb-2 text-sm">{stageDescription(excluded, format)}</p>}
      {completed ? (
        <Panel className="stages">
          <TabStrip ariaLabel="Competition stage" tabs={stages.map(phase => ({key: phase.code, label: name(phase)}))}
            activeKey={active.code} onChange={select} panelId="overview-stage" />
          <TabPanel id="overview-stage" focusKey={active.code} scroll={false}>
            {details(active)}
            <Link className="panel-link" to={`/${seasonCode}/${active.type === "table" ? "standings" : "postseason"}`}>
              {active.type === "table" ? "Standings" : "Postseason"} <IconArrowRight size={16} aria-hidden />
            </Link>
          </TabPanel>
        </Panel>
      ) : (
        <ol className="stage-path">
          {stages.map(phase => (
            <li key={phase.code} aria-current={phase.code === activePhaseCode ? "step" : undefined}>
              <h3>{name(phase)}{phase.code === activePhaseCode && <span aria-hidden="true"> · Current</span>}</h3>
              {details(phase)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
