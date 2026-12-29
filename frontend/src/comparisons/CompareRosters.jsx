import { useState } from "react";
import IconArrowUpRight from "@tabler/icons-react/dist/esm/icons/IconArrowUpRight.mjs";
import IconChevronDown from "@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getSeasons, getTeamPlayersAdvanced, getTeamRoster } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import EmptyText from "../lib/EmptyText";
import Crest from "../lib/Crest";
import { Avatar } from "../leaders/LeaderParts";
import { advancedScopeForPhase } from "../teams/teamLeague";
import { fetchTeamRosterStats } from "../teams/teamRosterStats";
import { absentFromSeason } from "./teamCompare";
import { OverviewSwitch } from "./OverviewSummary";
import { ImpactRowsSkeleton, RostersSkeleton } from "./CompareSkeleton";
import useClubEntities from "./useClubEntities";
import { GAME_COLUMNS, IMPACT_COLUMNS, POSITIONS, formatStat, positionGroup, sortedBy, squad } from "./rosterComparison";
import "./compareRosters.css";

const ROSTER_LIMIT = 100;
const sides = ["first-side", "second-side"];

function Team({ club, side }) {
  return (
    <strong className={`club ${sides[side]}`}>
      <Crest url={club.crestUrl} className="size-8" />
      <span className="club-name">{club.label}</span>
      <span className="club-code">{club.code}</span>
    </strong>
  );
}

function PlayerLink({ player, spotlight = false }) {
  const name = player.name + (player.multi ? " *" : "");
  return player.href ? <Link to={player.href}>{name}{spotlight && <IconArrowUpRight aria-hidden="true" size={20} />}</Link> : name;
}

function CompareLink({ picks: [a, b], seasonCode, phaseCode }) {
  if (!a?.personKey || !b?.personKey) return null;
  if (a.personKey === b.personKey) return <small>Pick two different players.</small>;
  const params = new URLSearchParams({ view: "players", playerA: a.personKey, playerB: b.personKey, phase: phaseCode });
  return (
    <Link className="compare-link" to={`/${seasonCode}/compare?${params}`} aria-label={`Compare players, ${a.name} and ${b.name}`}>
      Compare players <span aria-hidden="true">→</span>
    </Link>
  );
}

function Fact({ pair, label, values, highlight }) {
  return (
    <div className={highlight ? "fact highlight" : "fact"}>
      <span>{label}</span>
      {pair.map((club, i) => (
        <b key={club.id} className={sides[i]}><span className="sr-only">{club.label} </span>{values[i]}</b>
      ))}
    </div>
  );
}

function measure(value, unit = "") {
  if (value == null) return "—";
  return unit === "decimal" ? value.toFixed(1) : Math.round(value) + unit;
}

function PositionMatchups({ pair, seasonCode, phaseCode, showShares }) {
  const [position, setPosition] = useState(() =>
    POSITIONS.find((role) => pair.every((club) => positionGroup(club, role).count)) ?? "All"
  );
  const [selections, setSelections] = useState({});
  const groups = pair.map((club) => positionGroup(club, position));
  const options = groups.map((group) => sortedBy(group.rows, "pir"));
  const picks = options.map((players, i) => players.find((p) => p.key === selections[position]?.[i]) ?? players[0]);
  const noun = position === "All" ? "player" : position.slice(0, -1).toLowerCase();
  const facts = [
    ["count", "Played"],
    ...(position === "All" ? [] : [["minutes", "Min share", "%"], ["points", "Pts share", "%"]]),
    ["height", "Avg height", " cm"], ["age", "Avg age", "decimal"], ["weight", "Avg weight", " kg"],
  ];
  const metrics = [["pir", "PIR"], ["minutes", "Minutes"], ["points", "Points"], ["rebounds", "Rebounds"], ["assists", "Assists"]];
  if (showShares) metrics.push(["winShares", "Win Shares (total)"]);

  return (
    <section aria-label="Position matchups">
      <div className="section-title">
        <h2 className="panel-title">Position matchups</h2>
        <OverviewSwitch label="Matchup position" choices={[...POSITIONS, "All"]} value={position} onChange={setPosition} />
      </div>
      <div className="panel">
        <div className="spotlight">
          {pair.map((club, i) => {
            const player = picks[i];
            return (
              <div className={`spot ${sides[i]}`} key={club.id}>
                <Team club={club} side={i} />
                {player ? (
                  <>
                    <Avatar imageUrl={player.imageUrl} size="portrait" />
                    <div className="player-name"><PlayerLink player={player} spotlight /></div>
                    <small>{[player.games + " GP", player.heightCm && player.heightCm + " cm", player.age && player.age + " yrs"].filter(Boolean).join(" · ")}</small>
                    <label className="pick">
                      Change {noun} <IconChevronDown aria-hidden="true" size={16} />
                      <select aria-label={`Choose a ${club.label} ${noun}`} value={player.key}
                        onChange={(event) => setSelections({ ...selections, [position]: { ...selections[position], [i]: event.target.value } })}>
                        {options[i].map((p) => <option key={p.key} value={p.key}>{p.name} · {formatStat(p, "pir")} PIR</option>)}
                      </select>
                    </label>
                  </>
                ) : <small>No appearances</small>}
              </div>
            );
          })}
          <div className="match-stats" aria-live="polite">
            <small>{selections[position] ? "Selected players" : "Highest PIR per game"}</small>
            {metrics.map(([key, label]) => (
              <Fact key={key} pair={pair} label={label} values={picks.map((p) => formatStat(p, key))} highlight={key === "pir"} />
            ))}
            <CompareLink {...{ picks, seasonCode, phaseCode }} />
          </div>
        </div>
        <div className={position === "All" ? "position-summary all-positions" : "position-summary"}>
          <h3>All {noun}s</h3>
          {facts.map(([key, label, unit]) => (
            <Fact key={key} pair={pair} label={label} values={groups.map((g) => measure(g[key], unit))} />
          ))}
        </div>
      </div>
    </section>
  );
}

function Distribution({ pair, share }) {
  return (
    <div className="panel distribution">
      {pair.map((club, i) => {
        const values = POSITIONS.map((position) => positionGroup(club, position)[share]);
        return (
          <div key={club.id} className={sides[i]}>
            <div className="section-title">
              <Team club={club} side={i} />
              <small>{club.profile.rotation} players on 15+ min</small>
            </div>
            <div className="shares" aria-hidden="true">
              {values.map((v, j) => <span key={j} style={{ width: (v ?? 0) + "%" }} />)}
            </div>
            <div className="legend">
              {POSITIONS.map((label, j) => <span key={label}>{label} <b>{measure(values[j], "%")}</b></span>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RankPlayer({ club, player, side, metric, maximum }) {
  const value = player?.[metric];
  return (
    <span className={`rank-player ${sides[side]}`}>
      <span className="sr-only">{club.label} </span>
      {player ? (
        <>
          <span className="rank-name">
            <Avatar imageUrl={player.imageUrl} size="size-11" />
            <span><span className="team-prefix" aria-hidden="true">{club.code} · </span>{player.name}{player.multi && " *"}<small>{player.position}</small></span>
          </span>
          <span aria-hidden="true" className="track"><span style={{ width: Math.max(0, value / maximum) * 100 + "%" }} /></span>
          <b>{formatStat(player, metric)}</b>
        </>
      ) : "—"}
    </span>
  );
}

function RankList({ pair, position, metric, seasonCode, phaseCode }) {
  const [expanded, setExpanded] = useState(null);
  const [all, setAll] = useState(false);
  const rows = pair.map((club) => sortedBy(positionGroup(club, position).rows.filter((row) => row[metric] != null), metric));
  const count = Math.max(...rows.map((group) => group.length));
  const maximum = Math.max(0.01, ...rows.map((group) => group[0]?.[metric] ?? 0));
  if (!count) return <EmptyText>No players with this stat in this group.</EmptyText>;
  return (
    <div className="panel ranks">
      <div className="rank-line">
        <Team club={pair[0]} side={0} />
        <b>{[...GAME_COLUMNS, ...IMPACT_COLUMNS].find((column) => column.key === metric).label}</b>
        <Team club={pair[1]} side={1} />
      </div>
      {Array.from({ length: all ? count : Math.min(count, 5) }, (_, index) => {
        const picks = rows.map((group) => group[index]);
        const open = index === expanded;
        return (
          <div className="rank-row" key={index}>
            <button type="button" className="rank-line" aria-expanded={open} onClick={() => setExpanded(open ? null : index)}
              onKeyDown={(event) => { if (event.key === "Escape") setExpanded(null); }}>
              <RankPlayer club={pair[0]} player={picks[0]} side={0} metric={metric} maximum={maximum} />
              <span className="rank-index"><span className="sr-only">Rank </span>{index + 1}<IconChevronDown aria-hidden="true" size={16} /></span>
              <RankPlayer club={pair[1]} player={picks[1]} side={1} metric={metric} maximum={maximum} />
            </button>
            {open && (
              <div className="rank-details">
                {GAME_COLUMNS.map(({ key, label }) => (
                  <Fact key={key} pair={pair} label={label} values={picks.map((p) => formatStat(p, key))} />
                ))}
                {picks.every(Boolean) ? <CompareLink {...{ picks, seasonCode, phaseCode }} /> : <PlayerLink player={picks[0] ?? picks[1]} />}
              </div>
            )}
          </div>
        );
      })}
      {count > 5 && (
        <button type="button" className="show-all" aria-expanded={all} onClick={() => { setAll(!all); setExpanded(null); }}>
          {all ? "Show top 5" : `Show all ${count} ranks`}
        </button>
      )}
    </div>
  );
}

function Rotation({ pair, seasonCode, phaseCode, showShares }) {
  const [rank, setRank] = useState("Minutes");
  const [position, setPosition] = useState("All");
  const metrics = { Minutes: "minutes", Points: "points", PIR: "pir" };
  if (showShares) metrics["Win Shares"] = "winShares";
  const metric = metrics[rank] ?? "minutes";
  const share = metric === "points" ? "points" : "minutes";
  return (
    <section aria-label="Rotation depth">
      <div className="section-title">
        <h2 className="panel-title">Rotation depth</h2>
        <OverviewSwitch label="Rank players by" choices={Object.keys(metrics)} value={metrics[rank] ? rank : "Minutes"} onChange={setRank} />
      </div>
      <Distribution pair={pair} share={share} />
      <div className="section-title">
        <OverviewSwitch label="Rotation position" choices={["All", ...POSITIONS]} value={position} onChange={setPosition} />
        <small>Estimated share of {share} by position · Select a rank to compare</small>
      </div>
      <RankList key={position + metric} {...{ pair, position, metric, seasonCode, phaseCode }} />
    </section>
  );
}

function RosterTable({ club, side, columns, impact, sort, changeSort, include, active }) {
  const eligible = impact ? club.rows.filter((row) => columns.some(({ key }) => row[key] != null)) : include ? club.rows : club.played;
  const rows = sortedBy(eligible, sort.key, sort.desc);
  return (
    <div className={`panel squad ${sides[side]} ${active ? "active-squad" : ""}`}>
      <div className="section-title">
        <Team club={club} side={side} />
        <small>{impact ? `${rows.length} with data` : `${club.played.length} played · ${club.rows.length} registered`}</small>
      </div>
      {rows.length ? (
        <table aria-label={club.label + (impact ? " impact" : " per game")}>
          <thead>
            <tr>
              <th scope="col">Player</th>
              {columns.map(({ key, label, tip }) => (
                <th key={key} scope="col" aria-sort={sort.key === key ? sort.desc ? "descending" : "ascending" : undefined}>
                  <button type="button" aria-label={`Sort both teams by ${label}`} title={tip} onClick={() => changeSort(key)}>
                    {label}{sort.key === key && (sort.desc ? " ↓" : " ↑")}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.key}>
                <th scope="row">
                  <div className="squad-player">
                    <Avatar imageUrl={p.imageUrl} size="size-10" />
                    <span><PlayerLink player={p} /><small>{[p.position, p.dorsal != null && "#" + p.dorsal, p.country].filter(Boolean).join(" · ")}</small></span>
                  </div>
                </th>
                {columns.map(({ key, label }) => (
                  <td key={key} className={sort.key === key ? "ordered" : ""}>
                    <small>{label}</small>{formatStat(p, key)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : <EmptyText>{impact ? "No impact data available." : "No appearances in this phase."}</EmptyText>}
    </div>
  );
}

function FullRosters({ pair, scope, queries }) {
  const [mode, setMode] = useState("Per game");
  const [sort, setSort] = useState({ key: "minutes", desc: true });
  const [include, setInclude] = useState(false);
  const [mobile, setMobile] = useState(0);
  const impact = mode === "Impact";
  const columns = impact ? IMPACT_COLUMNS : GAME_COLUMNS;
  const pending = impact && queries.some((q) => q.isPending);
  const failed = impact && queries.some((q) => q.isError);
  const teams = pair.map((club) => club.label);

  function changeSort(key) {
    setSort({ key, desc: key !== sort.key || !sort.desc });
  }

  function changeMode(value) {
    if (value === mode) return;
    setMode(value);
    setSort({ key: value === "Impact" ? "winShares" : "minutes", desc: true });
  }

  return (
    <section aria-label="Full rosters">
      <div className="section-title">
        <h2 className="panel-title">Full rosters</h2>
        {scope && <OverviewSwitch label="Roster numbers" choices={["Per game", "Impact"]} value={mode} onChange={changeMode} />}
      </div>
      <div className="section-title">
        <small>Both teams sorted by {columns.find((col) => col.key === sort.key).label} {sort.desc ? "↓" : "↑"}</small>
        {!impact && pair.some((club) => club.played.length < club.rows.length) && (
          <label className="include"><input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} /> Include players with no games</label>
        )}
        {impact && scope === "PS" && <strong>Impact covers the entire postseason.</strong>}
      </div>
      <div className="phone-controls">
        <OverviewSwitch label="Show roster" choices={teams} value={teams[mobile]} onChange={(label) => setMobile(teams.indexOf(label))} />
        <div className="sort-controls">
          <select aria-label="Sort both rosters by" value={sort.key} onChange={(e) => changeSort(e.target.value)}>
            {columns.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
          <button type="button" onClick={() => changeSort(sort.key)}>{sort.desc ? "Highest first ↓" : "Lowest first ↑"}</button>
        </div>
      </div>
      {pending ? <AsyncState status="loading" label="Loading impact" skeleton={<ImpactRowsSkeleton />} /> : failed ? (
        <AsyncState status="error" compact message="Could not load the impact figures." onRetry={() => queries.forEach((q) => q.isError && q.refetch())} />
      ) : (
        <div className="squads">
          {pair.map((club, side) => (
            <RosterTable key={club.id} active={side === mobile} {...{ club, side, columns, impact, sort, changeSort, include }} />
          ))}
        </div>
      )}
      <details className="glossary">
        <summary>{impact ? "Impact metrics" : "Roster stats"} explained</summary>
        {columns.map(({ key, label, tip }) => <p key={key}><b>{label}</b> · {tip}</p>)}
      </details>
    </section>
  );
}

const PROFILE = [
  ["players", "Registered players"], ["played", "Made an appearance"], ["age", "Average age", "decimal"],
  ["height", "Average height", " cm"], ["weight", "Average weight", " kg"], ["nationalities", "Nationalities"],
  ["rotation", "Players averaging 15+ minutes"], ["continuity", "Returning minutes", "%"],
  ["topThree", "Top 3 scorers combined · PPG", "decimal"], ["topShare", "Top scorer’s share", "%"],
  ["topThreeShare", "Top 3 scoring share", "%"], ["doubleFigures", "Players averaging 10+ points"],
];

function Profile({ pair, history }) {
  const failed = history.filter((q) => q.isError);
  const loading = history.some((q) => q.isLoading);
  return (
    <details className="panel profile">
      <summary>Squad size, returning minutes and scoring distribution</summary>
      <section aria-label="Rosters compared">
        <div className="section-title">{pair.map((club, side) => <Team key={club.id} club={club} side={side} />)}</div>
        {PROFILE.map(([key, label, unit]) => (
          <Fact key={key} pair={pair} label={label} values={pair.map((club) => measure(club.profile[key], unit))} />
        ))}
        <small>Age, height and weight use registered players with known values. Returning minutes are the share played by players registered with the same club last season. Shares are estimated from per-game averages.</small>
        {loading && <small role="status">Loading last season’s rosters…</small>}
        {!!failed.length && (
          <AsyncState status="error" compact message="Could not load last season’s rosters." onRetry={() => failed.forEach((q) => q.refetch())} />
        )}
      </section>
    </details>
  );
}

export default function CompareRosters({ seasonCode, phaseCode, entityA: pickedA, entityB: pickedB }) {
  const [entityA, entityB] = useClubEntities(seasonCode, pickedA, pickedB);
  const rosterA = useQuery({ queryKey: ["team-roster", seasonCode, entityA.id], queryFn: () => getTeamRoster(seasonCode, entityA.id, { limit: ROSTER_LIMIT }) });
  const rosterB = useQuery({ queryKey: ["team-roster", seasonCode, entityB.id], queryFn: () => getTeamRoster(seasonCode, entityB.id, { limit: ROSTER_LIMIT }) });
  const statsA = useQuery({
    queryKey: ["team-roster-stats", seasonCode, phaseCode, entityA.id],
    queryFn: () => fetchTeamRosterStats(seasonCode, phaseCode, entityA.id),
    enabled: Boolean(phaseCode),
  });
  const statsB = useQuery({
    queryKey: ["team-roster-stats", seasonCode, phaseCode, entityB.id],
    queryFn: () => fetchTeamRosterStats(seasonCode, phaseCode, entityB.id),
    enabled: Boolean(phaseCode),
  });

  // Last season, the one after this in the catalog (newest first): a club absent from it had no one to keep.
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });
  const seasons = seasonsQuery.data?.seasons ?? [];
  const index = seasons.findIndex((season) => season.seasonCode === seasonCode);
  const previous = index >= 0 ? (seasons[index + 1]?.seasonCode ?? null) : null;
  const lastRoster = (clubCode) => ({
    queryKey: ["team-roster", previous, clubCode],
    queryFn: () =>
      getTeamRoster(previous, clubCode, { limit: ROSTER_LIMIT }).catch((error) => {
        if (absentFromSeason(error)) return { registrations: [] };
        throw error;
      }),
    enabled: Boolean(previous),
    retry: false,
  });
  const lastA = useQuery(lastRoster(entityA.id));
  const lastB = useQuery(lastRoster(entityB.id));

  const scope = advancedScopeForPhase(phaseCode);
  const impactQuery = (clubCode) => ({
    queryKey: ["team-players-advanced", seasonCode, clubCode, scope],
    queryFn: () => getTeamPlayersAdvanced(seasonCode, clubCode, { scope }),
    enabled: Boolean(scope),
  });
  const impactA = useQuery(impactQuery(entityA.id));
  const impactB = useQuery(impactQuery(entityB.id));

  const queries = [rosterA, rosterB, statsA, statsB];
  if (queries.some((query) => query.isPending)) return <AsyncState status="loading" label="Loading the rosters" skeleton={<RostersSkeleton />} />;
  if (queries.some((query) => query.isError)) {
    return <AsyncState status="error" message="Could not load the rosters." onRetry={() => queries.forEach((query) => query.isError && query.refetch())} />;
  }

  const registrationsA = rosterA.data.registrations ?? [];
  const registrationsB = rosterB.data.registrations ?? [];
  if (registrationsA.length === 0 && registrationsB.length === 0) return <EmptyText>No roster is registered for these clubs yet.</EmptyText>;

  const pair = [
    squad(entityA, seasonCode, rosterA.data, statsA.data, lastA.data, impactA.data),
    squad(entityB, seasonCode, rosterB.data, statsB.data, lastB.data, impactB.data),
  ];
  const hasGames = pair.some((club) => club.played.length);
  const showShares = scope && scope !== "PS" && pair.every((club) => club.played.some((p) => p.winShares != null));
  return (
    <div className="roster-duel" key={[seasonCode, phaseCode, entityA.id, entityB.id].join("-")}>
      {hasGames ? (
        <>
          <PositionMatchups {...{ pair, seasonCode, phaseCode, showShares }} />
          <Rotation {...{ pair, seasonCode, phaseCode, showShares }} />
        </>
      ) : <EmptyText>Neither team has played in this phase.</EmptyText>}
      <FullRosters pair={pair} scope={scope} queries={[impactA, impactB]} />
      {pair.some((club) => club.rows.some((p) => p.multi)) && <small>* Stats for players who changed teams include games for all their clubs.</small>}
      <Profile pair={pair} history={[seasonsQuery, lastA, lastB]} />
    </div>
  );
}
