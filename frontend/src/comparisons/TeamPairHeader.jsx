import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { TeamName } from "../games/TeamLabel";
import { teamName } from "../games/gameUtils";
import { getSeasonStandings } from "../lib/api";
import Panel from "../lib/Panel";
import { ordinal } from "../lib/seasonFormat";
import { groupLabel, isGroupedTable } from "../standings/standingsGroups";
import Crest from "../lib/Crest";
import { teamPath } from "../lib/pagePaths";

// One club: its crest over its name below sm, where a side is too narrow for both on one line, and beside it from sm (TV code
// below sm, full name from sm), both opening its team page, over its phase place and record. `alignEnd` mirrors it from
// sm, so both crests sit next to the "vs".
function Side({ seasonCode, team, standing, grouped, phaseName, alignEnd = false }) {
  const basic = standing?.basic;
  return (
    <div className={`flex min-w-0 flex-col items-center gap-1 text-center sm:gap-3 ${alignEnd ? "sm:flex-row-reverse sm:text-right" : "sm:flex-row sm:text-left"}`}>
      <Link to={teamPath(seasonCode, team)} aria-hidden="true" tabIndex={-1} className="flex-none">
        <Crest url={team?.crestUrl} header eager animate={false} keepSlot className="h-9 w-9 flex-none sm:h-12 sm:w-12" />
      </Link>
      <div className="min-w-0">
        <Link to={teamPath(seasonCode, team)} className="block text-base leading-tight font-bold wrap-anywhere hover:underline sm:text-xl">
          <TeamName team={team} />
        </Link>
        {basic?.position ? (
          <div className="muted mt-1 text-xs text-balance tabular-nums sm:text-sm">
            <p>
              {phaseName}
              {grouped ? <span className="block sm:inline"> {groupLabel(standing.groupName?.trim() || null)}</span> : null}
            </p>
            <p>
              {ordinal(basic.position)}
              {basic.gamesWon != null && basic.gamesLost != null ? ` · ${basic.gamesWon}-${basic.gamesLost}` : ""}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// The page header of a team comparison, as the game page's header shows a game's two clubs: the kicker over "vs" between the two
// clubs, and `children` (what the comparison was opened from, and the ways on) centred under them. The page's heading names both
// clubs for screen readers. `teamA` and `teamB` are season team rows (club code, names, TV code, crest).
export default function TeamPairHeader({ seasonCode, phaseCode, phaseName, kicker, teamA, teamB, children, overview }) {
  const tablePhase = phaseCode === "RS" || phaseCode === "TS";
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode),
    enabled: tablePhase,
    retry: false,
  });
  const standings = tablePhase ? standingsQuery.data?.standings ?? [] : [];
  const grouped = isGroupedTable(standings);
  const standingOf = (team) => standings.find((entry) => entry.clubCode === team.clubCode);
  return (
    <Panel as="section" aria-label="Clubs compared" className={`relative mb-6 overflow-hidden p-4 ${overview ? "overview-clubs" : ""}`}>
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-primary" />
      <h1 className="sr-only">
        Compare {teamName(teamA)} and {teamName(teamB)}
      </h1>
      <div className="club-pair grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
        <Side seasonCode={seasonCode} phaseName={phaseName} grouped={grouped} team={teamA} standing={standingOf(teamA)} />
        <div className="flex flex-col items-center">
          {tablePhase ? (
            <p className="eyebrow text-center">{kicker}</p>
          ) : (
            <p className="micro-label max-w-24 text-center text-balance">{phaseName}</p>
          )}
          <span className="muted text-lg font-semibold tracking-wide uppercase sm:text-2xl">vs</span>
        </div>
        <Side seasonCode={seasonCode} phaseName={phaseName} grouped={grouped} team={teamB} standing={standingOf(teamB)} alignEnd />
      </div>
      {children ?? null}
    </Panel>
  );
}
