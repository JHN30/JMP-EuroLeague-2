import { useQuery } from "@tanstack/react-query";
import { getPlayerGames } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import HeaderTip from "../lib/HeaderTip";
import { formatPerGame } from "../lib/format";
import { toNumber } from "../lib/number";
import { playedLog, viewGame } from "../players/gameLog";
import { TrendsSkeleton } from "./CompareSkeleton";
import { chartNames, fullName } from "./playerLabels";
import usePlayerRows from "./usePlayerRows";
import TrendCharts from "./TrendCharts";
import { average } from "./trendMath";

const STRETCH = 5;

function playerSide(entity, row, short, data, phaseCode) {
  const games = playedLog(data.games ?? [])
    .filter((game) => game.phaseCode === phaseCode)
    .map((game) => {
      const view = viewGame(game);
      return {
        ...game, ...view, own: view.clubScore, other: view.opponentScore,
        ts: trueShooting(view), usage: usage(view),
        per: advancedNumber(view, "gamePer"), gameScore: advancedNumber(view, "gameScore"),
      };
    });
  return { id: entity.id, label: fullName(row?.playerName ?? entity.label), short, image: row?.playerImageUrl, games };
}

// A game's true shooting and usage from the pipeline's advanced numbers, in percent; null for a game without them or without a shot.
function trueShooting(view) {
  const attempts = view.fga + (toNumber(view.game.freeThrowsAttempted) ?? 0);
  const value = view.advanced?.trueShootingPct;
  return attempts > 0 && value !== null && value !== undefined ? Number(value) * 100 : null;
}
function usage(view) {
  const value = view.advanced?.usagePct;
  return view.seconds > 0 && value !== null && value !== undefined ? Number(value) * 100 : null;
}

function advancedNumber(view, key) {
  const value = view.advanced?.[key];
  return view.seconds > 0 && value !== null && value !== undefined ? Number(value) : null;
}

function spread(values) {
  const mean = average(values);
  if (mean === null || values.length < 2) return null;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

// The highest average over `length` games in a row.
function bestStretch(values, length) {
  if (values.length < length) return null;
  let best = -Infinity;
  for (let start = 0; start + length <= values.length; start += 1) best = Math.max(best, average(values.slice(start, start + length)));
  return best;
}

const isDoubleDouble = (view) => [view.pts, view.reb, view.ast].filter((value) => value >= 10).length >= 2;

// The splits: points and PIR per game over the games that fit. `knowsStarts` adds the starter and bench rows.
function splitsOf(views, knowsStarts) {
  const half = Math.ceil(views.length / 2);
  const rows = [
    { key: "home", label: "Home", pick: (view) => view.home },
    { key: "away", label: "Away", pick: (view) => !view.home },
    { key: "wins", label: "In wins", pick: (view) => view.won === true },
    { key: "losses", label: "In losses", pick: (view) => view.won === false },
    ...(knowsStarts
      ? [
          { key: "started", label: "Started", pick: (view) => view.started === true },
          { key: "bench", label: "Off the bench", pick: (view) => view.started === false },
        ]
      : []),
    { key: "first", label: "First half", tip: "The first half of the player's games in this phase", pick: (view, index) => index < half },
    { key: "second", label: "Second half", tip: "The second half of the player's games in this phase", pick: (view, index) => index >= half },
  ];
  return rows.map((row) => {
    const games = views.filter(row.pick);
    return { ...row, games: games.length, pts: average(games.map((view) => view.pts)), pir: average(games.map((view) => view.pir)) };
  });
}

// The consistency rows. `count` rows show how many games and their share; the share decides the better side.
function consistencyOf(views) {
  const pir = views.map((view) => view.pir);
  const count = (pick) => {
    const games = views.filter(pick).length;
    return { games, share: views.length ? games / views.length : null };
  };
  return {
    pts10: count((view) => view.pts >= 10),
    pts20: count((view) => view.pts >= 20),
    pir20: count((view) => view.pir >= 20),
    doubles: count(isDoubleDouble),
    low: count((view) => view.pir < 5),
    spread: spread(pir),
    stretch: bestStretch(pir, STRETCH),
  };
}

const CONSISTENCY_ROWS = [
  { key: "pts10", label: "10+ point games", kind: "count" },
  { key: "pts20", label: "20+ point games", kind: "count" },
  { key: "pir20", label: "20+ PIR games", kind: "count" },
  { key: "doubles", label: "Double-doubles", tip: "Games with 10 or more of two of points, rebounds and assists", kind: "count" },
  { key: "spread", label: "PIR spread", tip: "How far a game's PIR usually lands from the player's average (the standard deviation). Lower is steadier.", kind: "spread", lower: true },
  { key: "stretch", label: `Best ${STRETCH}-game stretch`, tip: `The highest PIR average over ${STRETCH} games in a row`, kind: "value" },
  { key: "low", label: "Games under 5 PIR", tip: "The games the player gave little, and their share of the player's games", kind: "count", lower: true },
];


function TableHead({ sides, label }) {
  return (
    <thead>
      <tr>
        <th scope="col">{label}</th>
        {sides.map((side) => <th key={side.id} scope="col">{side.short}</th>)}
      </tr>
    </thead>
  );
}

function Splits({ sides }) {
  const knowsStarts = sides.every((side) => side.games.every((game) => game.started !== null));
  const groups = sides.map((side) => splitsOf(side.games, knowsStarts));
  return (
    <section aria-label="Splits" className="panel phase-panel">
      <h2 className="panel-title">Phase splits</h2>
      <table>
        <TableHead sides={sides} label="PTS · PIR" />
        <tbody>
          {groups[0].map(({ label, tip, key }, index) => (
            <tr key={key}>
              <th scope="row">{tip ? <HeaderTip tip={tip}>{label}</HeaderTip> : label}</th>
              {groups.map((rows, i) => {
                const split = rows[index];
                return (
                  <td key={sides[i].id}>
                    {split.games ? `${formatPerGame(split.pts)} · ${formatPerGame(split.pir)}` : "—"}
                    <small>{split.games} GP</small>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <small>Points and PIR per appearance · GP is games played.</small>
    </section>
  );
}

function consistencyFigure(row, value) {
  if (row.kind === "count") return value.share === null ? "—" : `${value.games} · ${Math.round(value.share * 100)}%`;
  if (value === null) return "—";
  return row.kind === "spread" ? `±${value.toFixed(1)}` : formatPerGame(value);
}

function Consistency({ sides }) {
  const values = sides.map((side) => consistencyOf(side.games));
  return (
    <section aria-label="Consistency" className="panel phase-panel">
      <h2 className="panel-title">Consistency</h2>
      <table>
        <TableHead sides={sides} label="Full phase" />
        <tbody>
          {CONSISTENCY_ROWS.map((row) => {
            const scores = values.map((side) => row.kind === "count" ? side[row.key].share : side[row.key]);
            return (
              <tr key={row.key}>
                <th scope="row">{row.tip ? <HeaderTip tip={row.tip}>{row.label}</HeaderTip> : row.label}</th>
                {values.map((side, i) => {
                  const value = scores[i];
                  const other = scores[1 - i];
                  const ahead = value != null && other != null && (row.lower ? value < other : value > other);
                  return <td key={sides[i].id} className={ahead ? "ahead" : ""}>{consistencyFigure(row, side[row.key])}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <small>Counts include the share of games played. Lower PIR spread means less variation between games.</small>
    </section>
  );
}

export default function ComparePlayerTrends({ seasonCode, phaseCode, phaseName, entityA, entityB }) {
  const [rowA, rowB] = usePlayerRows(seasonCode, phaseCode, entityA, entityB);
  const gameQuery = (entity) => ({
    queryKey: ["player-games", seasonCode, entity.id],
    queryFn: () => getPlayerGames(seasonCode, entity.id, { limit: 100 }),
  });
  const gamesA = useQuery(gameQuery(entityA));
  const gamesB = useQuery(gameQuery(entityB));
  if (gamesA.isPending || gamesB.isPending) return <AsyncState status="loading" label="Loading the trends" skeleton={<TrendsSkeleton />} />;
  if (gamesA.isError || gamesB.isError) {
    return (
      <AsyncState
        status="error"
        message="Could not load the trends."
        onRetry={() => {
          gamesA.refetch();
          gamesB.refetch();
        }}
      />
    );
  }

  const [nameA, nameB] = chartNames(rowA?.playerName ?? entityA.label, rowB?.playerName ?? entityB.label);
  const sides = [
    playerSide(entityA, rowA, nameA, gamesA.data, phaseCode),
    playerSide(entityB, rowB, nameB, gamesB.data, phaseCode),
  ];
  return (
    <div className="compare-trends" key={[seasonCode, phaseCode, entityA.id, entityB.id].join("-")}>
      <TrendCharts players sides={sides} seasonCode={seasonCode} phaseName={phaseName} />
      {sides.some((side) => side.games.length > 0) && (
        <div className="phase-breakdown">
          <Splits sides={sides} />
          <Consistency sides={sides} />
        </div>
      )}
    </div>
  );
}
