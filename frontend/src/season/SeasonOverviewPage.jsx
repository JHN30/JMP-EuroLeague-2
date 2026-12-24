import { useMemo, useRef, useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Chart } from "../lib/chartSetup";
import { m, useReducedMotion } from "motion/react";
import { Link, useParams } from "react-router";
import { getLeagueTeamStats, getPhaseResults, getPhases, getPostseasonSeries, getSeasonGames, getSeasonLeaders, getSeasons, getSeasonStandings } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { SkeletonChip } from "../lib/Skeleton";
import OverviewSkeleton, { SummarySkeleton } from "./OverviewSkeleton";
import { ClubLabel, HomeVsRoad, MostValuable, SeasonHighs } from "./OverviewExtras";
import { cardHover, listContainer, listItem, sectionContainer, sectionItem } from "../lib/motion";
import { displayName, nameParts } from "../lib/playerName";
import Panel from "../lib/Panel";
import SeasonFixtures from "./SeasonFixtures";
import PanelHeader from "../lib/PanelHeader";
import PageHeader from "../lib/PageHeader";
import LeaderPhoto from "../lib/LeaderPhoto";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useCurrentPhaseCode } from "../lib/useCurrentPhaseCode";
import { PHASE_NAMES, dateRangeLabel, isChampionshipLabel, phaseSortIndex } from "../lib/phaseSummary";
import { currentStage, groupedStageCodes, hasLoadingIssues, LOADING_ISSUES_NOTE, ordinal, stageDescription, stagePlaceholder } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { useSummaryTableStage } from "../lib/useSummaryTableStage";
import { isGroupedTable, mostWinsEntry } from "../standings/standingsGroups";
import { chartTheme, axis, tooltip } from "../lib/chartTheme";
import { useActiveTheme } from "../lib/useActiveTheme";
import { isForfeit } from "../lib/forfeit";
import { formatDate, formatPerGame, formatSeasonLabel } from "../lib/format";
import { teamCode } from "../games/gameUtils";
import { buildEliminationBracket, eliminationStageLabel, eliminationStageOf } from "../postseason/eliminationBracket";
import Crest from "../lib/Crest";
import { gamePath, playerPath, teamPath } from "../lib/pagePaths";
import { PhaseResult } from "./PhaseResult";
import SeasonLandscape from "./SeasonLandscape";
import SeasonNumbers from "./SeasonNumbers";
import SeasonStreaks from "./SeasonStreaks";
import { previousSeason, trendReferences } from "./seasonContext";
import ToggleButtons from "../lib/ToggleButtons";
import { finalFourResult, playInResult, seriesResult, tableResult } from "./phaseStoryResults";

const MotionLink = m.create(Link);

const SMALL_CHART_WIDTH = 560;
const MAX_PAGE_SIZE = 100;
const MAX_PAGES = 10;
// Both top scorers need this many points for a game to count as a scorers' duel.
const DUEL_POINTS = 25;

function isFinalGame(game) {
  return isChampionshipLabel(`${game.groupName ?? ""} ${game.roundName ?? ""}`);
}

function findChampion(finalFourGames) {
  const finalGame = finalFourGames.find((game) => game.played && isFinalGame(game));
  if (!finalGame || finalGame.localScore == null || finalGame.roadScore == null) return null;
  if (finalGame.localScore === finalGame.roadScore) return null;
  return finalGame.localScore > finalGame.roadScore ? finalGame.localTeam : finalGame.roadTeam;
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

// A hero card that opens its club's page when the club is known.
function HeroChip({ seasonCode, club, label, value }) {
  const Root = club.clubCode ? MotionLink : "div";
  const rootProps = club.clubCode
    ? { to: teamPath(seasonCode, { clubCode: club.clubCode, name: club.clubName }), className: "kpi-chip kpi-chip-link", ...cardHover }
    : { className: "kpi-chip" };
  return (
    <Root {...rootProps}>
      <div className="kpi-chip-body">
        <span className="label">{label}</span>
        <span className="name">{club.clubName ?? club.clubCode}</span>
        <span className="value">{value}</span>
      </div>
      <Crest url={club?.crestUrl} header eager animate={false} className="kpi-chip-image" />
    </Root>
  );
}

function SeasonHero({ seasonCode, leader, topScorer, format, grouped = false }) {
  const status = format?.status ?? null;
  if (!status) return <Panel className="p-4"><p className="muted">Season status is unavailable.</p></Panel>;
  if (status === "cancelled") {
    const note = format.exceptions.find((exception) => exception.kind === "cancelled")?.note;
    return (
      <Panel className="flex items-center gap-3 p-4">
        <span className="text-2xl" aria-hidden="true">◇</span>
        <div>
          <p className="text-lg font-semibold">Season cancelled</p>
          {note ? <p className="muted text-sm">{note}</p> : null}
        </div>
      </Panel>
    );
  }

  // A finished season without a table to read keeps the plain panel.
  if (status === "completed" && !leader) {
    return (
      <Panel className="flex items-center gap-3 p-4">
        <span className="text-2xl" aria-hidden="true">◇</span>
        <p className="text-lg font-semibold">Season finished</p>
      </Panel>
    );
  }

  if (status === "notStarted" || !leader) {
    return (
      <Panel className="flex items-center gap-3 p-4">
        <span className="text-2xl" aria-hidden="true">◇</span>
        <p className="text-lg font-semibold">Season not yet started</p>
      </Panel>
    );
  }

  // Each card opens its own club's page; the top-scoring club falls back to the leader until the team totals load.
  return (
    <div className="season-hero-kpis grid grid-cols-2 gap-3 sm:gap-4" data-testid="season-hero-kpis">
      <HeroChip
        seasonCode={seasonCode}
        club={leader}
        label={grouped ? "Most wins · any group" : status === "completed" ? "Regular-season winner" : "League leader"}
        value={`${leader.basic?.gamesWon ?? "-"}-${leader.basic?.gamesLost ?? "-"}`}
      />
      <HeroChip
        seasonCode={seasonCode}
        club={topScorer?.entry ?? leader}
        label="Most points per game"
        value={topScorer ? formatPerGame(topScorer.pointsPerGame) : "-"}
      />
    </div>
  );
}

function PhaseStory({ seasonCode, phases, format, phaseSummaries, activePhaseCode, results }) {
  // The season's own stages from its format, including the ones with no games yet (early in a season only the Regular Season has
  // rows), so the whole competition path shows; each description is built from the stage's values. Without the format, the
  // phases that have data.
  const displayPhases = format ? format.stages : phases;

  return (
    <div>
      <PanelHeader compact kicker="TIMELINE" title="Phase story" />
      <m.div
        className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
        variants={listContainer}
        initial="hidden"
        animate="show"
      >
        {displayPhases.map((phase, index) => {
          const summary = phaseSummaries[phase.code];
          const isActive = phase.code === activePhaseCode;
          // How a stage works shows only while it has no games. A cancelled season's stage, or a regular season with excluded clubs,
          // keeps its sentence under the result: the planned format and the exclusions explain its table.
          const exceptional = format?.status === "cancelled" || (phase.code === "RS" && format?.exceptions?.some((entry) => entry.kind === "excludedClubs"));
          const showRules = format && (!(phase.observed?.gamesPlayed > 0) || exceptional);
          return (
            <m.div key={phase.code} variants={listItem} className="flex items-stretch gap-2">
              <Panel className={`relative flex-1 overflow-hidden p-3 sm:p-4 ${isActive ? "border-primary" : ""}`}>
                {isActive ? <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-primary" /> : null}
                <p className="eyebrow mb-1 flex items-center gap-2">
                  Phase {index + 1}
                  {isActive ? <span className="badge badge-primary badge-sm">Current</span> : null}
                </p>
                <h3 className="subhead mb-2">{phase.name ?? PHASE_NAMES[phase.code] ?? phase.code}</h3>
                {!summary || !summary.dateRange ? (
                  <p className="muted text-sm">{(format && stagePlaceholder(phase)) ?? "Not yet applicable"}</p>
                ) : (
                  <p className="muted text-sm">{summary.dateRange}</p>
                )}
                <PhaseResult seasonCode={seasonCode} result={results[phase.code]} />
                {showRules ? <p className={`muted text-xs ${results[phase.code] ? "mt-2" : "mt-1"}`}>{stageDescription(phase, format)}</p> : null}
              </Panel>
              {index < displayPhases.length - 1 ? (
                <span className="muted hidden self-center text-lg xl:inline" aria-hidden="true">→</span>
              ) : null}
            </m.div>
          );
        })}
      </m.div>
    </div>
  );
}

function teamName(team) {
  return team?.name ?? team?.abbreviatedName ?? "TBD";
}

// Instead of just the 4 closest games, mix in different kinds of
// "defining" games so the section shows a variety, not four near-identical
// nail-biters. Each pick avoids games already chosen by an earlier category.
// `standings` is the summary table (null for a grouped one), whose places name an upset.
function pickDefiningGames(playedGames, standings = null) {
  const places = new Map((standings ?? []).map((entry) => [entry.clubCode, entry.basic?.position]));
  const withScores = playedGames
    .filter((game) => game.localScore != null && game.roadScore != null && !isForfeit(game))
    .map((game) => {
      const localWon = game.localScore > game.roadScore;
      const [winner, loser] = localWon ? [game.localTeam, game.roadTeam] : [game.roadTeam, game.localTeam];
      const [winnerLead, loserLead] = localWon
        ? [game.largestLeads?.local, game.largestLeads?.road]
        : [game.largestLeads?.road, game.largestLeads?.local];
      const scorers = [game.topScorers?.local, game.topScorers?.road];
      return {
        game,
        margin: Math.abs(game.localScore - game.roadScore),
        combined: game.localScore + game.roadScore,
        decided: game.localScore !== game.roadScore,
        // The deficit the winner overcame: the loser's largest lead, from the play-by-play.
        deficit: winnerLead != null && loserLead != null ? loserLead : null,
        winnerPlace: places.get(winner?.clubCode) ?? null,
        loserPlace: places.get(loser?.clubCode) ?? null,
        overtimes: game.overtimes ?? 0,
        duel: scorers.every((scorer) => scorer?.points >= DUEL_POINTS) ? scorers : null,
      };
    });

  // Games often tie on the value (a one-point margin especially), so the latest played game among the tied ones is
  // picked, and `shared` counts the other games with that same value.
  const chosen = new Map();
  // `keep` limits a pick to the games it can say something about; `detail` is its line on the card.
  function take(value, direction, tag, { keep = () => true, detail = null } = {}) {
    const pool = withScores.filter(keep);
    const sorted = [...pool].sort(
      (a, b) => direction * (value(a) - value(b)) || String(b.game.scheduledAt).localeCompare(String(a.game.scheduledAt)),
    );
    const entry = sorted.find((candidate) => !chosen.has(candidate.game.gameCode));
    if (!entry) return;
    const shared = pool.filter((other) => value(other) === value(entry)).length - 1;
    chosen.set(entry.game.gameCode, { ...entry, tag, shared, detail: detail ? detail(entry) : null });
  }

  take((entry) => entry.margin, 1, "Closest game");
  take((entry) => entry.combined, -1, "Highest-scoring game");
  take((entry) => entry.combined, 1, "Lowest-scoring game");
  take((entry) => entry.margin, -1, "Biggest blowout");
  // The games a score alone cannot find, each skipped when no game fits: a season without play-by-play has no comeback, a grouped
  // table no upset.
  take((entry) => entry.deficit, -1, "Biggest comeback", {
    keep: (entry) => entry.decided && entry.deficit > 0,
    detail: (entry) => `Came back from ${entry.deficit} down`,
  });
  take((entry) => entry.winnerPlace - entry.loserPlace, -1, "Biggest upset", {
    keep: (entry) => entry.decided && entry.winnerPlace != null && entry.loserPlace != null && entry.winnerPlace > entry.loserPlace,
    detail: (entry) => `${ordinal(entry.winnerPlace)} beat ${ordinal(entry.loserPlace)}`,
  });
  take((entry) => entry.overtimes, -1, "Most overtimes", {
    keep: (entry) => entry.overtimes >= 1,
    detail: (entry) => (entry.overtimes === 1 ? "Overtime" : entry.overtimes === 2 ? "Double overtime" : `${entry.overtimes} overtimes`),
  });
  take((entry) => entry.duel[0].points + entry.duel[1].points, -1, "Scorers' duel", {
    keep: (entry) => entry.duel !== null,
    detail: (entry) => entry.duel.map((scorer) => `${nameParts(scorer.personName ?? scorer.personKey).last} ${scorer.points}`).join(" · "),
  });

  return [...chosen.values()];
}

function shortName(team) {
  return team?.abbreviatedName ?? team?.name ?? "TBD";
}

// A team is its crest and a name: its TV code below lg, where the card is narrow, and its short name from lg. Both stay hidden
// from screen readers, which get the full name. Only text is dimmed for the losing side, never the crest. A club without a crest
// (or one that fails to load) is just its name.
function TeamName({ team, dimmed, nameFirst = false }) {
  const crest = <Crest url={team?.crestUrl} animate={false} className="h-6 w-6 flex-none" />;
  const name = (
    <>
      <span aria-hidden="true" className={`min-w-0 whitespace-nowrap text-sm font-semibold lg:hidden ${dimmed ? "opacity-60" : ""}`}>
        {teamCode(team)}
      </span>
      <span aria-hidden="true" className={`hidden min-w-0 break-words lg:inline ${dimmed ? "opacity-60" : ""}`}>
        {shortName(team)}
      </span>
    </>
  );
  return (
    <>
      <span className="sr-only">{teamName(team)}</span>
      {nameFirst ? name : crest}
      {nameFirst ? crest : name}
    </>
  );
}

function DefiningGames({ seasonCode, playedGames, standings }) {
  const picks = pickDefiningGames(playedGames, standings);
  const format = useSeasonFormat(seasonCode).data ?? null;
  const groupedStages = groupedStageCodes(format);

  return (
    <Panel className="p-4">
      <PanelHeader compact kicker="HIGHLIGHTS" title="Defining games" />
      {picks.length === 0 ? (
        <p className="muted text-sm">No played games yet this season.</p>
      ) : (
        <m.div
          className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4"
          variants={listContainer}
          initial="hidden"
          animate="show"
        >
          {picks.map(({ game, margin, combined, tag, shared, detail }) => {
            const localWon = game.localScore > game.roadScore;
            const roadWon = game.roadScore > game.localScore;
            const roundLabel = game.roundName ?? (game.roundNumber ? `Round ${game.roundNumber}` : "");
            const showGroupName = (game.phaseCode !== "RS" || groupedStages.has("RS")) && game.groupName;
            const stageName = eliminationStageLabel(format, game);
            const context = stageName ?? (showGroupName ? `${game.groupName} · ${roundLabel}` : roundLabel);
            const statDetail = detail ?? (
              tag === "Highest-scoring game" || tag === "Lowest-scoring game"
                ? `${combined} combined points`
                : tag === "Biggest blowout"
                  ? `Won by ${margin}`
                  : `Decided by ${margin}`);
            return (
              <MotionLink
                key={game.gameCode}
                to={gamePath(seasonCode, game)}
                className="card card-border bg-base-100 p-3 transition-colors hover:border-primary"
                variants={listItem}
                {...cardHover}
              >
                <p className="eyebrow mb-1">{tag}</p>
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-2">
                  <span className={`flex min-w-0 items-center gap-1.5 font-medium sm:gap-2 ${localWon ? "highlight-leader font-semibold" : ""}`}>
                    <TeamName team={game.localTeam} dimmed={!localWon} />
                  </span>
                  <span className="badge badge-lg px-2 tabular-nums max-sm:px-1 max-sm:text-sm">
                    <span className={localWon ? "highlight-leader font-semibold" : "opacity-60"}>{game.localScore}</span>-
                    <span className={roadWon ? "highlight-leader font-semibold" : "opacity-60"}>{game.roadScore}</span>
                  </span>
                  <span className={`flex min-w-0 items-center justify-end gap-1.5 font-medium sm:gap-2 ${roadWon ? "highlight-leader font-semibold" : ""}`}>
                    <TeamName team={game.roadTeam} dimmed={!roadWon} nameFirst />
                  </span>
                </div>
                <p className="muted mt-1 text-xs">
                  {context} · {statDetail} · {formatDate(game.scheduledAt)}
                  {shared > 0 ? ` · Shared with ${shared} other ${shared === 1 ? "game" : "games"}` : ""}
                </p>
              </MotionLink>
            );
          })}
        </m.div>
      )}
    </Panel>
  );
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
            borderWidth: (context) => (context.chart.width < SMALL_CHART_WIDTH ? 2 : 4),
            pointRadius: (context) => (context.chart.width < SMALL_CHART_WIDTH ? 2 : 5),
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
          // Only the reference line is named: the series itself is the panel's subject.
          legend: {
            display: reference != null,
            // At the start, clear of the Postseason divider's label on the right.
            align: "start",
            labels: { color: colours.text, boxWidth: 24, boxHeight: 0, filter: (item) => item.datasetIndex === 1 },
          },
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
    <Panel className="p-4">
      <PanelHeader compact kicker="TRENDS" title="Scoring through the season" />
      {points.length >= 2 ? (
        <div className="mb-3">
          <ToggleButtons label="Show" ariaLabel="Chart view" choices={TREND_VIEWS} value={viewKey} onChange={setViewKey} panelId="scoring-trend" fill />
        </div>
      ) : null}
      {points.length < 2 ? (
        <p className="muted text-sm">Not enough played games yet to chart a trend.</p>
      ) : (
        <>
          <div id="scoring-trend" className="rounded-field border border-base-300 bg-base-100/60 p-2 sm:p-3">
            <div className="relative h-64 w-full overflow-hidden lg:h-52">
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`${view.axis} per round across the season, from ${view.text(Math.min(...shown))} to ${view.text(Math.max(...shown))}${reference != null ? `; ${referenceLabel} ${view.text(reference)}` : ""}`}
              />
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {scoringSummary(points, view).map(({ label, value, name }) => (
              <div key={label} className="rounded-field border border-base-300 bg-base-100/60 p-2">
                <dt className="micro-label">{label}</dt>
                <dd className="text-lg font-bold leading-tight tabular-nums">{value}</dd>
                <dd className="muted text-xs">{name}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Panel>
  );
}

const LEADER_CATEGORIES = [
  { key: "pointsScored", label: "Points per game" },
  { key: "totalRebounds", label: "Rebounds per game" },
  { key: "assists", label: "Assists per game" },
  { key: "steals", label: "Steals per game" },
  { key: "blocks", label: "Blocks per game" },
  { key: "pir", label: "PIR per game" },
];

// One card of a phase's leaders; `query` is the phase's shared leaders request, which holds every card's stat.
function LeaderCard({ seasonCode, category, query }) {
  const leader = query.data?.leaders[category.key] ?? null;
  const status = query.isLoading ? "loading" : query.isError ? "error" : !leader ? "empty" : "ready";

  if (status === "loading") {
    return <SkeletonChip label={category.label} image="person" role="status" aria-label={`Loading ${category.label}`} aria-busy="true" />;
  }
  if (status !== "ready") {
    return (
      <div className="kpi-chip">
        <div className="kpi-chip-body">
          <span className="label">{category.label}</span>
          <AsyncState inline status={status} message={query.isError ? "Could not load." : "Not available yet."} />
        </div>
      </div>
    );
  }

  return (
    <MotionLink
      to={playerPath(seasonCode, leader.personKey, leader.playerName)}
      className="kpi-chip kpi-chip-link"
      variants={listItem}
      {...cardHover}
    >
      <div className="kpi-chip-body">
        <span className="label">{category.label}</span>
        <span className="name">{displayName(leader.playerName ?? leader.personKey)}</span>
        <ClubLabel seasonCode={seasonCode} clubCode={leader.clubCode} tvCodes={leader.clubTvCodes} fullName={leader.clubName} />
        <span className="value">{leader.traditional[category.key] ?? "-"}</span>
      </div>
      <LeaderPhoto imageUrl={leader.playerImageUrl} />
    </MotionLink>
  );
}

function PhaseLeadersGroup({ seasonCode, phaseCode, showHeading }) {
  const query = useQuery({
    queryKey: ["season-leaders", seasonCode, phaseCode, "perGame"],
    queryFn: () =>
      getSeasonLeaders(seasonCode, { phase: phaseCode, mode: "perGame", stats: LEADER_CATEGORIES.map((category) => category.key) }),
  });
  return (
    <div>
      {showHeading ? (
        <h3 className="subhead mb-2">{PHASE_NAMES[phaseCode] ?? phaseCode}</h3>
      ) : null}
      <m.div
        className="season-leaders-grid"
        role="group"
        aria-label={`${PHASE_NAMES[phaseCode] ?? phaseCode} leaders`}
        variants={listContainer}
        initial="hidden"
        animate="show"
      >
        {LEADER_CATEGORIES.map((category) => (
          <LeaderCard key={category.key} seasonCode={seasonCode} category={category} query={query} />
        ))}
      </m.div>
    </div>
  );
}

function SeasonLeaders({ seasonCode }) {
  const phaseCode = useCurrentPhaseCode(seasonCode);
  // Once postseason stats (a combined "PS" phase) are available from the
  // pipeline, this can go back to a single phase - for now, a season that
  // has moved past Regular Season shows both, since RS and postseason
  // leaders are each genuinely interesting and there's no combined view yet.
  const phasesToShow = phaseCode === "RS" ? ["RS"] : ["RS", phaseCode];

  return (
    <Panel className="p-4">
      <PanelHeader
        compact
        kicker="LEADERS"
        title={phasesToShow.length === 1 ? (PHASE_NAMES[phaseCode] ?? phaseCode) : "Statistical leaders"}
        trailing={
          <Link to={`/${seasonCode}/leaders`} className="panel-link">
            Full leaderboards →
          </Link>
        }
      />
      <div className="flex flex-col gap-6 lg:gap-4">
        {phasesToShow.map((code) => (
          <PhaseLeadersGroup
            key={code}
            seasonCode={seasonCode}
            phaseCode={code}
            showHeading={phasesToShow.length > 1}
          />
        ))}
      </div>
    </Panel>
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
    <Panel className="flex items-center gap-3 border-success bg-success/10 p-3">
      <span className="rank rank-1">{index + 1}</span>
      <Crest url={step?.opponent?.crestUrl} className="h-8 w-8 flex-none" animate={false} />
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">Defeated {teamName(step.opponent)}</p>
        <p className="muted text-xs">{detail}</p>
      </div>
    </Panel>
  );
}

function RoadToTitle({ champion, steps }) {
  if (!champion || steps.length === 0) return null;

  const totalWins = steps.reduce((sum, step) => sum + step.championWins, 0);
  const totalLosses = steps.reduce((sum, step) => sum + step.opponentWins, 0);

  return (
    <Panel className="p-4">
      <PanelHeader compact kicker="JOURNEY" title="Road to the title" />
      <div className="mb-4 flex items-center gap-4 rounded-field border border-success bg-success/10 p-4">
        <Crest url={champion?.crestUrl} className="h-16 w-16 flex-none" animate={false} />
        <div className="min-w-0 flex-1">
          <p className="text-success micro-label">Season champion</p>
          <p className="text-xl font-semibold">{teamName(champion)}</p>
          <p className="muted mt-1 text-sm">
            {totalWins}-{totalLosses} in the postseason · defeated {steps.length}{" "}
            {steps.length === 1 ? "opponent" : "opponents"}
          </p>
        </div>
      </div>
      {/* One step per line below lg; from lg side by side, as many as fit at about 15rem each. */}
      <div className="grid gap-2 lg:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
        {steps.map((step, index) => (
          <RoadStep key={`${step.phaseCode}-${step.opponent?.clubCode ?? index}`} step={step} index={index} />
        ))}
      </div>
    </Panel>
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

  const finalFourGamesQuery = useQuery({
    queryKey: ["overview-ff-games", seasonCode],
    queryFn: () => getSeasonGames(seasonCode, { phase: "FF", limit: MAX_PAGE_SIZE, order: "asc" }),
    enabled: phases.some((phase) => phase.code === "FF"),
  });

  const tablePhaseCode = useSummaryTableStage(seasonCode);
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, tablePhaseCode],
    queryFn: () => getSeasonStandings(seasonCode, tablePhaseCode),
  });
  // The season's format and status; a failed request leaves the page on its own reading of the games.
  const formatQuery = useSeasonFormat(seasonCode);
  const format = formatQuery.data ?? null;
  const tableStandings = standingsQuery.data?.standings ?? [];
  // Grouped tables repeat positions, so the hero shows the most wins in any group rather than a league leader.
  const groupedTable = isGroupedTable(tableStandings);
  const leader = (groupedTable ? mostWinsEntry(tableStandings)?.entry : tableStandings.find((entry) => entry.basic?.position === 1)) ?? null;
  // The club with the most points per game from the team totals (overtime counted), not the standings' regulation-only points;
  // a tie keeps the first club, as the home page's Best offense card does.
  const leagueTeamStatsQuery = useQuery({
    queryKey: ["league-team-stats", seasonCode, tablePhaseCode],
    queryFn: () => getLeagueTeamStats(seasonCode, tablePhaseCode),
  });
  const standingByClub = new Map(tableStandings.map((entry) => [entry.clubCode, entry]));
  let topScorer = null;
  for (const team of leagueTeamStatsQuery.data?.teams ?? []) {
    const entry = standingByClub.get(team.clubCode);
    const gamesPlayed = Number(team.gamesPlayed);
    const pointsPerGame = Number(team.own?.points) / gamesPlayed;
    if (!entry || !gamesPlayed || !Number.isFinite(pointsPerGame)) continue;
    if (topScorer === null || pointsPerGame > topScorer.pointsPerGame) topScorer = { entry, pointsPerGame };
  }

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
  const champion = format?.status === "completed" ? (elimination ? eliminationChampion : findChampion(finalFourGamesQuery.data?.games ?? [])) : null;
  const roadSteps = championRoadSteps(champion, knockoutPhases, knockoutPhaseGamesQueries, format);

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
  const summaryLoading =
    checkingResults ||
    eliminationSeriesQuery.isLoading ||
    finalFourGamesQuery.isLoading ||
    standingsQuery.isLoading ||
    tableStandingsQueries.some((query) => query.isLoading) ||
    formatQuery.isLoading;
  const summaryError =
    knockoutPhaseGamesQueries.some((query) => query.isError) ||
    playedGamesQuery.isError ||
    finalFourGamesQuery.isError ||
    standingsQuery.isError;

  function retrySummary() {
    knockoutPhaseGamesQueries.forEach((query) => query.refetch());
    playedGamesQuery.refetch();
    finalFourGamesQuery.refetch();
    standingsQuery.refetch();
  }

  return (
    <m.div className="flex flex-col gap-6 lg:gap-4" variants={sectionContainer} initial={reducedMotion ? false : "hidden"} animate="show">
      <m.div variants={sectionItem}>
        <PageHeader stacked compact kicker="RECAP" title={`EuroLeague ${formatSeasonLabel(seasonCode)}`} />
      </m.div>

      {["notStarted", "inProgress"].includes(format?.status) && (
        <SeasonFixtures season={seasonCode} played={playedGames} phases={knockoutPhaseGamesQueries} checkingResults={checkingResults} />
      )}

      {summaryLoading ? (
        <AsyncState status="loading" label="Loading season summary" skeleton={<SummarySkeleton />} />
      ) : summaryError ? (
        <AsyncState status="error" message="Could not load this season's summary." onRetry={retrySummary} />
      ) : (
        <>
          {/* A finished season opens with how it ended: the champion and its road, then the regular season's best. */}
          {champion && roadSteps.length > 0 ? (
            <m.div variants={sectionItem}>
              <RoadToTitle champion={champion} steps={roadSteps} />
            </m.div>
          ) : null}
          <m.div variants={sectionItem}>
            <SeasonHero seasonCode={seasonCode} leader={leader} topScorer={topScorer} format={format} grouped={groupedTable} />
            {hasLoadingIssues(format) ? <p className="muted mt-2 text-sm">{LOADING_ISSUES_NOTE}</p> : null}
          </m.div>
          <m.div variants={sectionItem}>
            <PhaseStory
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

      {/* The league's numbers against last season, loading on their own. */}
      <m.div variants={sectionItem}>
        <SeasonNumbers seasonCode={seasonCode} />
      </m.div>

      {/* Leaders has its own independent per-category loading/error state
          (see LeaderCard), so it isn't gated behind the summary queries
          above - it can render before or after them finish. */}
      <m.div variants={sectionItem}>
        <SeasonLeaders seasonCode={seasonCode} />
      </m.div>

      {/* The season highs load on their own, like the leaders, in the same six categories and grid. */}
      <m.div variants={sectionItem}>
        <SeasonHighs seasonCode={seasonCode} />
      </m.div>

      {/* Two short panels side by side from lg, at the same height: Most valuable loads on its own, Home and away waits for the
          played games. */}
      <m.div variants={sectionItem} className="grid gap-6 lg:grid-cols-2 lg:gap-4">
        <MostValuable seasonCode={seasonCode} />
        {summaryLoading || summaryError ? null : <HomeVsRoad seasonCode={seasonCode} playedGames={playedGames} />}
      </m.div>

      {/* The clubs by rating, beside the ones whose wins beat or trail their points and the biggest movers since last season. */}
      <m.div variants={sectionItem}>
        <SeasonLandscape seasonCode={seasonCode} />
      </m.div>

      {summaryLoading || summaryError ? null : (
        <>
          <m.div variants={sectionItem}>
            <DefiningGames seasonCode={seasonCode} playedGames={playedGames} standings={groupedTable ? null : tableStandings} />
          </m.div>
          <m.div variants={sectionItem}>
            <SeasonStreaks seasonCode={seasonCode} playedGames={playedGames} inProgress={format?.status === "inProgress"} />
          </m.div>
          <m.div variants={sectionItem}>
            <ScoringTrendChart seasonCode={seasonCode} playedGames={playedGames} />
          </m.div>
        </>
      )}

    </m.div>
  );
}
