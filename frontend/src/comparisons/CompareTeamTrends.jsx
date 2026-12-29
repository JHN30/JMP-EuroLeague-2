import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import IconChevronDown from "@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs";
import IconArrowUpRight from "@tabler/icons-react/dist/esm/icons/IconArrowUpRight.mjs";
import { getSeasonStandings, getTeamGames } from "../lib/api";
import { gamePath } from "../lib/pagePaths";
import { shortTeamName } from "../games/gameUtils";
import AsyncState from "../lib/AsyncState";
import Crest from "../lib/Crest";
import { isForfeit } from "../lib/forfeit";
import { TrendsSkeleton } from "./CompareSkeleton";
import useClubEntities from "./useClubEntities";
import TrendCharts from "./TrendCharts";
import { average, formatTrend, record } from "./trendMath";

const GAMES_LIMIT = 100;

function clubSide(entity, data, phaseCode) {
  const games = data.games
    .filter((game) => game.played && game.phaseCode === phaseCode && game.localScore != null && game.roadScore != null)
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
    .map((game) => {
      const home = game.localTeam?.clubCode === entity.id;
      const own = home ? game.localScore : game.roadScore;
      const other = home ? game.roadScore : game.localScore;
      const opponent = home ? game.roadTeam : game.localTeam;
      const forfeit = isForfeit(game);
      return {
        ...game, home, own, other, opponent, forfeit, won: own > other,
        scored: forfeit ? null : own, allowed: forfeit ? null : other, margin: forfeit ? null : own - other,
      };
    });
  return { id: entity.id, label: entity.label, short: entity.tvCode ?? entity.id, image: entity.crestUrl, games };
}

function GameTypes({ sides, standings }) {
  const ranked = (standings.data?.standings ?? []).filter((row) => row.basic?.position);
  const grouped = new Set(ranked.map((row) => row.groupName)).size > 1;
  const cut = Math.ceil(ranked.length / 2);
  const ranks = new Map(ranked.map((row) => [row.clubCode, row.basic.position]));
  const rows = [
    ["Home", (game) => game.home],
    ["Away", (game) => !game.home],
    ["Close games (5 or fewer)", (game) => game.margin != null && Math.abs(game.margin) <= 5],
    ["Decided by 15+", (game) => Math.abs(game.margin) >= 15],
  ];
  if (cut && !grouped) {
    rows.push(
      [`Against the top ${cut}`, (game) => ranks.get(game.opponent?.clubCode) <= cut],
      [`Against the bottom ${ranked.length - cut}`, (game) => ranks.get(game.opponent?.clubCode) > cut],
    );
  }

  return (
    <section className="panel phase-panel" aria-label="Game types">
      <h2 className="panel-title">Phase splits</h2>
      <table>
        <thead><tr><th scope="col">Record · Margin</th>{sides.map((side) => <th key={side.id} scope="col">{side.short}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, matches]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {sides.map((side) => {
                const games = side.games.filter(matches);
                const margin = average(games.map((game) => game.margin));
                return <td key={side.id}>{record(games)}{games.length > 0 && <small>{formatTrend(margin, "margin")}</small>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <small>Average margin per game. Forfeits count only in records.</small>
      {standings.isError ? (
        <AsyncState status="error" compact message="Could not load opponent ranks." onRetry={() => standings.refetch()} />
      ) : (
        <small>{standings.isPending ? "Loading opponent ranks…" : grouped ? "Separate groups have no shared ranking." :
          cut ? "Opponent groups use regular-season standings." : "Opponent ranks are unavailable."}</small>
      )}
    </section>
  );
}

// Use per-game margins so playing the same opponent twice doesn't double the weight of that side.
function sharedOpponents(sides) {
  const map = new Map();
  sides.forEach((side, index) => {
    for (const game of side.games) {
      const code = game.opponent?.clubCode;
      if (!code || game.forfeit || sides.some((club) => club.id === code)) continue;
      if (!map.has(code)) map.set(code, { code, opponent: game.opponent, meetings: [[], []] });
      map.get(code).meetings[index].push(game);
    }
  });
  return [...map.values()]
    .filter(({ meetings }) => meetings.every((games) => games.length))
    .map((row) => {
      const margins = row.meetings.map((games) => average(games.map((game) => game.margin)));
      return { ...row, margins, gap: margins[0] - margins[1] };
    })
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}

function CommonOpponents({ sides, seasonCode }) {
  const [all, setAll] = useState(false);
  const rows = sharedOpponents(sides);
  return (
    <section className="panel phase-panel" aria-label="Common opponents">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="panel-title">Common opponents</h2>
        <small>{rows.length} shared</small>
      </div>
      {!rows.length ? <p>These clubs have not played the same opponent in this phase.</p> : (
        <>
          <div className="opponent-head" data-testid="common-summary">
            <span>Higher avg. margin</span>
            {sides.map((side, i) => (
              <strong key={side.id}>{side.short} · {rows.filter(({ gap }) => i === 0 ? gap > 0 : gap < 0).length}</strong>
            ))}
          </div>
          {rows.slice(0, all ? rows.length : 5).map(({ opponent, code, meetings, margins }) => (
            <details key={code}>
              <summary>
                <span><Crest url={opponent.crestUrl} className="size-7" />{shortTeamName(opponent)}</span>
                {margins.map((value, i) => (
                  <b key={sides[i].id} className={value === 0 ? "" : value > 0 ? "win" : "loss"}>
                    <span className="sr-only">{sides[i].label} average margin </span>{formatTrend(value, "margin", { exact: true })}
                  </b>
                ))}
                <IconChevronDown aria-hidden="true" size={16} />
              </summary>
              {meetings.map((games, i) => games.map((game) => (
                <Link key={game.gameCode} to={gamePath(seasonCode, game)}>
                  <strong>{sides[i].short} {game.home ? "vs" : "at"} {shortTeamName(opponent)}</strong>
                  {game.own}–{game.other} · {new Date(game.scheduledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  <IconArrowUpRight aria-hidden="true" size={15} />
                </Link>
              )))}
            </details>
          ))}
          {rows.length > 5 && (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "Show five largest gaps" : `Show all ${rows.length} opponents`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function CompareTeamTrends({ seasonCode, phaseCode, phaseName, entityA: pickedA, entityB: pickedB }) {
  const [entityA, entityB] = useClubEntities(seasonCode, pickedA, pickedB);
  const queryA = useQuery({ queryKey: ["team-games", seasonCode, entityA.id], queryFn: () => getTeamGames(seasonCode, entityA.id, { limit: GAMES_LIMIT, order: "asc" }) });
  const queryB = useQuery({ queryKey: ["team-games", seasonCode, entityB.id], queryFn: () => getTeamGames(seasonCode, entityB.id, { limit: GAMES_LIMIT, order: "asc" }) });
  // The same regular-season table the header shows each club's place from.
  const standingsQuery = useQuery({ queryKey: ["standings", seasonCode, "RS"], queryFn: () => getSeasonStandings(seasonCode, "RS"), retry: false });

  if (queryA.isPending || queryB.isPending) return <AsyncState status="loading" label="Loading the trends" skeleton={<TrendsSkeleton />} />;
  if (queryA.isError || queryB.isError) {
    return <AsyncState status="error" message="Could not load the trends." onRetry={() => { queryA.refetch(); queryB.refetch(); }} />;
  }
  const sides = [clubSide(entityA, queryA.data, phaseCode), clubSide(entityB, queryB.data, phaseCode)];
  return (
    <div className="compare-trends" key={[seasonCode, phaseCode, entityA.id, entityB.id].join("-")}>
      <TrendCharts sides={sides} seasonCode={seasonCode} phaseName={phaseName} />
      {sides.some((side) => side.games.length > 0) && (
        <div className="phase-breakdown">
          <GameTypes sides={sides} standings={standingsQuery} />
          <CommonOpponents sides={sides} seasonCode={seasonCode} />
        </div>
      )}
    </div>
  );
}
