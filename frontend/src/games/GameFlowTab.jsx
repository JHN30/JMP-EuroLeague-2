import { useMemo } from "react";
import Crest from "../lib/Crest";
import EmptyText from "../lib/EmptyText";
import Panel from "../lib/Panel";
import { PeriodTable, ScoreFlowChart } from "./gameFlow";
import { computeGameFlow, momentLabel } from "./gameFlowData";
import { shortTeamName, teamName } from "./gameUtils";

// `team` puts its crest before the label.
function FlowMetric({ label, value, detail, tone, team, className = "" }) {
  return (
    <Panel className={`p-4 max-sm:p-3 lg:p-3 ${tone ? `border-${tone} bg-${tone}/10` : ""} ${className}`}>
      {/* At least the crest's height, so a card without a crest (Lead changes) puts its value on the same line. */}
      <div className="mb-1 flex min-h-5 items-start gap-2">
        <Crest url={team?.crestUrl} className="size-5 flex-none" animate={false} />
        {/* Between lg and xl five cards in a row leave a label room for about one short line: each keeps two lines, so the
            values still line up when one wraps. */}
        <p className="eyebrow min-w-0 lg:max-xl:min-h-[2lh]">{label}</p>
      </div>
      <p className="text-2xl font-semibold max-sm:text-xl lg:text-xl">{value}</p>
      {detail ? <p className="muted mt-1 text-xs">{detail}</p> : null}
    </Panel>
  );
}

// A team in a tile's label: its TV code (else its abbreviated name) at every width, so five tiles in a row keep one-line
// labels; the full name stays for screen readers.
function TileTeam({ team }) {
  return (
    <>
      <span aria-hidden="true">{team?.tvCode ?? shortTeamName(team)}</span>
      <span className="sr-only">{teamName(team)}</span>
    </>
  );
}

// The game's headline numbers: lead changes, then each team's biggest lead and best run with the moment it came, in the
// team's colour from the lead tracker. Two columns from sm (home left, road right), one row from lg.
function FlowMetrics({ flow, localTeam, roadTeam }) {
  const biggestLead = (team, biggest) => (
    <FlowMetric
      label={<><TileTeam team={team} /> biggest lead</>}
      value={biggest ? `+${biggest.margin}` : "—"}
      detail={biggest ? momentLabel(biggest.moment) : "Never led"}
      tone={team === localTeam ? "primary" : "secondary"}
      team={team}
    />
  );
  const bestRun = (team, run) => (
    <FlowMetric
      label={<><TileTeam team={team} /> best run</>}
      value={run ? `${run.points}-0` : "—"}
      detail={run ? momentLabel(run.endMoment) : "No runs"}
      tone={team === localTeam ? "primary" : "secondary"}
      team={team}
    />
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-5 lg:gap-3">
      <FlowMetric label="Lead changes" value={flow.leadChanges} detail={`${flow.ties} tie${flow.ties === 1 ? "" : "s"}`} className="sm:col-span-2 lg:col-span-1" />
      {biggestLead(localTeam, flow.localBiggest)}
      {biggestLead(roadTeam, flow.roadBiggest)}
      {bestRun(localTeam, flow.localRun)}
      {bestRun(roadTeam, flow.roadRun)}
    </div>
  );
}

export default function GameFlowTab({ events, periodScores, localTeam, roadTeam, forfeit }) {
  const flow = useMemo(
    () => computeGameFlow(events, localTeam?.clubCode, roadTeam?.clubCode),
    [events, localTeam?.clubCode, roadTeam?.clubCode],
  );

  // Lead changes, leads, runs and the score flow all come from the events: without any, they are unknown, not zero.
  return (
    <div className="flex flex-col gap-6 lg:gap-4">
      {events.length === 0 ? (
        <EmptyText>Lead changes, runs and the score flow aren't available: there is no play-by-play for this game.</EmptyText>
      ) : (
        <>
          <FlowMetrics flow={flow} localTeam={localTeam} roadTeam={roadTeam} />
          <ScoreFlowChart flow={flow} localTeam={localTeam} roadTeam={roadTeam} />
        </>
      )}
      <PeriodTable periodScores={periodScores} localTeam={localTeam} roadTeam={roadTeam} forfeit={forfeit} />
    </div>
  );
}
