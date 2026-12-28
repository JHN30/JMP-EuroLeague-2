import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowsExchange, IconChartBar, IconChartLine, IconChevronDown, IconClipboardList,
  IconLayoutDashboard, IconListDetails, IconTarget, IconUsersGroup,
} from "@tabler/icons-react";
import { useLocation, useSearchParams } from "react-router";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { BoxScoreTab } from "./components/BoxScoreTab";
import { TeamComparisonTab } from "./components/TeamComparisonTab";
import { PlayByPlayTab } from "./components/PlayByPlayTab";
import { NO_PBP_FILTER } from "./lib/pbp";
import { hasFinalPlay, historyGaps, lastScoringPlay } from "./lib/scoring";
import { periodNumber } from "./lib/quarters";
import { freshFor, lagging, missingFeeds } from "./lib/sources";
import { GameFlowTab } from "./components/GameFlowTab";
import { Shooting } from "./components/ShootingTab";
import { RotationsTab } from "./components/RotationsTab";
import Dashboard from "./Dashboard";
import { LiveScoreboard } from "./LiveScoreboard";
import "./analysis.css";
import { OverviewTab } from "./components/OverviewTab";

const tabs = [
  { key: "dashboard", label: "Dashboard", icon: IconLayoutDashboard },
  { key: "overview", label: "Overview", icon: IconClipboardList },
  { key: "box-score", label: "Box score", icon: IconChartBar },
  { key: "game-flow", label: "Game flow", icon: IconChartLine },
  { key: "rotations", label: "Rotations", icon: IconUsersGroup },
  { key: "comparison", label: "Team comparison", icon: IconArrowsExchange },
  { key: "shooting", label: "Shooting", icon: IconTarget },
  { key: "play-by-play", label: "Play-by-play", icon: IconListDetails },
];

const viewChoices = tabs.map(({ key, label, icon: Icon }) => ({
  key,
  label: <><Icon size={18} aria-hidden />{label}</>,
}));

// Keep the switcher inside the scoreboard so it also travels into fullscreen. Once the score is pinned, the same button moves
// into the bar (dashboard.css), so it never loses focus or its open menu.
function GameViews({ active, open }) {
  const id = useId();
  const menu = useRef(null);
  return (
    <>
      <button type="button" className="jump game-views-trigger" popoverTarget={id}>
        Game views <IconChevronDown size={16} aria-hidden />
      </button>
      <div ref={menu} id={id} popover="auto" className="game-views"
        onToggle={event => {
          if (event.newState !== "open") return;
          const panel = event.currentTarget;
          const selected = panel.querySelector('[aria-selected="true"]');
          selected.focus({ preventScroll: true });
          // A landscape phone fits only part of the menu.
          panel.scrollTop = selected.offsetTop + selected.offsetHeight + 5 - panel.clientHeight;
        }}
        onBlur={event => {
          const next = event.relatedTarget;
          const panel = event.currentTarget;
          if (next && next.popoverTargetElement !== panel && !panel.contains(next)) panel.hidePopover();
        }}>
        <TabStrip ariaLabel="Live game" panelId="live-content" tabs={viewChoices} activeKey={active}
          onChange={key => {
            menu.current.hidePopover();
            if (key !== active) open(key);
          }} />
      </div>
    </>
  );
}

function Overview({ game, plays, open, position, quartersShown }) {
  const [now, setNow] = useState(Date.now);
  const start = Date.parse(game.schedule?.start);
  const counting = position == null && (game.phase === "waiting" || game.phase === "pregame") && start > now;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [counting]);
  return <OverviewTab game={game} plays={plays} reference={position ?? now} onCompare={() => open("comparison")} quartersShown={quartersShown} />;
}

// Feeds arrive separately, so a basket can reach one a few seconds before another. A feed ahead of the score is not late.
// Only the same reported points staying behind it for a whole window mean that a feed's updates have stopped.
function useStuck(view, reported) {
  const behind = reported && view.score && reported.some((points, i) => points !== view.score[i]) &&
    reported[0] + reported[1] <= view.score[0] + view.score[1];
  const mismatch = behind ? reported.join("-") : null;
  const [gap, setGap] = useState(null);
  if (mismatch !== (gap?.mismatch ?? null)) setGap(mismatch && { mismatch, since: view.validAt });
  return !!mismatch && (view.done || Date.parse(view.validAt) - Date.parse(gap?.since) > freshFor(view.phase));
}

export default function LiveAnalysis({ fixture, view, season, position, started, scoreboard, back }) {
  const [shooting, setShooting] = useState("Zones");
  const [feedSide, setFeedSide] = useState(null);
  const [court, setCourt] = useState(0);
  const [filter, setFilter] = useState(NO_PBP_FILTER);
  const { state } = useLocation();
  const [team, setTeam] = useState(0);
  const [boxView, setBoxView] = useState("Traditional");
  const [params, setParams] = useSearchParams();
  const active = tabs.find(tab => tab.key === params.get("tab"))?.key ?? "dashboard";
  // A game in play has the live scoreboard: full on the Dashboard, compact over the other views. Every other state keeps the
  // page's own scoreboard and tab strip.
  const live = !!back && view?.phase === "in-progress" &&
    !!view.score && Object.keys(view.data ?? {}).length > 0 && !view.scheduled && !view.done && !view.delayed;
  const integrated = live && active === "dashboard";
  const landing = useRef(null);
  // The new view has to be on the page before it can be aligned.
  useLayoutEffect(() => {
    const target = landing.current;
    landing.current = null;
    const content = document.getElementById("live-content");
    if (target === "content") content.scrollIntoView({ block: "start", behavior: "instant" });
    // A view too short to reach the bar would stop halfway up the scoreboard.
    const short = target === "content" && content.getBoundingClientRect().top > parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 1;
    if (target === "top" || short) window.scrollTo({ top: 0, behavior: "instant" });
  }, [active]);
  function open(key, side) {
    if (key === "shooting" && side != null) setCourt(side);
    if (key === "box-score" && side != null) setTeam(side);
    if (document.fullscreenElement?.classList.contains("game-dashboard")) document.exitFullscreen();
    // Once a view has scrolled under the pinned score, the next one starts right below the bar. Before that the page stays
    // where it is. The Dashboard has a scoreboard of its own, so moving to or from it returns to that.
    if (back && key !== active) {
      const bar = document.querySelector("[data-pinned-score]")?.getBoundingClientRect().bottom;
      const deep = live && key !== "dashboard" && bar &&
        (integrated || document.getElementById("live-content").getBoundingClientRect().top < bar + 16);
      landing.current = deep ? "content" : live && !integrated && key !== "dashboard" ? null : "top";
    }
    const next = new URLSearchParams(params);
    if (key === "dashboard") next.delete("tab");
    else next.set("tab", key);
    setParams(next, { replace: true, state, preventScrollReset: true });
  }
  // The provider can insert a corrected event for an earlier quarter after a period break.
  const feed = view?.data?.playbyplay;
  const ordered = useMemo(() => feed && ({
    ...feed,
    plays: [...feed.plays].sort((a, b) => periodNumber(a.period) - periodNumber(b.period) || a.order - b.order),
  }), [feed]);
  const plays = ordered?.plays ?? [];
  const missingEnd = view?.phase === "final" && !hasFinalPlay(plays, view.score);
  const gaps = useMemo(() => ordered && historyGaps(ordered.plays).size > 0, [ordered]);
  const boxStuck = useStuck(view, view?.data?.boxscore?.map(side => side.totals.points));
  const playsStuck = useStuck(view, feed && (lastScoringPlay(plays)?.score ?? [0, 0]));
  const teams = [fixture.localTeam, fixture.roadTeam];
  // Plays can arrive before Header. Match permanent club codes, never TV labels.
  const header = view?.data?.header;
  const clubs = {
    home: header?.home || teams[0]?.name || "Home",
    away: header?.away || teams[1]?.name || "Away",
    homeCode: header?.homeCode || teams[0]?.clubCode,
    awayCode: header?.awayCode || teams[1]?.clubCode,
    tvCodes: teams.map((t, i) => header?.tvCodes?.[i] || t?.tvCode || t?.clubCode),
  };
  // A held score can be newer than the Header that came with the details. Its clock wins, and the older
  // Header's elapsed time no longer says which period ended.
  const situation = header && {
    score: view.score ?? header.score, period: view.period ?? header.period, clock: view.clock ?? header.clock,
  };
  const current = header && situation.period === header.period && situation.clock === header.clock;
  const known = header && { ...header, ...clubs, ...situation, elapsed: view.elapsed ?? (current ? header.elapsed : "") };
  const game = {
    key: `E${season.slice(-4)}:${fixture.gameCode}`,
    phase: "waiting",
    ...view,
    clubs,
    // Enough to match plays and shots to a team without the Header's other facts.
    sides: known ?? (clubs.homeCode && clubs.awayCode && clubs.homeCode !== clubs.awayCode ? clubs : undefined),
    data: {
      ...view?.data,
      header: known,
      playbyplay: ordered,
    },
    // Lists show whatever plays arrived. Anything that needs every play since tip-off checks this first.
    partial: missingEnd || gaps,
    playsLate: playsStuck || (!!view && lagging(view, "playbyplay")),
    sources: view?.sources ?? {},
    schedule: fixture.scheduledAt ? {
      start: view?.scheduled ? new Date(view.opensAt + 300_000).toISOString() : fixture.scheduledAt,
      tvCodes: teams.map(t => t?.tvCode || t?.clubCode),
      shortNames: teams.map(t => t?.abbreviatedName || t?.name),
    } : undefined,
  };
  // Once a game is on, an empty panel would claim that nothing has happened. Say which feed is absent instead.
  const playing = game.phase !== "pregame" && (started || ["in-progress", "finalizing", "final"].includes(game.phase));
  const missing = playing ? missingFeeds({ ...game, data: view?.data ?? {} }) : {};
  game.missing = missing;
  const nothing = playing && !Object.keys(view?.data ?? {}).length;
  const absent = missing[{ "box-score": "boxscore", comparison: "boxscore", shooting: "points", "game-flow": "playbyplay", "play-by-play": "playbyplay" }[active]]
    ?? (active === "rotations" ? missing.boxscore ?? missing.playbyplay : undefined);

  const box = game.data.boxscore;
  const boxNote = box && (boxStuck || lagging(game, "boxscore")) && "Box score updates delayed. Showing the last reported figures.";
  const notes = nothing || absent || active === "dashboard" ? [] : [
    game.partial && "Some plays are missing. Full-game statistics are limited.",
    ["overview", "box-score", "rotations", "comparison"].includes(active) && boxNote,
    ["game-flow", "play-by-play", "rotations"].includes(active) && feed && game.playsLate && "Play-by-play updates delayed.",
  ].filter(Boolean);
  const views = <GameViews active={active} open={open} />;
  return (
    <div className={`live-analysis grid min-w-0 grid-cols-1 gap-3 ${integrated ? "live-game-view" : live ? "live-detail-view" : ""}`}>
      {live && !integrated && (
        <div className="live-header">
          <LiveScoreboard compact game={game} fixture={fixture} season={season} plays={plays} back={back} views={views} notes={notes}
            title={tabs.find(tab => tab.key === active).label} />
        </div>
      )}
      {!live && scoreboard}
      {!live && (
        <div className="game-tools">
          <TabStrip ariaLabel="Live game" panelId="live-content" tabs={tabs} activeKey={active} onChange={open} level={1} scrolling />
        </div>
      )}
      <TabPanel id="live-content" focusKey={active} scroll={false} className="min-w-0">
        {nothing || absent ? <p role="status" className="panel p-5 text-center text-sm">
          {!nothing ? absent : game.done ? "Game stats unavailable." : game.delayed ? "Waiting for game stats." : "Loading game stats…"}
        </p> : <>
        {notes.map(note => <p role="status" key={note} className="mb-2 text-sm text-warning">{note}</p>)}
        {active === "rotations" && <RotationsTab game={game} plays={plays} />}
        {active === "shooting" && <Shooting team={court} onTeam={setCourt} game={game} boxLate={!!boxNote} view={shooting} onView={setShooting} />}
        {active === "game-flow" && <GameFlowTab game={game} plays={plays} boxNote={boxNote} />}
        {active === "play-by-play" && <PlayByPlayTab game={game} filter={filter} onFilter={setFilter} />}
        {active === "comparison" && <TeamComparisonTab game={game} />}
        {active === "box-score" && <BoxScoreTab game={game} team={team} onTeam={setTeam} view={boxView} onView={setBoxView} />}
        {active === "dashboard" && <Dashboard back={back} views={views} feedSide={feedSide} setFeedSide={setFeedSide} court={court} setCourt={setCourt}
          fixture={fixture} integrated={integrated} season={season} shooting={shooting} onShooting={setShooting} game={game} plays={plays} tabs={tabs} open={open} boxNote={boxNote} />}
        {active === "overview" && <Overview position={position} game={game} plays={plays} open={open} quartersShown={live} />}
        </>}
      </TabPanel>
    </div>
  );
}
