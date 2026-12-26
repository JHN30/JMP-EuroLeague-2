import { useLayoutEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { IconArrowRight } from "@tabler/icons-react";
import { Link, useLocation, useParams } from "react-router";
import { getSeasonStandings, getSeasonTeams } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import Crest from "../lib/Crest";
import EmptyText from "../lib/EmptyText";
import { isPlainClick } from "../lib/historyTrail";
import { teamPath } from "../lib/pagePaths";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import TeamForm from "../dashboard/TeamForm";
import { shortTeamName } from "../games/gameUtils";
import { groupLabel, isGroupedTable } from "../standings/standingsGroups";
import { cityName } from "./cityName";
import { ordinal } from "./teamLeague";
import { TeamListSkeleton } from "./TeamsSkeleton";

// Keep the origin tied to the directory history entry, even if the list order changes.
let lastClub;

function ClubResults({ entry, grouped, excluded, loading }) {
  const basic = entry?.basic;
  if (excluded) return <p>Excluded from standings</p>;
  if (loading) return <span className="skeleton h-5 w-full" aria-hidden="true" />;
  if (basic?.gamesWon == null || basic.gamesLost == null) return <p>Record unavailable</p>;
  if (basic.gamesWon + basic.gamesLost === 0) return <p>No games yet</p>;

  return (
    <dl>
      <div>
        <dt>{grouped ? groupLabel(entry.groupName) : "Rank"}</dt>
        <dd>{basic.position == null ? "—" : ordinal(basic.position)}</dd>
      </div>
      <div>
        <dt>W–L</dt>
        <dd>{basic.gamesWon}–{basic.gamesLost}</dd>
      </div>
      <div>
        <dt>Last 5</dt>
        <dd>{entry.form?.length ? <TeamForm entry={entry} /> : "—"}</dd>
      </div>
    </dl>
  );
}

function ClubBanner({ team }) {
  const code = team.tvCode || team.clubCode;
  return (
    <div className="club-banner" aria-hidden="true">
      <svg viewBox="0 0 300 180" fill="none" stroke="currentColor">
        <path d="M12 14H287V166H12Z M150 14V166 M12 62H72V118H12 M287 62H227V118H287 M12 24H50A69 69 0 0 1 50 156H12 M287 24H249A69 69 0 0 0 249 156H287" />
        <circle cx="150" cy="90" r="19" />
        <circle cx="72" cy="90" r="18" />
        <circle cx="227" cy="90" r="18" />
      </svg>
      <Crest url={team.crestUrl} header animate={false} fallback={<b>{code}</b>} />
      <span>{code}</span>
    </div>
  );
}

// The first-visit banner is sticky and can cover the result line during keyboard navigation.
function revealCard(event) {
  const card = event.currentTarget;
  if (!card.matches(":focus-visible")) return;
  const banner = document.querySelector(".cookie-banner");
  if (banner && card.getBoundingClientRect().bottom > banner.getBoundingClientRect().top) {
    card.scrollIntoView({ block: "center", behavior: "instant" });
  }
}

function ClubCard({ team, seasonCode, onOpen, children }) {
  const name = shortTeamName(team);
  const place = [cityName(team.city), team.countryCode].filter(Boolean).join(" · ");
  return (
    <li>
      <Link className="club-card" data-club={team.clubCode} to={teamPath(seasonCode, team)} onClick={onOpen} onFocus={revealCard} title={team.name}>
        <ClubBanner team={team} />
        <div className="club-caption">
          <div>
            <h2>{name}</h2>
            {team.name && team.name !== name && <span className="sr-only">{team.name}</span>}
            {place && <p className="muted text-sm">{place}</p>}
          </div>
          <IconArrowRight size={19} aria-hidden="true" />
        </div>
        <div className="club-results">{children}</div>
      </Link>
    </li>
  );
}

export default function TeamsPage() {
  useDocumentTitle("Teams");
  const { seasonCode } = useParams();
  const { key } = useLocation();
  const format = useSeasonFormat(seasonCode);
  const teamsQuery = useQuery({
    queryKey: ["teams", seasonCode],
    queryFn: () => getSeasonTeams(seasonCode),
  });
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, "RS"],
    queryFn: () => getSeasonStandings(seasonCode, "RS"),
  });

  useLayoutEffect(() => {
    if (!teamsQuery.isSuccess || lastClub?.key !== key) return;
    const card = document.querySelector(`.club-card[data-club="${CSS.escape(lastClub.code)}"]`);
    card?.focus({ preventScroll: true });
  }, [key, teamsQuery.isSuccess]);

  const teams = [...(teamsQuery.data?.teams ?? [])].sort((a, b) => shortTeamName(a).localeCompare(shortTeamName(b), "en"));
  const standings = standingsQuery.data?.standings ?? [];
  const standingByClubCode = new Map(standings.map((entry) => [entry.clubCode, entry]));
  const grouped = isGroupedTable(standings);
  const excluded = format.data?.exceptions?.find((item) => item.kind === "excludedClubs")?.clubs ?? [];
  const status = format.data?.status;
  const phase = status === "completed" ? "Final regular season" : status === "cancelled" ? "At suspension" : "Regular season";

  return (
    <div className="teams-directory">
      <header className="mb-5 flex flex-wrap items-center gap-2">
        <h1 className="font-display text-4xl font-bold uppercase sm:text-5xl">Teams</h1>
        {teams.length > 0 && (
          <p className="ml-auto text-right text-sm max-[360px]:text-xs">
            <strong>{teams.length} {teams.length === 1 ? "club" : "clubs"}</strong>
            <span className="muted"> · {phase}</span>
          </p>
        )}
      </header>

      {teamsQuery.isLoading ? (
        <AsyncState status="loading" label="Loading teams" skeleton={<TeamListSkeleton />} />
      ) : teamsQuery.isError ? (
        <AsyncState status="error" message="Could not load teams." onRetry={() => teamsQuery.refetch()} />
      ) : teams.length === 0 ? (
        <EmptyText>No teams available for this season.</EmptyText>
      ) : (
        <>
          {standingsQuery.isError && (
            <AsyncState compact errorClassName="mb-4" status="error" message="Standings unavailable. You can still open a club." onRetry={() => standingsQuery.refetch()} />
          )}
          {format.isError && (
            <AsyncState compact errorClassName="mb-4" status="error" message="Competition notes unavailable." onRetry={() => format.refetch()} />
          )}
          {excluded.length > 0 && (
            <p className="mb-4 text-sm">
              This directory includes clubs excluded from the corrected regular-season <Link className="link" to={`/${seasonCode}/standings`}>standings</Link>.
            </p>
          )}
          <ul className="club-grid">
            {teams.map((team) => (
              <ClubCard
                key={team.clubCode}
                team={team}
                seasonCode={seasonCode}
                onOpen={(event) => {
                  if (isPlainClick(event)) lastClub = { key, code: team.clubCode };
                }}
              >
                <ClubResults
                  entry={standingByClubCode.get(team.clubCode)}
                  grouped={grouped}
                  excluded={excluded.includes(team.clubCode)}
                  loading={standingsQuery.isLoading}
                />
              </ClubCard>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
