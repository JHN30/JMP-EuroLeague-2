import { Link } from "react-router";
import { useState } from "react";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import IconChevronLeft from "@tabler/icons-react/dist/esm/icons/IconChevronLeft.mjs";
import { BUCKETS } from "./breakdownUtils";
import { gamePath } from "../lib/pagePaths";
import { Badge, Profile } from "./StandingsParts";
import { decimal, pct, rec, record, sign, views } from "./standingsData";

const won = (g) => g.pointsFor > g.pointsAgainst;
const avg = (games, key) => (games.length ? games.reduce((n, g) => n + g[key], 0) / games.length : null);

function ledger(r, view) {
  const { games, m, half, flow, fig } = r;
  if (view === "flow")
    return [
      ["Ahead at half", record(half?.lead)],
      ["Behind at half", record(half?.trail)],
      [
        "Tied at half",
        r.missing
          ? "—"
          : rec(
              games.filter((g) => g.quarterMargins && g.quarterMargins[0] + g.quarterMargins[1] === 0 && won(g)).length,
              games.filter((g) => g.quarterMargins && g.quarterMargins[0] + g.quarterMargins[1] === 0 && !won(g)).length,
            ),
      ],
      ["Lead changes / game", decimal(flow?.leadChangesPerGame)],
    ];
  if (view === "margins")
    return [
      ["Within 3 points", record(m?.close)],
      ["Average margin", sign(m?.avgMargin, 1)],
      ["Expected wins", decimal(r.expected)],
      ["Actual wins", r.gamesWon],
    ];
  if (view === "form")
    return [
      [
        "Current streak",
        r.streak ? Math.abs(r.streak) + (r.streak === 1 ? " win" : r.streak === -1 ? " loss" : r.streak > 0 ? " wins" : " losses") : "—",
      ],
      ["Longest win streak", fig?.longestWin ?? "—"],
      ["Longest losing streak", fig?.longestLoss ?? "—"],
      ["Last 10 games", r.basic.lastTenRecord],
    ];
  return [
    ["Points scored / game", decimal(avg(games, "pointsFor"))],
    ["Points allowed / game", decimal(avg(games, "pointsAgainst"))],
    ["Margin / game", sign(m?.avgMargin, 1)],
    ["Within 3 points", record(m?.close)],
  ];
}

function Splits({ row: r, view }) {
  const games = r.games;
  function stats(label, list) {
    const wins = list.filter(won).length;
    return [label, { w: wins, l: list.length - wins }];
  }
  const bins = view === "margins";
  const records = bins
    ? BUCKETS.map((b) => [(b.key === "b4" ? "16+" : b.label) + " pts", r.fig.buckets[b.key]])
    : view === "form"
      ? [3, 5, 10, games.length]
          .filter((n, i, all) => n <= games.length && i === all.indexOf(n))
          .map((n) => stats(n === games.length ? "All games" : "Last " + n, games.slice(-n)))
      : [
          stats(
            "Home",
            games.filter((g) => g.home),
          ),
          stats(
            "Away",
            games.filter((g) => !g.home),
          ),
          stats("Last 5", games.slice(-5)),
          stats("Last 10", games.slice(-10)),
        ];
  return (
    <div className="detail-splits">
      <h3>{bins ? "Record by margin" : view === "form" ? "Recent form" : "Overall splits"}</h3>
      {records.map(([label, { w, l }]) => (
        <div className="split-line" key={label}>
          <span>{label}</span>
          <div aria-hidden="true">
            {w + l > 0 && (
              <>
                <i style={{ flex: w }} />
                <i style={{ flex: l }} />
              </>
            )}
          </div>
          <b>{w + l ? rec(w, l) : "—"}</b>
          <small>{w + l ? pct(w / (w + l)) : "—"}</small>
        </div>
      ))}
    </div>
  );
}

function Quarters({ r, sub }) {
  const running = sub === "shape";
  const values = running ? r.quarters?.cumulative.slice(1) : r.quarters?.quarters;
  if (!values) return <p>Quarter scores unavailable.</p>;
  const max = Math.max(...values.map(Math.abs), 1);
  return (
    <div className="detail-splits">
      <h3>{running ? "Cumulative margin" : "Average quarter margin"}</h3>
      {values.map((v, i) => (
        <div key={i} className="quarter-line">
          <span>Q{i + 1}</span>
          <div>
            <i
              style={{ width: (Math.abs(v) * 50) / max + "%", left: (v < 0 ? 50 + (50 * v) / max : 50) + "%" }}
              className={v < 0 ? "deficit" : ""}
            />
          </div>
          <b>{sign(v, 1)}</b>
        </div>
      ))}
    </div>
  );
}

function GameLog({ row, teams, year, stageRound }) {
  const [page, setPage] = useState(0);
  const games = [...row.games].reverse();
  return (
    <div className="results-list">
      <div className="lined">
        <h3>{page === 0 ? "Latest games" : "Earlier games"}</h3>
        {games.length > 5 && (
          <div className="page-games">
            <button aria-label="Newer games" disabled={!page} onClick={() => setPage(page - 1)}>
              <IconChevronLeft size={16} />
            </button>
            <small aria-live="polite">
              {page + 1} / {Math.ceil(games.length / 5)}
            </small>
            <button aria-label="Earlier games" disabled={(page + 1) * 5 >= games.length} onClick={() => setPage(page + 1)}>
              <IconChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      {games.slice(page * 5, page * 5 + 5).map((g) => {
        const opponent = teams.get(g.opponentCode);
        return (
          <Link key={g.gameCode} to={gamePath(year, g)}>
            <small>R{stageRound(g.roundNumber)}</small>
            <span className={won(g) ? "up" : "down"}>{won(g) ? "W" : "L"}</span>
            <small>{g.home ? "vs" : "at"}</small>
            <Badge row={{ crestUrl: opponent?.crestUrl, tv: opponent?.tvCode }} size={21} />
            <b>{opponent?.abbreviatedName || g.opponentCode}</b>
            <strong>{rec(g.pointsFor, g.pointsAgainst)}</strong>
            <span className={won(g) ? "up" : "down"}>{sign(g.pointsFor - g.pointsAgainst)}</span>
            <IconChevronRight size={14} />
          </Link>
        );
      })}
    </div>
  );
}

export default function ClubDetail({ row: r, year, view, teams, sub, stageRound }) {
  const split = view in views && view !== "overall";
  return (
    <div className="club-detail">
      <div className="detail-summary">
        <div className="detail-id">
          <Badge row={r} size={43} />
          <div>
            <h3>{r.short}</h3>
            <Profile row={r} year={year} />
          </div>
        </div>
        <dl>
          {ledger(r, view).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {view in views && !r.missing && <small>Per-game figures include overtime.</small>}
      </div>
      {r.missing ? (
        <p>Game results are unavailable.</p>
      ) : (
        <>
          {view === "flow" ? <Quarters r={r} sub={sub} /> : <Splits row={split ? { ...r, games: r.all } : r} view={view} />}
          <GameLog row={r} teams={teams} year={year} stageRound={stageRound} />
        </>
      )}
    </div>
  );
}
