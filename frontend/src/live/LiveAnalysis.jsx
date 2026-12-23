import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { BoxScoreTab } from "./components/BoxScoreTab";
import { TeamComparisonTab } from "./components/TeamComparisonTab";
import { PlayByPlayTab } from "./components/PlayByPlayTab";
import { NO_PBP_FILTER } from "./lib/pbp";
import { periodNumber } from "./lib/quarters";
import { GameFlowTab } from "./components/GameFlowTab";
import { Shooting } from "./components/ShootingTab";
import { RotationsTab } from "./components/RotationsTab";
import Dashboard from "./Dashboard";
import "./analysis.css";
import { OverviewTab } from "./components/OverviewTab";

const tabs = [
  { key: "dashboard", label: "Dashboard" },
  { key: "overview", label: "Overview" },
  { key: "box-score", label: "Box score" },
  { key: "game-flow", label: "Game flow" },
  { key: "rotations", label: "Rotations" },
  { key: "comparison", label: "Team comparison" },
  { key: "shooting", label: "Shooting" },
  { key: "play-by-play", label: "Play-by-play" },
];

function Overview({ game, plays, open, position }) {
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
  return <OverviewTab game={game} plays={plays} reference={position ?? now} onCompare={() => open("comparison")} />;
}

export default function LiveAnalysis({ fixture, view, season, position }) {
  const [shooting, setShooting] = useState("Zones");
  const [filter, setFilter] = useState(NO_PBP_FILTER);
  const { state } = useLocation();
  const [team, setTeam] = useState(0);
  const [boxView, setBoxView] = useState("Traditional");
  const [params, setParams] = useSearchParams();
  const active = tabs.find(tab => tab.key === params.get("tab"))?.key ?? "dashboard";
  function open(key) {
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
  const teams = [fixture.localTeam, fixture.roadTeam];
  const game = {
    key: `E${season.slice(-4)}:${fixture.gameCode}`,
    phase: "waiting",
    ...view,
    data: { ...view?.data, playbyplay: ordered },
    sources: view?.sources ?? {},
    schedule: fixture.scheduledAt ? {
      start: view?.scheduled ? new Date(view.opensAt + 300_000).toISOString() : fixture.scheduledAt,
      tvCodes: teams.map(t => t?.tvCode || t?.clubCode),
      shortNames: teams.map(t => t?.abbreviatedName || t?.name),
    } : undefined,
  };
  const box = game.data.boxscore;
  const behind = box && game.score && box.some((side, i) => side.totals.points !== game.score[i]);
  const boxDelayed = behind || ["blocked", "error", "empty"].includes(game.sources.boxscore?.status);
  const plays = game.data.playbyplay?.plays ?? [];
  return (
    <div className="live-analysis grid min-w-0 grid-cols-1 gap-3">
      <TabStrip ariaLabel="Live game" panelId="live-content" tabs={tabs} activeKey={active} onChange={open} level={1} scrolling />
      <TabPanel id="live-content" focusKey={active} scroll={false} className="min-w-0">
        {boxDelayed && <p role="status" className="mb-2 text-sm font-semibold text-warning">
          Box score updates delayed. {box ? "Showing the last reported figures." : "Waiting for figures."}
        </p>}
        {["game-flow", "play-by-play", "rotations"].includes(active) && ["error", "blocked", "empty"].includes(game.sources.playbyplay?.status) &&
          <p role="status" className="mb-2 text-sm text-warning">Play-by-play updates delayed.</p>}
        {active === "rotations" && <RotationsTab game={game} plays={plays} />}
        {active === "shooting" && <Shooting game={game} view={shooting} onView={setShooting} />}
        {active === "game-flow" && <GameFlowTab game={game} plays={plays} />}
        {active === "play-by-play" && <PlayByPlayTab game={game} filter={filter} onFilter={setFilter} />}
        {active === "comparison" && <TeamComparisonTab game={game} />}
        {active === "box-score" && <BoxScoreTab game={game} team={team} onTeam={setTeam} view={boxView} onView={setBoxView} />}
        {active === "dashboard" && <Dashboard shooting={shooting} onShooting={setShooting} game={game} plays={plays} tabs={tabs} open={open} />}
        {active === "overview" && <Overview position={position} game={game} plays={plays} open={open} />}
      </TabPanel>
    </div>
  );
}
