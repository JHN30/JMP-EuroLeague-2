import { useRef, useState } from "react";
import { teamAhead, teamLine } from "../lib/boxstats";
import { playerName } from "../lib/events";
import { topPerformers } from "../lib/performers";

const LABELS = ["PTS", "REB", "AST"];

function Leader({ label, best, code, showLabel = true }) {
  const dialog = useRef(null);
  const [stat, setStat] = useState({ value: best?.value, changed: false });
  if (stat.value !== best?.value) setStat({ value: best?.value, changed: stat.value != null && best != null });
  const tied = best?.players.length > 1;
  const content = (
    <>
      {showLabel && <small>{label}</small>}
      <strong key={stat.value} className={stat.changed ? "stat-bump" : undefined}>{stat.value ?? "–"}</strong>
      <span>
        {best && playerName(best.players[0].name)}
        {tied && <u> +{best.players.length - 1}</u>}
      </span>
    </>
  );
  if (!tied) return <div className="leader">{content}</div>;
  return (
    <>
      <button type="button" className="leader" aria-haspopup="dialog"
        aria-label={`${best.players.length} ${code} players tied at ${best.value} ${label}, including ${playerName(best.players[0].name)}`}
        onClick={() => dialog.current.showModal()}>
        {content}
      </button>
      <dialog
        ref={dialog}
        className="m-auto rounded-box bg-base-100 p-5 text-left text-base-content backdrop:bg-black/50"
        aria-label={`Tied ${code} leaders for ${label}`}
      >
        <b>
          {code} · {best.value} {label}
        </b>
        {best.players.map(p => (
          <p key={p.id} className="mt-2">
            {playerName(p.name)}
          </p>
        ))}
        <form method="dialog">
          <button className="btn btn-outline mt-4">Close</button>
        </form>
      </dialog>
    </>
  );
}

function teamTotals(boxscore) {
  const [home, away] = [0, 1].map(i => teamLine(boxscore?.[i]?.totals));
  return home.map(({ label, value }, i) => ({
    label: i < 2 ? `${label}%` : label,
    values: [value, away[i].value],
    ahead: teamAhead(label, value, away[i].value),
  }));
}

export function Leaders({ boxscore, side, code }) {
  return (
    <>
      <div className="top-three">
        {topPerformers(boxscore)
          .slice(0, 3)
          .map(({ key, teams }, i) => (
            <Leader key={key} label={LABELS[i]} best={teams[side]} code={code} />
          ))}
      </div>
      <div className="totals">
        {teamTotals(boxscore).map(({ label, values, ahead }) => (
          <span key={label}>
            <small>{label}</small>
            <b className={ahead === side ? "ahead" : ""}>{values[side]}</b>
          </span>
        ))}
      </div>
    </>
  );
}

/** Both clubs in one table for a stacked layout, so each club is named once above its own column. */
export function LeaderComparison({ boxscore, codes }) {
  return (
    <table className="comparison">
      <caption className="sr-only">Leaders and team totals</caption>
      <thead>
        <tr>
          <th scope="col">{codes[0]}</th>
          <th scope="col"><span className="sr-only">Stat</span></th>
          <th scope="col">{codes[1]}</th>
        </tr>
      </thead>
      <tbody className="top-three">
        {topPerformers(boxscore).slice(0, 3).map(({ key, teams }, i) => (
          <tr key={key}>
            <td><Leader label={LABELS[i]} best={teams[0]} code={codes[0]} showLabel={false} /></td>
            <th scope="row">{LABELS[i]}</th>
            <td><Leader label={LABELS[i]} best={teams[1]} code={codes[1]} showLabel={false} /></td>
          </tr>
        ))}
      </tbody>
      <tbody className="team-totals">
        {teamTotals(boxscore).map(({ label, values, ahead }) => (
          <tr key={label}>
            <td className={ahead === 0 ? "ahead" : undefined}>{values[0]}</td>
            <th scope="row">{label}</th>
            <td className={ahead === 1 ? "ahead" : undefined}>{values[1]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
