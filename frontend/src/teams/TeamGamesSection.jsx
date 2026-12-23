import { useSavedCard } from "../live/useCardReturn";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import FixtureScore from "../live/FixtureScore";
import { useEffect, useRef, useState } from "react";
import { m, useReducedMotion } from "motion/react";
import { Link } from "react-router";
import AsyncState from "../lib/AsyncState";
import { GameColumnSkeleton, TeamGamesSkeleton } from "./TeamPageSkeleton";
import EmptyText from "../lib/EmptyText";
import HomeAwayIcon from "../lib/HomeAwayIcon";
import { teamCode } from "../games/gameUtils";
import { formatShortDate, formatSignedDecimal, formatTimeOfDay } from "../lib/format";
import { EASE_OUT, listContainer, listItem, wideCardHover } from "../lib/motion";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { isForfeit } from "../lib/forfeit";
import ShortLabel from "../lib/ShortLabel";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { CREST_WIDTH, sizedImageUrl } from "../lib/imageSize";
import ResultBadge from "../lib/ResultBadge";
import { gamePath } from "../lib/pagePaths";

const MotionLink = m.create(Link);

// Rows shown in each column before "Show all"; both columns start the same length so they line up.
const INITIAL_ROWS = 8;
const STRIP_COLUMN_REM = 2.75;
// Lower from lg, where the strip is wide, so the crests sit closer to the bars.
const STRIP_AREA_CLASS = "h-32 lg:h-24";
// How much of each half (as a percentage) the tallest bar fills; the rest is room for the margin label above it.
const STRIP_HALF_FILL = 40;
// The tallest bar is at least this many points, so a season of narrow games does not blow every bar up to full height.
const MIN_STRIP_SCALE = 5;

const RESULT_TABS = [
  { key: "all", label: "All" },
  { key: "wins", label: "Wins" },
  { key: "losses", label: "Losses" },
];
// The heading row's height with the result filter in it; the count-only heading gets the same, so the columns line up.
const HEADING_TRAILING_CLASS = "flex min-h-9 items-center self-center";

const byDate = (a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt);

// A game from the club's side.
function sideOf(game, clubCode) {
  const home = game.localTeam?.clubCode === clubCode;
  const opponent = home ? game.roadTeam : game.localTeam;
  const clubScore = home ? game.localScore : game.roadScore;
  const opponentScore = home ? game.roadScore : game.localScore;
  const hasScore = game.played && clubScore != null && opponentScore != null;
  return {
    home,
    opponent,
    clubScore,
    opponentScore,
    hasScore,
    won: hasScore && clubScore > opponentScore,
    margin: hasScore ? clubScore - opponentScore : null,
  };
}

function opponentName(opponent) {
  return opponent?.abbreviatedName ?? opponent?.name ?? "TBD";
}

// The opponent's name in a row: its TV code below sm, where there is little room beside the date, the abbreviated name from sm.
function OpponentLabel({ opponent }) {
  return <ShortLabel short={teamCode(opponent)} full={opponentName(opponent)} />;
}

function roundLabel(game) {
  const round = game.roundName ?? (game.roundNumber ? `Round ${game.roundNumber}` : null);
  if (game.phaseCode && game.phaseCode !== "RS") return [game.phaseName, round].filter(Boolean).join(" · ");
  return round ?? game.phaseName ?? "";
}

// The crest, or the club's letters when there is no crest or it does not load.
function CrestOrLetters({ team, className = "h-10 w-10" }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = team?.crestUrl;
  // The crest as it is, never clipped to a shape: crests are not all round.
  if (url && failedUrl !== url) {
    return <img loading="lazy" decoding="async" src={sizedImageUrl(url, CREST_WIDTH)} alt="" className={`${className} flex-none object-contain`} onError={() => setFailedUrl(url)} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`${className} flex flex-none items-center justify-center rounded-full bg-base-300 text-[0.6rem] font-bold uppercase`}
    >
      {opponentName(team).slice(0, 3)}
    </span>
  );
}

// One bar per played game, oldest to newest: green going up for a win and red going down for a loss, as tall as the
// margin, with the opponent's crest under it. Each bar opens the game.
function MarginStrip({ played, seasonCode, clubCode }) {
  const scrollRef = useRef(null);
  const sides = played.map((game) => ({ game, side: sideOf(game, clubCode) })).filter(({ side }) => side.hasScore);

  // A season is longer than the strip is wide, so open on the latest games.
  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [sides.length]);

  if (sides.length === 0) return null;

  const wins = sides.filter(({ side }) => side.won).length;
  // A forfeit counts as a win or loss in the record, but its awarded score is no margin: it draws no bar and is left out of the average.
  const real = sides.filter(({ game }) => !isForfeit(game));
  const forfeits = sides.length - real.length;
  const average = real.length > 0 ? real.reduce((sum, { side }) => sum + side.margin, 0) / real.length : null;
  const badges = (
    <>
      <span className="stat-badge stat-badge-neutral">
        {wins}-{sides.length - wins}
      </span>
      {average !== null ? (
        <span className={`stat-badge ${average >= 0 ? "stat-badge-positive" : "stat-badge-negative"}`}>
          {formatSignedDecimal(average)} average margin
        </span>
      ) : null}
    </>
  );
  const scale = Math.max(MIN_STRIP_SCALE, ...real.map(({ side }) => Math.abs(side.margin)));

  return (
    <Panel as="section" className="p-4">
      <PanelHeader
        compact
        kicker="FORM"
        title="How the games went"
        trailing={<div className="flex flex-wrap justify-end gap-2 max-sm:hidden">{badges}</div>}
      />
      {/* Below sm the badges sit under the title, where they have the panel's whole width; the other copy is hidden then. */}
      <div className="-mt-2 mb-3 flex flex-wrap gap-2 sm:hidden">{badges}</div>
      {forfeits > 0 ? <p className="muted -mt-1 mb-2 text-xs">The recorded forfeit is counted in the record but has no margin bar.</p> : null}
      <div ref={scrollRef} className="overflow-x-auto overscroll-x-contain pb-1">
        <ul className="flex" style={{ minWidth: `${real.length * STRIP_COLUMN_REM}rem` }}>
          {real.map(({ game, side }, index) => {
            const half = (Math.abs(side.margin) / scale) * STRIP_HALF_FILL;
            const signed = `${side.margin > 0 ? "+" : ""}${side.margin}`;
            const description = `${roundLabel(game)}: ${side.home ? "vs" : "@"} ${opponentName(side.opponent)}, ${
              side.won ? "won" : "lost"
            } ${side.clubScore}-${side.opponentScore}`;
            return (
              // Up to 12 games share the strip's whole width from lg; below lg (or with more games) each column is capped.
              <li key={game.gameCode} className={`flex min-w-0 flex-1 basis-0 ${real.length <= 12 ? "max-w-32 lg:max-w-none" : "max-w-24"}`}>
                <Link
                  to={gamePath(seasonCode, game)}
                  title={description}
                  aria-label={description}
                  className="group flex w-full flex-col items-center gap-1 rounded-field px-0.5 py-1 transition-colors hover:bg-base-200"
                >
                  <div className={`relative w-full ${STRIP_AREA_CLASS}`}>
                    <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-base-content/25" />
                    <m.span
                      aria-hidden="true"
                      className={`absolute left-1/2 w-3/5 max-w-6 -translate-x-1/2 rounded-sm opacity-90 group-hover:opacity-100 ${
                        side.won ? "bg-success" : "bg-error"
                      }`}
                      style={side.won ? { bottom: "50%" } : { top: "50%" }}
                      initial={{ height: 0 }}
                      animate={{ height: `${half}%` }}
                      transition={{ duration: 0.5, ease: EASE_OUT, delay: Math.min(index, 40) * 0.015 }}
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-0 text-center text-[0.65rem] font-bold tabular-nums ${
                        side.won ? "text-success" : "text-error"
                      }`}
                      style={side.won ? { bottom: `calc(50% + ${half}%)` } : { top: `calc(50% + ${half}%)` }}
                    >
                      {signed}
                    </span>
                  </div>
                  <CrestOrLetters team={side.opponent} className="h-6 w-6" />
                  <span aria-hidden="true" className="muted flex items-center gap-0.5 text-[0.65rem] tabular-nums">
                    <HomeAwayIcon home={side.home} className="h-2.5 w-2.5" />
                    {game.roundNumber != null ? `R${game.roundNumber}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="muted mt-2 text-sm">
        Oldest on the left. Click a bar to open the game.
      </p>
    </Panel>
  );
}

function GameRow({ seasonCode, game, clubCode, isNext, unplayed, scores, expanded }) {
  const fixture = useCompactScore(game, seasonCode, scores, clubCode, expanded);
  const side = sideOf(game, clubCode);
  const played = game.played;

  return (
    <MotionLink
      {...fixture.link}
      // The next game is tinted so it stands out without hovering; every row keeps the hover border.
      className={`flex items-center gap-3 rounded-field border p-3 transition-colors max-sm:gap-2 hover:border-primary lg:gap-2 lg:py-2 ${isNext ? "border-primary/30 bg-primary/5" : "border-base-300 bg-base-200"}`}
      variants={listItem}
      {...wideCardHover}
    >
      <CrestOrLetters team={side.opponent} className="h-10 w-10 max-[360px]:size-7 lg:h-7 lg:w-7" />
      {/* One line from lg: the opponent, then the round, which is the part cut short when the row is narrow. */}
      <div className="min-w-0 flex-1 lg:flex lg:items-baseline lg:gap-2">
        <p className="flex min-w-0 items-center gap-1.5 font-semibold lg:max-w-full lg:flex-none">
          <HomeAwayIcon home={side.home} className="h-4 w-4 text-base-content/60 max-[360px]:hidden" />
          <span className="muted font-normal">{side.home ? "vs" : "@"}</span>
          <span className="truncate">
            <OpponentLabel opponent={side.opponent} />
          </span>
        </p>
        <p className="muted truncate text-xs lg:min-w-0">
          {roundLabel(game)}
          {/* Below sm the "Next" badge sits after the round, so it does not squeeze the opponent beside the date (the badge class sets
              its own display, so the wrapper is what is hidden). */}
          {isNext && !fixture.status ? (
            <span className="ms-2 sm:hidden">
              <span className="stat-badge stat-badge-neutral">Next</span>
            </span>
          ) : null}
        </p>
      </div>
      {played ? (
        side.hasScore ? (
          <div className="flex flex-none items-center gap-2">
            <ResultBadge won={side.won} />
            {isForfeit(game) ? <span className="stat-badge stat-badge-neutral">Forfeit</span> : null}
            <span className="text-right text-lg font-bold tabular-nums sm:w-16">
              {side.clubScore}-{side.opponentScore}
            </span>
          </div>
        ) : null
      ) : scores && fixture.status ? (
        <FixtureScore fixture={fixture} club={clubCode} />
      ) : unplayed ? (
        // An archive row that was never played (a cancelled game, or a season stopped early): its date, marked as such.
        <div className="flex flex-none items-center gap-3 text-right">
          <span className="stat-badge stat-badge-neutral">{game.status === "cancelled" ? "Cancelled" : "Not played"}</span>
          <p className="muted text-sm">{formatShortDate(game.scheduledAt)}</p>
        </div>
      ) : (
        <div className="flex flex-none items-center gap-3 text-right">
          {isNext ? (
            <span className="max-sm:hidden">
              <span className="stat-badge stat-badge-neutral">Next</span>
            </span>
          ) : null}
          <div className="lg:flex lg:items-baseline lg:gap-2">
            <p className="text-sm font-semibold">{formatShortDate(fixture.tip)}</p>
            <p className="muted text-xs">{formatTimeOfDay(fixture.tip)}</p>
          </div>
        </div>
      )}
    </MotionLink>
  );
}

// The list sits in a tab panel when filter tabs control it (so they have something to point at), and loose otherwise.
function ListBody({ panelId, listKey, children }) {
  return panelId ? (
    <TabPanel id={panelId} focusKey={listKey} scroll={false}>
      {children}
    </TabPanel>
  ) : (
    children
  );
}

// A column of games that starts short and grows with "Show all". `controls` (a filter) sits in the heading row from sm,
// in place of the count, and on a row of its own under the heading below sm.
// `unplayed` marks every row as a fixture that was never played.
function GameColumn({ kicker, title, games, seasonCode, clubCode, markFirst = false, unplayed = false, emptyText, controls = null, panelId, listKey }) {
  const reducedMotion = useReducedMotion();
  const saved = useSavedCard();
  const [expanded, setExpanded] = useState(markFirst && saved?.placement === "team-games" && saved.expanded);
  const visible = expanded ? games : games.slice(0, INITIAL_ROWS);
  const { observe, ...scores } = useFixtureList(seasonCode, markFirst ? visible : [], markFirst ? "team-games" : "history");

  return (
    <Panel as="section" className="p-4">
      <PanelHeader
        compact
        kicker={kicker}
        title={title}
        trailing={
          <div className={HEADING_TRAILING_CLASS}>
            <span className={`muted text-sm font-semibold tabular-nums ${controls ? "sm:hidden" : ""}`}>{games.length}</span>
            {controls ? <div className="max-sm:hidden">{controls}</div> : null}
          </div>
        }
      />
      {controls ? <div className="mb-3 sm:hidden">{controls}</div> : null}
      <ListBody panelId={panelId} listKey={listKey}>
      {games.length === 0 ? (
        <EmptyText>{emptyText}</EmptyText>
      ) : (
        <>
          <m.ul key={listKey} ref={markFirst ? observe : undefined} className="flex flex-col gap-2" variants={listContainer} initial={reducedMotion ? false : "hidden"} animate="show">
            {visible.map((game, index) => (
              <li key={game.gameCode} className="contents">
                <GameRow scores={markFirst ? scores : null} expanded={expanded} seasonCode={seasonCode} game={game} clubCode={clubCode} isNext={markFirst && index === 0} unplayed={unplayed} />
              </li>
            ))}
          </m.ul>
          {games.length > INITIAL_ROWS ? (
            <button type="button" className="btn btn-sm btn-ghost mt-3 w-full" onClick={() => setExpanded((open) => !open)}>
              {expanded ? "Show fewer" : `Show all ${games.length}`}
            </button>
          ) : null}
        </>
      )}
      </ListBody>
    </Panel>
  );
}

// The Games tab for the chosen phase: how the played games went as a strip, then what is coming (left, the next game
// first) beside what has happened (right, the latest game first), with the opponent's crest on every row.
// `gamesQuery` is the club's whole season; `schedule` sorts its unplayed games (see `classifyTeamGames`), with `upcoming` null
// until the season's status is known, `failed` when that request failed and `retry` to ask again. A game the league cancelled,
// or any unplayed game of a cancelled season, is listed in its own panel under the next games, so it never pushes the latest
// scores out of the results.
export default function TeamGamesSection({ gamesQuery, schedule, seasonCode, clubCode, phaseCode }) {
  const [resultFilter, setResultFilter] = useState("all");

  if (gamesQuery.isPending) return <AsyncState status="loading" label="Loading the games" skeleton={<TeamGamesSkeleton />} />;
  if (gamesQuery.isError) {
    return <AsyncState status="error" message="Could not load the games." onRetry={() => gamesQuery.refetch()} />;
  }
  const seasonGames = gamesQuery.data.games ?? [];
  if (seasonGames.length === 0) {
    return <EmptyText>No games scheduled yet.</EmptyText>;
  }
  // The team page says so itself when the club has no games in the stage at all.
  const allGames = seasonGames.filter((game) => game.phaseCode === phaseCode);

  const played = allGames.filter((game) => game.played).sort(byDate);
  const upcoming = schedule.upcoming ? schedule.upcoming.filter((game) => game.phaseCode === phaseCode) : null;
  const unplayed = schedule.unplayed.filter((game) => game.phaseCode === phaseCode);
  const allCancelled = unplayed.every((game) => game.status === "cancelled");
  const matches = (game, key) => {
    if (key === "all") return true;
    const side = sideOf(game, clubCode);
    return key === "wins" ? side.won : side.hasScore && !side.won;
  };
  const latestFirst = played.slice().reverse();
  const results = latestFirst.filter((game) => matches(game, resultFilter));
  // Each filter tab carries how many games it holds ("Wins 3").
  const resultTabs = RESULT_TABS.map((tab) => ({
    ...tab,
    // One span, so the tab's flex layout keeps the space between the label and the count.
    label: (
      <span>
        {tab.label} <span className="muted tabular-nums">{latestFirst.filter((game) => matches(game, tab.key)).length}</span>
      </span>
    ),
  }));

  return (
    <div className="flex flex-col gap-6">
      <MarginStrip played={played} seasonCode={seasonCode} clubCode={clubCode} />
      {/* Each column keeps its own height; with the filter in the heading row, two full columns end level. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          {upcoming === null ? (
            schedule.failed ? (
              <AsyncState status="error" message="Could not load the next games." onRetry={schedule.retry} />
            ) : (
              <AsyncState status="loading" label="Loading the next games" skeleton={<GameColumnSkeleton />} />
            )
          ) : (
            <GameColumn
              kicker="UPCOMING"
              title="Next games"
              games={upcoming}
              seasonCode={seasonCode}
              clubCode={clubCode}
              markFirst
              emptyText="No games left to play."
            />
          )}
          {unplayed.length > 0 ? (
            <GameColumn
              kicker="NOT PLAYED"
              title={allCancelled ? "Cancelled games" : "Not played"}
              games={unplayed}
              seasonCode={seasonCode}
              clubCode={clubCode}
              unplayed
            />
          ) : null}
        </div>
        <GameColumn
          kicker="RESULTS"
          title="Latest results"
          games={results}
          seasonCode={seasonCode}
          clubCode={clubCode}
          emptyText={resultFilter === "all" ? "No games played yet." : "No games match this filter."}
          panelId="team-results-panel"
          listKey={resultFilter}
          controls={
            <TabStrip
              ariaLabel="Results filter"
              panelId="team-results-panel"
              activeKey={resultFilter}
              onChange={setResultFilter}
              tabs={resultTabs}
              className="w-fit [&_.tab]:[--tab-pad:0.6rem]"
            />
          }
        />
      </div>
    </div>
  );
}
