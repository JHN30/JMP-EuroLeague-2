import ClubDetail from "./ClubDetail";
import { Fragment, useEffect, useRef } from "react";
import IconChevronDown from "@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs";
import HeaderTip from "../lib/HeaderTip";
import { BUCKETS, CATEGORIES, countsRegulationPoints } from "./breakdownUtils";

import ScrollTable from "./ScrollTable";
import { Choices, Club, Delta, TeamLink, Tiles } from "./StandingsParts";
import { breakdowns, decimal, pct, rec, record, sign, views, zone } from "./standingsData";

function Value({ n, d = 1 }) {
  return <strong className={n > 0 ? "up" : n < 0 ? "down" : ""}>{sign(n, d)}</strong>;
}
function Run({ r }) {
  return <b className={r.streak > 0 ? "up" : "down"}>{r.streak ? Math.abs(r.streak) + (r.streak > 0 ? "W" : "L") : "—"}</b>;
}
function History({ r, margin = false }) {
  return (
    <div
      className={"ribbon" + (margin ? " margins" : "")}
      role="img"
      aria-label={r.games.map((g) => sign(g.pointsFor - g.pointsAgainst)).join(", ")}
    >
      {r.games.map((g) => (
        <i
          key={g.gameCode}
          className={g.pointsFor > g.pointsAgainst ? "won" : "lost"}
          style={margin ? { height: Math.min(50, Math.abs(g.pointsFor - g.pointsAgainst) * 1.45 + 2) + "%" } : undefined}
        />
      ))}
    </div>
  );
}
function share(f, key = "timeLeadingSeconds") {
  if (!f) return null;
  const total = f.timeLeadingSeconds + f.timeTrailingSeconds + f.timeTiedSeconds;
  return total > 0 ? f[key] / total : null;
}
function columnClasses(label, index) {
  const wide = ["Last 5", "Full phase", "Margins", "Pattern"].includes(label);
  const startsGroup = ["PF", "Home", "Overall", "Last 5"].includes(label);
  return "col n" + index + (wide ? " wide-field" : "") + (startsGroup ? " group-start" : "");
}
function tableCols(view, sub) {
  const streak = ["Run", (r) => (r.missing ? null : <Run r={r} />)],
    net = ["Net rtg", (r) => <Value n={r.net} />];
  const form = ["Last 5", (r) => (r.missing ? null : <Tiles games={r.games} />)];
  const diff = ["Diff", (r) => <Value n={r.pointsDifference} d={0} />];
  const home = ["Home", (r) => r.basic.homeRecord?.replace("-", "–")],
    away = ["Away", (r) => r.basic.awayRecord?.replace("-", "–")],
    ten = ["Last 10", (r) => r.basic.lastTenRecord?.replace("-", "–")];
  if (view === "form")
    return [
      streak,
      form,
      ["Longest W", (r) => r.fig?.longestWin],
      ["Longest L", (r) => r.fig?.longestLoss],
      home,
      away,
      ten,
      ["Full phase", (r) => (r.missing ? null : <History r={r} />)],
    ];
  if (view === "margins") {
    if (sub === "categories") return CATEGORIES.map((c) => [c.label, (r) => record(r.fig?.categories[c.key])]);
    if (sub === "buckets") return BUCKETS.map((b) => [b.label + " pts", (r) => record(r.fig?.buckets[b.key])]);
    return [
      ["Avg diff", (r) => <Value n={r.m?.avgMargin} />],
      ["Close", (r) => record(r.m?.close)],
      ["Exp W", (r) => decimal(r.expected)],
      ["W gap", (r) => (r.expected == null ? "—" : <Value n={Math.round(10 * (r.gamesWon - r.expected)) / 10} />)],
      ["Avg win", (r) => sign(r.m?.avgWin, 1)],
      ["Avg loss", (r) => sign(r.m?.avgLoss, 1)],
      ["Big win", (r) => sign(r.m?.biggestWin)],
      ["Big loss", (r) => sign(r.m?.biggestLoss)],
      ["Margins", (r) => (r.missing ? null : <History r={r} margin />)],
    ];
  }
  if (view === "flow") {
    if (sub === "time")
      return [
        ["In front", (r) => pct(share(r.flow))],
        ["Tied", (r) => pct(share(r.flow, "timeTiedSeconds"))],
        ["Behind", (r) => pct(share(r.flow, "timeTrailingSeconds"))],
        ["Led at half", (r) => record(r.half?.lead)],
        ["Trailed at half", (r) => record(r.half?.trail)],
        ["Lead changes", (r) => decimal(r.flow?.leadChangesPerGame)],
        ["Biggest lead", (r) => r.flow?.largestLead],
        ["Best run", (r) => r.flow?.longestRun],
      ];
    const q = [0, 1, 2, 3].map((i) => [
      "Q" + (i + 1),
      (r) => <Value n={r.quarters?.[sub === "shape" ? "cumulative" : "quarters"][i + (sub === "shape" ? 1 : 0)]} />,
    ]);
    return [
      q[0],
      q[1],
      q[2],
      q[3],
      ["Final", (r) => <Value n={r.m?.avgMargin} />],
      ["Pattern", (r) => r.shape],
      ["In front", (r) => pct(share(r.flow))],
    ];
  }
  const rate = ["Win %", (r) => pct(r.rate)],
    totals = [
      ["GP", (r) => r.gamesPlayed],
      ["PF", (r) => r.pointsFor],
      ["PA", (r) => r.pointsAgainst],
    ];
  const context =
    view === "overall"
      ? [home, away, ten]
      : [
          ["Overall", (r) => "#" + r.basic.position],
          ["Overall W–L", (r) => rec(r.basic.gamesWon, r.basic.gamesLost)],
        ];
  return [totals[0], ["W", (r) => r.gamesWon], ["L", (r) => r.gamesLost], rate, totals[1], totals[2], diff, ...context, form, streak, net];
}

function Boundaries({ lines, sorted, title, openRow, p, view, rows, rounds, stageRound, destination }) {
  const split = view in views;
  const movers = sorted
    .filter((r) => r.delta)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 5);
  // The rank is the one in the table beside it: official in Overall, the split's own in Home, Away and Last 10. Breakdown cards
  // rank by something else again, so they show none.
  const choices = (r, field) => (
    <button key={r.id} aria-pressed={r.id === p.detail} onClick={() => openRow(r.id)}>
      {split && <small>#{r.rank}</small>}
      <Club row={r} size={23} />
      <b>{field}</b>
    </button>
  );

  const get = (r) => r.rate;
  if (view !== "overall") {
    const rankNote = view === "last10" ? "Numbers show rank over the last 10 games." : "Numbers show " + view + " rank.";
    const lists = {
      form: [
        ["Winning streaks", (r) => (r.streak > 0 ? r.streak : null), (n) => n + "W", "Current run of wins."],
        ["Losing streaks", (r) => (r.streak < 0 ? -r.streak : null), (n) => n + "L", "Current run of losses."],
      ],
      margins: [
        ["Biggest wins", (r) => r.m?.biggestWin, (n) => sign(n), "Largest winning margin."],
        ["Close wins", (r) => r.m?.close.w, (_, r) => record(r.m.close), "Record in games decided by 3 or fewer."],
      ],
      flow: [
        ["Most time ahead", (r) => share(r.flow), pct, "Share of game time in front."],
        ["Strongest last quarter", (r) => r.quarters?.quarters[3], (n) => sign(n, 1), "Average fourth-quarter margin."],
      ],
    };
    const panels = lists[view] ?? [
      ["Best win rates", get, pct, rankNote],
      ["Best scoring margins", (r) => r.m?.avgMargin, (n) => sign(n, 1), "Per game, including overtime. " + rankNote],
    ];
    return (
      <aside className={"sidebook split-leaders" + (split ? "" : " unranked")}>
        {panels.map(([label, value, format, note]) => (
          <section key={label} className="frame">
            <h2>{label}</h2>
            {[...rows]
              .filter((r) => value(r) != null)
              .sort((a, b) => value(b) - value(a))
              .slice(0, 4)
              .map((r) => choices(r, format(value(r), r)))}
            <p>{rows.some((r) => value(r) != null) ? note : "Not available."}</p>
          </section>
        ))}
      </aside>
    );
  }
  return (
    <aside className="sidebook" data-testid="standings-kpi-strip">
      {view === "overall" && lines.length ? (
        lines.map((l) => {
          const inside = sorted.find((t) => t.rank === l.to),
            outside = sorted.find((t) => t.rank === l.to + 1);
          if (!inside || !outside) return null;
          const gap = inside.gamesWon - outside.gamesWon;
          const tied = inside.record === outside.record;
          return (
            <section key={l.to} className="frame boundary">
              <h2>{l.tier === "postseason" ? destination : title[l.tier]} cutoff</h2>
              {choices(inside, inside.record)}
              {choices(outside, outside.record)}
              <p>
                {tied ? (
                  "Level at " + inside.record + ", shown in official order. Tie-break details aren’t available."
                ) : (
                  <>
                    {gap === 0 ? "Level on wins" : Math.abs(gap) + " win" + (Math.abs(gap) === 1 ? "" : "s") + " apart"}
                    <span>
                      {inside.gamesPlayed === outside.gamesPlayed ? " · " + inside.gamesPlayed + " games each" : " · Uneven games played"}
                    </span>
                  </>
                )}
              </p>
            </section>
          );
        })
      ) : (
        <section className="frame">
          <h2>Best win rates</h2>
          {[...rows]
            .sort((a, b) => get(b) - get(a))
            .slice(0, 4)
            .map((r) => choices(r, pct(r.rate)))}
          <p>Numbers show official rank.</p>
        </section>
      )}
      {movers.length > 0 && (
        <section className="frame">
          <h2>Round {stageRound(rounds.at(-1).round)} movers</h2>
          {movers.map((r) => choices(r, <Delta value={r.delta} />))}
          <p>Change in official position.</p>
        </section>
      )}
    </aside>
  );
}

const breakdownOptions = {
  margins: { margin: "By game", buckets: "By score gap", categories: "By stat advantage" },
  flow: { quarters: "Quarters", shape: "Cumulative", time: "Time in front" },
};
const caption = {
  form: "Current run and longest streaks. Results run from oldest to newest.",
  margin: "Margins include overtime. Close means within 3 points. W gap compares actual and expected wins.",
  buckets: "Win–loss record by final point difference, including overtime.",
  categories: "Record when the club led its opponent in each category.",
  time: "Share of game time in each state and final record by halftime score.",
  shape: "Average running score difference after each quarter. Final includes overtime.",
  quarters: "Average point difference in each quarter. Final includes overtime.",
};

export function BreakdownTabs({ view, sub, change }) {
  const options = breakdownOptions[view];
  return options ? (
    <Choices
      className="sub"
      options={options}
      value={Object.hasOwn(options, sub) ? sub : Object.keys(options)[0]}
      label="Breakdown detail"
      onChange={(sub) => change({ sub })}
    />
  ) : null;
}
export default function StandingsTable(args) {
  const { view, rows, year, p, change, lines, title, group, showQualification } = args;
  const open = p.detail;
  const toggle = (id) => change({ club: id, detail: open === id ? null : id }, true);
  const subs = breakdownOptions[view];
  const sub = subs ? (Object.hasOwn(subs, p.sub) ? p.sub : Object.keys(subs)[0]) : view;
  const split = view in views && view !== "overall";
  const cols = tableCols(view, sub);
  const moves = rows.some((r) => r.delta != null) ? " · Change since last round" : "";
  const scoring = countsRegulationPoints(year) ? "PF, PA and Diff exclude overtime" : "PF, PA and Diff include overtime";
  const subtitle =
    caption[sub] ??
    (split && rows.some((r) => r.missing)
      ? "Official order. " + views[view] + " figures are unavailable."
      : split
        ? "Ranked by win percentage, then point difference. Form and totals follow this split. " + scoring + "."
        : "Official order" + moves + " · " + scoring);

  // A summary button opens a row further down, so focus and the page follow it there.
  const opening = useRef(null);
  function showRow(id) {
    const toggle = document.getElementById("row-" + id)?.querySelector(".name-button");
    if (!toggle) return;
    toggle.focus({ preventScroll: true });
    window.scrollBy({ top: toggle.getBoundingClientRect().top - window.innerHeight * 0.3 });
  }
  useEffect(() => {
    if (!open || opening.current !== open) return;
    opening.current = null;
    showRow(open);
  }, [open]);
  function openRow(id) {
    if (id === open) return showRow(id);
    opening.current = id;
    change({ club: id, detail: id });
  }
  return (
    <>
      <div className={"columns" + (view in views ? "" : " breakdown-vis")}>
        <section className="book frame">
          <div className="book-caption">
            <b>{views[view] ?? breakdowns[view]}</b>
            <span>{subtitle}</span>
          </div>
          <ScrollTable
            className="table-scroll"
            tableClass={"league " + (view in views ? "basic" : "breakdown") + " " + view}
            items={cols.length}
            columnSet={view + sub}
            head={
              <tr>
                <th scope="col" className="pos">
                  <b>#</b>
                  {!split && <span aria-hidden="true" />}
                </th>
                <th scope="col" className="identity">
                  Team
                </th>
                {cols.map(([label], i) => (
                  <th key={label} className={columnClasses(label, i)} scope="col">
                    {label}
                  </th>
                ))}
                <th aria-label="Details" className="exp" />
              </tr>
            }
          >
            {rows.map((r) => {
              const start = view === "overall" && lines.length && (r.rank === 1 || lines.some((l) => l.to === r.rank - 1));
              const tier = zone(r.rank, lines);
              const selected = open === r.id;
              return (
                <Fragment key={r.id}>
                  {start ? (
                    <tr className={"tier tier-row-" + tier + " " + tier}>
                      <th colSpan={cols.length + 3}>
                        <span>
                          {title[tier]}{" "}
                          {!group && (
                            <small>
                              {lines.find((l) => l.tier === tier)?.from ?? r.rank}–{lines.find((l) => l.tier === tier)?.to ?? rows.length}
                            </small>
                          )}
                        </span>
                      </th>
                    </tr>
                  ) : null}
                  <tr id={"row-" + r.id} className={"club-line " + (selected ? "chosen" : "")}>
                    <td className="pos">
                      <b>{r.rank ?? "—"}</b>
                      {!split && <Delta value={r.delta} />}
                    </td>
                    <th scope="row">
                      <div className="club-entry">
                        <TeamLink row={r} year={year} />
                        <button
                          className="name-button"
                          aria-label={"Show statistics for " + r.clubName}
                          aria-expanded={selected}
                          onClick={() => toggle(r.id)}
                        >
                          <span className="club-word">{r.short}</span>
                          <span className="code">{r.tv}</span>
                          <IconChevronDown className="mobile-open" size={13} aria-hidden />
                        </button>
                        {!split && showQualification && r.basic.qualified && (
                          <span title="Qualified" className="qualification">
                            Q
                          </span>
                        )}
                        {r.bestSixth && <span className="badge badge-xs">Best 6th</span>}
                        {r.calendar?.position != null && r.calendar.position !== r.basic.position && (
                          <HeaderTip tip={"Calendar ranking places this team #" + r.calendar.position}>*</HeaderTip>
                        )}
                      </div>
                    </th>
                    {cols.map(([label, render], i) => (
                      <td key={label} className={columnClasses(label, i)}>
                        {render(r) ?? "—"}
                      </td>
                    ))}
                    <td>
                      <button
                        className="expand"
                        aria-label={"Details for " + r.clubName}
                        aria-expanded={open === r.id}
                        onClick={() => toggle(r.id)}
                      >
                        <IconChevronDown size={16} />
                      </button>
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr>
                      <td className="more-data" colSpan={cols.length + 3}>
                        <ClubDetail {...args} row={r} sub={sub} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </ScrollTable>
          <p className="book-note">
            {view in views &&
              "PF and PA are points scored and allowed" +
                (countsRegulationPoints(year) ? " in regulation" : " including overtime") +
                ". Net rating is the difference per 100 possessions. "}
            Select a team to explore its games.{" "}
            {showQualification && !split && rows.some((r) => r.basic.qualified) && "Q = qualified for the next stage."}
          </p>
        </section>
        <Boundaries {...args} openRow={openRow} />
      </div>
    </>
  );
}
