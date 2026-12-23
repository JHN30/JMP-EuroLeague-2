import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { gamePath } from "../lib/pagePaths";
import { groupFor, inWindow } from "./gameDay";
import { useLiveScore } from "./useLive";
import { LiveMatch } from "./LiveMatch";

const order = ["Live", "Upcoming", "Awaiting update", "Finished", "Schedule changes"];

function Card({ remember, game, season, now, visible, fallback, onGroup }) {
  const eligible = inWindow(game, now);
  const score = useLiveScore(season, game.gameCode, eligible && visible);
  const view = eligible ? score : score?.phase === "final" && !game.played && game.status === "scheduled" ? score : undefined;
  const group = groupFor(game, view, now);
  const tip = view?.scheduled ? view.opensAt + 300_000 : Date.parse(game.scheduledAt);
  useLayoutEffect(() => {
    onGroup(game.gameCode, group, tip);
  }, [game.gameCode, group, tip, onGroup]);

  return (
    <Link onClick={event => remember(event, game.gameCode)} data-live-card={game.gameCode} to={gamePath(season, game)}
      state={{ fixtureFrom: { pathname: `/${season}/live` } }}
      className={`panel block min-w-0 overflow-hidden hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${group === "Live" ? "border-primary/60" : ""}`}>
      <LiveMatch game={game} view={view} now={now} showDate={fallback} />
    </Link>
  );
}

export default function LiveCards({ remember, games, season, now, fallback = false }) {
  const list = useRef(null);
  const [visible, setVisible] = useState(new Set());
  const [groups, setGroups] = useState({});
  const ids = games.map(g => g.gameCode).join(",");
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      setVisible(previous => {
        const next = new Set(previous);
        for (const entry of entries) {
          const code = Number(entry.target.dataset.liveCard);
          if (entry.isIntersecting) next.add(code);
          else next.delete(code);
        }
        return next;
      });
    });
    list.current.querySelectorAll("[data-live-card]").forEach(card => observer.observe(card));
    return () => observer.disconnect();
  }, [ids]);

  // Keep a single keyed set of links so changing group does not remount a subscriber.
  const onGroup = useCallback((code, group, tip) => {
    setGroups(previous => previous[code]?.group === group && previous[code].tip === tip
      ? previous : { ...previous, [code]: { group, tip } });
  }, []);
  const sections = fallback ? ["Upcoming round"] : order;
  return (
    <div ref={list} className="grid min-w-0 gap-3 lg:grid-cols-2 lg:gap-4">
      {sections.flatMap(group => {
        const rows = fallback ? games : games.filter(g => (groups[g.gameCode]?.group ?? groupFor(g, null, now)) === group);
        if (group === "Upcoming") {
          const start = g => groups[g.gameCode]?.tip ?? Date.parse(g.scheduledAt);
          rows.sort((a, b) => start(a) - start(b) || a.gameCode - b.gameCode);
        }
        return rows.map((game, i) => (
          <Fragment key={game.gameCode}>
            {i === 0 && (
              <h2 className="subhead col-span-full flex items-center gap-2 pt-2">
                {group}<span aria-hidden="true" className="badge badge-sm badge-neutral">{rows.length}</span>
              </h2>
            )}
            <Card key="match" remember={remember} game={game} season={season} now={now} visible={visible.has(game.gameCode)} fallback={fallback} onGroup={onGroup} />
          </Fragment>
        ));
      })}
    </div>
  );
}
