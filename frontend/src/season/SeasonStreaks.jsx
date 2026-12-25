import { m } from "motion/react";
import { Link } from "react-router";
import Crest from "../lib/Crest";
import { listContainer, listItem } from "../lib/motion";
import { teamPath } from "../lib/pagePaths";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { dateRangeLabel } from "../lib/phaseSummary";
import { seasonStreaks } from "./seasonContext";

const MotionLink = m.create(Link);

// The cards in order; Hottest and Coldest now only while the season runs.
const CARDS = [
  { key: "winning", label: "Longest winning run" },
  { key: "losing", label: "Longest losing run" },
  { key: "home", label: "Best home run" },
  { key: "road", label: "Best road run" },
  { key: "hot", label: "Hottest now" },
  { key: "cold", label: "Coldest now" },
];

export default function SeasonStreaks({ seasonCode, playedGames, inProgress }) {
  const streaks = seasonStreaks(playedGames, { inProgress });
  const cards = CARDS.filter((card) => streaks[card.key]);

  return (
    <Panel as="section" className="flex flex-col p-4">
      <PanelHeader compact title="Streaks" trailing={<small>All phases</small>} />
      {!cards.length ? <p className="muted">No played games yet this season.</p> : (
        <m.ul aria-label="Streaks of the season" variants={listContainer} initial="hidden" animate="show" className="flex flex-1 flex-col">
          {cards.map(({ key, label }) => {
            const { team, length, from, to } = streaks[key];
            const loss = key === "losing" || key === "cold";
            return (
              <m.li key={key} variants={listItem} className="flex flex-1 border-t border-base-300">
                <MotionLink to={teamPath(seasonCode, team)} className="board-row-link flex flex-1 items-center gap-3 py-2">
                  <Crest url={team.crestUrl} className="h-8 w-8 shrink-0" animate={false} />
                  <span>
                    <strong>{team.abbreviatedName ?? team.name ?? team.clubCode}</strong>
                    <small className="block">{label} · {dateRangeLabel(from, to)}</small>
                  </span>
                  <b className={`stat-value ml-auto text-2xl ${loss ? "text-error" : "text-success"}`}>{length}{loss ? "L" : "W"}</b>
                </MotionLink>
              </m.li>
            );
          })}
        </m.ul>
      )}
    </Panel>
  );
}
