import { lazy, Suspense, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { Link, useParams } from "react-router";
import { useLiveSearchParams } from "../lib/useLiveSearchParams";
import {
  getAdvancedStandings,
  getGameFlow,
  getPhaseResults,
  getPhases,
  getRounds,
  getSeasonStandings,
  getSeasonTeams,
  getStandingsRace,
} from "../lib/api";
import AsyncState from "../lib/AsyncState";
import EmptyText from "../lib/EmptyText";
import CompetitionContext from "../lib/CompetitionContext";

import { useMediaQuery } from "../lib/useMediaQuery";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { usePhaseParam } from "../lib/usePhaseParam";
import { crossGroupQualifier, crossGroupQualifiers, tableTiers } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import StandingsSkeleton, { StandingsBodySkeleton, RaceSkeleton, AdvancedStandingsSkeleton } from "./StandingsSkeleton";
import StandingsTable, { BreakdownTabs } from "./StandingsTable";
import { useSectionPreload } from "../lib/useSectionPreload";
import { groupLabel, groupStandings, selectedGroup } from "./standingsGroups";
import { byClub, tableRows, groupRows, views, breakdowns, scopes, sections } from "./standingsData";
import { carryMetric } from "./metrics";
import { Picker } from "./StandingsParts";
import "./standings.css";

const loadRace = () => import("./RaceView");
const loadAdvanced = () => import("./AdvancedStandingsView");
const RaceView = lazy(loadRace);
const AdvancedStandingsView = lazy(loadAdvanced);

const ADVANCED_TABS = Object.entries(sections).map(([key, label]) => ({ key, label }));
const VIEW_TABS = Object.entries(views).map(([key, label]) => ({ key, label }));
const MODE_TABS = [
  { key: "table", label: "Table" },
  { key: "race", label: "Race" },
  { key: "advanced", label: "Advanced" },
];
const BREAKDOWNS = { overview: "Overview", streaks: breakdowns.form, margins: breakdowns.margins, aheadBehind: breakdowns.flow };
const breakdownView = { streaks: "form", margins: "margins", aheadBehind: "flow" };

export default function StandingsPage() {
  useDocumentTitle("Standings");
  const { seasonCode } = useParams();
  const [searchParams, setSearchParams] = useLiveSearchParams();
  const p = Object.fromEntries(searchParams);
  const mode = MODE_TABS.find((t) => t.key === p.mode)?.key ?? "table";
  const view = Object.hasOwn(views, p.view) || Object.hasOwn(breakdowns, p.view) ? p.view : "overall";
  const breakdown = Object.keys(breakdownView).find((k) => breakdownView[k] === view) ?? "overview";
  function change(values, replace = false) {
    setSearchParams(
      (next) => {
        for (const [name, value] of Object.entries(values)) {
          if (value == null || value === "") next.delete(name);
          else next.set(name, value);
        }
        return next;
      },
      { replace, preventScrollReset: true },
    );
  }
  const chooseView = (view) => change({ view, sub: null, detail: null });

  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
  });

  const phases = phasesQuery.data?.phases ?? [];
  const [phaseCode] = usePhaseParam(phases);
  // The qualification lines of this phase's table, from the season's format (none while it loads or when it cannot be read).
  const formatQuery = useSeasonFormat(seasonCode);
  const format = formatQuery.data;
  const tiers = tableTiers(format, phaseCode);

  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode),
    enabled: Boolean(phaseCode),
  });

  const teamsQuery = useQuery({ queryKey: ["teams", seasonCode], queryFn: () => getSeasonTeams(seasonCode) });
  const teams = byClub(teamsQuery.data?.teams);
  const round = standingsQuery.data?.round ?? null;
  const standings = standingsQuery.data?.standings ?? [];
  const groups = useMemo(() => groupStandings(standingsQuery.data?.standings ?? []), [standingsQuery.data]);
  const stage = format?.stages.find((entry) => entry.code === phaseCode);
  const grouped =
    (stage?.plannedGroups ?? 0) > 1 ||
    groups.length > 1 ||
    (!stage && groups.some((group) => group.name === null)) ||
    (formatQuery.isError && groups.some((group) => group.name !== null));
  // Before the rows arrive, a stage known to have a table is enough to request what goes with them. Any other stage waits for rows.
  const tableStage = stage ? stage.type === "table" && stage.dataState !== "upcoming" : phaseCode === "RS" || phaseCode === "TS";
  const hasTable = Boolean(phaseCode) && (standings.length > 0 || (standingsQuery.isPending && tableStage));
  const groupName = grouped ? selectedGroup(searchParams, groups) : null;
  const displayedGroups = grouped ? groups.filter((group) => groupName === null || group.name === groupName) : [{ name: null, standings }];
  const groupTiers = grouped ? tableTiers(format, phaseCode, "group") : null;
  const crossQualifiers = grouped ? crossGroupQualifiers(format, phaseCode, standings) : new Set();
  const destination = { TS: "Top 16", FF: "Final Four" }[stage?.qualification[0]?.to] ?? "Playoff";
  const crossQualifier = grouped ? crossGroupQualifier(format, phaseCode) : null;
  const groupTierLabels = {
    postseason: `${destination} places`,
    out: crossQualifier ? "Outside the group places (one sixth-placed club also qualified)" : "Outside qualification places",
  };
  const roundsQuery = useQuery({
    queryKey: ["rounds", seasonCode, phaseCode],
    queryFn: () => getRounds(seasonCode, phaseCode),
    enabled: hasTable && grouped,
  });
  const phaseRounds = roundsQuery.data?.rounds ?? [];
  // Snapshots carry season-wide round numbers. A later stage counts its own rounds from 1.
  const stageRound = (number) => phaseRounds.find((entry) => entry.number === number)?.index ?? number;
  const finalGroupSnapshot = stage?.dataState === "loaded" && phaseRounds.at(-1)?.number === round;

  useEffect(() => {
    if (!standingsQuery.isSuccess || !phaseCode || !searchParams.has("group")) return;
    if (grouped && selectedGroup(searchParams, groups) !== null) return;
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete("group");
        return next;
      },
      { replace: true },
    );
  }, [standingsQuery.isSuccess, phaseCode, grouped, groups, searchParams, setSearchParams]);

  function setPhaseCode(code) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      for (const key of ["scope", "round", "step", "detail", "club", "rival"]) next.delete(key);
      next.set("phase", code);
      next.delete("group");
      return next;
    });
  }

  function setGroupName(name) {
    // Native type-ahead can emit repeated changes before the router state catches up.
    const current = new URLSearchParams(window.location.search);
    if (current.get("phase") === phaseCode && current.getAll("group").length < 2 && (current.get("group") || null) === (name || null))
      return;
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      // A phase chosen just before (still on its way to the screen) is kept; the one on screen is written only when the address has none.
      if (!next.get("phase")) next.set("phase", phaseCode);
      for (const key of ["step", "detail", "club", "rival"]) next.delete(key);
      if (name) next.set("group", name);
      else next.delete("group");
      return next;
    });
  }

  const table = mode === "table";
  const advanced = mode === "advanced";
  useSectionPreload(advanced ? loadAdvanced : table ? null : loadRace);
  const compact = useMediaQuery("(max-width: 800px)");
  const section = Object.hasOwn(sections, p.section) ? p.section : "overview";
  const selectSection = (next) => change({ section: next, direction: null, ...carryMetric(section, next, p) });
  const ready = Boolean(phaseCode) && standings.length > 0;
  const scope = advanced && Object.hasOwn(scopes, p.scope) ? p.scope : phaseCode;
  const selectedRound = advanced && /^[1-9]\d{0,2}$/.test(p.round) ? Number(p.round) : undefined;
  const stats = useQuery({
    queryKey: ["advanced-standings", seasonCode, scope, selectedRound],
    queryFn: () => getAdvancedStandings(seasonCode, { scope, round: selectedRound }),
    enabled: hasTable && mode !== "race",
  });
  const results = useQuery({
    queryKey: ["phase-results", seasonCode, phaseCode],
    queryFn: () => getPhaseResults(seasonCode, phaseCode),
    enabled: hasTable && table,
  });
  const race = useQuery({
    queryKey: ["standings-race", seasonCode, phaseCode],
    queryFn: () => getStandingsRace(seasonCode, phaseCode),
    enabled: hasTable && !advanced,
  });
  const flow = useQuery({
    queryKey: ["game-flow", seasonCode, phaseCode],
    queryFn: () => getGameFlow(seasonCode, { scope: phaseCode }),
    enabled: hasTable && table && view === "flow",
  });

  if (phasesQuery.isLoading) return <AsyncState status="loading" label="Loading phases" skeleton={<StandingsSkeleton />} />;
  if (phasesQuery.isError) return <AsyncState status="error" message="Could not load phases." onRetry={() => phasesQuery.refetch()} />;

  // The table's rows come from the official standings, so results and game flow can fail without taking the table down.
  const extras = table ? [results, ...(view === "flow" ? [flow] : [])] : [];
  const lost = extras.filter((q) => !q.data && q.errorUpdateCount > 0);
  const source = advanced ? stats : race;
  const failed = !table && source.isError ? source : null;
  const pending = table ? extras.some((q) => q.isPending && !lost.includes(q)) : source.isPending;
  const rounds = (race.data?.rounds ?? []).filter((t) => t.round <= round && t.standings.length);
  const lines = (grouped ? groupTiers : tiers) ?? [];
  const title = grouped ? groupTierLabels : { postseason: "Direct playoffs", playin: "Play-in", out: "Outside qualifying places" };
  const showQualification = Boolean(format) && format.status !== "cancelled" && (!grouped || Boolean(finalGroupSnapshot && groupTiers));
  const entries = grouped
    ? standings.map((row) => ({
        ...row,
        bestSixth: Boolean(finalGroupSnapshot && crossQualifiers.has(row.clubCode)),
        basic: row.basic
          ? {
              ...row.basic,
              qualified: Boolean(
                finalGroupSnapshot &&
                (crossQualifiers.has(row.clubCode) || lines.some((t) => row.basic.position >= t.from && row.basic.position <= t.to)),
              ),
            }
          : null,
      }))
    : standings;
  const allRows =
    !ready || advanced || pending || failed
      ? []
      : tableRows({
          entries,
          view: table ? view : "overall",
          year: seasonCode,
          results: results.data,
          race: rounds,
          flow: byClub(flow.data?.clubs),
          net: byClub(stats.data?.standings),
          round,
          teams,
        });
  const stageLabel = stage?.name ?? phaseCode;
  const roundLabel = phaseRounds.find((r) => r.number === round)?.name ?? "Round " + round;
  const scopeOptions = Object.fromEntries((stats.data?.scopes ?? [scope]).map((s) => [s, scopes[s] ?? s]));
  const scopeRound = scope === phaseCode ? stageRound : (number) => number;
  const roundOptions = Object.fromEntries((stats.data?.rounds ?? [selectedRound ?? round]).map((n) => [n, "R" + scopeRound(n)]));
  const scheduled = !grouped && stage?.gamesPerClub >= round ? stage.gamesPerClub : null;

  const loading = (
    <AsyncState
      status="loading"
      label="Loading standings"
      skeleton={
        advanced ? <AdvancedStandingsSkeleton /> : table ? <StandingsBodySkeleton showControls={false} /> : <RaceSkeleton />
      }
    />
  );

  return (
    <div className="standings-page">
      <div className="desk-title">
        <h1>Standings</h1>
        {ready && (
          <TabStrip
            ariaLabel="Standings display"
            level={2}
            panelId="standings-panel"
            activeKey={mode}
            onChange={(mode) => change({ mode: mode === "table" ? null : mode })}
            className="mode"
            tabs={MODE_TABS}
          />
        )}
        {(!advanced || !ready) && (
          <div className="competition">
            <TabStrip
              ariaLabel="Phase"
              level={1}
              panelId="standings-panel"
              activeKey={phaseCode}
              onChange={setPhaseCode}
              className="phase-tabs"
              tabs={phases.map((phase) => ({ key: phase.code, label: phase.name ?? phase.code }))}
            />
            {grouped && (
              <Picker
                label="Group"
                value={groupName ?? ""}
                options={{
                  "": "All groups",
                  ...Object.fromEntries(groups.filter((g) => g.name).map((g) => [g.name, groupLabel(g.name)])),
                }}
                onChange={setGroupName}
              />
            )}
            {table && round != null && (
              <strong>
                {roundLabel}
                {scheduled ? " of " + scheduled : ""}
              </strong>
            )}
          </div>
        )}
      </div>
      {advanced && ready && (
        <div className="advanced-filters">
          {compact ? (
            <Picker label="View" options={sections} value={section} onChange={selectSection} />
          ) : (
            <TabStrip
              panelId="advanced-standings-panel"
              tabs={ADVANCED_TABS}
              activeKey={section}
              onChange={selectSection}
              ariaLabel="Advanced view"
              className="analysis-tabs"
            />
          )}
          <Picker label="Scope" value={scope} options={scopeOptions} onChange={(scope) => change({ scope, round: null })} />
          <Picker
            label="Round"
            value={selectedRound ?? stats.data?.round ?? round}
            options={roundOptions}
            onChange={(round) => change({ round })}
          />
        </div>
      )}
      <TabPanel id="standings-panel" scroll={false}>
        {standingsQuery.isLoading ? (
          <AsyncState status="loading" label="Loading standings" skeleton={<StandingsBodySkeleton />} />
        ) : standingsQuery.isError ? (
          <AsyncState status="error" message="Could not load standings." onRetry={() => standingsQuery.refetch()} />
        ) : standings.length === 0 ? (
          phaseCode === "RS" || phaseCode === "TS" || stage?.type === "table" ? (
            <EmptyText>Standings not available yet for this phase.</EmptyText>
          ) : (
            // The play-in, playoffs and Final Four are knockouts: there is never a league table, whatever the state of the season.
            <EmptyText>
              This phase is a knockout, so it has no league table. The matchups and results are on the{" "}
              <Link to={`/${seasonCode}/postseason`} className="link link-primary">
                Postseason page
              </Link>
              , and every game is under Games.
            </EmptyText>
          )
        ) : (
          <div className="flex flex-col gap-4">
            {seasonCode === "2021" && phaseCode === "RS" ? (
              <aside aria-label="Corrected standings" className="rounded-box border border-base-300 bg-base-200/40 p-3 text-sm text-pretty">
                <strong>Corrected standings.</strong> Results against CSKA Moscow, UNICS Kazan and Zenit St Petersburg were removed after
                their exclusion. The final regular-season table covers 15 eligible clubs with 28 counted games each. Archived games and
                individual statistics can include those results.
              </aside>
            ) : null}

            {mode !== "race" && (!advanced || format?.status === "cancelled") && (
              <CompetitionContext className="" seasonCode={seasonCode} phaseCode={phaseCode} roundNumber={round} />
            )}
            {table && (
              <div>
                <div className="tools table-filters">
                  <TabStrip
                    ariaLabel="Standings view"
                    panelId="standings-panel"
                    activeKey={Object.hasOwn(views, view) ? view : "overall"}
                    tabs={VIEW_TABS}
                    onChange={chooseView}
                    className="view-tabs"
                  />
                  <Picker
                    label="Breakdown"
                    options={BREAKDOWNS}
                    value={breakdown}
                    onChange={(v) => chooseView(breakdownView[v] ?? "overall")}
                    describedBy="breakdown-basis"
                  />
                  {view in views && view !== "overall" && (
                    <small id="breakdown-basis">Uses Overall results and replaces {views[view]}.</small>
                  )}
                </div>
                <BreakdownTabs view={view} sub={p.sub} change={change} />
              </div>
            )}
            {grouped && roundsQuery.isError && (
              <AsyncState compact status="error" message="Round context is unavailable." onRetry={() => roundsQuery.refetch()} />
            )}
            {lost.length > 0 && (
              <AsyncState
                compact
                status="error"
                message={
                  lost.some((q) => q.isFetching)
                    ? "Trying again…"
                    : lost.includes(results)
                      ? "Game results are unavailable. Form, streaks and other figures counted from them show a dash."
                      : "Game flow is unavailable. Time in front, lead changes and runs show a dash."
                }
                onRetry={() => lost.forEach((q) => q.refetch())}
              />
            )}
            {table && stats.isError && (
              <AsyncState compact status="error" message="Advanced figures are unavailable." onRetry={() => stats.refetch()} />
            )}
            {table && race.isError && (
              <AsyncState compact status="error" message="Round changes are unavailable." onRetry={() => race.refetch()} />
            )}
            <Suspense key={mode} fallback={loading}>
              {failed ? (
                <>
                  <AsyncState
                    status="error"
                    message={advanced ? "Could not load advanced standings." : "Could not load standings race."}
                    onRetry={() => failed.refetch()}
                  />
                  {advanced && (selectedRound || scope !== phaseCode) && (
                    <button className="link link-primary" onClick={() => change({ scope: null, round: null })}>
                      Return to latest round
                    </button>
                  )}
                </>
              ) : pending ? (
                loading
              ) : advanced ? (
                <AdvancedStandingsView
                  compact={compact}
                  section={section}
                  select={selectSection}
                  year={seasonCode}
                  p={p}
                  change={change}
                  teams={teams}
                  grouped={grouped}
                  stats={stats.data}
                  round={scopeRound(stats.data.round)}
                />
              ) : (
                displayedGroups.map(({ name }, index) => {
                  if (grouped && !name)
                    return (
                      <section key="missing">
                        <h2>Group unavailable</h2>
                        <EmptyText>Group assignments are unavailable for these clubs.</EmptyText>
                      </section>
                    );
                  const rows = groupRows(allRows, name, table && Object.hasOwn(views, view) && view !== "overall");
                  const sorted = [...rows].sort((a, b) => a.basic.position - b.basic.position);
                  const args = {
                    year: seasonCode,
                    phase: phaseCode,
                    rows,
                    sorted,
                    lines,
                    title,
                    teams,
                    p,
                    change,
                    group: name,
                    rounds,
                    stageRound,
                  };
                  return (
                    <section
                      key={[seasonCode, phaseCode, groupName, name].join("-")}
                      aria-label={grouped ? groupLabel(name) : undefined}
                      className="min-w-0"
                    >
                      {grouped && <h2 className="mb-3">{groupLabel(name)}</h2>}
                      {!rows.length ? (
                        <EmptyText>No positions available.</EmptyText>
                      ) : table ? (
                        <StandingsTable
                          {...args}
                          view={view}
                          showQualification={showQualification}
                          destination={grouped ? destination : "Direct playoffs"}
                        />
                      ) : (
                        <RaceView
                          {...args}
                          scheduled={scheduled}
                          stageName={grouped ? stageLabel : null}
                          local={grouped && !groupName}
                          showContext={index === 0}
                        />
                      )}
                    </section>
                  );
                })
              )}
            </Suspense>
          </div>
        )}
      </TabPanel>
    </div>
  );
}
