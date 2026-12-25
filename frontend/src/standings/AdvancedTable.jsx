import { Fragment, useState } from "react";
import IconArrowDown from "@tabler/icons-react/dist/esm/icons/IconArrowDown.mjs";
import IconArrowUp from "@tabler/icons-react/dist/esm/icons/IconArrowUp.mjs";
import IconArrowsSort from "@tabler/icons-react/dist/esm/icons/IconArrowsSort.mjs";
import IconChevronDown from "@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs";
import { Club, Choices, Profile } from "./StandingsParts";
import ScrollTable from "./ScrollTable";
import { rec } from "./standingsData";
import { fields, columns, lower, show, splits, position, tableColumns, weak } from "./metrics";

const names = {
  offensiveRating: "Off rtg",
  defensiveRating: "Def rtg",
  netRating: "Net rtg",
  pythagoreanWins: "Expected",
  gap: "Wins vs exp",
};
const label = (k) => names[k] ?? fields[k][0];
function ClubRanks({ row, rows, section, year }) {
  return (
    <div className="club-ranks">
      <div className="lined">
        <h3>{row.clubName}</h3>
        <Profile row={row} year={year} />
      </div>
      <div className="rank-list">
        {columns[section].map((k) => {
          const rank = position(row, rows, k);
          const split = k.replace("NetRating", "");
          return (
            <div key={k}>
              <span>
                {fields[k][1]}{" "}
                {splits[split] && row[split + "Games"] > 0 && (
                  <small> · {rec(row[split + "Wins"], row[split + "Games"] - row[split + "Wins"])} W–L</small>
                )}
              </span>
              <b>{show(row, k)}</b>
              <strong className={rank <= 3 ? "up" : ""}>{rank === "—" ? "—" : "#" + rank}</strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function medianValue(values) {
  const n = values.length;
  if (!n) return null;
  return (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2;
}

export default function AdvancedTable({ rows, section, year, p, change, focus, children, round, grouped }) {
  const [opened, setOpened] = useState(null);
  const { sets, group, keys, metric } = tableColumns(section, p);
  const asc = p.direction === "asc" || (!p.direction && lower(metric));
  function sort(k) {
    const rising = k === metric ? !asc : lower(k);
    change({ metric: k, direction: rising ? "asc" : "desc" }, true);
  }
  const list = rows.slice().sort((a, b) => {
    if (a[metric] == null || b[metric] == null) return Number(a[metric] == null) - Number(b[metric] == null);
    return (asc ? 1 : -1) * (a[metric] - b[metric]);
  });
  const values = rows
    .map((r) => r[metric])
    .filter((n) => n != null)
    .sort((a, b) => a - b);
  const median = medianValue(values);
  const max = Math.max(...values.map((n) => Math.abs(n - median)), 0.001);
  const name = fields[metric][1];
  function toggle(id) {
    setOpened(opened === id ? null : id);
    change({ club: id }, true);
  }
  return (
    <>
      <div className="advanced-head">
        {Object.keys(sets).length > 1 && (
          <Choices
            label="Column group"
            className="column-group"
            value={group}
            options={Object.fromEntries(Object.entries(sets).map(([id, [title]]) => [id, title]))}
            onChange={(set) => change({ set, metric: null, direction: null })}
          />
        )}
        <p>
          <b>{name}</b> · {fields[metric][2]} {section === "splits" && "All columns show net rating."}
        </p>
        {grouped && <strong>All groups</strong>}
      </div>
      <div className={"analysis-layout" + (children ? " with-side" : "")}>
        <section className="frame stats-grid">
          <p id="advanced-ranking">
            Ranked by {name.toLowerCase()} through Round {round} · {asc ? "Lowest" : "Highest"} first. #1 has the{" "}
            {lower(metric) ? "lowest" : "highest"} value. The tick marks the median, {show({ [metric]: median }, metric)}. Ranks are
            separate from official positions.
          </p>
          <ScrollTable
            className="stats-scroll"
            items={keys.length}
            columnSet={group}
            describedBy="advanced-ranking"
            head={
              <tr>
                <th scope="col" className="rank-cell">
                  #
                </th>
                <th scope="col" className="identity">
                  Team
                </th>
                <th scope="col" className="balance">
                  <span>{label(metric)} vs median</span>
                  <b>{show({ [metric]: median }, metric)}</b>
                </th>
                {keys.map((k) => (
                  <th key={k} className="stat-cell" scope="col" aria-sort={k === metric ? (asc ? "ascending" : "descending") : undefined}>
                    <button onClick={() => sort(k)} title={fields[k][1]} aria-label={"Sort by " + fields[k][1]}>
                      {label(k)}
                      {k === metric ? asc ? <IconArrowUp size={15} /> : <IconArrowDown size={15} /> : <IconArrowsSort size={13} />}
                    </button>
                  </th>
                ))}
                <th className="exp" aria-label="Details" />
              </tr>
            }
          >
            {list.map((r) => {
              const id = r.clubCode;
              const gap = r[metric] == null ? 0 : ((r[metric] - median) * 49) / max;
              const bar = (
                <div className="balance-bar" aria-hidden="true">
                  <i
                    className={weak(metric, gap) ? "lower" : "higher"}
                    style={{ left: 50 + Math.min(0, gap) + "%", width: Math.abs(gap) + "%" }}
                  />
                </div>
              );
              const expanded = id === opened;
              const plotted = section === "ratings" && focus === r;
              return (
                <Fragment key={id}>
                  <tr className={"club-line" + (expanded ? " chosen" : "")}>
                    <td className="rank-cell">{position(r, rows, metric)}</td>
                    <th scope="row">
                      <button
                        className="name-button"
                        aria-label={r.clubName + " rankings" + (plotted ? ", highlighted in the plot" : "")}
                        aria-expanded={expanded}
                        onClick={() => toggle(id)}
                      >
                        <Club row={r} size={28} />
                        {plotted && <span className="plot-dot" />}
                        <IconChevronDown className="mobile-open" size={13} aria-hidden />
                      </button>
                    </th>
                    <td
                      className="balance"
                      aria-label={r[metric] == null ? "Unavailable" : gap === 0 ? "At median" : gap > 0 ? "Above median" : "Below median"}
                    >
                      {bar}
                    </td>
                    {keys.map((k) => (
                      <td className={k === metric ? "sorted" : ""} key={k}>
                        {show(r, k)}
                        {k === metric && bar}
                      </td>
                    ))}
                    <td>
                      <button
                        className="expand"
                        aria-expanded={expanded}
                        aria-label={"Details for " + r.clubName}
                        onClick={() => toggle(id)}
                      >
                        <IconChevronDown size={16} />
                      </button>
                    </td>
                  </tr>
                  {expanded && (
                    <tr>
                      <td className="more-data" colSpan={keys.length + 4}>
                        <ClubRanks row={r} rows={rows} year={year} section={section} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </ScrollTable>
          <p className="book-note">
            {section === "ratings" && (
              <>
                <span className="plot-dot" aria-hidden="true" />
                Highlighted in the offense and defense plot.{" "}
              </>
            )}
            Bars show the distance from the median. Select a heading to sort. Select again to reverse.
          </p>
        </section>
        {children}
      </div>
    </>
  );
}
