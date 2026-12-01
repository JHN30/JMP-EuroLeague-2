import { m } from "motion/react";
import { Link } from "react-router";
import Crest from "../lib/Crest";
import { cardHover, listContainer, listItem } from "../lib/motion";
import { teamPath } from "../lib/pagePaths";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { dateRangeLabel } from "../lib/phaseSummary";
import ShortLabel from "../lib/ShortLabel";
import { seasonStreaks } from "./seasonContext";

const MotionLink = m.create(Link);

// The cards in order; Hottest and Coldest now only while the season runs.
const CARDS = [
  { key: "winning", label: "Longest winning run", unit: ["win", "wins"] },
  { key: "losing", label: "Longest losing run", unit: ["loss", "losses"] },
  { key: "home", label: "Best home run", unit: ["home win", "home wins"] },
  { key: "road", label: "Best road run", unit: ["road win", "road wins"] },
  { key: "hot", label: "Hottest now", unit: ["win", "wins"] },
  { key: "cold", label: "Coldest now", unit: ["loss", "losses"] },
];

function StreakCard({ seasonCode, card, run }) {
  const { team } = run;
  return (
    <MotionLink
      to={teamPath(seasonCode, { clubCode: team.clubCode, name: team.name })}
      className="kpi-chip kpi-chip-link"
      variants={listItem}
      {...cardHover}
    >
      <div className="kpi-chip-body">
        <span className="label">{card.label}</span>
        <span className="name">
          <ShortLabel short={team.tvCode ?? team.clubCode} full={team.abbreviatedName ?? team.name ?? team.clubCode} />
        </span>
        <span className="value">
          {run.length} <span className="muted text-sm font-normal">{run.length === 1 ? card.unit[0] : card.unit[1]}</span>
        </span>
        <span className="muted text-xs">{dateRangeLabel(run.from, run.to)}</span>
      </div>
      <Crest url={team.crestUrl} animate={false} className="kpi-chip-image" />
    </MotionLink>
  );
}

// The season's runs from its played games: the longest winning and losing runs, the best home and road runs and, while the season
// runs, the longest current ones. Each card opens its club.
export default function SeasonStreaks({ seasonCode, playedGames, inProgress }) {
  const streaks = seasonStreaks(playedGames, { inProgress });
  const cards = CARDS.filter((card) => streaks[card.key]);

  return (
    <Panel as="section" className="p-4">
      <PanelHeader compact kicker="RUNS" title="Streaks of the season" />
      {cards.length === 0 ? (
        <p className="muted text-sm">No played games yet this season.</p>
      ) : (
        <m.div
          className={`season-streaks grid grid-cols-2 gap-3 sm:gap-4 ${cards.length > 4 ? "lg:grid-cols-3 2xl:grid-cols-6" : "lg:grid-cols-4"}`}
          role="group"
          aria-label="Streaks of the season"
          variants={listContainer}
          initial="hidden"
          animate="show"
        >
          {cards.map((card) => <StreakCard key={card.key} seasonCode={seasonCode} card={card} run={streaks[card.key]} />)}
        </m.div>
      )}
    </Panel>
  );
}
