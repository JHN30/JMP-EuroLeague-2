import { useRef, useState } from "react";
import { Link } from "react-router";
import IconChevronDown from "@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import { formatDate } from "../lib/format";
import { groupedStageCodes, ordinal } from "../lib/seasonFormat";
import { nameParts } from "../lib/playerName";
import { gamePath } from "../lib/pagePaths";
import { isForfeit } from "../lib/forfeit";
import { eliminationStageLabel } from "../postseason/eliminationBracket";
import Panel from "../lib/Panel";
import OverviewScore from "./OverviewScore";

const DUEL_POINTS = 25;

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

  const order = ["Biggest comeback", "Highest-scoring game", "Biggest upset", "Scorers' duel", "Closest game", "Most overtimes", "Biggest blowout", "Lowest-scoring game"];
  return [...chosen.values()].sort((a, b) => order.indexOf(a.tag) - order.indexOf(b.tag));
}


function Highlight({ seasonCode, pick, featured, format, groups }) {
  const { game, tag, shared, detail, combined, margin, deficit } = pick;
  const winner = game.localScore > game.roadScore ? game.localTeam : game.roadTeam;
  const round = game.roundName ?? (game.roundNumber ? "Round " + game.roundNumber : "");
  const group = (game.phaseCode !== "RS" || groups.has("RS")) && game.groupName;
  const context = eliminationStageLabel(format, game) ?? [group, round].filter(Boolean).join(" · ");
  const description = tag === "Biggest comeback" && winner?.abbreviatedName
    ? winner.abbreviatedName + " rallied from " + deficit + " down"
    : detail ?? (tag.includes("scoring") ? combined + " combined points" : margin + "-point margin");
  const date = [context, formatDate(game.scheduledAt)].filter(Boolean).join(" · ");
  return (
    <Link to={gamePath(seasonCode, game)} className={featured ? "big-match" : "match-row"}>
      <span className="match-description">
        <span className="match-tag">{tag}</span>
        <span>{description}{tag === "Biggest upset" && (format?.status === "completed" ? " · Final standings" : " · Current standings")}</span>
        {shared > 0 && <small>Shared with {shared} other {shared === 1 ? "game" : "games"}</small>}
      </span>
      <OverviewScore game={game} />
      <small className="match-date">{date}</small>
      {featured ? <span className="panel-link">Box score →</span> : <IconChevronRight size={16} aria-hidden />}
    </Link>
  );
}

export default function DefiningGames({ seasonCode, playedGames, standings, format }) {
  const [expanded, setExpanded] = useState(false);
  const more = useRef(null);
  const toggle = useRef(null);
  const picks = pickDefiningGames(playedGames, standings);
  const groups = groupedStageCodes(format);
  const count = format?.status === "completed" ? 2 : 1;
  const limit = count + 3;
  const show = (pick, index) => (
    <Highlight key={pick.game.gameCode} seasonCode={seasonCode} pick={pick} featured={index < count} format={format} groups={groups} />
  );
  function change() {
    if (expanded) toggle.current.focus();
    setExpanded(!expanded);
    if (!expanded) requestAnimationFrame(() => more.current?.querySelector("a")?.focus());
  }
  return (
    <Panel as="section" id="games" className="matches">
      <div className="match-heading">
        <h2>Defining games</h2>
        <Link className="panel-link" to={`/${seasonCode}/games`}>All games →</Link>
      </div>
      {!picks.length ? <p className="muted p-4">No played games yet this season.</p> : (
        <>
          <div className={"game-body" + (count === 2 ? " double" : "")}>
            {picks.slice(0, count).map(show)}
            {picks.length > count && <div className="remaining">{picks.slice(count, limit).map(pick => show(pick, count))}</div>}
          </div>
          {picks.length > limit && (
            <>
              <button type="button" ref={toggle} className="more" aria-controls="other-games" aria-expanded={expanded} onClick={change}>
                <span>{expanded ? "Show fewer games" : "Show all " + picks.length + " highlights"}</span>
                <IconChevronDown size={16} aria-hidden />
              </button>
              <div id="other-games" ref={more} inert={!expanded}>
                <div>{picks.slice(limit).map(pick => show(pick, count))}</div>
              </div>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
