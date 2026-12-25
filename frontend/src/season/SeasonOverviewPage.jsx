import { useMemo, useRef, useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Chart } from "../lib/chartSetup";
import { m, useReducedMotion } from "motion/react";
import { useParams } from "react-router";
import { getLeagueTeamStats, getPhaseResults, getPhases, getPostseasonSeries, getSeasonGames, getSeasons, getSeasonStandings } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import DefiningGames from "./DefiningGames";
import OverviewSkeleton, { SummarySkeleton } from "./OverviewSkeleton";
import { HomeVsRoad, SeasonPlayers } from "./OverviewExtras";
import { sectionContainer, sectionItem } from "../lib/motion";
import SeasonFixtures from "./SeasonFixtures";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { PHASE_NAMES, dateRangeLabel, isChampionshipLabel, phaseSortIndex } from "../lib/phaseSummary";
import { currentStage, hasLoadingIssues, LOADING_ISSUES_NOTE } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { useSummaryTableStage } from "../lib/useSummaryTableStage";
import { isGroupedTable, mostWinsEntry } from "../standings/standingsGroups";
import { chartTheme, axis, tooltip } from "../lib/chartTheme";
import { useActiveTheme } from "../lib/useActiveTheme";
import { isForfeit } from "../lib/forfeit";
import { formatPerGame, formatSeasonLabel } from "../lib/format";
import { buildEliminationBracket, eliminationStageLabel, eliminationStageOf } from "../postseason/eliminationBracket";
import Crest from "../lib/Crest";
import { SeasonHero, PhaseStory } from "./SeasonHeader";
import "./overview.css";
import SeasonLandscape from "./SeasonLandscape";
import SeasonNumbers from "./SeasonNumbers";
import SeasonStreaks from "./SeasonStreaks";
import { previousSeason, trendReferences } from "./seasonContext";
import { finalFourResult, playInResult, seriesResult, tableResult } from "./phaseStoryResults";

const MAX_PAGE_SIZE = 100;
const MAX_PAGES = 10;
function isFinalGame(game) {
  return isChampionshipLabel(`${game.groupName ?? ""} ${game.roundName ?? ""}`);
}

function currentPhaseFromPlayedGames(phases, playedGames) {
  const phasesWithPlayedGames = new Set(playedGames.map((game) => game.phaseCode));
  const mostAdvanced = [...phases]
    .filter((phase) => phasesWithPlayedGames.has(phase.code))
    .sort((a, b) => phaseSortIndex(b.code) - phaseSortIndex(a.code));
  if (mostAdvanced.length > 0) return mostAdvanced[0];
  return phases.find((phase) => phase.code === "RS") ?? phases[0];
}

// The season API caps `limit` at 100, so a full season's played games (which can exceed that) come in pages: the first
// one says how many there are, and the rest are asked for together, then joined in order.
async function fetchAllPlayedGames(seasonCode) {
  // `cards` adds each game's top scorers, overtimes and largest leads, which Defining games reads.
  const page = (offset) => getSeasonGames(seasonCode, { status: "played", limit: MAX_PAGE_SIZE, offset, order: "asc", cards: true });
  const first = await page(0);
  if (!first.pagination.hasMore) return first.games;
  const pageCount = Math.min(MAX_PAGES, Math.ceil(first.pagination.total / MAX_PAGE_SIZE));
  const rest = await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) => page((index + 1) * MAX_PAGE_SIZE)));
  return [first, ...rest].flatMap((result) => result.games);
}

function teamName(team) {
  return team?.name ?? team?.abbreviatedName ?? "TBD";
}

function roundScoringSeries(playedGames) {
  const byRound = new Map();
  for (const game of playedGames) {
    if (game.localScore == null || game.roadScore == null || game.roundNumber == null || isForfeit(game)) continue;
    if (!byRound.has(game.roundNumber)) {
      byRound.set(game.roundNumber, { total: 0, count: 0, margins: 0, homeWins: 0, homeDecided: 0, phaseCode: game.phaseCode ?? "RS" });
    }
    const entry = byRound.get(game.roundNumber);
    entry.total += game.localScore + game.roadScore;
    entry.margins += Math.abs(game.localScore - game.roadScore);
    entry.count += 1;
    // A Final Four is played on a neutral court, so its games say nothing about playing at home.
    if (game.phaseCode !== "FF" && game.localScore !== game.roadScore) {
      entry.homeDecided += 1;
      if (game.localScore > game.roadScore) entry.homeWins += 1;
    }
  }
  const rounds = [...byRound.entries()].sort(([a], [b]) => a - b);

  // Rounds are numbered straight on from the regular season into the postseason, so a postseason point is named by its
  // phase (and its place within it), not by a number that would read as one more regular-season round.
  const roundsInPhase = new Map();
  for (const [, entry] of rounds) roundsInPhase.set(entry.phaseCode, (roundsInPhase.get(entry.phaseCode) ?? 0) + 1);
  const placeInPhase = new Map();
  return rounds.map(([round, entry]) => {
    const place = (placeInPhase.get(entry.phaseCode) ?? 0) + 1;
    placeInPhase.set(entry.phaseCode, place);
    const phaseName = PHASE_NAMES[entry.phaseCode] ?? entry.phaseCode;
    const name =
      entry.phaseCode === "RS"
        ? `Round ${round}`
        : roundsInPhase.get(entry.phaseCode) > 1
          ? `${phaseName} · round ${place}`
          : phaseName;
    return {
      round,
      phaseCode: entry.phaseCode,
      name,
      values: {
        // `entry.total` sums both teams' scores per game, so dividing by `count * 2` gives the average points scored per
        // team rather than the combined per-game total.
        points: entry.total / entry.count / 2,
        margin: entry.margins / entry.count,
        home: entry.homeDecided > 0 ? (100 * entry.homeWins) / entry.homeDecided : null,
      },
    };
  });
}

// Round 1 and every fifth regular-season round get an axis label (every tenth in a very long series, every round in a
// short one), so a phone-width axis stays horizontal and legible. The postseason is not numbered: a divider marks it, and
// a tooltip names the phase. The chart keeps every round's data, so a tooltip can name any of them.
function axisRoundLabel(point, count) {
  if (point.phaseCode !== "RS") return "";
  if (count <= 8) return String(point.round);
  const step = count > 40 ? 10 : 5;
  return point.round === 1 || point.round % step === 0 ? String(point.round) : "";
}

// The chart's three views, each from the round's played games; the reference line is last season's Regular Season average.
const TREND_VIEWS = [
  { key: "points", label: "Points", axis: "Points per team", tip: "points per team", text: (value) => formatPerGame(value) },
  { key: "margin", label: "Margin", axis: "Winning margin", tip: "point winning margin", text: (value) => formatPerGame(value) },
  { key: "home", label: "Home wins", axis: "Games won at home (%)", tip: "of games won at home", text: (value) => `${formatPerGame(value)}%` },
];

function scoringSummary(points, view) {
  const shown = points.filter((point) => point.values[view.key] != null);
  const values = shown.map((point) => point.values[view.key]);
  if (shown.length === 0) return [];
  return [
    { label: "Highest", point: shown[values.indexOf(Math.max(...values))] },
    { label: "Lowest", point: shown[values.indexOf(Math.min(...values))] },
    { label: "Latest", point: shown[shown.length - 1] },
  ].map(({ label, point }) => ({ label, value: view.text(point.values[view.key]), name: point.name }));
}

// A dashed line where the postseason begins, labelled above the plot (the label goes left of the line if it would run off).
function postseasonDivider(startIndex, lineColor, textColor) {
  return {
    id: "postseasonDivider",
    afterDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      const x = (scales.x.getPixelForValue(startIndex - 1) + scales.x.getPixelForValue(startIndex)) / 2;
      ctx.save();
      ctx.strokeStyle = lineColor;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top - 16);
      ctx.lineTo(x, chartArea.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = textColor;
      ctx.font = `600 11px ${Chart.defaults.font.family}`;
      ctx.textBaseline = "bottom";
      const runsOff = x + 4 + ctx.measureText("Postseason").width > chart.width;
      ctx.textAlign = runsOff ? "right" : "left";
      ctx.fillText("Postseason", runsOff ? x - 4 : x + 4, chartArea.top - 4);
      ctx.restore();
    },
  };
}

function ScoringTrendChart({ seasonCode, playedGames }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const theme = useActiveTheme();
  const [viewKey, setViewKey] = useState("points");
  const view = TREND_VIEWS.find((entry) => entry.key === viewKey);
  const points = useMemo(() => roundScoringSeries(playedGames), [playedGames]);
  const values = useMemo(() => points.map((point) => point.values[viewKey]), [points, viewKey]);
  // Last season's Regular Season results: the request Season in numbers makes, so it is usually already loaded.
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });
  const previous = previousSeason(seasonsQuery.data?.seasons ?? [], seasonCode);
  const previousResultsQuery = useQuery({
    queryKey: ["phase-results", previous, "RS"],
    queryFn: () => getPhaseResults(previous, "RS"),
    enabled: Boolean(previous),
  });
  const references = useMemo(() => trendReferences(previousResultsQuery.data), [previousResultsQuery.data]);
  const reference = previous ? (references?.[viewKey] ?? null) : null;
  const referenceLabel = previous ? `${formatSeasonLabel(previous)} average` : "";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || points.length < 2) return undefined;

    const colours = chartTheme(canvas);
    const observed = values.filter(value => value != null);
    const highest = Math.max(...observed);
    const lowest = Math.min(...observed);
    const primary = colours.primary;
    // The Top 16 is a table stage, not postseason: the divider starts at the first knockout round.
    const postseasonStart = points.findIndex((point) => point.phaseCode !== "RS" && point.phaseCode !== "TS");
    const hasPostseason = postseasonStart > 0;
    const hasTop16 = points.some((point) => point.phaseCode === "TS");

    chartRef.current = new Chart(canvas, {
      type: "line",
      plugins: hasPostseason ? [postseasonDivider(postseasonStart, colours.strongGrid, colours.text)] : [],
      data: {
        labels: points.map((point) => point.name),
        datasets: [
          {
            label: view.axis,
            data: values,
            spanGaps: true,
            borderColor: primary,
            backgroundColor: colours.fill(primary),
            fill: true,
            // A full season has dozens of rounds: thinner marks keep a narrow chart readable as a line.
            borderWidth: 2,
            pointRadius: values.map(value => value === highest || value === lowest ? 5 : 2),
            pointHoverRadius: 6,
            pointBackgroundColor: primary,
            tension: 0.3,
          },
          ...(reference != null
            ? [{
                label: referenceLabel,
                data: points.map(() => reference),
                borderColor: colours.strongGrid,
                borderDash: [6, 4],
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 0,
                fill: false,
              }]
            : []),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: hasPostseason ? 16 : 0 } },
        scales: {
          x: axis(colours, {
            title: { display: true, text: hasPostseason && !hasTop16 ? "Regular season round" : "Round", color: colours.text },
            ticks: {
              autoSkip: false,
              maxRotation: 0,
              callback: (value) => axisRoundLabel(points[value], points.length),
            },
            grid: { color: (context) => (axisRoundLabel(points[context.index], points.length) ? colours.grid : "transparent") },
          }),
          y: axis(colours, { title: { display: true, text: view.axis, color: colours.text } }),
        },
        plugins: {
          legend: { display: false },
          // A tap or hover anywhere along the chart reads the nearest round: a finger cannot hit a 2px marker.
          tooltip: {
            ...tooltip(colours),
            mode: "index",
            intersect: false,
            callbacks: {
              title: (items) => points[items[0].dataIndex].name,
              label: (item) => (item.datasetIndex === 1 ? `${referenceLabel}: ${view.text(item.parsed.y)}` : `${view.text(item.parsed.y)} ${view.tip}`),
            },
          },
        },
        interaction: { mode: "index", intersect: false },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [points, values, view, reference, referenceLabel, theme]);

  const shown = values.filter((value) => value != null);

  return (
    <div className="min-w-0">
      <h3 className="sr-only">Scoring through the season</h3>
      {points.length >= 2 && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <select className="select select-sm w-auto" aria-label="Chart view" value={viewKey} onChange={event => setViewKey(event.target.value)}>
            {TREND_VIEWS.map(item => <option key={item.key} value={item.key}>{item.axis}</option>)}
          </select>
          {reference != null && <small>Dashed line · {referenceLabel} (regular season)</small>}
        </div>
      )}
      {points.length < 2 || !shown.length ? (
        <p className="muted text-sm">Not enough played games yet to chart a trend.</p>
      ) : (
        <>
          <div id="scoring-trend" className="min-w-0">
            <div className="relative h-64 w-full overflow-hidden lg:h-52">
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`${view.axis} per round across the season, from ${view.text(Math.min(...shown))} to ${view.text(Math.max(...shown))}${reference != null ? `; ${referenceLabel} ${view.text(reference)}` : ""}`}
              />
            </div>
          </div>
          <dl className="venue-numbers mt-3">
            {scoringSummary(points, view).map(({ label, value, name }) => (
              <div key={label}>
                <dt className="micro-label">{label}</dt>
                <dd className="text-lg font-bold leading-tight tabular-nums">{value}</dd>
                <dd className="muted text-xs">{name}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}

// `groupName` is EuroLeague's own series/tie identifier: one game per
// group in Play-In and Final Four, 3-5 games per group in Playoffs
// (best-of-5 series). Grouping by it, rather than by opponent alone,
// keeps two ties against the same opponent in different phases separate.
function championRoadSteps(champion, knockoutPhases, knockoutPhaseGamesQueries, format = null) {
  if (!champion) return [];

  const groups = new Map();
  knockoutPhases.forEach((phase, index) => {
    const games = knockoutPhaseGamesQueries[index]?.data?.games ?? [];
    for (const game of games) {
      const isLocal = game.localTeam?.clubCode === champion.clubCode;
      const isRoad = game.roadTeam?.clubCode === champion.clubCode;
      if (!isLocal && !isRoad) continue;

      // In the elimination tournament a tie is its stage and opponent (its deciding game has a group label of its own).
      const stageName = eliminationStageLabel(format, game);
      const key = stageName ? `${phase.code}:${eliminationStageOf(game.groupName)}:${(isLocal ? game.roadTeam : game.localTeam)?.clubCode}` : `${phase.code}:${game.groupName ?? game.gameCode}`;
      if (!groups.has(key)) {
        groups.set(key, {
          phaseCode: phase.code,
          stageName,
          opponent: isLocal ? game.roadTeam : game.localTeam,
          games: [],
          championWins: 0,
          opponentWins: 0,
        });
      }
      const group = groups.get(key);
      group.games.push(game);
      if (game.played && game.localScore != null && game.roadScore != null) {
        const championScore = isLocal ? game.localScore : game.roadScore;
        const opponentScore = isLocal ? game.roadScore : game.localScore;
        if (championScore > opponentScore) group.championWins += 1;
        else if (opponentScore > championScore) group.opponentWins += 1;
      }
    }
  });

  return [...groups.values()]
    .map((group) => ({
      ...group,
      earliestDate: group.games.map((game) => game.scheduledAt).filter(Boolean).sort()[0] ?? "",
    }))
    .sort(
      (a, b) =>
        phaseSortIndex(a.phaseCode) - phaseSortIndex(b.phaseCode) ||
        (a.earliestDate < b.earliestDate ? -1 : a.earliestDate > b.earliestDate ? 1 : 0),
    );
}

function RoadStep({ step, index }) {
  const isSeries = step.games.length > 1;
  const singleGame = step.games[0];
  const isLocal = singleGame.localTeam?.clubCode !== step.opponent?.clubCode;
  const championScore = isLocal ? singleGame.localScore : singleGame.roadScore;
  const opponentScore = isLocal ? singleGame.roadScore : singleGame.localScore;
  const resultText = isSeries
    ? `Won series ${step.championWins}-${step.opponentWins}`
    : `Won ${championScore}-${opponentScore}`;
  const detail = step.stageName ? `${step.stageName} · ${resultText}` : resultText;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="sr-only">{index + 1}</span>
      <Crest url={step?.opponent?.crestUrl} className="h-8 w-8 flex-none" animate={false} />
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">Defeated {teamName(step.opponent)}</p>
        <p className="muted text-xs">{detail}</p>
      </div>
    </div>
  );
}

function RoadToTitle({ champion, steps }) {
  if (!champion || steps.length === 0) return null;

  const totalWins = steps.reduce((sum, step) => sum + step.championWins, 0);
  const totalLosses = steps.reduce((sum, step) => sum + step.opponentWins, 0);

  return (
    <div className="title-road">
      <div>
        <h2>Road to the title</h2>
        <p className="muted text-xs">Season champion · {teamName(champion)} · {totalWins}-{totalLosses} in the postseason · defeated {steps.length} opponents</p>
      </div>
      <div className="road-list">
        {steps.map((step, index) => (
          <RoadStep key={`${step.phaseCode}-${step.opponent?.clubCode ?? index}`} step={step} index={index} />
        ))}
      </div>
    </div>
  );
}

export default function SeasonOverviewPage() {
  const { seasonCode } = useParams();
  useDocumentTitle("Overview");
  const reducedMotion = useReducedMotion();

  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
  });
  const phases = phasesQuery.data?.phases ?? [];

  // The Top 16 is a table stage, not part of the postseason: its group name covers every game of a 14-game round robin, so it is
  // neither a series nor a step on the road to the title.
  const knockoutPhases = phases.filter((phase) => phase.code !== "RS" && phase.code !== "TS");
  const knockoutPhaseGamesQueries = useQueries({
    queries: knockoutPhases.map((phase) => ({
      queryKey: ["overview-phase-games", seasonCode, phase.code],
      queryFn: () => getSeasonGames(seasonCode, { phase: phase.code, limit: MAX_PAGE_SIZE, order: "asc" }),
    })),
  });

  const playedGamesQuery = useQuery({
    queryKey: ["overview-played-games", seasonCode],
    queryFn: () => fetchAllPlayedGames(seasonCode),
  });

  const tablePhaseCode = useSummaryTableStage(seasonCode);
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, tablePhaseCode],
    queryFn: () => getSeasonStandings(seasonCode, tablePhaseCode),
  });
  const formatQuery = useSeasonFormat(seasonCode);
  const format = formatQuery.data ?? null;
  const tableStandings = standingsQuery.data?.standings ?? [];
  // Grouped tables repeat positions, so the hero shows the most wins in any group rather than a league leader.
  const groupedTable = isGroupedTable(tableStandings);
  const leader = (groupedTable ? mostWinsEntry(tableStandings)?.entry : tableStandings.find((entry) => entry.basic?.position === 1)) ?? null;
  const teamStats = useQuery({
    queryKey: ["league-team-stats", seasonCode, tablePhaseCode],
    queryFn: () => getLeagueTeamStats(seasonCode, tablePhaseCode),
  });
  const standingByClub = new Map(tableStandings.map(entry => [entry.clubCode, entry]));
  const stats = {
    loading: teamStats.isLoading, failed: teamStats.isError, retry: () => teamStats.refetch(),
    leaders: [["Most points per game", "own"], ["Fewest allowed per game", "opponent"]].map(([label, side]) => {
      let best = { label };
      for (const team of teamStats.data?.teams ?? []) {
        const entry = standingByClub.get(team.clubCode);
        const points = team[side]?.points;
        if (!entry || points == null || !(team.gamesPlayed > 0)) continue;
        const value = Number(points) / team.gamesPlayed;
        if (!Number.isFinite(value)) continue;
        if (!best.entry || (side === "own" ? value > best.value : value < best.value)) best = { label, entry, value };
      }
      return best;
    }),
  };

  const phaseSummaries = {};
  // Each phase's first and last scheduled tip-offs come with the phases; a cancelled season spans only the games it played.
  phases.forEach((phase) => {
    const played = (playedGamesQuery.data ?? []).filter((game) => game.phaseCode === phase.code);
    phaseSummaries[phase.code] = {
      dateRange: format?.status === "cancelled"
        ? dateRangeLabel(played[0]?.scheduledAt, played.at(-1)?.scheduledAt)
        : dateRangeLabel(phase.startDate, phase.endDate),
    };
  });

  const playedGames = playedGamesQuery.data ?? [];
  const activePhase = phases.length > 0 ? currentPhaseFromPlayedGames(phases, playedGames) : null;
  // Without a Final Four the champion of the elimination tournament is the winner of its connected final series.
  const elimination = format?.family === "eliminationSeries";
  const eliminationSeriesQuery = useQuery({ queryKey: ["postseason-series", seasonCode], queryFn: () => getPostseasonSeries(seasonCode), enabled: elimination });
  const eliminationChampion = elimination && format.status === "completed"
    ? buildEliminationBracket({ series: eliminationSeriesQuery.data?.series ?? [], games: knockoutPhaseGamesQueries.flatMap((query) => query.data?.games ?? []), teams: [], format })?.champion ?? null
    : null;
  // The played-games response already includes the final and its two top scorers.
  const finalFourGame = format?.status === "completed" && !elimination
    ? playedGames.find(game => game.phaseCode === "FF" && isFinalGame(game) && game.localScore != null &&
        game.roadScore != null && game.localScore !== game.roadScore && !isForfeit(game))
    : null;
  const champion = finalFourGame ? (finalFourGame.localScore > finalFourGame.roadScore ? finalFourGame.localTeam : finalFourGame.roadTeam) : eliminationChampion;
  const roadSteps = championRoadSteps(champion, knockoutPhases, knockoutPhaseGamesQueries, format);

  // Series games arrive in chronological order. Use the title clincher for the series era.
  const decider = eliminationChampion && roadSteps.at(-1)?.games.findLast(game => game.played);
  const final = decider ? playedGames.find(game => game.gameCode === decider.gameCode) : finalFourGame;

  // Each table stage's own standings, for its Phase story card (a grouped season has a Regular Season and a Top 16); the summary
  // stage's request is shared with the hero's.
  const tableStages = (format?.stages ?? []).filter((stage) => stage.type === "table");
  const tableStandingsQueries = useQueries({
    queries: tableStages.map((stage) => ({
      queryKey: ["standings", seasonCode, stage.code],
      queryFn: () => getSeasonStandings(seasonCode, stage.code),
      enabled: stage.observed?.gamesPlayed > 0,
    })),
  });
  const activePhaseCode = format ? (currentStage(format)?.code ?? null) : champion ? null : activePhase?.code;
  const gamesByPhase = Object.fromEntries(knockoutPhases.map((phase, index) => [phase.code, knockoutPhaseGamesQueries[index]?.data?.games ?? []]));
  const phaseResults = {};
  (format?.stages ?? []).forEach((stage, index) => {
    const games = gamesByPhase[stage.code] ?? [];
    if (stage.type === "table") {
      const standings = tableStandingsQueries[tableStages.indexOf(stage)]?.data?.standings;
      phaseResults[stage.code] = tableResult(stage, standings, playedGames, stage.code === activePhaseCode);
    } else if (stage.type === "playIn") {
      phaseResults[stage.code] = playInResult(games, gamesByPhase[format.stages[index + 1]?.code] ?? []);
    } else if (stage.type === "knockout") {
      phaseResults[stage.code] = seriesResult(stage, games, { elimination });
    } else if (stage.type === "finalFour") {
      phaseResults[stage.code] = finalFourResult(games);
    }
  });

  if (phasesQuery.isLoading) return <AsyncState status="loading" label="Loading phases" skeleton={<OverviewSkeleton />} />;
  if (phasesQuery.isError) {
    return (
      <AsyncState status="error" fullScreen message="Could not load this season." onRetry={() => phasesQuery.refetch()} />
    );
  }

  const checkingResults = playedGamesQuery.isLoading || knockoutPhaseGamesQueries.some((query) => query.isLoading);
  const summaryQueries = [
    playedGamesQuery, standingsQuery, formatQuery, eliminationSeriesQuery,
    ...knockoutPhaseGamesQueries, ...tableStandingsQueries,
  ];
  const summaryLoading = summaryQueries.some(query => query.isLoading);
  const summaryError = summaryQueries.some(query => query.isError);

  function retrySummary() {
    summaryQueries.filter(query => query.isError).forEach(query => query.refetch());
  }

  return (
    <m.div className="overview-page flex flex-col gap-6 lg:gap-4" id="overview" variants={sectionContainer} initial={reducedMotion ? false : "hidden"} animate="show">
      <m.div variants={sectionItem}>
        <div className="season-nav">
          <h1 className="page-title">EuroLeague {formatSeasonLabel(seasonCode)}</h1>
          <nav aria-label="Season sections">
            {["Games", "Players", "Teams", "Trends"].map(label => <a key={label} href={"#" + label.toLowerCase()}>{label}</a>)}
          </nav>
        </div>
      </m.div>

      {["notStarted", "inProgress"].includes(format?.status) && (
        <SeasonFixtures season={seasonCode} played={playedGames} phases={knockoutPhaseGamesQueries} checkingResults={checkingResults} />
      )}

      {summaryLoading ? (
        <div id="games"><AsyncState status="loading" label="Loading season summary" skeleton={<SummarySkeleton />} /></div>
      ) : summaryError ? (
        <div id="games"><AsyncState status="error" message="Could not load this season's summary." onRetry={retrySummary} /></div>
      ) : (
        <>
          <m.div variants={sectionItem}>
            <SeasonHero seasonCode={seasonCode} leader={leader} stats={stats} format={format} grouped={groupedTable}
              champion={champion} final={final} progress={phaseResults[activePhaseCode]?.progress} />
            {champion && roadSteps.length > 0 && <RoadToTitle champion={champion} steps={roadSteps} />}
            {hasLoadingIssues(format) ? <p className="muted mt-2 text-sm">{LOADING_ISSUES_NOTE}</p> : null}
          </m.div>
          <m.div variants={sectionItem}>
            <PhaseStory
              key={seasonCode}
              seasonCode={seasonCode}
              phases={phases}
              format={format}
              phaseSummaries={phaseSummaries}
              activePhaseCode={activePhaseCode}
              results={phaseResults}
            />
          </m.div>
        </>
      )}

      {!summaryLoading && !summaryError && (
        <m.div variants={sectionItem}>
          <DefiningGames key={seasonCode} seasonCode={seasonCode} playedGames={playedGames} standings={groupedTable ? null : tableStandings} format={format} />
        </m.div>
      )}
      <m.div variants={sectionItem} id="players">
        <SeasonPlayers key={seasonCode} seasonCode={seasonCode} current={activePhase?.code} />
      </m.div>
      <m.div variants={sectionItem} id="teams">
        <SeasonLandscape seasonCode={seasonCode} />
      </m.div>
      {!playedGamesQuery.isLoading && !playedGamesQuery.isError && (
        <m.div variants={sectionItem} className="grid gap-4 lg:grid-cols-2">
          <SeasonStreaks seasonCode={seasonCode} playedGames={playedGames} inProgress={format?.status === "inProgress"} />
          <HomeVsRoad seasonCode={seasonCode} playedGames={playedGames} />
        </m.div>
      )}
      <m.div variants={sectionItem} id="trends">
        <SeasonNumbers seasonCode={seasonCode}>
          {playedGamesQuery.isError ? (
            <AsyncState compact status="error" message="Could not load scoring trends." onRetry={() => playedGamesQuery.refetch()} />
          ) : playedGamesQuery.isLoading ? <div className="skeleton h-64" /> : (
            <ScoringTrendChart seasonCode={seasonCode} playedGames={playedGames} />
          )}
        </SeasonNumbers>
      </m.div>
      <a href="#overview" className="panel-link self-start">Back to top ↑</a>
    </m.div>
  );
}
