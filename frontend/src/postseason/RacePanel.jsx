import { teamPath } from "../lib/pagePaths";
import { Link } from "react-router";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import Panel from "../lib/Panel";
import { ordinal } from "../teams/teamLeague";
import { raceMargin } from "./bracketModel";
import Crest from "../lib/Crest";

// `short` is the label below sm, where the table has little room. A club still only "in the race" gets no badge.
const CHIPS = {
  playoffs: { label: "In the Playoffs", short: "Playoffs", tone: "badge-success" },
  playin: { label: "Play-In or better", short: "Play-In", tone: "badge-info" },
  "playin-race": { label: "Play-In race", short: "Race", tone: "badge-warning" },
};

const games = (count) => count + (count === 1 ? " game" : " games");

// The reference club's own games in hand are told once for the zone, not on every row.
function Margin({ wins, inHand }) {
  return (
    <>
      {wins === 0 ? (
        "Level"
      ) : (
        <>
          {(wins > 0 ? "+" : "-") + Math.abs(wins)} <span aria-hidden="true">W</span>
          <span className="sr-only">{Math.abs(wins) === 1 ? " win" : " wins"}</span>
        </>
      )}
      {inHand > 0 ? <span className="muted block text-xs font-normal whitespace-normal">{games(inHand) + " in hand"}</span> : null}
    </>
  );
}

// Each zone's clubs are measured against the club on the other side of its line: the first club below it, or for the
// chasers the last club above it.
function raceZones(stillIn, directSeeds, playInLast) {
  const zones = [
    { title: "Playoffs", from: 1, to: directSeeds, reference: directSeeds + 1 },
    ...(playInLast > directSeeds ? [{ title: "Play-In", from: directSeeds + 1, to: playInLast, reference: playInLast + 1 }] : []),
    { title: "Chasing", from: playInLast + 1, to: Infinity, reference: playInLast },
  ];
  return zones
    .map((zone) => ({ ...zone, clubs: stillIn.filter((entry) => entry.basic.position >= zone.from && entry.basic.position <= zone.to) }))
    .filter((zone) => zone.clubs.length > 0);
}

function ZoneTable({ zone, standings, race, info, nameOf }) {
  const reference = standings.find((entry) => entry.basic.position === zone.reference);
  const margins = reference ? zone.clubs.map((entry) => raceMargin(entry, reference)) : [];
  const first = zone.clubs[0].basic.position;
  const last = zone.clubs.at(-1).basic.position;
  return (
    <section className="min-w-0">
      <h4 className="subhead flex items-baseline gap-2">
        {zone.title}{" "}
        <span className="muted text-xs font-semibold tabular-nums">{first === last ? first : first + "-" + last}</span>
      </h4>
      <table className="table table-xs mt-1 w-full max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5">
        <thead>
          <tr className="muted text-xs uppercase">
            <th className="w-6 text-right sm:w-8">#</th>
            <th>Club</th>
            <th className="text-right">W-L</th>
            {reference ? (
              <th
                className="whitespace-nowrap text-right normal-case"
                title={"Wins against " + nameOf(reference) + ", " + ordinal(zone.reference) + " (" + reference.basic.gamesWon + "-" + reference.basic.gamesLost + ")"}
              >
                vs {ordinal(zone.reference)}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {zone.clubs.map((entry, index) => {
            const chip = CHIPS[race.get(entry.clubCode)?.status];
            const team = info.get(entry.clubCode);
            const crestUrl = team?.crestUrl ?? entry.crestUrl;
            return (
              <tr key={entry.clubCode}>
                <td className="muted text-right tabular-nums">{entry.basic.position}</td>
                <td>
                  <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                    <Crest url={crestUrl} keepSlot className="h-5 w-5 flex-none" />
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="min-w-0 font-semibold max-sm:wrap-break-word sm:truncate">{team?.abbreviatedName ?? entry.clubName}</span>
                      {chip ? (
                        <span className={"badge badge-sm whitespace-nowrap " + chip.tone}>
                          <span className="sm:hidden" aria-hidden="true">
                            {chip.short}
                          </span>
                          <span className="max-sm:sr-only">{chip.label}</span>
                        </span>
                      ) : null}
                    </span>
                  </span>
                </td>
                <td className="text-right tabular-nums">
                  {entry.basic.gamesWon}-{entry.basic.gamesLost}
                </td>
                {reference ? (
                  <td className="whitespace-nowrap text-right tabular-nums">
                    <Margin {...margins[index]} />
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

// Clinch/out claims stay conservative: tied wins can still change the qualifying clubs.
export default function RacePanel({ standings, teams, race, directSeeds, playInLast }) {
  const info = new Map(teams.map((team) => [team.clubCode, team]));
  const stillIn = standings.filter((entry) => race.get(entry.clubCode)?.status !== "out");
  const out = standings.filter((entry) => race.get(entry.clubCode)?.status === "out");
  const nameOf = (entry) => info.get(entry.clubCode)?.abbreviatedName ?? entry.clubName;
  const zones = raceZones(stillIn, directSeeds, playInLast);
  const anyBadge = stillIn.some((entry) => CHIPS[race.get(entry.clubCode)?.status]);
  return (
    <Panel className="p-4">
      <p className="eyebrow mb-0.5">THE RACE</p>
      <h3 className="panel-title mb-3">Race for the bracket</h3>
      <div className={"grid gap-6 " + (zones.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
        {zones.map((zone) => (
          <ZoneTable key={zone.title} zone={zone} standings={standings} race={race} info={info} nameOf={nameOf} />
        ))}
      </div>
      {anyBadge ? null : <p className="muted mt-3 text-sm">{out.length ? "No club has clinched yet." : "No club has clinched or been knocked out yet."}</p>}
      {out.length > 0 ? (
        <p className="muted mt-3 text-sm">
          <span className="font-semibold">Out of the race ({out.length}):</span> {out.map(nameOf).join(", ")}
        </p>
      ) : null}
    </Panel>
  );
}

function RaceRow({ entry, zone, reference, race, season, full, start }) {
  const { team, basic, clubCode } = entry;
  const status = race.get(clubCode)?.status;
  const chip = status === "out" ? "Eliminated" : CHIPS[status]?.label;
  const margin = reference && raceMargin(entry, reference);
  const gap = !margin ? "—" : margin.wins === 0 ? "Level" : (margin.wins > 0 ? "+" : "") + margin.wins;
  return (
    <div className={full ? "race-entry" : undefined}>
      {start && <div className={"cut " + zone.tone}><b>{zone.label}</b>{reference && <span>to #{zone.reference}</span>}</div>}
      <Link to={teamPath(season, team ?? { clubCode, name: entry.clubName })} className={full ? "mini-rank " + zone.tone : "ps-rank"}>
        <span className="team">
          <small>{basic.position}</small>
          <Crest url={team?.crestUrl ?? entry.crestUrl} animate={false} keepSlot className="logo" />
          <b>{team?.abbreviatedName ?? entry.clubName}{chip && <span className="block text-xs">{chip}</span>}</b>
        </span>
        <b>{basic.gamesWon}–{basic.gamesLost}</b>
        <span>{basic.lastTenRecord?.replace("-", "–") ?? "—"}</span>
        <strong className={zone.tone}>
          <span className="sr-only">Win gap to #{zone.reference} </span>{gap}
          {margin?.inHand > 0 && <span className="block text-xs font-normal">{margin.inHand} in hand</span>}
        </strong>
      </Link>
    </div>
  );
}

export function QualificationRace({ season, clubs, race, directSeeds, playInLast, all, toggle }) {
  const entries = [...clubs.values()];
  const zones = [
    { tone: "direct", label: "Direct playoffs · 1–" + directSeeds, to: directSeeds, reference: directSeeds + 1 },
    { tone: "playin", label: `Play-in · ${directSeeds + 1}–${playInLast}`, to: playInLast, reference: playInLast + 1 },
    { tone: "out", label: `Outside · ${playInLast + 1}–${entries.length}`, to: Infinity, reference: playInLast },
  ];
  const near = entries.filter(({ basic }) => basic.position >= directSeeds - 2 && basic.position <= playInLast + 2);
  const split = Math.ceil(entries.length / 2);
  const lists = all ? [entries.slice(0, split), entries.slice(split)] : [near];
  const zoneOf = entry => zones.find(zone => entry.basic.position <= zone.to);
  return (
    <section className={"paper race" + (all ? " expanded" : "")}>
      <div className="heading">
        <h2>Qualification race</h2>
        <button className="action" aria-expanded={all} onClick={toggle}>
          {all ? "Near cutoffs" : "All " + entries.length + " clubs"} <IconChevronRight size={16} />
        </button>
      </div>
      {all && <div className="zones">{zones.map(zone => <span key={zone.tone} className={zone.tone}>{zone.label}</span>)}</div>}
      <div className={all ? "race-halves" : "rank-list"}>
        {lists.map((list, i) => (
          <div className={all ? "half" : "near-list"} key={i}>
            <div className={all ? "mini-rank column-titles" : "ps-rank labels"}>
              <span>Rank &amp; club</span><span>W–L</span><span>Last 10</span><span>{all ? "Gap" : "Win gap"}</span>
            </div>
            {list.map((entry, index) => {
              const zone = zoneOf(entry);
              return <RaceRow key={entry.clubCode} entry={entry} zone={zone} season={season} race={race} full={all}
                reference={entries.find(row => row.basic.position === zone.reference)}
                start={index === 0 ? !i || zoneOf(entries[split - 1]) !== zone : zoneOf(list[index - 1]) !== zone} />;
            })}
          </div>
        ))}
      </div>
      <p>Win gap compares wins to #{directSeeds + 1} for direct playoffs, #{playInLast + 1} for the play-in and #{playInLast} for clubs outside. Level means tied on wins.</p>
    </section>
  );
}
