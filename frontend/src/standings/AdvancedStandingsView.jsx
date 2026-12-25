import { TabPanel } from "../lib/TabStrip";
import EmptyText from "../lib/EmptyText";
import { Club, Picker, Profile } from "./StandingsParts";
import { enrich, options } from "./standingsData";
import { columns, fields, lower, show, position, weak } from "./metrics";
import AdvancedTable from "./AdvancedTable";
import AdvancedExplainedView from "./AdvancedExplainedView";
function RatingPlot({ rows, focus }) {
  const list = rows.filter((r) => r.offensiveRating != null && r.defensiveRating != null);
  if (!list.length) return null;
  const mean = focus.leagueOffensiveRating;
  const range = Math.max(1, ...list.flatMap((r) => [Math.abs(r.offensiveRating - mean), Math.abs(r.defensiveRating - mean)]));
  const x = (r) => 153 + ((r.offensiveRating - mean) * 121) / range;
  const y = (r) => 110 + ((r.defensiveRating - mean) * 84) / range;
  return (
    <section className="frame rating-plot">
      <h2>Offense vs defense</h2>
      <svg
        viewBox="0 0 300 215"
        role="img"
        aria-label={
          focus.clubName +
          " scores " +
          show(focus, "offensiveRating") +
          " and allows " +
          show(focus, "defensiveRating") +
          " per 100 possessions"
        }
      >
        <path d="M153 10V210 M5 110H295" stroke="var(--dim)" strokeDasharray="4 4" />
        <text x="4" y="13">
          Fewer allowed
        </text>
        <text x="296" y="210" textAnchor="end">
          More scored
        </text>
        {list
          .filter((r) => r !== focus)
          .map((r) => (
            <circle key={r.clubCode} cx={x(r)} cy={y(r)} r="4.5" fill="var(--dim)" stroke="var(--paper)" />
          ))}
        {list.includes(focus) && (
          <circle cx={x(focus)} cy={y(focus)} r="7" stroke="var(--ink)" strokeWidth="2" fill="var(--primary-text)" />
        )}
      </svg>
      <p>
        {focus.short} · {show(focus, "offensiveRating")} scored, {show(focus, "defensiveRating")} allowed per 100 possessions. Dashed lines
        mark the league average of {focus.leagueOffensiveRating?.toFixed(1)}.
      </p>
    </section>
  );
}

const rank = (r, rows, k) => (r[k] == null ? "—" : "#" + position(r, rows, k));
function RankedBars({ rows, metric, focus, choose }) {
  const vals = rows.map((r) => r[metric]).filter((n) => n != null);
  const low = Math.min(...vals, 0),
    high = Math.max(...vals, 0),
    scale = (n) => (100 * (n - low)) / (high - low || 1);
  return (
    <section className="frame bars">
      <div className="book-caption">
        <b>{fields[metric][1]}</b>
        <span>{lower(metric) ? "Lowest" : "Highest"} first</span>
      </div>
      {rows.map((r) => (
        <button key={r.clubCode} onClick={() => choose(r.clubCode)} aria-pressed={r === focus}>
          <small>{rank(r, rows, metric)}</small>
          <Club row={r} />
          <span className="bar-axis">
            <i style={{ left: scale(0) + "%" }} />
            {r[metric] != null && (
              <span
                className={weak(metric, r[metric]) ? "negative" : ""}
                style={{ left: scale(Math.min(r[metric], 0)) + "%", width: Math.abs(scale(r[metric]) - scale(0)) + "%" }}
              />
            )}
          </span>
          <b>{show(r, metric)}</b>
        </button>
      ))}
    </section>
  );
}

export default function AdvancedStandingsView({ year, stats, round, p, change, teams, grouped, section, select, compact }) {
  const Panel = compact ? "div" : TabPanel;
  const rows = stats.standings.map((t) => ({ ...enrich(t, teams), gap: t.pythagoreanWins == null ? null : t.wins - t.pythagoreanWins }));
  if (!rows.length) return <EmptyText>Advanced standings not available yet for this selection.</EmptyText>;
  const focus = rows.find((t) => t.clubCode === p.club) ?? rows[0];
  const missing = section === "schedule" && rows.every((t) => !t.connected);
  return (
    <Panel id="advanced-standings-panel" className="advanced-content" {...(compact ? {} : { scroll: false })}>
      {missing ? (
        <p className="notice">
          These clubs are not connected by enough games to adjust for their opponents.{" "}
          <button onClick={() => select("ratings")}>View raw ratings</button>
        </p>
      ) : section === "explained" ? (
        <Explained rows={rows} focus={focus} year={year} p={p} change={change} />
      ) : (
        <AdvancedTable
          key={section}
          rows={rows}
          year={year}
          section={section}
          p={p}
          change={change}
          focus={focus}
          grouped={grouped}
          round={round}
        >
          {section === "ratings" && (
            <aside className="sidebook">
              <RatingPlot rows={rows} focus={focus} />
            </aside>
          )}
        </AdvancedTable>
      )}
    </Panel>
  );
}

function Explained({ rows, focus, year, p, change }) {
  const keys = columns.explained;
  const metric = keys.includes(p.metric) ? p.metric : keys[0];
  const info = fields[metric];
  const choose = (club) => change({ club }, true);
  const sorted = [...rows].sort((a, b) =>
    a[metric] == null ? Number(b[metric] != null) : b[metric] == null ? -1 : (a[metric] - b[metric]) * (lower(metric) ? 1 : -1),
  );
  return (
    <>
      <div className="tools explanation-select">
        <Picker
          label="Explain"
          value={metric}
          options={Object.fromEntries(keys.map((k) => [k, fields[k][1]]))}
          onChange={(metric) => change({ metric })}
        />
        <Picker label="Club" value={focus.clubCode} options={options(rows)} onChange={choose} />
      </div>
      <div className="analysis-layout with-side explain">
        <RankedBars rows={sorted} focus={focus} metric={metric} choose={choose} />
        <aside className="sidebook">
          <section className="frame explanation">
            <h2>{info[1]}</h2>
            <p>{info[2]}</p>
            <h3>
              <Club row={focus} /> {show(focus, metric)}
            </h3>
            <p>
              {focus[metric] != null
                ? focus.short +
                  " ranks " +
                  rank(focus, rows, metric) +
                  " among " +
                  rows.filter((t) => t[metric] != null).length +
                  " clubs. " +
                  (lower(metric) ? "Lower" : "Higher") +
                  " values rank first."
                : "Unavailable in this selection."}
            </p>
            <Profile row={focus} year={year} />
            <AdvancedExplainedView key={metric} metric={metric} selected={focus} entries={rows} />
          </section>
        </aside>
      </div>
    </>
  );
}
