import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { Link } from "react-router";
import AsyncState from "../lib/AsyncState";
import { TeamRosterSkeleton } from "./TeamPageSkeleton";
import EmptyText from "../lib/EmptyText";
import { getTeamPlayersAdvanced } from "../lib/api";
import { formatDecimal, formatPerGame } from "../lib/format";
import { listContainer, listItem } from "../lib/motion";
import Panel from "../lib/Panel";
import PlayerPortrait from "../lib/PlayerPortrait";
import { displayName, nameParts } from "../lib/playerName";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { ROSTER_TABLE_LEVELS, usesPerRound } from "./rosterTableColumns";
import { fetchTeamRosterStats, playedForOtherClubs } from "./teamRosterStats";
import { playerPath } from "../lib/pagePaths";
import { toNumber } from "../lib/number";

const MotionLink = m.create(Link);

const PANEL_ID = "team-roster-panel";
const VIEW_TABS = [
  { key: "cards", label: "Squad" },
  { key: "table", label: "Table" },
];
const POSITION_ORDER = ["Guard", "Forward", "Center"];
// The minutes bar is full at a full game.
const FULL_GAME_MINUTES = 40;

function jerseyNumber(entry) {
  const number = Number.parseInt(entry.dorsal, 10);
  return Number.isNaN(number) ? Number.POSITIVE_INFINITY : number;
}

function average(values) {
  const known = values.filter((value) => value !== null && value !== undefined && !Number.isNaN(value));
  return known.length === 0 ? null : { value: known.reduce((sum, value) => sum + value, 0) / known.length, count: known.length };
}

function groupByPosition(registrations) {
  const groups = new Map();
  for (const entry of registrations) {
    const position = entry.positionName ?? "Other";
    if (!groups.has(position)) groups.set(position, []);
    groups.get(position).push(entry);
  }
  const rank = (position) => {
    const index = POSITION_ORDER.indexOf(position);
    return index === -1 ? POSITION_ORDER.length : index;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([position, entries]) => ({ position, entries: entries.slice().sort((a, b) => jerseyNumber(a) - jerseyNumber(b)) }));
}

const POSITION_LABELS = { Guard: "Guards", Forward: "Forwards", Center: "Centers" };
const CARD_STATS = [
  ["pointsScored", "PTS", "Points"],
  ["totalRebounds", "REB", "Rebounds"],
  ["assists", "AST", "Assists"],
];

function RosterFacts({ registrations, age, height, countries }) {
  const facts = [
    ["Players", registrations.length],
    ["Avg. age", age ? formatDecimal(age.value) : "—"],
    ["Avg. height", height ? `${Math.round(height.value)} cm` : "—"],
    ["Countries", countries.length || "—"],
  ];

  return (
    <dl className="roster-facts" aria-label="Roster summary">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="muted text-[0.8125rem] font-semibold">{label}</dt>
          <dd className="stat-value text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function JerseyNumber({ number }) {
  return number != null && number !== "" ? (
    <span className="stat-value flex-none text-3xl">
      <span className="muted mr-0.5 text-base">#</span>{number}
    </span>
  ) : null;
}

function RosterCard({ entry, stats, seasonCode, clubCode }) {
  const { last, first } = nameParts(entry.player?.name);
  const { traditional } = stats;
  const minutes = toNumber(traditional.minutesPlayed);
  const details = [
    entry.player?.countryCode,
    entry.player?.heightCm ? `${entry.player.heightCm} cm` : null,
    toNumber(stats.playerAge) ? `${stats.playerAge} yrs` : null,
  ].filter(Boolean);
  const status = [entry.active === false && "Former", playedForOtherClubs(stats, clubCode) && "All clubs"].filter(Boolean);

  const body = (
    <>
      <PlayerPortrait imageUrl={stats.playerImageUrl} className="roster-portrait" sizes="(max-width: 480px) 34vw, 152px" />
      <div className="roster-bio flex flex-col min-w-0 wrap-anywhere">
        <div className="flex items-start justify-between gap-1.5">
          <h3 className="text-2xl font-bold leading-[1.1] uppercase">
            {first && <span className="muted block text-xs font-bold tracking-[0.08em]">{first} </span>}
            <span className="font-display">{last}</span>
          </h3>
          <JerseyNumber number={entry.dorsal} />
        </div>
        {details.length > 0 && <p className="muted mt-1">{details.join(" · ")}</p>}
        {status.length > 0 && <p className="mt-1 font-semibold">{status.join(" · ")}</p>}
        <dl className="mt-auto grid grid-cols-3 gap-2 pt-2 pb-1.5 tabular-nums">
          {CARD_STATS.map(([key, short, title]) => (
            <div key={key} className="nth-2:text-center last:text-right">
              <dt className="muted text-xs font-bold" title={title}>{short}</dt>
              <dd className="stat-value text-2xl">{formatPerGame(toNumber(traditional[key]))}</dd>
            </div>
          ))}
        </dl>
        <div className="muted flex items-center gap-3 font-semibold tabular-nums" title="Minutes per game · 40 regulation minutes">
          <div aria-hidden="true" className="h-1.25 flex-1 overflow-hidden rounded-full bg-base-300">
            {minutes != null && (
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, minutes / FULL_GAME_MINUTES * 100))}%` }} />
            )}
          </div>
          {formatPerGame(minutes)} min
        </div>
      </div>
    </>
  );

  const className = "roster-card group overflow-hidden rounded-box border border-base-300 bg-base-100";
  return entry.player?.personKey ? (
    <MotionLink
      to={playerPath(seasonCode, entry.player.personKey, entry.player.name)}
      className={`${className} transition-colors hover:border-primary focus-visible:border-primary`}
      variants={listItem}
    >
      {body}
    </MotionLink>
  ) : (
    <m.div className={className} variants={listItem}>{body}</m.div>
  );
}

const COACH_ROLES = { E: "Head coach", A: "Assistant coach" };

function RosterCards({ registrations, statsByPersonKey, coaches, seasonCode, clubCode }) {
  const played = [];
  const waiting = [];
  for (const entry of registrations) {
    const stats = statsByPersonKey.get(entry.player?.personKey);
    if (toNumber(stats?.traditional?.gamesPlayed) > 0) played.push(entry);
    else waiting.push(entry);
  }
  waiting.sort((a, b) => jerseyNumber(a) - jerseyNumber(b));

  return (
    <div className="flex flex-col gap-6">
      {groupByPosition(played).map(({ position, entries }) => (
        <section key={position} aria-label={POSITION_LABELS[position] ?? position}>
          <h2 className="panel-title mb-3 flex items-baseline gap-2">
            {POSITION_LABELS[position] ?? position}
            <span className="muted text-sm font-semibold"> {entries.length}</span>
          </h2>
          <m.div className="roster-grid" variants={listContainer} initial="hidden" animate="show">
            {entries.map((entry) => (
              <RosterCard
                key={entry.registrationKey}
                entry={entry}
                stats={statsByPersonKey.get(entry.player?.personKey)}
                seasonCode={seasonCode}
                clubCode={clubCode}
              />
            ))}
          </m.div>
        </section>
      ))}
      {waiting.length > 0 && (
        <section aria-label="No appearances" className="border-t border-base-300 pt-4">
          <h2 className="panel-title mb-3">No appearances <span className="muted ml-1 text-sm">{waiting.length}</span></h2>
          <ul className="flex flex-wrap gap-x-8 gap-y-2">
            {waiting.map((entry) => {
              const name = displayName(entry.player?.name);
              return (
                <li key={entry.registrationKey} className="flex min-h-11 flex-wrap items-center gap-2 wrap-anywhere">
                  <JerseyNumber number={entry.dorsal} />
                  {entry.player?.personKey ? (
                    <Link to={playerPath(seasonCode, entry.player.personKey, entry.player.name)} className="hover:underline py-2.5 font-semibold">
                      {name}
                    </Link>
                  ) : name}
                  <span className="muted text-sm">{[entry.positionName, entry.active === false && "Former"].filter(Boolean).join(" · ")}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {coaches.length > 0 && (
        <section aria-label="Coaching staff" className="border-t border-base-300 pt-4">
          <h2 className="panel-title mb-3">Coaching staff <span className="muted ml-1 text-sm">{coaches.length}</span></h2>
          <ul className="flex flex-wrap gap-x-8 gap-y-3">
            {coaches.map((coach) => (
              <li key={`${coach.roleCode}-${coach.personKey}`} className="wrap-anywhere">
                <b>{displayName(coach.name)}</b>
                <p className="muted text-sm">{[COACH_ROLES[coach.roleCode] ?? "Staff", coach.countryCode].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const LOADING_MARK = "…";
const TABLE_MODES = [
  { key: "perGame", label: "Per game" },
  { key: "accumulated", label: "Totals" },
];

// The arrow after a sorted column's name; hidden from screen readers, which hear aria-sort instead.
function SortArrow({ direction }) {
  if (!direction) return null;
  return (
    <span aria-hidden="true" className="ms-0.5 text-primary">
      {direction === "descending" ? "↓" : "↑"}
    </span>
  );
}

// Every number the league and the per-round tables hold for the club's players, in two levels of groups. The first column
// (number, photo, name) stays pinned while the rest scrolls inside the panel. Totals and the per-round (Advanced) figures load
// the first time they are chosen; the season's per-game feed is already loaded for the tab.
function RosterTable({ registrations, statsByPersonKey, seasonCode, clubCode }) {
  const [selection, setSelection] = useState("traditional/overview");
  const [levelKey, groupKey] = selection.split("/");
  const [mode, setMode] = useState("perGame");
  const [sort, setSort] = useState(null);

  const level = ROSTER_TABLE_LEVELS.find((entry) => entry.key === levelKey);
  const group = level.groups.find((entry) => entry.key === groupKey);
  // Totals apply to the Traditional numbers; the Advanced rates read the per-game feed, where they are the same.
  const tableMode = levelKey === "traditional" ? mode : "perGame";

  const totalsQuery = useQuery({
    queryKey: ["team-roster-stats", seasonCode, "all", clubCode, "accumulated"],
    queryFn: () => fetchTeamRosterStats(seasonCode, "all", clubCode, "accumulated"),
    enabled: tableMode === "accumulated",
  });
  const perRoundQuery = useQuery({
    queryKey: ["team-players-advanced", seasonCode, clubCode, "all"],
    queryFn: () => getTeamPlayersAdvanced(seasonCode, clubCode, { scope: "all" }),
    enabled: levelKey === "advanced",
  });

  const feed = tableMode === "accumulated" ? totalsQuery.data : statsByPersonKey;
  const feedPending = tableMode === "accumulated" && totalsQuery.isPending;
  const perRoundByKey = new Map((perRoundQuery.data?.players ?? []).map((player) => [player.personKey, player]));
  const needsPerRound = group.columns.some(usesPerRound);
  const perRoundPending = needsPerRound && perRoundQuery.isPending;

  const rows = registrations.map((entry) => {
    const key = entry.player?.personKey;
    const context = { stats: key ? feed?.get(key) : undefined, advanced: key ? perRoundByKey.get(key) : undefined };
    return { entry, context, photo: key ? statsByPersonKey.get(key)?.playerImageUrl : null };
  });
  const defaultColumn = group.key === "overview" ? "min" : group.columns[0].key;
  const sortColumn = group.columns.find((column) => column.key === (sort?.key ?? defaultColumn));
  const sortDirection = sort?.direction ?? (sortColumn.fewestFirst ? "ascending" : "descending");
  const factor = sortDirection === "descending" ? -1 : 1;
  rows.sort((a, b) => {
    const valueA = sortColumn.get(a.context);
    const valueB = sortColumn.get(b.context);
    // Players without the number stay at the bottom whichever way the column is sorted.
    if (valueA === null && valueB === null) return 0;
    if (valueA === null) return 1;
    if (valueB === null) return -1;
    return (valueA - valueB) * factor;
  });

  function sortBy(column) {
    const first = column.fewestFirst ? "ascending" : "descending";
    const reverse = sortDirection === "descending" ? "ascending" : "descending";
    setSort({ key: column.key, direction: column === sortColumn ? reverse : first });
  }

  const cellText = (column, context) => {
    if ((usesPerRound(column) ? perRoundPending : feedPending)) return LOADING_MARK;
    return column.format(column.get(context), tableMode);
  };
  const traded = registrations
    .filter((entry) => entry.player && playedForOtherClubs(statsByPersonKey.get(entry.player.personKey), clubCode))
    .map((entry) => displayName(entry.player.name));

  return (
    <div>
      <div className="roster-controls mb-3 flex flex-wrap items-center justify-between gap-3">
        <select
          className="select min-h-11 max-w-full font-semibold max-sm:w-full"
          aria-label="Stat group"
          value={`${levelKey}/${group.key}`}
          onChange={(event) => {
            setSelection(event.target.value);
            setSort(null);
          }}
        >
          {ROSTER_TABLE_LEVELS.map((level) => (
            <optgroup label={level.label} key={level.key}>
              {level.groups.map((group) => (
                <option key={group.key} value={`${level.key}/${group.key}`}>{level.label} · {group.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        {levelKey === "traditional" && (
          <div className="flex gap-1 rounded-box border border-base-300 bg-base-100 p-1 max-sm:w-full" role="group" aria-label="Per game or totals">
            {TABLE_MODES.map(({ key, label }) => (
              <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}
                className="min-h-10 flex-1 cursor-pointer rounded-field px-1 text-sm font-semibold text-base-content/70 hover:text-base-content aria-pressed:bg-base-300 aria-pressed:text-base-content sm:px-4">
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {tableMode === "accumulated" && totalsQuery.isError ? (
        <AsyncState status="error" message="Could not load the season totals." onRetry={() => totalsQuery.refetch()} />
      ) : null}
      {needsPerRound && perRoundQuery.isError ? (
        <AsyncState status="error" message="Could not load the advanced figures." onRetry={() => perRoundQuery.refetch()} />
      ) : null}
      <Panel key={selection} className="roster-scroll overflow-x-auto overscroll-x-contain" role="region" aria-label="Player statistics" tabIndex={0}>
        <table className="roster-table data-table-sticky w-full text-right text-sm whitespace-nowrap tabular-nums">
          <thead>
            <tr>
              <th scope="col">Player</th>
              {group.columns.map((column) => {
                const direction = sortColumn === column ? sortDirection : undefined;
                return (
                  <th key={column.key} scope="col" aria-sort={direction}>
                    <button type="button" className="min-h-11 w-full cursor-pointer text-right hover:text-primary" title={column.title} onClick={() => sortBy(column)}>
                      {column.label}
                      <span className="sr-only"> ({column.title})</span>
                      <SortArrow direction={direction} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ entry, context, photo }) => {
              const name = displayName(entry.player?.name);
              const details = [
                entry.dorsal != null && entry.dorsal !== "" && `#${entry.dorsal}`,
                entry.positionName,
                entry.active === false && "Former",
                playedForOtherClubs(statsByPersonKey.get(entry.player?.personKey), clubCode) && "All clubs",
              ].filter(Boolean);
              return (
                <tr key={entry.registrationKey}>
                  <th scope="row">
                    <div className="flex items-center gap-3">
                      <PlayerPortrait imageUrl={photo} className="size-10 rounded-full max-sm:hidden" sizes="40px" />
                      <div>
                        {entry.player?.personKey ? (
                          <Link to={playerPath(seasonCode, entry.player.personKey, entry.player.name)} title={name} className="hover:text-primary">{name}</Link>
                        ) : name}
                        <span className="muted block text-xs font-medium">{details.join(" · ")}</span>
                      </div>
                    </div>
                  </th>
                  {group.columns.map((column) => (
                    <td key={column.key} className={column === sortColumn ? "roster-sorted" : undefined}>{cellText(column, context)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      <p className="muted mt-2 text-sm">
        Select a column to sort. Select it again to reverse the order.
        {traded.length > 0
          ? ` ${new Intl.ListFormat("en", { type: "conjunction" }).format(traded)} also played for another club this season. League averages and totals cover all clubs. Advanced figures calculated from this club’s games cover this club only.`
          : ""}
      </p>
    </div>
  );
}

export default function TeamRosterSection({ rosterQuery, rosterStatsQuery, coachesQuery, seasonCode, clubCode }) {
  const [view, setView] = useState("cards");

  if (rosterQuery.isPending) return <AsyncState status="loading" label="Loading the roster" skeleton={<TeamRosterSkeleton />} />;
  if (rosterQuery.isError) {
    return <AsyncState status="error" message="Could not load the roster." onRetry={() => rosterQuery.refetch()} />;
  }
  const registrations = rosterQuery.data.registrations ?? [];
  if (registrations.length === 0) {
    return <EmptyText>Roster not available yet.</EmptyText>;
  }
  if (rosterStatsQuery.isPending) return <AsyncState status="loading" label="Loading roster statistics" skeleton={<TeamRosterSkeleton />} />;
  if (rosterStatsQuery.isError) {
    return <AsyncState status="error" message="Could not load roster statistics." onRetry={() => rosterStatsQuery.refetch()} />;
  }

  const statsByPersonKey = rosterStatsQuery.data ?? new Map();
  // The coaches load on their own: if they are slow, missing or fail, the players still show.
  const coaches = coachesQuery?.data?.coaches ?? [];

  const age = average(registrations.map((entry) => toNumber(statsByPersonKey.get(entry.player?.personKey)?.playerAge)));
  const height = average(registrations.map((entry) => toNumber(entry.player?.heightCm)));
  const countries = [...new Set(registrations.map((entry) => entry.player?.countryCode).filter(Boolean))].sort();
  const hasTransfers = registrations.some((entry) => playedForOtherClubs(statsByPersonKey.get(entry.player?.personKey), clubCode));

  return (
    <div>
      <div className="roster-toolbar mb-5 flex flex-wrap items-center justify-between gap-4">
        <RosterFacts registrations={registrations} age={age} height={height} countries={countries} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabStrip ariaLabel="Roster view" panelId={PANEL_ID} activeKey={view} onChange={setView} tabs={VIEW_TABS} className="w-fit" />
          <span className="muted text-[0.8125rem] font-semibold">{view === "cards" ? "Per game · All stages" : "All stages"}</span>
        </div>
      </div>
      <TabPanel id={PANEL_ID} focusKey={view} scroll={false}>
        {view === "cards" ? (
          <RosterCards registrations={registrations} statsByPersonKey={statsByPersonKey} coaches={coaches} seasonCode={seasonCode} clubCode={clubCode} />
        ) : (
          <RosterTable registrations={registrations} statsByPersonKey={statsByPersonKey} seasonCode={seasonCode} clubCode={clubCode} />
        )}
      </TabPanel>
      <div className="muted mt-5 grid gap-1 border-t border-base-300 pt-4 text-sm empty:hidden">
        {age && age.count < registrations.length && <p>Average age covers {age.count} of {registrations.length} players.</p>}
        {countries.length > 0 && <p>Countries represented · {countries.join(" · ")}</p>}
        {view === "cards" && hasTransfers && <p>“All clubs” includes games played for other clubs this season.</p>}
      </div>
    </div>
  );
}
