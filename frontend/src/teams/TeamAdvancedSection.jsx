import { useProfileScope } from "../lib/useProfileTabs";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { Link } from "react-router";
import { getAdvancedStandings, getGameFlow, getTeamAdvanced, getTeamLineups, getTeamPlayersAdvanced } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import Switch from "./Switch";
import { LeagueProfileSkeleton, LineupRowsSkeleton, TeamAdvancedSkeleton } from "./TeamPageSkeleton";
import EmptyText from "../lib/EmptyText";
import { formatDecimal, formatFractionPercent, formatSignedDecimal } from "../lib/format";
import { barFill, sectionContainer, sectionItem } from "../lib/motion";
import Panel from "../lib/Panel";
import { displayName, nameParts } from "../lib/playerName";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import RatingsChart from "./RatingsChart";
import {
  FLOW_RANKS,
  FOUR_FACTOR_GROUPS,
  leagueAverage,
  leagueBest,
  SHOOTING_PASSING_ROWS,
  STRENGTH_GROUPS,
  withDerivedFlow,
  withDerivedStrength,
} from "./teamAdvancedDefs";
import { ordinal, rankOf, rankTier } from "./teamLeague";
import { fetchTeamRosterStats } from "./teamRosterStats";
import { PORTRAIT_WIDTH, sizedImageUrl } from "../lib/imageSize";
import { playerPath } from "../lib/pagePaths";

const SCOPE_LABELS = { RS: "Regular season", TS: "Top 16", all: "All games", PS: "Postseason" };
const EM_DASH = "—";

// ---- Shared pieces ----

const isMissing = (value) => value === null || value === undefined;
const countOf = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// Green above zero and red below, by the figure as it is shown: a value that rounds to 0.0 has no colour.
function signTone(value) {
  const shown = Number(formatDecimal(value));
  return shown > 0 ? "text-success" : shown < 0 ? "text-error" : "";
}

// Subtract the displayed tenths, so a difference always agrees with the two figures beside it.
function shownDifference(value, against) {
  if (isMissing(value) || isMissing(against)) return null;
  return Number(value.toFixed(1)) - Number(against.toFixed(1));
}

const rankFor = (rows, clubCode, metric) => rankOf(rows, clubCode, metric.field, metric.direction !== "lower");
const standingTone = (standing, direction) => (direction === "neutral" ? "muted" : rankTier(standing).text);

// The section headings take the focus when a jump lands on them.
function SectionHeading({ id, title, note, children }) {
  return (
    <div className="advanced-heading">
      <div className="min-w-0">
        <h2 id={id} tabIndex={-1} className="panel-title">{title}</h2>
        {note ? <p className="muted text-sm">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}

// A club's league rank ("4th"), tinted by third unless the stat has no better direction; "of N" for screen readers.
function RankText({ standing, direction, className = "" }) {
  if (!standing) return <span className={`muted ${className}`}>{EM_DASH}</span>;
  return (
    <span className={`font-bold ${standingTone(standing, direction)} ${className}`}>
      {ordinal(standing.rank)}
      <span className="sr-only"> of {standing.of}</span>
    </span>
  );
}

// One cell per rank, first on the left, with the club's own marked.
function RankRail({ standing, direction }) {
  if (!standing) return <span aria-hidden="true" />;
  return (
    <span
      aria-hidden="true"
      className={`rank-rail ${standingTone(standing, direction)}`}
      style={{ "--of": standing.of, "--at": standing.rank - 1 }}
    />
  );
}

// A bar from the middle: green to the right for a positive value, red to the left for a negative one. `maxAbs` is the
// value that fills a half, so bars in one group share a scale.
function DivergingBar({ value, maxAbs }) {
  const half = isMissing(value) ? 0 : Math.min(50, (Math.abs(value) / maxAbs) * 50);
  const positive = (value ?? 0) >= 0;
  return (
    <div aria-hidden="true" className="relative h-2 w-full overflow-hidden rounded-full bg-base-300">
      <m.div
        className={`absolute inset-y-0 rounded-full ${positive ? "left-1/2 origin-left bg-success" : "right-1/2 origin-right bg-error"}`}
        style={{ width: `${half}%` }}
        {...barFill}
      />
      <span className="absolute inset-y-0 left-1/2 w-px bg-base-content/40" />
    </div>
  );
}

// ---- The league around the club ----

const STRENGTH_METRICS = STRENGTH_GROUPS.flatMap((group) => group.rows);
const CONNECTED_FIELDS = STRENGTH_METRICS.filter((metric) => metric.connected).map((metric) => metric.field);
const blankConnected = Object.fromEntries(CONNECTED_FIELDS.map((field) => [field, null]));

// The league's advanced standings for the stage, the club's row in them and whether its schedule-based figures mean
// anything yet. Rows carry the derived fields the tables rank.
function useLeagueRows(standingsQuery, clubCode) {
  return useMemo(() => {
    // Before every club is linked by the games, the schedule-based figures are blanked for every club, so no rank is
    // drawn from them either.
    const rows = (standingsQuery.data?.standings ?? []).map(withDerivedStrength).map((row) => (row.connected ? row : { ...row, ...blankConnected }));
    const own = rows.find((row) => row.clubCode === clubCode) ?? null;
    return { rows, own, clubCode, connected: Boolean(own?.connected) };
  }, [standingsQuery.data, clubCode]);
}

function LeagueState({ standingsQuery, own, skeleton = <LeagueProfileSkeleton />, children }) {
  if (standingsQuery.isPending) return <AsyncState status="loading" label="Loading the league comparison" skeleton={skeleton} />;
  if (!standingsQuery.data) {
    return <AsyncState status="error" message="Could not load the league comparison." onRetry={() => standingsQuery.refetch()} />;
  }
  if (!own) return <EmptyText>No league comparison for this club in this stage yet.</EmptyText>;
  return children;
}

// ---- The opening ----

const PROFILE_METRICS = ["offensiveRating", "defensiveRating", "netRating", "pace"].map((field) => STRENGTH_METRICS.find((metric) => metric.field === field));

// `stage` is the club's own ratings, which don't need the league: without it only the ranks are missing.
function SeasonProfile({ stage, league, standingsQuery }) {
  return (
    <Panel as="dl" className="advanced-profile">
      {PROFILE_METRICS.map((metric) => {
        const standing = rankFor(league.rows, league.clubCode, metric);
        return (
          <div key={metric.field}>
            <dt className="muted text-sm font-semibold">{metric.label}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-3">
              <span className="stat-value text-3xl sm:text-4xl">{metric.format(stage?.[metric.field])}</span>
              {standing ? (
                <span className={`text-sm font-bold whitespace-nowrap ${standingTone(standing, metric.direction)}`}>
                  {ordinal(standing.rank)} of {standing.of}
                </span>
              ) : (
                <span className="muted text-sm">{standingsQuery.isPending ? "Ranking…" : "No rank"}</span>
              )}
            </dd>
          </div>
        );
      })}
    </Panel>
  );
}

// Each round's own offensive and defensive rating, with one round's figures over the chart and the stage averages (the
// cumulative values after the last round) under it.
function RatingsByRound({ trend, stage, stageLabel }) {
  const [picked, setPicked] = useState(null);
  const played = trend.filter((point) => point.roundGames > 0);
  const rated = played.filter((point) => !isMissing(point.roundOffensiveRating) && !isMissing(point.roundDefensiveRating));
  const active = played.find((point) => point.round === picked) ?? played.at(-1);
  const chart = useMemo(() => {
    const tenths = (value) => (isMissing(value) ? null : Number(value.toFixed(1)));
    return {
      rounds: trend.map((point) => `R${point.round}`),
      offense: trend.map((point) => tenths(point.roundOffensiveRating)),
      defense: trend.map((point) => tenths(point.roundDefensiveRating)),
      net: trend.map((point) => point.roundNetRating ?? null),
      games: trend.map((point) => point.roundGames),
      averages: stage ? { offense: tenths(stage.offensiveRating), defense: tenths(stage.defensiveRating) } : null,
    };
  }, [trend, stage]);

  return (
    <Panel as="section" aria-labelledby="advanced-rounds" className="min-w-0 p-3 sm:p-4">
      <SectionHeading id="advanced-rounds" title="Ratings by round" note="Points per 100 possessions">
        {active ? (
          <label className="flex items-center gap-2 text-sm font-medium">
            Round
            <select className="select select-bordered select-sm touch-target w-auto" value={active.round} onChange={(event) => setPicked(Number(event.target.value))}>
              {played.map((point) => (
                <option key={point.round} value={point.round}>{point.round}</option>
              ))}
            </select>
          </label>
        ) : null}
      </SectionHeading>
      {active ? (
        <div role="group" aria-label="Selected round" aria-live="polite" aria-atomic="true" className="round-figures">
          <span className="sr-only">Round {active.round}</span>
          <span>Offense <b className="stat-value text-2xl">{formatDecimal(active.roundOffensiveRating)}</b></span>
          <span>Defense <b className="stat-value text-2xl">{formatDecimal(active.roundDefensiveRating)}</b></span>
          <span>Net <b className={`stat-value text-2xl ${signTone(active.roundNetRating)}`}>{formatSignedDecimal(active.roundNetRating)}</b></span>
          {active.roundGames > 1 ? <span className="muted">over {active.roundGames} games</span> : null}
        </div>
      ) : null}
      {rated.length < 2 || !chart.averages ? (
        <EmptyText>Not enough rounds played yet to chart the ratings.</EmptyText>
      ) : (
        <>
          <RatingsChart {...chart} />
          <p className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm" data-testid="ratings-averages">
            <span className="muted font-semibold">{stageLabel} average</span>
            <span>Offense <b>{formatDecimal(stage.offensiveRating)}</b></span>
            <span>Defense <b>{formatDecimal(stage.defensiveRating)}</b></span>
            <span>Net <b className={signTone(stage.netRating)}>{formatSignedDecimal(stage.netRating)}</b></span>
            <span className="muted">over {countOf(stage.gamesPlayed, "game")}</span>
          </p>
        </>
      )}
    </Panel>
  );
}

// The measures the opening picks from. The specific ones come first, so a tie with an overall rating names what is behind it.
// Offense and Defense vs league always rank like the ratings they are taken from, so here they would say the same thing twice.
const RANKED_METRICS = [...FOUR_FACTOR_GROUPS.flatMap((group) => group.rows), ...SHOOTING_PASSING_ROWS, ...STRENGTH_METRICS].filter(
  (metric) => metric.direction !== "neutral" && !metric.field.startsWith("relative"),
);
const RANK_ORDERS = [
  { key: "both", label: "Both" },
  { key: "highest", label: "Highest" },
  { key: "lowest", label: "Lowest" },
];

function pickRanks(league, order) {
  const ranked = RANKED_METRICS.map((metric) => ({ metric, standing: rankFor(league.rows, league.clubCode, metric) })).filter(({ standing }) => standing?.of > 1);
  // The sorts are stable, so tied measures keep the order of the list above.
  const highest = [...ranked].sort((a, b) => a.standing.rank - b.standing.rank);
  const lowest = [...ranked].sort((a, b) => b.standing.rank - a.standing.rank);
  if (order === "highest") return highest.slice(0, 3);
  if (order === "lowest") return lowest.slice(0, 3);
  const top = highest.slice(0, 2);
  return [...top, ...lowest.filter((entry) => !top.includes(entry)).slice(0, 2)];
}

const averageOf = (metric, rows) => (metric.zeroSum ? 0 : leagueAverage(rows, metric.field));

function LeagueRanks({ league, standingsQuery }) {
  const [order, setOrder] = useState("both");
  const picks = pickRanks(league, order);
  return (
    <Panel as="section" aria-labelledby="advanced-ranks" className="flex min-w-0 flex-col p-3 sm:p-4">
      <SectionHeading id="advanced-ranks" title="League ranks">
        <Switch label="League ranks shown" choices={RANK_ORDERS} value={order} onChange={setOrder} />
      </SectionHeading>
      <LeagueState standingsQuery={standingsQuery} own={league.own} skeleton={<div aria-hidden="true" className="skeleton h-72" />}>
        {picks.length === 0 ? (
          <EmptyText>No ranked measures in this stage yet.</EmptyText>
        ) : (
          <>
            <ul className="advanced-ranks" aria-label="League ranks">
              {picks.map(({ metric, standing }) => (
                <li key={metric.field}>
                  <RankText standing={standing} direction={metric.direction} className="stat-value text-3xl" />
                  <div className="min-w-0 flex-1">
                    <span className="mb-1.5 block font-semibold">{metric.label}</span>
                    <RankRail standing={standing} direction={metric.direction} />
                  </div>
                  <div className="flex-none text-right text-sm">
                    <b className="block">{metric.format(league.own[metric.field])}</b>
                    <span className="muted block">Avg {metric.format(averageOf(metric, league.rows))}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="muted mt-2 text-xs">
              Among {league.rows.length} clubs, 1st on the left. Where less is better, such as turnovers, the lowest value ranks 1st.
            </p>
          </>
        )}
      </LeagueState>
    </Panel>
  );
}

// ---- Jumps ----

const JUMPS = [
  { id: "advanced-form", label: "Form" },
  { id: "advanced-ratings", label: "Ratings" },
  { id: "advanced-factors", label: "Factors" },
  { id: "advanced-flow", label: "Flow" },
  { id: "advanced-players", label: "Players" },
  { id: "advanced-lineups", label: "Lineups" },
];

// Buttons rather than hash links, so the address keeps only the tab and the stage and Back leaves the tab at once.
function jumpTo(id) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function JumpBar() {
  return (
    <nav id="advanced-jumps" tabIndex={-1} aria-label="Jump to a section" className="advanced-jumps">
      {JUMPS.map((jump) => (
        <button key={jump.id} type="button" className="panel-link touch-target" onClick={() => jumpTo(jump.id)}>
          {jump.label}
        </button>
      ))}
    </nav>
  );
}

// ---- Form ----

const SPLITS = [
  { key: "home", label: "Home" },
  { key: "away", label: "Away" },
  { key: "last5", label: "Last 5" },
  { key: "last10", label: "Last 10" },
];

function splitOf(splits, key) {
  return {
    games: splits[`${key}Games`],
    wins: splits[`${key}Wins`],
    mov: splits[`${key}Mov`],
    ortg: splits[`${key}OffensiveRating`],
    drtg: splits[`${key}DefensiveRating`],
    net: splits[`${key}NetRating`],
    pace: splits[`${key}Pace`],
  };
}

// The four figures between the record and the net rating. On a narrow screen they sit in a line under the row.
const SPLIT_FIGURES = [
  { key: "mov", label: "Margin", format: formatSignedDecimal },
  { key: "ortg", label: "Offense", format: formatDecimal },
  { key: "drtg", label: "Defense", format: formatDecimal },
  { key: "pace", label: "Pace", format: formatDecimal },
];

function SplitRows({ label, split, maxAbs, stage }) {
  const { games, wins, net } = split;
  const played = games > 0;
  const figure = ({ key, format }) => (played ? format(split[key]) : EM_DASH);
  const change = played && stage ? shownDifference(net, stage.net) : null;
  return (
    <tbody>
      <tr>
        <th scope="row">{label}</th>
        <td className="wide-only">{games ?? EM_DASH}</td>
        <td className="whitespace-nowrap">{played && !isMissing(wins) ? `${wins}-${games - wins}` : EM_DASH}</td>
        {SPLIT_FIGURES.map((entry) => (
          <td key={entry.key} className="wide-only">{figure(entry)}</td>
        ))}
        <td>
          <div className="flex items-center justify-end gap-3">
            <span className="wide-only w-full"><DivergingBar value={played ? net : null} maxAbs={maxAbs} /></span>
            <b className={`min-w-12 flex-none ${played ? signTone(net) : ""}`}>{played ? formatSignedDecimal(net) : EM_DASH}</b>
          </div>
        </td>
        <td>{stage ? formatSignedDecimal(change) : <span className="muted">Stage</span>}</td>
      </tr>
      <tr className="narrow-only">
        <td colSpan={4}>
          <DivergingBar value={played ? net : null} maxAbs={maxAbs} />
          <dl className="split-figures">
            <div><dt>Games</dt> <dd>{games ?? EM_DASH}</dd></div>
            {SPLIT_FIGURES.map((entry) => (
              <div key={entry.key}><dt>{entry.label}</dt> <dd>{figure(entry)}</dd></div>
            ))}
          </dl>
        </td>
      </tr>
    </tbody>
  );
}

// The stage and its four splits in one table, so each split reads against the stage's row.
function FormSection({ splits, stage, stageLabel }) {
  const reference = stage
    ? { games: stage.gamesPlayed, wins: stage.wins, mov: stage.mov, ortg: stage.offensiveRating, drtg: stage.defensiveRating, net: stage.netRating, pace: stage.pace }
    : null;
  const items = splits ? SPLITS.map(({ key, label }) => ({ label, split: splitOf(splits, key) })) : [];
  const maxAbs = Math.max(5, ...[reference, ...items.map((item) => item.split)].map((split) => Math.abs(split?.net ?? 0)));

  return (
    <section aria-labelledby="advanced-form">
      <SectionHeading
        id="advanced-form"
        title="Home, away and recent form"
        note="Offense, defense and net are points per 100 possessions, margin is points per game and pace is possessions per 40 minutes. Change is the net rating against the whole stage."
      />
      {!splits ? (
        <EmptyText>No splits for this stage yet.</EmptyText>
      ) : (
        <Panel className="px-3 py-1 sm:px-4">
          <table className="advanced-form">
            <thead>
              <tr>
                <th scope="col">Split</th>
                <th scope="col" className="wide-only">Games</th>
                <th scope="col">Record</th>
                {SPLIT_FIGURES.map((entry) => (
                  <th key={entry.key} scope="col" className="wide-only">{entry.label}</th>
                ))}
                <th scope="col" className="form-net">Net</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            {reference ? <SplitRows label={stageLabel} split={reference} maxAbs={maxAbs} /> : null}
            {items.map((item) => (
              <SplitRows key={item.label} label={item.label} split={item.split} maxAbs={maxAbs} stage={reference} />
            ))}
          </table>
        </Panel>
      )}
    </section>
  );
}

// ---- League benchmarks and Four Factors ----

function benchmarkNote(metric, best) {
  if (metric.direction === "neutral") return `Neither end is better. League high ${best}.`;
  return `${metric.direction === "lower" ? "Lower" : "Higher"} is better. League best ${best}.`;
}

// The club's value, its league rank, the league average and where the rank sits; the definition and the league's best open under it.
function BenchmarkRow({ metric, league }) {
  const { rows, own, clubCode } = league;
  const standing = rankFor(rows, clubCode, metric);
  const valued = !isMissing(own[metric.field]);
  return (
    <details className="advanced-details">
      <summary className="benchmark-row">
        <span className="advanced-label">{metric.label}</span>
        <b>{metric.format(own[metric.field])}</b>
        <RankText standing={standing} direction={metric.direction} />
        <span className="muted">
          <span className="sr-only">League average </span>
          {valued ? metric.format(averageOf(metric, rows)) : EM_DASH}
        </span>
        <RankRail standing={standing} direction={metric.direction} />
      </summary>
      <p>
        {metric.tip}. {valued ? benchmarkNote(metric, metric.format(leagueBest(rows, metric.field, metric.direction))) : "Not available in this stage yet."}
      </p>
    </details>
  );
}

function BenchmarkLabels({ league }) {
  return (
    <div aria-hidden="true" className="benchmark-row benchmark-labels">
      <span>Measure</span>
      <span>{league.own.clubTvCode ?? league.clubCode}</span>
      <span>Rank</span>
      <span>League</span>
      <span>1st to last</span>
    </div>
  );
}

// `paired` lays the rows out two across where there is room, for a group that has the whole width.
function BenchmarkGroup({ group, league, paired = false }) {
  return (
    <div className={`benchmark-group${paired ? " is-paired" : ""}`}>
      <h3 className="subhead">{group.title}</h3>
      <div className="benchmark-rows">
        <BenchmarkLabels league={league} />
        {paired ? <BenchmarkLabels league={league} /> : null}
        {group.rows.map((metric) => (
          <BenchmarkRow key={metric.field} metric={metric} league={league} />
        ))}
      </div>
    </div>
  );
}

function BenchmarksSection({ standingsQuery, league }) {
  const [ratings, ...others] = STRENGTH_GROUPS;
  return (
    <section aria-labelledby="advanced-ratings">
      <SectionHeading id="advanced-ratings" title="League benchmarks" note="Open a measure for its definition and the league's best." />
      <LeagueState standingsQuery={standingsQuery} own={league.own}>
        <Panel className="benchmarks">
          <BenchmarkGroup group={ratings} league={league} />
          <div className="grid content-start gap-5">
            {others.map((group) => (
              <BenchmarkGroup key={group.title} group={group} league={league} />
            ))}
          </div>
        </Panel>
        <p className="muted mt-2 text-xs">
          After round {standingsQuery.data?.round}, against the {league.rows.length} clubs of the stage. League is the clubs&apos; average. It is
          zero for net ratings, margin and the figures measured against the league, as one club&apos;s plus is another&apos;s minus.
          {league.connected ? "" : " SRS, the schedule figures and the adjusted ratings appear once the games played link every club to every other."}
        </p>
      </LeagueState>
    </section>
  );
}

function FactorsSection({ standingsQuery, league }) {
  return (
    <section aria-labelledby="advanced-factors">
      <SectionHeading id="advanced-factors" title="Four factors" note="Shooting, turnovers, rebounding and free throws, at both ends." />
      <LeagueState standingsQuery={standingsQuery} own={league.own}>
        <Panel className="benchmarks">
          {FOUR_FACTOR_GROUPS.map((group) => (
            <BenchmarkGroup key={group.title} group={group} league={league} />
          ))}
          <BenchmarkGroup paired group={{ title: "Shooting and passing", rows: SHOOTING_PASSING_ROWS }} league={league} />
        </Panel>
      </LeagueState>
    </section>
  );
}

// ---- Game flow ----

const CLUTCH_RULE = "the last five minutes with a margin of 5 or less";

// The nine facts. `rank` names the FLOW_RANKS entry; possessions per game has none.
function flowFacts(pbp) {
  const { clutchMargin } = withDerivedFlow(pbp);
  const withUnit = (value, digits, unit) => (isMissing(value) ? EM_DASH : `${formatDecimal(value, digits)} ${unit}`);
  return [
    { rank: "clutchMargin", label: "Clutch margin", value: isMissing(clutchMargin) ? EM_DASH : `${formatSignedDecimal(clutchMargin, 0)} pts`, tip: `Points scored minus allowed in clutch time: ${CLUTCH_RULE}` },
    { rank: "leadChangesPerGame", label: "Lead changes / game", value: formatDecimal(pbp.leadChangesPerGame), tip: "How often the lead passed from one team to the other. Ranked from the most" },
    { rank: "tiesPerGame", label: "Ties / game", value: formatDecimal(pbp.tiesPerGame), tip: "How often the score was tied after the start. Ranked from the most" },
    { rank: "largestLead", label: "Largest lead", value: withUnit(pbp.largestLead, 0, "pts"), tip: "The club's biggest lead in any game" },
    { rank: "longestRun", label: "Longest run", value: withUnit(pbp.longestRun, 0, "pts"), tip: "The most points scored in a row without the opponent scoring" },
    { rank: "runs6Plus", label: "Runs of 6+", value: pbp.runs6Plus ?? EM_DASH, tip: "Runs of 6 or more unanswered points in the whole stage. Ranked per game played" },
    { rank: "assistedFgPct", label: "Assisted FG", value: formatFractionPercent(pbp.assistedFgPct, 0), tip: "The share of made field goals that came from an assist. Ranked from the highest" },
    { label: "Possessions / game", value: isMissing(pbp.countedPossessions) || !pbp.games ? EM_DASH : formatDecimal(pbp.countedPossessions / pbp.games), tip: "Counted from the play-by-play. League benchmarks estimates possessions from the box score, so the two differ a little" },
    { rank: "avgPossessionSeconds", label: "Possession length", value: withUnit(pbp.avgPossessionSeconds, 1, "s"), tip: "The average time of the club's possessions, in seconds. Ranked from the longest" },
  ];
}

function TimeInGame({ pbp, leadingRank }) {
  const parts = [
    { label: "Leading", seconds: pbp.timeLeadingSeconds, fill: "bg-success" },
    { label: "Tied", seconds: pbp.timeTiedSeconds, fill: "bg-base-content/35" },
    { label: "Trailing", seconds: pbp.timeTrailingSeconds, fill: "bg-error" },
  ];
  const total = parts.some((part) => isMissing(part.seconds)) ? 0 : parts.reduce((sum, part) => sum + part.seconds, 0);
  return (
    <div className="min-w-0">
      <h3 className="subhead">Time in the game</h3>
      {total > 0 ? (
        <>
          <dl className="flow-split">
            {parts.map((part) => (
              <div key={part.label}>
                <dt className="muted text-sm">{part.label}</dt>
                <dd className="stat-value text-2xl">{formatFractionPercent(part.seconds / total, 0)}</dd>
              </div>
            ))}
          </dl>
          <div aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-base-300">
            {parts.map((part) => (
              <div key={part.label} className={part.fill} style={{ width: `${(part.seconds / total) * 100}%` }} />
            ))}
          </div>
          <p className="muted mt-2 text-sm">
            Over {countOf(pbp.timedGames, "timed game")}
            {leadingRank ? (
              <>
                , <RankText standing={leadingRank} direction="higher" /> in time leading
              </>
            ) : null}
            .
          </p>
        </>
      ) : (
        <p className="muted text-sm">The time leading and trailing isn&apos;t recorded for these games.</p>
      )}
    </div>
  );
}

function ClutchScoring({ pbp }) {
  const { clutchPointsFor: scored, clutchPointsAgainst: allowed, clutchSeconds: seconds } = pbp;
  const total = scored + allowed;
  return (
    <div className="min-w-0">
      <h3 className="subhead">Clutch scoring</h3>
      {seconds > 0 && !isMissing(scored) && !isMissing(allowed) ? (
        <>
          <dl className="flow-split">
            <div>
              <dt className="muted text-sm">Points for</dt>
              <dd className="stat-value text-2xl">{scored}</dd>
            </div>
            <div>
              <dt className="muted text-sm">Points against</dt>
              <dd className="stat-value text-2xl">{allowed}</dd>
            </div>
          </dl>
          <div aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-error">
            <div className="bg-success" style={{ width: `${total === 0 ? 50 : (scored / total) * 100}%` }} />
          </div>
          <p className="muted mt-2 text-sm">
            {countOf(Number(formatDecimal(seconds / 60, 0)), "clutch minute")} over {countOf(pbp.clutchGames, "game")}: {CLUTCH_RULE}.
          </p>
        </>
      ) : (
        <p className="muted text-sm">{seconds === 0 ? `No clutch minutes yet: ${CLUTCH_RULE}.` : "Clutch scoring isn't recorded for these games."}</p>
      )}
    </div>
  );
}

// `flowQuery` holds every club's game flow, for the ranks alone: the club's own figures come with the page.
function FlowSection({ pbp, flowQuery, clubCode }) {
  const flowRows = useMemo(() => (flowQuery.data?.clubs ?? []).map(withDerivedFlow), [flowQuery.data]);
  const rankOfFact = (key) => rankFor(flowRows, clubCode, FLOW_RANKS[key]);
  return (
    <section aria-labelledby="advanced-flow">
      <SectionHeading
        id="advanced-flow"
        title="Game flow"
        note={pbp ? `From the play-by-play of ${countOf(pbp.games, "game")}. Open a figure for its definition.` : null}
      />
      {!pbp ? (
        <EmptyText>No play-by-play for this stage.</EmptyText>
      ) : (
        <Panel className="p-3 sm:p-4">
          {flowQuery.isError && !flowQuery.data ? (
            <AsyncState status="error" compact errorClassName="mb-4" message="Could not load the league ranks for these figures." onRetry={() => flowQuery.refetch()} />
          ) : null}
          <div className="flow-top">
            <TimeInGame pbp={pbp} leadingRank={rankOfFact("timeLeading")} />
            <ClutchScoring pbp={pbp} />
          </div>
          <div className="flow-facts">
            {flowFacts(pbp).map((fact) => (
              <details key={fact.label} className="advanced-details">
                <summary className="flow-fact">
                  <span className="advanced-label">{fact.label}</span>
                  <b className="whitespace-nowrap">{fact.value}</b>
                  {fact.rank ? <RankText standing={rankOfFact(fact.rank)} direction={FLOW_RANKS[fact.rank].direction} /> : <span />}
                </summary>
                <p>{fact.tip}.</p>
              </details>
            ))}
          </div>
        </Panel>
      )}
    </section>
  );
}

// ---- Players ----

// The roster's photos, by person key. Regular-season stats cover every player who has played for the club.
function usePlayerPhotos(seasonCode, clubCode) {
  return useQuery({
    queryKey: ["team-roster-stats", seasonCode, "RS", clubCode],
    queryFn: () => fetchTeamRosterStats(seasonCode, "RS", clubCode),
  }).data;
}

function initials(fullName) {
  const { last, first } = nameParts(fullName);
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

// Decorative: the player's name is always written beside it.
function PlayerFace({ name, imageUrl }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex size-10 flex-none items-center justify-center overflow-hidden rounded-full bg-base-300 text-xs font-bold ring-2 ring-base-100"
    >
      {initials(name)}
      {imageUrl ? (
        <img
          src={sizedImageUrl(imageUrl, PORTRAIT_WIDTH)}
          loading="lazy"
          decoding="async"
          alt=""
          className="absolute inset-0 h-full w-full origin-top scale-160 bg-base-300 object-cover object-top"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : null}
    </span>
  );
}

// 100 minutes is the sample the impact list shows; fewer swing too much. On/off counts the minutes on court, win shares the
// minutes played, so a player can qualify for one and not the other.
const IMPACT_MIN_SECONDS = 100 * 60;
const qualified = (seconds, value) => ((seconds ?? 0) >= IMPACT_MIN_SECONDS ? (value ?? null) : null);

const IMPACT_MEASURES = [
  { key: "onOff", label: "On/off", smallestScale: 5, format: formatSignedDecimal },
  // Signed only when it is negative: win shares are a count.
  { key: "winShares", label: "Win shares", smallestScale: 0.5, format: (value) => formatSignedDecimal(value).replace("+", "") },
];

function impactRows(players, key) {
  return players
    .map((player) => ({
      player,
      onOff: qualified(player.onSeconds, player.netRatingDiff),
      winShares: qualified(player.secondsPlayed, player.winShares),
      seconds: player.secondsPlayed ?? player.onSeconds,
    }))
    .filter((row) => row.onOff !== null || row.winShares !== null)
    .sort((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity) || b.seconds - a.seconds);
}

function ImpactRow({ row, measure, maxAbs, seasonCode, photos }) {
  const { player } = row;
  const signed = (value, shown) => (shown ? formatSignedDecimal(value) : EM_DASH);
  return (
    <li>
      <details className="advanced-details">
        <summary className="impact-row">
          <span className="impact-name">
            <PlayerFace name={player.playerName} imageUrl={photos?.get(player.personKey)?.playerImageUrl} />
            <span className="advanced-label">{displayName(player.playerName)}</span>
          </span>
          <span>
            {formatDecimal(row.seconds / 60, 0)}
            <span className="sr-only"> minutes</span>
          </span>
          <span className="impact-bar"><DivergingBar value={row[measure.key]} maxAbs={maxAbs} /></span>
          {IMPACT_MEASURES.map(({ key, label, format }) => (
            <span key={key} data-measure={key} className={key === measure.key ? `font-bold ${signTone(row[key])}` : "muted"}>
              <span className="sr-only">{label} </span>
              {format(row[key])}
            </span>
          ))}
        </summary>
        <div className="impact-more">
          <dl>
            <div>
              <dt>Team net rating</dt>
              <dd>{signed(player.onNetRating, row.onOff !== null)} on court · {signed(player.offNetRating, row.onOff !== null)} off</dd>
            </div>
            <div>
              <dt>Win shares</dt>
              <dd>{signed(player.offWinShares, row.winShares !== null)} offense · {signed(player.defWinShares, row.winShares !== null)} defense</dd>
            </div>
            <div>
              <dt>RAPM, whole season</dt>
              <dd>{formatSignedDecimal(player.rapm)} overall · {formatSignedDecimal(player.rapmOffense)} offense · {formatSignedDecimal(player.rapmDefense)} defense</dd>
            </div>
          </dl>
          <Link to={playerPath(seasonCode, player.personKey, player.playerName)} className="link link-hover touch-target inline-flex items-center font-semibold">
            {displayName(player.playerName)}&apos;s profile&nbsp;<span aria-hidden="true">→</span>
          </Link>
        </div>
      </details>
    </li>
  );
}

function PlayerImpact({ seasonCode, clubCode, scope, hasPlayByPlay }) {
  const [sort, setSort] = useState("onOff");
  const query = useQuery({
    queryKey: ["team-players-advanced", seasonCode, clubCode, scope],
    queryFn: () => getTeamPlayersAdvanced(seasonCode, clubCode, { scope }),
  });
  const photos = usePlayerPhotos(seasonCode, clubCode);
  const measure = IMPACT_MEASURES.find((entry) => entry.key === sort);
  const players = query.data?.players ?? [];
  const rows = impactRows(players, sort);
  const maxAbs = Math.max(measure.smallestScale, ...rows.map((row) => Math.abs(row[sort] ?? 0)));
  const teamTotal = players.reduce((sum, player) => sum + (player.winShares ?? 0), 0);

  return (
    <section aria-labelledby="advanced-players">
      <SectionHeading
        id="advanced-players"
        title="Player impact"
        note={`On/off is the club's net rating with the player on court minus with the player off. Win shares estimate the wins a player contributed. Each needs ${IMPACT_MIN_SECONDS / 60} minutes.`}
      >
        <Switch label="Sort players by" choices={IMPACT_MEASURES} value={sort} onChange={setSort} />
      </SectionHeading>
      {query.isPending ? (
        <AsyncState status="loading" label="Loading player impact" skeleton={<LineupRowsSkeleton />} />
      ) : !query.data ? (
        <AsyncState status="error" message="Could not load player impact." onRetry={() => query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyText>No player has {IMPACT_MIN_SECONDS / 60} minutes in this stage yet.</EmptyText>
      ) : (
        <>
          <Panel className="px-3 py-1 sm:px-4">
            <div aria-hidden="true" className="impact-row impact-labels">
              <span>Player</span>
              <span>Min</span>
              <span className="impact-bar">{measure.label}, from zero</span>
              {IMPACT_MEASURES.map((entry) => (
                <span key={entry.key} className={entry.key === sort ? "text-(--primary-text)" : ""}>{entry.label}</span>
              ))}
            </div>
            <ul aria-label={`Players by ${measure.label.toLowerCase()}`}>
              {rows.map((row) => (
                <ImpactRow key={row.player.personKey} row={row} measure={measure} maxAbs={maxAbs} seasonCode={seasonCode} photos={photos} />
              ))}
            </ul>
          </Panel>
          <p className="muted mt-2 text-xs">
            Team win shares {formatDecimal(teamTotal)}, including players under {IMPACT_MIN_SECONDS / 60} minutes.{" "}
            {hasPlayByPlay
              ? "RAPM is on/off adjusted for teammates and opponents, in points per 100 possessions."
              : "On/off comes from the play-by-play, which this stage doesn't have."}
          </p>
        </>
      )}
    </section>
  );
}

// ---- Lineups ----

const LINEUP_TABS = [
  { key: "5", label: "5-man" },
  { key: "3", label: "3-man" },
  { key: "2", label: "2-man" },
];
// 100 possessions is the sample worth showing; where no lineup of a size has reached it yet, "auto" falls back to 50.
const TARGET_POSSESSIONS = 100;
const FALLBACK_POSSESSIONS = 50;
const MINIMUM_CHOICES = [50, 100, 200, 300];
const LINEUP_LIMIT = 10;

function LineupRow({ lineup, position, photos, badges }) {
  const keys = lineup.lineup.split(",");
  const names = lineup.lineupNames?.split("; ") ?? keys;
  return (
    <li className="lineup-row">
      <span aria-hidden="true" className="muted font-bold">{position}</span>
      <div className="lineup-who">
        <div className="flex flex-none -space-x-2">
          {keys.map((key, index) => (
            <PlayerFace key={key} name={names[index] ?? key} imageUrl={photos?.get(key)?.playerImageUrl} />
          ))}
        </div>
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{names.map(displayName).join(" · ")}</p>
          <p className="muted text-sm">
            {countOf(lineup.games, "game")} · {isMissing(lineup.seconds) ? EM_DASH : formatDecimal(lineup.seconds / 60, 0)} min · {lineup.possessionsFor ?? EM_DASH} possessions
          </p>
          {badges.length > 0 ? (
            <p className="mt-1 flex flex-wrap gap-1.5">
              {badges.map((badge) => (
                <span key={badge.label} className={`stat-badge ${badge.tone}`}>{badge.label}</span>
              ))}
            </p>
          ) : null}
        </div>
      </div>
      <dl className="lineup-ratings">
        <div><dt>Offense</dt><dd>{formatDecimal(lineup.ortg)}</dd></div>
        <div><dt>Defense</dt><dd>{formatDecimal(lineup.drtg)}</dd></div>
        <div><dt>Net</dt><dd className={signTone(lineup.netRating)}>{formatSignedDecimal(lineup.netRating)}</dd></div>
      </dl>
    </li>
  );
}

function badgesFor(lineups) {
  const mostUsed = lineups.reduce((best, lineup) => ((lineup.possessionsFor ?? 0) > (best?.possessionsFor ?? -1) ? lineup : best), null);
  return (lineup, index) => [
    ...(index === 0 ? [{ label: "Best net rating", tone: "stat-badge-positive" }] : []),
    ...(lineups.length > 1 && lineup === mostUsed ? [{ label: "Most used", tone: "stat-badge-neutral" }] : []),
  ];
}

// What to try when no lineup reaches the minimum: a lower one the visitor set too high, or a smaller group, which reaches it sooner.
function emptyLineupStep(size, choice) {
  if (Number(choice) > FALLBACK_POSSESSIONS) return { label: `Lower to ${FALLBACK_POSSESSIONS} possessions`, choice: String(FALLBACK_POSSESSIONS) };
  if (size === "5") return { label: "Show 3-man lineups", size: "3" };
  if (size === "3") return { label: "Show 2-man lineups", size: "2" };
  return null;
}

function LineupsSection({ seasonCode, clubCode, scope, hasPlayByPlay }) {
  const [size, setSize] = useState("5");
  const [choice, setChoice] = useState("auto");
  const controlsRef = useRef(null);
  const sizeNumber = Number(size);
  const target = choice === "auto" ? TARGET_POSSESSIONS : Number(choice);

  // Without placeholder data: rows of another size or minimum must never stand under the new choice while it loads.
  const lineupsQuery = (minPossessions, enabled = true) => ({
    queryKey: ["team-lineups", seasonCode, clubCode, scope, sizeNumber, minPossessions],
    queryFn: () => getTeamLineups(seasonCode, clubCode, { scope, size: sizeNumber, minPossessions, limit: LINEUP_LIMIT }),
    enabled,
  });
  const primary = useQuery(lineupsQuery(target, hasPlayByPlay));
  // Only in auto: when no lineup of this size has 100 possessions yet, look at 50 instead of showing nothing.
  const useFallback = choice === "auto" && primary.data?.lineups.length === 0;
  const fallback = useQuery(lineupsQuery(FALLBACK_POSSESSIONS, useFallback));
  const active = useFallback ? fallback : primary;
  const usedPossessions = useFallback ? FALLBACK_POSSESSIONS : target;
  const photos = usePlayerPhotos(seasonCode, clubCode);

  const lineups = active.data?.lineups;
  const badges = badgesFor(lineups ?? []);
  const step = emptyLineupStep(size, choice);

  // The button goes with the message it sits in, so the focus moves to the control it changed.
  function takeStep() {
    if (step.size) setSize(step.size);
    else setChoice(step.choice);
    controlsRef.current.querySelector(step.size ? `[role="tab"][id$="-tab-${step.size}"]` : "select")?.focus({ preventScroll: true });
  }

  return (
    <section aria-labelledby="advanced-lineups">
      <SectionHeading id="advanced-lineups" title="Lineups" note="By net rating, in points per 100 possessions." />
      {!hasPlayByPlay ? (
        <EmptyText>Lineups come from the play-by-play, which this stage doesn&apos;t have.</EmptyText>
      ) : (
        <>
          <div ref={controlsRef} className="lineup-controls">
            <TabStrip ariaLabel="Lineup size" panelId="team-lineups-panel" activeKey={size} onChange={setSize} tabs={LINEUP_TABS} />
            <label className="flex items-center gap-2 text-sm font-medium">
              Minimum possessions
              <select
                className="select select-bordered select-sm touch-target w-auto"
                aria-describedby="lineup-auto-rule"
                value={choice}
                onChange={(event) => setChoice(event.target.value)}
              >
                <option value="auto">Auto</option>
                {MINIMUM_CHOICES.map((value) => (
                  <option key={value} value={value}>{value}+</option>
                ))}
              </select>
            </label>
            <span id="lineup-auto-rule" className="muted text-sm">Auto uses {TARGET_POSSESSIONS}, or {FALLBACK_POSSESSIONS} when no lineup reaches it.</span>
          </div>

          {/* A constant focusKey: the focus stays on the control, so the next choice can follow at once. */}
          <TabPanel id="team-lineups-panel" focusKey="lineups" scroll={false}>
            <div aria-busy={active.isPending}>
              <p role="status" className="sr-only">{active.isPending ? `Loading ${size}-man lineups` : ""}</p>
              {active.isPending ? (
                <LineupRowsSkeleton />
              ) : !lineups ? (
                <AsyncState status="error" message={`Could not load the ${size}-man lineups.`} onRetry={() => active.refetch()} />
              ) : lineups.length === 0 ? (
                <Panel className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <EmptyText>No {size}-man lineup has reached {usedPossessions} possessions in this stage yet.</EmptyText>
                  {step ? <button type="button" className="btn btn-sm btn-outline touch-target h-auto min-h-8 max-w-full py-1" onClick={takeStep}>{step.label}</button> : null}
                </Panel>
              ) : (
                <Panel className="px-3 py-1 sm:px-4">
                  <p className="muted border-b border-base-300 py-2 text-sm">
                    {useFallback
                      ? `No ${size}-man lineup has reached ${TARGET_POSSESSIONS} possessions yet, so this shows ${FALLBACK_POSSESSIONS}+.`
                      : `Lineups with ${usedPossessions}+ possessions.`}{" "}
                    Small samples swing a lot.
                  </p>
                  <ol aria-label={`${size}-man lineups`}>
                    {lineups.map((lineup, index) => (
                      <LineupRow key={lineup.lineup} lineup={lineup} position={index + 1} photos={photos} badges={badges(lineup, index)} />
                    ))}
                  </ol>
                </Panel>
              )}
            </div>
          </TabPanel>
        </>
      )}
    </section>
  );
}

// ---- The tab ----

// Everything under the stage selector, for one loaded stage.
function StagePanels({ seasonCode, clubCode, data }) {
  const { scope, trend, splits, pbp } = data;
  const stageLabel = SCOPE_LABELS[scope] ?? scope;
  // The league around the club: the advanced standings (shared with the overview's league profile) and every club's game
  // flow (shared with the Standings page).
  const standingsQuery = useQuery({
    queryKey: ["advanced-standings-team-overview", seasonCode, scope],
    queryFn: () => getAdvancedStandings(seasonCode, { scope }),
  });
  const flowQuery = useQuery({
    queryKey: ["game-flow", seasonCode, scope],
    queryFn: () => getGameFlow(seasonCode, { scope }),
  });
  const league = useLeagueRows(standingsQuery, clubCode);
  // The cumulative values after the last round are the stage's own, so the chart, the profile and the form table don't wait for the league.
  const cumulative = trend.findLast((point) => !isMissing(point.offensiveRating) && !isMissing(point.defensiveRating)) ?? null;
  const stage = league.own ?? cumulative;

  return (
    <m.div className="advanced-sections" variants={sectionContainer} initial="hidden" animate="show">
      <JumpBar />
      <m.div variants={sectionItem} className="advanced-opening">
        <SeasonProfile stage={stage} league={league} standingsQuery={standingsQuery} />
        <RatingsByRound trend={trend} stage={cumulative} stageLabel={stageLabel} />
        <LeagueRanks league={league} standingsQuery={standingsQuery} />
      </m.div>
      <m.div variants={sectionItem}>
        <FormSection splits={splits} stage={stage} stageLabel={stageLabel} />
      </m.div>
      <m.div variants={sectionItem}>
        <BenchmarksSection standingsQuery={standingsQuery} league={league} />
      </m.div>
      <m.div variants={sectionItem}>
        <FactorsSection standingsQuery={standingsQuery} league={league} />
      </m.div>
      <m.div variants={sectionItem}>
        <FlowSection pbp={pbp} flowQuery={flowQuery} clubCode={clubCode} />
      </m.div>
      <m.div variants={sectionItem}>
        <PlayerImpact seasonCode={seasonCode} clubCode={clubCode} scope={scope} hasPlayByPlay={Boolean(pbp)} />
      </m.div>
      <m.div variants={sectionItem}>
        <LineupsSection seasonCode={seasonCode} clubCode={clubCode} scope={scope} hasPlayByPlay={Boolean(pbp)} />
      </m.div>
      <button type="button" className="panel-link touch-target justify-self-start" onClick={() => jumpTo("advanced-jumps")}>
        Back to top <span aria-hidden="true">↑</span>
      </button>
    </m.div>
  );
}

export default function TeamAdvancedSection({ seasonCode, clubCode }) {
  const [scope, setScope] = useProfileScope(SCOPE_LABELS);
  const query = useQuery({
    queryKey: ["team-advanced", seasonCode, clubCode, scope],
    queryFn: () => getTeamAdvanced(seasonCode, clubCode, { scope: scope ?? undefined }),
  });
  // The stages the club has, kept from the last answer so the selector stays while another stage loads or fails.
  const [scopes, setScopes] = useState(null);
  if (query.data && query.data.scopes !== scopes) setScopes(query.data.scopes);

  if (!scopes) {
    if (query.isError) return <AsyncState status="error" message="Could not load advanced team stats." onRetry={() => query.refetch()} />;
    return <AsyncState status="loading" label="Loading advanced team stats" skeleton={<TeamAdvancedSkeleton withStages />} />;
  }

  const shownScope = query.data?.scope ?? scope ?? scopes[0];
  const stageLabel = SCOPE_LABELS[shownScope] ?? shownScope;
  const empty = <EmptyText>Advanced stats are not available yet for this club.</EmptyText>;
  if (scopes.length === 0) return empty;

  return (
    <div className="team-advanced">
      <TabStrip
        ariaLabel="Advanced stats scope"
        level={2}
        panelId="team-advanced-panel"
        activeKey={shownScope}
        onChange={setScope}
        className="w-fit"
        tabs={scopes.map((code) => ({ key: code, label: SCOPE_LABELS[code] ?? code }))}
      />
      <p role="status" className="sr-only">{query.isPending ? `Loading ${stageLabel}` : ""}</p>
      <TabPanel id="team-advanced-panel" focusKey={shownScope} scroll={false}>
        <div aria-busy={query.isPending}>
          {query.isPending ? (
            <TeamAdvancedSkeleton />
          ) : !query.data ? (
            <AsyncState status="error" message={`Could not load the advanced stats for ${stageLabel}.`} onRetry={() => query.refetch()} />
          ) : query.data.trend.length === 0 ? (
            empty
          ) : (
            <StagePanels key={query.data.scope} seasonCode={seasonCode} clubCode={clubCode} data={query.data} />
          )}
        </div>
      </TabPanel>
    </div>
  );
}
