import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { m, useReducedMotion } from "motion/react";
import { Link } from "react-router";
import AsyncState from "../lib/AsyncState";
import EmptyText from "../lib/EmptyText";
import { formatDateTime, formatSignedDecimal, formatSignedDiff, formatTimeOfDay } from "../lib/format";
import { EASE_OUT } from "../lib/motion";
import { gamePath } from "../lib/pagePaths";
import Panel from "../lib/Panel";
import ResultBadge from "../lib/ResultBadge";
import FixtureScore from "../live/FixtureScore";
import { gameKey } from "../live/scores";
import { useCardReturn, useSavedCard } from "../live/useCardReturn";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import { useGameClock } from "../live/useGameClock";
import { useConfirmedGames, useKnownResults } from "../live/useLive";
import { ClubCrest, StageRound } from "./FixtureMeta";
import Switch from "./Switch";
import { byDate, describeGame, groupTeamGames, nearestMeeting, nextPlayable, opponentName, shortRound, summarizeResults } from "./teamGames";
import { FeaturedGame, RecentResults, StepButton } from "./TeamMatchday";
import { FeaturedGameSkeleton, GameRowsSkeleton, TeamGamesSkeleton } from "./TeamPageSkeleton";

// Rows shown in each list before "Show all"; both start the same length so they line up.
const INITIAL_ROWS = 8;
const MAX_BARS = 20;
const MIN_BARS = 3;
const BAR_REM = 3.25;
const PANEL_PADDING_REM = 2;
// The tallest bar stands for at least this many points, so a run of narrow games does not draw full-height bars.
const MIN_SCALE = 5;
// How much of each half the tallest bar fills; the rest holds its label.
const HALF_FILL = 72;

const TONES = { win: "text-success", loss: "text-error" };
const VENUES = [
  { key: "all", label: "All venues" },
  { key: "home", label: "Home" },
  { key: "away", label: "Away" },
];
const RESULT_FILTERS = [
  { key: "all", label: "All" },
  { key: "win", label: "Wins" },
  { key: "loss", label: "Losses" },
];
const RESET_LABELS = { live: "Live game", next: "Next game", result: "Latest result", upcoming: "First fixture" };

// What the visitor has chosen on this tab. `focus` is a featured game chosen by hand, `offset` counts the newer games hidden from
// the chart, and `reveal` is a bar to bring back into it after a return.
const START = { venue: "all", focus: null, offset: 0, reveal: null, side: null, filter: "all", upOpen: false, doneOpen: false, archiveOpen: false };

// The choices as they were when a game was opened from here, adjusted so that the control it was opened from is on screen.
function restoreChoices(saved, groups) {
  const choices = { ...START, ...saved?.context };
  if (saved?.placement === "team-results") return { ...choices, side: "done" };
  if (saved?.placement === "team-margin") return { ...choices, reveal: saved.code };
  if (saved?.placement === "team-featured") return { ...choices, focus: choices.focus ?? saved.code };
  if (saved?.placement !== "team-games") return choices;
  // A fixture opened from Upcoming may have become a result since. Its row is then found among the results.
  const at = groups.results.findLastIndex(({ code }) => code === saved.code);
  if (at < 0) return { ...choices, side: "up" };
  return { ...choices, side: "done", filter: "all", doneOpen: choices.doneOpen || groups.results.length - at > INITIAL_ROWS };
}

function barsThatFit(width) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Math.min(MAX_BARS, Math.max(MIN_BARS, Math.floor((width / rem - PANEL_PADDING_REM) / BAR_REM)));
}

// Bring the featured score and the pressed button into view together, when the screen can hold both.
function keepInView(score, button) {
  const boxes = [score.getBoundingClientRect(), button.getBoundingClientRect()];
  const top = Math.min(...boxes.map((box) => box.top)) - parseFloat(getComputedStyle(score).scrollMarginTop);
  const bottom = Math.max(...boxes.map((box) => box.bottom)) + 8;
  if (bottom - top > window.innerHeight) return;
  const shift = top < 0 ? top : Math.max(0, bottom - window.innerHeight);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (shift) window.scrollBy({ top: shift, behavior: reduced ? "instant" : "smooth" });
}

// Point differences around a shared zero line, oldest on the left. The scale and the facts cover the whole selection, so paging
// back does not change what a bar's height means.
function MarginChart({ results, bars, offset: wanted, reveal, onPage, linkTo }) {
  const reducedMotion = useReducedMotion();
  const { record, average, streak } = summarizeResults(results);
  const plotted = results.filter(({ margin }) => margin !== null);
  const forfeits = results.some(({ forfeit }) => forfeit);
  const oldest = Math.max(0, plotted.length - bars);
  let offset = Math.min(wanted, oldest);
  const newer = plotted.length - 1 - plotted.findIndex(({ code }) => code === reveal);
  if (newer < plotted.length && (newer < offset || newer >= offset + bars)) offset = Math.min(oldest, newer - (newer % bars));
  const end = plotted.length - offset;
  const shown = plotted.slice(Math.max(0, end - bars), end);
  // A side of the zero line that no game reaches takes no room.
  const halves = {
    "--up": plotted.some(({ margin }) => margin >= 0) ? "4.25rem" : "0px",
    "--down": plotted.some(({ margin }) => margin < 0) ? "4.25rem" : "0px",
  };
  const scale = Math.max(MIN_SCALE, ...plotted.map(({ margin }) => Math.abs(margin)));

  return (
    <Panel as="section" className="p-4">
      <div className="games-head">
        <h2 className="panel-title">Scoring margin</h2>
        <dl className="margin-facts">
          <div><dt>Record</dt><dd>{record ?? "–"}</dd></div>
          <div><dt>Average margin</dt><dd>{formatSignedDecimal(average)}</dd></div>
          {streak ? (
            <div>
              <dt>Streak</dt>
              <dd className={streak.won ? "text-success" : "text-error"}>{streak.won ? "W" : "L"}{streak.count}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      {shown.length === 0 ? (
        <EmptyText>No scoring margins available.</EmptyText>
      ) : (
        <ul className="margin-bars" style={{ "--count": shown.length, ...halves }}>
          {shown.map((entry) => {
            const { code, game, margin, opponent } = entry;
            const height = (Math.abs(margin) / scale) * HALF_FILL;
            const tone = margin > 0 ? "text-success" : margin < 0 ? "text-error" : "";
            return (
              <li key={code}>
                <Link {...linkTo(entry)} aria-label={`${describeGame(entry)}, margin ${formatSignedDiff(margin)}`}>
                  <span aria-hidden="true" className={`margin-plot ${margin < 0 ? "is-below" : ""} ${tone}`}>
                    <m.i
                      style={{ height: `${height}%`, transformOrigin: margin < 0 ? "top" : "bottom" }}
                      initial={reducedMotion ? false : { scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.4, ease: EASE_OUT }}
                    />
                    <b>{formatSignedDiff(margin)}</b>
                  </span>
                  <ClubCrest team={opponent} className="size-6" />
                  <span className="muted text-xs font-semibold">{shortRound(game)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {plotted.length > bars ? (
        <div className="mt-2 flex items-center justify-center gap-3">
          <StepButton back label="Older results" disabled={offset >= oldest} onClick={() => onPage(Math.min(oldest, offset + bars))} />
          <p role="status" className="muted text-sm font-semibold tabular-nums">
            {shortRound(shown[0].game)} to {shortRound(shown.at(-1).game)}
          </p>
          <StepButton label="Newer results" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - bars))} />
        </div>
      ) : null}
      {forfeits ? <p className="muted mt-2 text-xs">A forfeit counts in the record. It has no bar and no part in the average.</p> : null}
    </Panel>
  );
}

// The parts every row shares. `tip` is the live feed's corrected time where there is one.
function GameRow({ link, entry, tip = entry.game.scheduledAt, highlighted = false, children }) {
  const { game, home, opponent } = entry;
  return (
    <li>
      <Link {...link} className={`team-game-row ${highlighted ? "is-next" : ""}`}>
        <span className="games-when">
          <span className="sr-only">{formatDateTime(tip)}</span>
          <strong aria-hidden="true">{tip ? new Date(tip).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "TBD"}</strong>
          <span className="muted text-xs font-semibold"><StageRound game={game} /></span>
        </span>
        <ClubCrest team={opponent} className="size-7 sm:size-8" />
        <span className="games-opponent">
          <strong>{opponentName(opponent)}</strong>
          <span className="muted text-xs font-semibold">{home ? "Home" : "Away"}</span>
        </span>
        <span className="games-end">{children}</span>
      </Link>
    </li>
  );
}

function UpcomingRow({ entry, seasonCode, clubCode, scores, link, isNext }) {
  const fixture = useCompactScore(entry.game, seasonCode, scores, clubCode);
  const { game } = entry;
  return (
    <GameRow entry={entry} tip={fixture.tip} link={{ ...fixture.link, ...link }} highlighted={isNext}>
      {game.status === "postponed" ? (
        <span className="stat-badge stat-badge-neutral">Postponed</span>
      ) : (
        <FixtureScore fixture={fixture} club={clubCode}>
          {isNext ? <span className="stat-badge stat-badge-neutral">Next</span> : null}
          <span aria-hidden={fixture.tip ? true : undefined} className="font-semibold tabular-nums">{formatTimeOfDay(fixture.tip)}</span>
        </FixtureScore>
      )}
    </GameRow>
  );
}

function ResultRow({ entry, link }) {
  const { outcome, score, margin, forfeit } = entry;
  return (
    <GameRow entry={entry} link={link}>
      {score ? (
        <>
          <ResultBadge won={outcome === "win" ? true : outcome === "loss" ? false : null} />
          <strong className="stat-value games-score">{score}</strong>
          <span className={`games-margin ${TONES[outcome] ?? ""}`}>{forfeit ? "Forfeit" : formatSignedDiff(margin)}</span>
        </>
      ) : (
        <span className="muted text-sm">Score unavailable</span>
      )}
    </GameRow>
  );
}

function ShowAll({ open, count, noun, onToggle }) {
  if (count <= INITIAL_ROWS) return null;
  return (
    <button
      type="button"
      className="games-action touch-target mt-2 w-full justify-center"
      aria-expanded={open}
      onClick={(event) => {
        const button = event.currentTarget;
        flushSync(onToggle);
        // Closing a long list pulls the button up out of view.
        if (open) button.scrollIntoView({ block: "nearest" });
      }}
    >
      {open ? "Show fewer" : `Show all ${count} ${noun}`}
    </button>
  );
}

const firstRows = (entries, open) => (open ? entries : entries.slice(0, INITIAL_ROWS));

const countLabel = (label, count) => (
  <span>
    {label} {count === null ? null : <span className="tabular-nums opacity-80">{count}</span>}
  </span>
);

function Schedule({ games, schedule, seasonCode, team, stageName }) {
  const { clubCode } = team;
  const saved = useSavedCard();
  const resolve = useKnownResults(seasonCode);
  const confirmed = useConfirmedGames();
  const groups = groupTeamGames(games.map(resolve), schedule, clubCode);
  const [choices, setChoices] = useState(() => restoreChoices(saved, groups));
  const update = (patch) => setChoices((current) => ({ ...current, ...patch }));

  const atVenue = (entry) => choices.venue === "all" || entry.home === (choices.venue === "home");
  const results = groups.results.filter(atVenue);
  const upcoming = groups.upcoming?.filter(atVenue) ?? null;
  const archive = groups.archive.filter(atVenue);
  const pending = upcoming === null && !schedule.failed;

  // The featured game: the visitor's choice, else the live game, the next one, or the latest result.
  const now = useGameClock(games);
  const next = nextPlayable(upcoming, now);
  const live = upcoming?.find(({ code }) => confirmed.has(gameKey(seasonCode, code)));
  const latest = results.at(-1);
  const [kind, usual] = live ? ["live", live] : next ? ["next", next] : latest ? ["result", latest] : ["upcoming", upcoming?.[0]];
  const sequence = [...results, ...(upcoming ?? [])].sort(byDate);
  const chosen = sequence.find(({ code }) => code === choices.focus);
  const featured = chosen ?? (pending ? undefined : usual);
  const place = sequence.indexOf(featured);
  const scoreRef = useRef(null);
  function feature(code, button) {
    flushSync(() => update({ focus: code }));
    if (button && scoreRef.current) keepInView(scoreRef.current, button);
  }

  const filtered = results.filter(({ outcome }) => choices.filter === "all" || outcome === choices.filter).reverse();
  const nextRows = firstRows(upcoming ?? [], choices.upOpen);
  // Only a game still to be played needs the live list. It asks for the season's status, so a result must not bring it in.
  const { observe: observeFeatured, ...featuredScores } = useFixtureList(seasonCode, featured && !featured.played ? [featured.game] : [], "team-featured", choices);
  const { observe: observeUpcoming, ...upcomingScores } = useFixtureList(seasonCode, nextRows.map(({ game }) => game), "team-games", choices);

  // The chart's page depends on the width, so a return to one of its bars waits for the first measurement.
  const [bars, setBars] = useState(null);
  const measure = useCallback((node) => {
    if (!node) return undefined;
    const read = () => setBars(barsThatFit(node.clientWidth));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const ready = bars !== null;
  const [resultsPlace] = useState(() =>
    saved?.placement === "team-games" && groups.results.some(({ code }) => code === saved.code) ? "team-games" : "team-results");
  const chartReturn = useCardReturn(ready, true, "team-margin");
  const resultsReturn = useCardReturn(ready, true, resultsPlace);
  const archiveReturn = useCardReturn(ready, true, "team-archive");
  useLayoutEffect(() => {
    // The saved scroll position is wrong when the page was turned or resized in between.
    const row = document.activeElement;
    if (!ready || !saved || row?.dataset.fixtureCode !== String(saved.code)) return;
    const { top, bottom } = row.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) row.scrollIntoView({ block: "center", behavior: "instant" });
  }, [ready, saved]);

  const linkFrom = (placement, { remember }) => ({ code, game }) => ({
    to: gamePath(seasonCode, game),
    "data-fixture-code": code,
    "data-fixture-place": placement,
    onClick: (event) => remember(event, code, false, choices),
  });
  const linkFeatured = linkFrom("team-featured", featuredScores);
  const linkUpcoming = linkFrom("team-games", upcomingScores);
  const linkResult = linkFrom(resultsPlace, resultsReturn);
  const linkArchive = linkFrom("team-archive", archiveReturn);

  const hasUpcoming = upcoming === null || upcoming.length > 0;
  const paired = hasUpcoming && results.length > 0;
  const side = choices.side ?? (upcoming === null && schedule.failed ? "done" : "up");
  const empty = !hasUpcoming && results.length === 0 && archive.length === 0;

  return (
    <div ref={measure} className="team-games">
      <Switch label="Venue" className="games-venue" choices={VENUES} value={choices.venue} onChange={(venue) => setChoices({ ...START, venue })} />
      {empty ? <EmptyText>{`No ${choices.venue} games in the ${stageName}.`}</EmptyText> : null}

      <div className={`games-opening ${results.length ? "has-results" : ""}`} hidden={!featured && !pending}>
        {/* Always here, so that leaving and re-entering a venue does not repeat a return to this link. */}
        <div ref={observeFeatured} className="grid min-w-0">
          {featured ? (
            <FeaturedGame
              entry={featured}
              team={team}
              seasonCode={seasonCode}
              scores={featuredScores}
              link={linkFeatured(featured)}
              isNext={featured === next}
              meeting={nearestMeeting(featured, sequence)}
              reset={usual && featured !== usual ? RESET_LABELS[kind] : null}
              earlier={sequence[place - 1]}
              later={sequence[place + 1]}
              onChoose={feature}
              scoreRef={scoreRef}
            />
          ) : pending ? (
            <AsyncState status="loading" label="Loading the next game" skeleton={<FeaturedGameSkeleton />} />
          ) : null}
          <p role="status" className="sr-only">{chosen ? describeGame(chosen) : ""}</p>
        </div>
        {results.length ? <RecentResults results={results} featuredCode={featured?.code} onChoose={feature} /> : null}
      </div>

      {results.length && ready ? (
        <MarginChart
          results={results}
          bars={bars}
          offset={choices.offset}
          reveal={choices.reveal}
          onPage={(offset) => update({ offset, reveal: null })}
          linkTo={linkFrom("team-margin", chartReturn)}
        />
      ) : null}

      {paired ? (
        <Switch
          label="Schedule"
          className="games-sides"
          value={side}
          onChange={(name) => update({ side: name })}
          choices={[
            { key: "up", label: countLabel("Upcoming", upcoming === null ? null : upcoming.length) },
            { key: "done", label: countLabel("Results", results.length) },
          ]}
        />
      ) : null}
      <div className={`games-columns ${paired ? "is-paired" : ""}`} hidden={!hasUpcoming && results.length === 0}>
        <div ref={observeUpcoming} className={`grid min-w-0 ${paired && side !== "up" ? "is-off" : ""}`} hidden={!hasUpcoming}>
          <Panel as="section" className="flex min-w-0 flex-col p-4">
            <div className="games-head">
              <h2 className="panel-title">Upcoming {upcoming ? <span className="games-count">{upcoming.length}</span> : null}</h2>
              {upcoming ? <span className="muted text-sm">Local time</span> : null}
            </div>
            {pending ? (
              <AsyncState status="loading" label="Loading the next games" skeleton={<GameRowsSkeleton />} />
            ) : upcoming === null ? (
              <AsyncState status="error" message="Could not load the next games." onRetry={schedule.retry} />
            ) : (
              <>
                <ul className="games-list">
                  {nextRows.map((entry) => (
                    <UpcomingRow
                      key={entry.code}
                      entry={entry}
                      seasonCode={seasonCode}
                      clubCode={clubCode}
                      scores={upcomingScores}
                      link={linkUpcoming(entry)}
                      isNext={entry === next}
                    />
                  ))}
                </ul>
                <ShowAll open={choices.upOpen} count={upcoming.length} noun="fixtures" onToggle={() => update({ upOpen: !choices.upOpen })} />
              </>
            )}
          </Panel>
        </div>
        {results.length ? (
          <Panel as="section" className={`flex min-w-0 flex-col p-4 ${paired && side !== "done" ? "is-off" : ""}`}>
            <div className="games-head">
              <h2 className="panel-title">Results <span className="games-count">{results.length}</span></h2>
              <Switch
                label="Results filter"
                className="is-plain"
                value={choices.filter}
                onChange={(filter) => update({ filter })}
                choices={RESULT_FILTERS.map(({ key, label }) => ({
                  key,
                  label: countLabel(label, key === "all" ? results.length : results.filter(({ outcome }) => outcome === key).length),
                }))}
              />
            </div>
            {filtered.length === 0 ? <EmptyText>No games match this filter.</EmptyText> : (
              <ul className="games-list">
                {firstRows(filtered, choices.doneOpen).map((entry) => <ResultRow key={entry.code} entry={entry} link={linkResult(entry)} />)}
              </ul>
            )}
            <ShowAll open={choices.doneOpen} count={filtered.length} noun="results" onToggle={() => update({ doneOpen: !choices.doneOpen })} />
          </Panel>
        ) : null}
      </div>

      {archive.length ? (
        <Panel as="section" className="p-4">
          <div className="games-head">
            <h2 className="panel-title">
              {archive.every(({ game }) => game.status === "cancelled") ? "Cancelled games" : "Not played"}{" "}
              <span className="games-count">{archive.length}</span>
            </h2>
          </div>
          <ul className="games-list">
            {firstRows(archive, choices.archiveOpen).map((entry) => (
              <GameRow key={entry.code} entry={entry} link={linkArchive(entry)}>
                <span className="stat-badge stat-badge-neutral">{entry.game.status === "cancelled" ? "Cancelled" : "Not played"}</span>
              </GameRow>
            ))}
          </ul>
          <ShowAll open={choices.archiveOpen} count={archive.length} noun="games" onToggle={() => update({ archiveOpen: !choices.archiveOpen })} />
        </Panel>
      ) : null}
    </div>
  );
}

// The Games tab for the chosen stage: the featured game beside the last five, every margin, then the schedule from both ends.
// `gamesQuery` is the club's whole season; `schedule` sorts its unplayed games (see `classifyTeamGames`), with `upcoming` null
// until the season's status is known, `failed` when that request failed and `retry` to ask again.
export default function TeamGamesSection({ gamesQuery, schedule, seasonCode, team, phaseCode, stageName }) {
  if (gamesQuery.isPending) return <AsyncState status="loading" label="Loading the games" skeleton={<TeamGamesSkeleton />} />;
  if (gamesQuery.isError) {
    return <AsyncState status="error" message="Could not load the games." onRetry={() => gamesQuery.refetch()} />;
  }
  // The team page says so itself when the club has games, but none in this stage.
  const games = (gamesQuery.data.games ?? []).filter((game) => game.phaseCode === phaseCode);
  if (games.length === 0) return <EmptyText>No games scheduled yet.</EmptyText>;
  return <Schedule games={games} schedule={schedule} seasonCode={seasonCode} team={team} stageName={stageName} />;
}
