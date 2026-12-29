import { useState, useEffect, useEffectEvent, useRef } from "react";
import IconPlayerPlayFilled from "@tabler/icons-react/dist/esm/icons/IconPlayerPlayFilled.mjs";
import IconPlayerPauseFilled from "@tabler/icons-react/dist/esm/icons/IconPlayerPauseFilled.mjs";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import IconChevronLeft from "@tabler/icons-react/dist/esm/icons/IconChevronLeft.mjs";
import CompetitionContext from "../lib/CompetitionContext";
import { Badge, Delta, Picker, Profile, TeamLink } from "./StandingsParts";
import { options, byClub } from "./standingsData";

function Plot({ rows, lines, rounds, roundLabel, index, focus, rival, choose, onRound, solo }) {
  const slot = useRef(null);
  const [size, setSize] = useState(740);
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => setSize(entry.contentRect.width));
    ro.observe(slot.current);
    return () => ro.disconnect();
  }, []);
  const count = rows.length,
    width = Math.max(size, 255),
    height = width < 510 ? 320 : 425;
  const x = (i) => 32 + (i * (width - 67)) / Math.max(1, rounds.length - 1);
  const y = (n) => 20 + ((n - 1) * (height - 60)) / Math.max(1, count - 1);
  const step = Math.ceil(rounds.length / Math.max(3, Math.floor(width / 45)));
  const named = [focus, rival].filter(Boolean);
  const paths = solo ? [focus] : [...rows.filter((r) => r !== focus && r !== rival), rival, focus].filter(Boolean);
  return (
    <div ref={slot} className="graph">
      <svg
        width="100%"
        height={height}
        viewBox={"0 0 " + width + " " + height}
        role="img"
        aria-label={
          "Official positions by round for " +
          named.map((r) => r.clubName).join(" and ") +
          (solo ? "" : ", with the other teams in gray") +
          ". The table after the chart lists each position."
        }
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          onRound(
            Math.max(0, Math.min(rounds.length - 1, Math.round(((e.clientX - rect.left - 32) * (rounds.length - 1)) / (width - 67)))),
          );
        }}
      >
        {lines.map((l) => (
          <rect
            className={l.tier}
            x={26}
            y={y(l.from - 0.5)}
            width={width - 52}
            height={y(l.to + 0.5) - y(l.from - 0.5)}
            fill="currentColor"
            opacity=".075"
            key={l.to}
          />
        ))}
        {rows.map((r, i) => (
          <g key={r.id}>
            <line x1={26} x2={width - 26} y1={y(i + 1)} y2={y(i + 1)} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={16} y={y(i + 1) + 4} textAnchor="end">
              {i + 1}
            </text>
          </g>
        ))}
        {rounds.map(({ round }, i) =>
          i === rounds.length - 1 || (i % step === 0 && rounds.length - 1 - i >= step * 0.6) ? (
            <text key={round} x={x(i)} y={height - 10} textAnchor="middle">
              {roundLabel(i)}
            </text>
          ) : null,
        )}
        {index >= 0 && <line x1={x(index)} x2={x(index)} y1={8} y2={height - 26} stroke="var(--dim)" strokeDasharray="4 4" />}
        {paths.map((r) => {
          const first = r === focus,
            second = r === rival,
            featured = first || second;
          const color = first ? "var(--primary-text)" : second ? "var(--color-info)" : "var(--dim)";
          const pts = r.track.slice(0, index + 1);
          return (
            <g key={r.id} opacity={featured ? 1 : rival ? 0.12 : 0.32}>
              <path
                d={pts.map((n, i) => (n == null ? "" : (i === 0 || pts[i - 1] == null ? "M" : "L") + x(i) + "," + y(n))).join(" ")}
                fill="none"
                stroke={color}
                strokeWidth={featured ? 3 : 1.35}
                strokeLinejoin="round"
                strokeDasharray={second ? "6 3" : undefined}
              />
              {featured &&
                pts.map(
                  (n, i) =>
                    n != null && (
                      <circle key={i} cx={x(i)} cy={y(n)} r={i === index ? 5 : 2.5} stroke={color} strokeWidth="2" fill="var(--paper)" />
                    ),
                )}
              {!featured && pts[index] != null && <circle cx={x(index)} cy={y(pts[index])} r="2.5" fill={color} />}
            </g>
          );
        })}
      </svg>
      <div className="plot-key">
        {named.map((r) => (
          <button key={r.id} onClick={() => choose(r.id)}>
            <Badge row={r} size={21} />
            {r.short}
            {r.rank ? " · #" + r.rank : ""}
          </button>
        ))}
        {!solo && (
          <span className="others">
            <i aria-hidden="true" />
            Other teams, for context
          </span>
        )}
      </div>
      <div className="sr-only">
        <table>
          <caption>Position after each round</caption>
          <thead>
            <tr>
              <th scope="col">Round</th>
              {named.map((r) => (
                <th key={r.id} scope="col">
                  {r.clubName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rounds.slice(0, index + 1).map(({ round }, i) => (
              <tr key={round}>
                <th scope="row">Round {roundLabel(i)}</th>
                {named.map((r) => (
                  <td key={r.id}>{r.track[i] ?? "Not available"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Snapshot({ rows, focus, rival, choose, year }) {
  return (
    <section className="snapshot frame">
      <div className="lined">
        <h2>Round standings</h2>
        <small>W–L</small>
      </div>
      <table aria-label="Round standings">
        <tbody>
          {rows.map((r) => (
            <tr className={r === focus ? "chosen" : r === rival ? "rival" : ""} key={r.id}>
              <td>{r.rank ?? "–"}</td>
              <th scope="row">
                <div className="club-entry">
                  <TeamLink row={r} year={year} />
                  <button aria-label={"Follow " + r.clubName} aria-pressed={r === focus} onClick={() => choose(r.id)}>
                    {r.short}
                  </button>
                </div>
              </th>
              <td>
                <Delta value={r.delta} />
              </td>
              <td>
                <strong>{r.record}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="lined">
        <b>{focus.short}</b>
        <Profile row={focus} year={year} />
      </div>
    </section>
  );
}
function Summary({ row, step, lines, year }) {
  const history = row.track.slice(0, step + 1).filter((n) => n != null);
  const last = lines.at(-1)?.to;
  return (
    <section className="round-info">
      <Badge row={row} size={45} />
      <div>
        <h3>{row.short}</h3>
        <small>
          {row.rank ? "#" + row.rank + " · " : ""} {row.record} {row.delta ? <Delta value={row.delta} /> : null}
        </small>
      </div>
      <div>
        <small>Best</small>
        <b>{history.length ? "#" + Math.min(...history) : "–"}</b>
      </div>
      {last && (
        <div>
          <small>Rounds in top {last}</small>
          <b>
            {history.filter((n) => n <= last).length}/{history.length}
          </b>
        </div>
      )}
      <Profile row={row} year={year} />
    </section>
  );
}

export default function RaceView({
  year,
  phase,
  lines,
  title,
  rounds,
  p: params,
  rows,
  change: update,
  local,
  stageName,
  scheduled,
  showContext,
}) {
  // Replays displayed side by side have independent clocks. A single replay is shareable.
  const [groupState, setGroupState] = useState({});
  const p = local ? groupState : params;
  // Range input events can arrive before a transition commits the updated URL.
  const [step, setStep] = useState(() => p.step);
  function change(values) {
    if (values.step != null) setStep(values.step);
    if (local) setGroupState((prev) => ({ ...prev, ...values }));
    else update(values, true);
  }
  const pick = rows.find((r) => r.id === p.club) ?? rows.find((r) => r.rank === lines[0]?.to) ?? rows[0];
  const [play, setPlay] = useState(false);
  const [speed, setSpeed] = useState(1000);
  const last = rounds.length - 1;
  const index =
    step != null && Number(step) === 0
      ? -1
      : rounds.some((r) => r.round === Number(step))
        ? rounds.findIndex((r) => r.round === Number(step))
        : last;
  const jump = (i) => {
    setPlay(false);
    change({ step: rounds[i]?.round ?? 0 });
  };
  const advance = useEffectEvent(() => {
    if (!play || index >= last) return;
    change({ step: rounds[index + 1].round });
    if (index + 1 === last) setPlay(false);
  });
  useEffect(() => {
    if (!play || index >= last) return;
    const handle = setTimeout(() => advance(), speed);
    return () => clearTimeout(handle);
  }, [play, index, last, speed]);
  if (last < 0) return <p className="notice">Round snapshots unavailable.</p>;
  const current = rounds[index];
  // The address and the data keep season-wide round numbers. A grouped stage shows its own, from 1.
  const roundLabel = (i) => (stageName ? i + 1 : rounds[i].round);
  const roundName = current
    ? (stageName ? stageName + ": " : "") + "Round " + roundLabel(index) + (scheduled ? " of " + scheduled : "")
    : (stageName ?? "Season") + " start";
  // Rounds still to come are in the schedule but never in the replay.
  const span = scheduled > rounds[last].round ? "to R" + rounds[last].round : "season";
  const clubs = byClub(rows);
  const snapshot = !current
    ? rows.map((r) => ({ ...r, rank: null, record: "0-0", delta: null })).sort((a, b) => a.clubName.localeCompare(b.clubName))
    : current.standings
        .filter((t) => clubs.has(t.clubCode) && t.position != null)
        .map((t) => {
          const r = clubs.get(t.clubCode),
            prev = r.track[index - 1];
          return { ...r, rank: t.position, record: t.gamesWon + "-" + t.gamesLost, delta: prev != null ? prev - t.position : null };
        })
        .sort((a, b) => a.rank - b.rank);
  const focus = snapshot.find((t) => t.id === pick.id) ?? snapshot[0];
  if (!focus) return <p>No clubs in this round.</p>;
  const others = snapshot.filter((r) => r !== focus);
  const opponent = p.rival ?? rows.find((r) => r.rank === pick.rank + 1)?.id ?? rows[0].id;

  const solo = opponent === "none";
  const allTeams = opponent === "all";
  const rival = !solo && !allTeams ? (others.find((r) => r.id === opponent) ?? others[0]) : null;
  const choose = (club) => change({ club, rival: club === rival?.id ? focus.id : (rival?.id ?? p.rival) });
  const compare = [focus, rival].filter(Boolean);
  const chart = { solo, rows: snapshot, focus, rival, choose, index, lines, rounds, roundLabel, onRound: jump, year };
  const replay = () => {
    if (index === last) change({ step: 0, rival: rival?.id ?? p.rival });
    setPlay(!play);
  };
  return (
    <>
      {showContext && <CompetitionContext seasonCode={year} phaseCode={phase} roundNumber={current?.round ?? 0} />}
      <div className="race-controls frame">
        <button className="play" onClick={replay}>
          {play ? <IconPlayerPauseFilled size={15} /> : <IconPlayerPlayFilled size={15} />}
          {play ? "Pause" : (index === last ? "Replay " : "Play ") + span}
        </button>
        <div className="scrub">
          <button aria-label="Previous round" disabled={index < 0} onClick={() => jump(index - 1)}>
            <IconChevronLeft size={16} />
          </button>
          <input
            type="range"
            min={0}
            max={last + 1}
            aria-label="Round shown in the race"
            value={index + 1}
            aria-valuetext={roundName}
            onChange={(e) => jump(+e.target.value - 1)}
          />
          <button aria-label="Next round" disabled={index === last} onClick={() => jump(index + 1)}>
            <IconChevronRight size={16} />
          </button>
        </div>
        <b className={stageName ? "badge badge-primary" : ""}>{roundName}</b>
        <Picker
          label="Playback speed"
          hiddenLabel
          value={speed}
          options={{ 2000: "0.5×", 1000: "1×", 500: "2×" }}
          onChange={(s) => setSpeed(+s)}
        />
      </div>
      <div className="tools">
        <Picker label="Follow" value={focus.id} options={options(rows)} onChange={choose} />
        <Picker
          label="Compare"
          value={allTeams ? "all" : (rival?.id ?? "none")}
          options={{ none: "None", all: "All teams", ...options(rows.filter((r) => r.id !== focus.id)) }}
          onChange={(rival) => change({ rival })}
        />
        <div className="keyline">
          {lines.map((l) => (
            <span key={l.to} className={l.tier}>
              {title[l.tier]} {l.from}–{l.to}
            </span>
          ))}
        </div>
      </div>
      <div className={"race-layout duel" + (!rival ? " solo" : "")}>
        <div className="frame graph-pane">
          <h2>{solo ? "Position by round" : allTeams ? "Position against all teams" : "Positions compared by round"}</h2>
          <div className="snapshot-summary">
            {compare.map((r) => (
              <Summary key={r.id} row={r} step={index} lines={lines} year={year} />
            ))}
          </div>
          <Plot {...chart} />
          <p className="book-note">Select a round on the chart or use the slider. The arrows compare consecutive rounds.</p>
        </div>
        <Snapshot {...chart} />
      </div>
    </>
  );
}
