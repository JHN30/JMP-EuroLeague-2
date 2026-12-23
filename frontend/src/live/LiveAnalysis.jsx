import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import Dashboard from "./Dashboard";
import "./analysis.css";
import { OverviewTab } from "./components/OverviewTab";

const tabs = [
  { key: "dashboard", label: "Dashboard" },
  { key: "overview", label: "Overview" },
];

function Overview({ game, plays }) {
  const [now, setNow] = useState(Date.now);
  const start = Date.parse(game.schedule?.start);
  const counting = (game.phase === "waiting" || game.phase === "pregame") && start > now;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [counting]);
  return <OverviewTab game={game} plays={plays} reference={now} />;
}

export default function LiveAnalysis({ fixture, view, season }) {
  const [params, setParams] = useSearchParams();
  const active = tabs.find(tab => tab.key === params.get("tab"))?.key ?? "dashboard";
  function open(key) {
    const next = new URLSearchParams(params);
    if (key === "dashboard") next.delete("tab");
    else next.set("tab", key);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const teams = [fixture.localTeam, fixture.roadTeam];
  const game = {
    key: `E${season}:${fixture.gameCode}`,
    phase: "waiting",
    ...view,
    data: view?.data ?? {},
    sources: view?.sources ?? {},
    schedule: fixture.scheduledAt ? {
      start: view?.scheduled ? new Date(view.opensAt + 300_000).toISOString() : fixture.scheduledAt,
      tvCodes: teams.map(t => t?.tvCode || t?.clubCode),
      shortNames: teams.map(t => t?.abbreviatedName || t?.name),
    } : undefined,
  };
  const plays = game.data.playbyplay?.plays ?? [];
  return (
    <div className="live-analysis grid min-w-0 grid-cols-1 gap-3">
      <TabStrip ariaLabel="Live game" panelId="live-content" tabs={tabs} activeKey={active} onChange={open} level={1} scrolling />
      <TabPanel id="live-content" focusKey={active} scroll={false} className="min-w-0">
        {active === "dashboard" && <Dashboard game={game} plays={plays} tabs={tabs} open={open} />}
        {active === "overview" && <Overview game={game} plays={plays} />}
      </TabPanel>
    </div>
  );
}
