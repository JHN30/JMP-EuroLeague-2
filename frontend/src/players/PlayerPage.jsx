import { lazy, Suspense } from "react";
import { useSectionPreload } from "../lib/useSectionPreload";
import { useProfileSection } from "../lib/useProfileTabs";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import {
  getPhases,
  getPlayer,
  getPlayerGames,
  getPlayerRegistrations,
  getPlayerSeasonStats,
} from "../lib/api";
import { toNumber } from "../lib/number";
import LabelledSelect from "../lib/LabelledSelect";
import AsyncState from "../lib/AsyncState";
import { SkeletonShooting } from "../lib/Skeleton";
import PlayerPageSkeleton, { PlayerAdvancedSkeleton, PlayerCareerSkeleton, PlayerOverviewSkeleton } from "./PlayerPageSkeleton";
import BackLink from "../lib/BackLink";
import EmptyText from "../lib/EmptyText";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { usePhaseParam } from "../lib/usePhaseParam";
import { displayName } from "../lib/playerName";
import { codeFromSegment, playerPath, useCanonicalPath } from "../lib/pagePaths";
import { isEntityKey, retryProfileRead } from "../lib/profileReads";
import PlayerHero from "./PlayerHero";
import PlayerGamesSection from "./PlayerGamesSection";
import PlayerStatisticsSection from "./PlayerStatisticsSection";
import { fetchLeagueLeaderboard, leaderboardQueryKey } from "./leagueLeaderboard";

const loadSection = {
  overview: () => import("./PlayerOverviewSection"),
  seasons: () => import("./PlayerCareerSection"),
  advanced: () => import("./PlayerAdvancedSection"),
  shooting: () => import("./PlayerShootingSection"),
};
const PlayerOverviewSection = lazy(loadSection.overview);
const PlayerCareerSection = lazy(loadSection.seasons);
const PlayerAdvancedSection = lazy(loadSection.advanced);
const PlayerShootingSection = lazy(loadSection.shooting);

const GAMES_LIMIT = 100;

// The Shooting tab waits for the game log (to tell a phase with no games from one with no shots) and then hands over to
// the shared layout.
function PlayerShootingTab({ seasonCode, phaseCode, phaseName, player, gamesQuery, personKey }) {
  if (gamesQuery.isPending) return <AsyncState status="loading" label="Loading this player's shot locations" skeleton={<SkeletonShooting />} />;
  if (gamesQuery.isError) {
    return <AsyncState status="error" message="Could not load this player's shot locations." onRetry={() => gamesQuery.refetch()} />;
  }
  return (
    <PlayerShootingSection
      key={`${seasonCode}-${personKey}-${phaseCode}`}
      seasonCode={seasonCode}
      phaseCode={phaseCode}
      phaseName={phaseName}
      player={player}
      games={gamesQuery.data?.games ?? []}
      personKey={personKey}
    />
  );
}

const SECTIONS = [
  { key: "overview", label: "Overview" },
  { key: "seasons", label: "Season by season" },
  { key: "statistics", label: "Statistics" },
  { key: "advanced", label: "Advanced" },
  { key: "shooting", label: "Shooting" },
  { key: "games", label: "Games" },
];

function PlayerSectionLoading({ section }) {
  if (section === "shooting") return <AsyncState status="loading" label="Loading this player's shot locations" skeleton={<SkeletonShooting />} />;
  if (section === "seasons") return <AsyncState status="loading" label="Loading player career" skeleton={<PlayerCareerSkeleton />} />;
  if (section === "advanced") return <AsyncState status="loading" label="Loading advanced statistics" skeleton={<PlayerAdvancedSkeleton />} />;
  return <AsyncState status="loading" label="Loading player overview" skeleton={<PlayerOverviewSkeleton />} />;
}

export default function PlayerPage() {
  const { seasonCode, personKey: playerSegment } = useParams();
  const personKey = codeFromSegment(playerSegment);
  const [section, setSection] = useProfileSection(SECTIONS);
  useSectionPreload(loadSection[section]);

  const playerQuery = useQuery({
    queryKey: ["player", seasonCode, personKey],
    queryFn: () => getPlayer(seasonCode, personKey),
    retry: false,
  });
  const player = playerQuery.data?.player;
  useCanonicalPath(player?.personKey === personKey ? playerPath(seasonCode, personKey, player.name) : null);
  useDocumentTitle(player ? displayName(player.name ?? player.jerseyName ?? player.personKey) : "Players");

  // These need only the address, so they start with the player. A failed player stops them, and its retry starts them again.
  const readable = isEntityKey(personKey) && !playerQuery.isError;
  const registrationsQuery = useQuery({
    queryKey: ["player-registrations", seasonCode, personKey],
    queryFn: () => getPlayerRegistrations(seasonCode, personKey),
    retry: retryProfileRead,
    enabled: readable,
  });

  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
    enabled: readable,
  });
  // Phases that arrive before the player wait for it, so an unknown player's address is never corrected.
  const phases = (playerQuery.isSuccess && phasesQuery.data?.phases) || [];
  const [phaseCode, setPhaseCode] = usePhaseParam(phases);

  const statsQuery = useQuery({
    // The header reads age, photo and record from the season totals; the Statistics tab runs its own queries.
    queryKey: ["player-season-stats", seasonCode, personKey, phaseCode, "accumulated"],
    queryFn: () => getPlayerSeasonStats(seasonCode, personKey, { phase: phaseCode, mode: "accumulated" }),
    enabled: playerQuery.isSuccess && Boolean(phaseCode),
  });

  const gamesQuery = useQuery({
    queryKey: ["player-games", seasonCode, personKey],
    queryFn: () => getPlayerGames(seasonCode, personKey, { limit: GAMES_LIMIT }),
    retry: retryProfileRead,
    enabled: readable && (section === "overview" || section === "games" || section === "shooting"),
  });

  const leaderboardQuery = useQuery({
    queryKey: leaderboardQueryKey(seasonCode, phaseCode),
    queryFn: () => fetchLeagueLeaderboard(seasonCode, phaseCode),
    enabled: playerQuery.isSuccess && Boolean(phaseCode) && section === "overview",
  });

  const own = leaderboardQuery.data?.find((entry) => entry.personKey === personKey);
  const gamesPlayed = toNumber(own?.traditional?.gamesPlayed);

  if (playerQuery.isLoading) return <AsyncState status="loading" label="Loading the player" skeleton={<PlayerPageSkeleton />} />;

  if (playerQuery.isError) {
    const notFound = playerQuery.error?.response?.status === 404;
    return (
      <div>
        <BackLink to={`/${seasonCode}/players`} label="Players" />
        {notFound ? (
          <EmptyText>Player not found.</EmptyText>
        ) : (
          <AsyncState status="error" message="Could not load this player." onRetry={() => playerQuery.refetch()} />
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink to={`/${seasonCode}/players`} label="Players" />
      <PlayerHero
        player={player}
        registrations={registrationsQuery.data?.registrations}
        stats={statsQuery.data?.players?.[0]}
        seasonCode={seasonCode}
      />

      <section className="mb-8">
        <TabStrip
          ariaLabel="Player detail section"

          level={1}
          scrolling
          panelId="player-detail-panel"
          activeKey={section}
          onChange={setSection}
          className="mb-4 w-fit"
          tabs={SECTIONS}
        />
        <TabPanel id="player-detail-panel" focusKey={section} scroll={false}>
          <Suspense key={section} fallback={<PlayerSectionLoading section={section} />}>
            {section === "overview" ? (
              phasesQuery.isError ? (
                <AsyncState status="error" message="Could not load player phases." onRetry={() => phasesQuery.refetch()} />
              ) : phasesQuery.isSuccess && !phases.length ? (
                <EmptyText>No phases available for this season.</EmptyText>
              ) : (
                <>
                  {phaseCode ? (
                    <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
                      <LabelledSelect label="Phase" ariaLabel="Player phase" value={phaseCode} onChange={(event) => setPhaseCode(event.target.value)}>
                        {phases.map((phase) => (
                          <option key={phase.code} value={phase.code}>{phase.name ?? phase.code}</option>
                        ))}
                      </LabelledSelect>
                      {gamesPlayed != null ? (
                        <p className="muted py-1.5 text-sm tabular-nums" role="status">
                          Per game · {gamesPlayed} {gamesPlayed === 1 ? "game" : "games"}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <PlayerOverviewSection leaderboardQuery={leaderboardQuery} gamesQuery={gamesQuery} own={own} personKey={personKey} seasonCode={seasonCode} phaseCode={phaseCode} />
                </>
              )
            ) : section === "seasons" ? (
              <PlayerCareerSection personKey={personKey} seasonCode={seasonCode} />
            ) : section === "statistics" ? (
              <PlayerStatisticsSection
                key={`${seasonCode}-${personKey}`}
                seasonCode={seasonCode}
                personKey={personKey}
                phases={phases}
                phaseCode={phaseCode}
                onPhaseChange={setPhaseCode}
              />
            ) : section === "advanced" ? (
              <PlayerAdvancedSection key={`${seasonCode}-${personKey}`} seasonCode={seasonCode} personKey={personKey} />
            ) : section === "shooting" ? (
              <PlayerShootingTab
                seasonCode={seasonCode}
                phaseCode={phaseCode}
                phaseName={phases.find((phase) => phase.code === phaseCode)?.name ?? phaseCode}
                player={player} gamesQuery={gamesQuery} personKey={personKey} />
            ) : (
              <PlayerGamesSection gamesQuery={gamesQuery} seasonCode={seasonCode} />
            )}
          </Suspense>
        </TabPanel>
      </section>
    </div>
  );
}
