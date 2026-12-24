import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { formatDayHeading, localDayKey } from "../lib/format";
import { gamePath } from "../lib/pagePaths";
import { groupFor, scoreWindow, sharedContext } from "./gameDay";
import { useLiveScore } from "./useLive";
import { LiveMatch } from "./LiveMatch";
import "./live-list.css";

// Only visible games request scores. A game past tip must get a chance to confirm before later fixtures.
const order = ["Live", "Awaiting update", "Upcoming", "Finished", "Schedule changes"];

function Card({ remember, game, season, now, visible, onGroup, solo, showContext }) {
  const view = useLiveScore(season, game, scoreWindow(game, now), visible);
  const group = groupFor(game, view, now);
  const tip = view?.scheduled ? view.opensAt + 300_000 : Date.parse(game.scheduledAt);
  useLayoutEffect(() => {
    onGroup?.(game.gameCode, group, tip);
  }, [game.gameCode, group, tip, onGroup]);

  return (
    <Link onClick={event => remember(event, game.gameCode)} data-live-card={game.gameCode} to={gamePath(season, game)}
      state={{ fixtureFrom: { pathname: `/${season}/live` } }}
      className={`live-fixture ${solo ? "col-span-full" : ""} ${group === "Live" ? "is-live" : ""}`}>
      <LiveMatch game={game} view={view} now={now} showContext={showContext} />
    </Link>
  );
}

function Heading({ title, games, shared }) {
  return (
    <div className="col-span-full flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-2">
      <h2 className="panel-title flex items-center gap-2">
        {title}<span aria-hidden="true" className="badge badge-sm badge-neutral font-sans">{games.length}</span>
      </h2>
      {shared && <span className="muted text-sm font-semibold">{shared}</span>}
    </div>
  );
}

function DatedGames({ games, title, card }) {
  const days = Map.groupBy(games, game => localDayKey(game.scheduledAt));
  const shared = sharedContext(games);
  return (
    <>
      <Heading title={title} games={games} shared={shared} />
      {Array.from(days, ([day, rows]) => (
        <section key={day} className={`panel min-w-0 self-start ${days.size === 1 ? "col-span-full" : ""}`}>
          <h3 className="subhead border-b border-base-300 px-4 py-3">{formatDayHeading(rows[0].scheduledAt)}</h3>
          {rows.map(game => card(game, !shared))}
        </section>
      ))}
    </>
  );
}

function groupRows(games, groups, now, tabOrder) {
  const group = game => groups[game.gameCode]?.group ?? groupFor(game, null, now);
  const tip = game => groups[game.gameCode]?.tip ?? Date.parse(game.scheduledAt);
  const rows = [...games].sort((a, b) => {
    if (tabOrder) return tabOrder.indexOf(a.gameCode) - tabOrder.indexOf(b.gameCode);
    const diff = order.indexOf(group(a)) - order.indexOf(group(b));
    return diff || (group(a) === "Upcoming" ? tip(a) - tip(b) || a.gameCode - b.gameCode : 0);
  });
  // While tabbing, the status still updates in place. Label adjacent runs with their current state.
  // Unconfirmed games stay in the same list as later tips, without implying they are live.
  const schedule = rows.some(game => group(game) === "Awaiting update") ? "Today" : "Upcoming";
  const sections = [];
  for (const game of rows) {
    const state = group(game);
    const title = state === "Awaiting update" || state === "Upcoming" ? schedule : state;
    if (sections.at(-1)?.title !== title) sections.push({ title, games: [] });
    sections.at(-1).games.push(game);
  }
  return sections;
}

export default function LiveCards({ remember, games, season, now, fallback = false, recent = false, todayContext }) {
  const list = useRef(null);
  const anchor = useRef(null);
  const [visible, setVisible] = useState(new Set());
  const [groups, setGroups] = useState({});
  const [tabOrder, setTabOrder] = useState(null);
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

  const onGroup = useCallback((code, group, tip) => {
    // Anchor the reader's first visible row across a batch of moves, below the sticky navigation.
    if (!anchor.current && list.current && window.scrollY > 0) {
      const top = document.querySelector(".app-nav")?.getBoundingClientRect().bottom ?? 0;
      const inView = node => {
        const rect = node.getBoundingClientRect();
        return rect.bottom > top && rect.top < window.innerHeight;
      };
      const focused = list.current.querySelector("[data-live-card]:focus-visible");
      const row = focused && inView(focused) ? focused : [...list.current.querySelectorAll("[data-live-card]")].find(inView);
      if (row) anchor.current = { row, y: row.getBoundingClientRect().top };
    }
    setGroups(previous => previous[code]?.group === group && previous[code].tip === tip
      ? previous : { ...previous, [code]: { group, tip } });
  }, []);

  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    if (saved?.row.isConnected) {
      window.scrollBy({ top: saved.row.getBoundingClientRect().top - saved.y, behavior: "instant" });
    }
  }, [groups]);

  const dated = fallback || recent;
  const sections = dated ? [] : groupRows(games, groups, now, tabOrder);
  const card = (game, showContext, solo) => (
    <Card key={game.gameCode} game={game} remember={remember} season={season} now={now}
      visible={visible.has(game.gameCode)} onGroup={dated ? undefined : onGroup} showContext={showContext} solo={solo} />
  );

  // Keep one flat keyed set of links so regrouping does not remount a score subscriber.
  return (
    <div ref={list} className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2"
      onFocus={event => {
        if (!dated && !tabOrder && event.target.matches(":focus-visible")) {
          setTabOrder(sections.flatMap(section => section.games.map(game => game.gameCode)));
        }
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setTabOrder(null);
      }}>
      {dated ? <DatedGames games={games} title={fallback ? "Upcoming round" : "Recent games"} card={card} />
        : sections.flatMap(section => {
          const shared = todayContext || sharedContext(section.games);
          return section.games.map((game, i) => (
            <Fragment key={game.gameCode}>
              {i === 0 && <Heading {...section} shared={!todayContext && shared} />}
              {card(game, !shared, i === section.games.length - 1 && i % 2 === 0)}
            </Fragment>
          ));
        })}
    </div>
  );
}
