import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router";
import { getSeasons } from "../lib/api";
import { isLegacySeasonCode, seasonSlug } from "../lib/seasonSlug";
import AsyncState from "../lib/AsyncState";
import CompareSkeleton from "../comparisons/CompareSkeleton";
import HeadToHeadSkeleton from "../comparisons/HeadToHeadSkeleton";
import HomeSkeleton from "../dashboard/HomeSkeleton";
import GamePageSkeleton from "../games/GamePageSkeleton";
import GamesSkeleton from "../games/GamesSkeleton";
import LeadersSkeleton from "../leaders/LeadersSkeleton";
import { SkeletonPage } from "../lib/Skeleton";
import PlayerPageSkeleton from "../players/PlayerPageSkeleton";
import PlayersSkeleton from "../players/PlayersSkeleton";
import PostseasonSkeleton from "../postseason/PostseasonSkeleton";
import RecordsSkeleton from "../records/RecordsSkeleton";
import StandingsSkeleton from "../standings/StandingsSkeleton";
import TeamPageSkeleton from "../teams/TeamPageSkeleton";
import TeamsSkeleton from "../teams/TeamsSkeleton";
import OverviewSkeleton from "./OverviewSkeleton";

// The list pages' own skeletons, by their path under the season. `/:season` is Home too.
const PAGE_SKELETONS = {
  "": HomeSkeleton,
  home: HomeSkeleton,
  overview: OverviewSkeleton,
  standings: StandingsSkeleton,
  games: GamesSkeleton,
  teams: TeamsSkeleton,
  players: PlayersSkeleton,
  leaders: LeadersSkeleton,
  records: RecordsSkeleton,
  postseason: PostseasonSkeleton,
  compare: CompareSkeleton,
};

// The detail pages' own skeletons, by the list they open from: `/:season/teams/:clubCode` is a team page,
// `/:season/players/:personKey` a player page, `/:season/games/:gameCode` a game page and `/:season/compare/head-to-head`
// Head-to-head.
const DETAIL_SKELETONS = {
  teams: TeamPageSkeleton,
  players: PlayerPageSkeleton,
  games: GamePageSkeleton,
  compare: HeadToHeadSkeleton,
};

// The skeleton of the page being opened, while its code loads: every season page has its own; an unknown path gets the
// generic one.
function pageSkeleton(pathname) {
  const [, , page = "", detail, extra] = pathname.split("/");
  const Skeleton = extra ? null : detail ? DETAIL_SKELETONS[page] : PAGE_SKELETONS[page];
  return Skeleton ? <Skeleton /> : <SkeletonPage />;
}
import { BackTargetContext } from "../lib/backTarget";
import { isPlainClick, useBackLinkClick } from "../lib/historyTrail";
import RouteErrorBoundary from "../ErrorBoundary";
import SiteFooter from "../lib/SiteFooter";
import { THEMES } from "../lib/useThemePreference";
import CompactFilterSelect from "../lib/CompactFilterSelect";
import Panel from "../lib/Panel";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import SeasonSelector from "./SeasonSelector";
import { formatSeasonLabel } from "../lib/format";
import NavBar from "./NavBar";
import SiteMenu from "./SiteMenu";
import { pageLabel } from "./sections";

function SunIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" {...props}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </svg>
  );
}

function ThemeToggle({ themePreference }) {
  if (!themePreference) return null;
  const { theme, nextTheme, toggleTheme } = themePreference;
  const Icon = nextTheme === "light-euroleague" ? SunIcon : MoonIcon;

  return (
    <button
      type="button"
      className="btn btn-square btn-ghost btn-sm touch-target"
      onClick={toggleTheme}
      aria-label={`Switch to ${THEMES[nextTheme].title}`}
      title={`Current: ${THEMES[theme].title}. Switch to ${THEMES[nextTheme].title}.`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

function UnavailableSeason({ seasonCode, seasons }) {
  const navigate = useNavigate();
  useDocumentTitle("Season unavailable");
  return (
    <main className="grid min-h-screen place-items-center p-3 sm:p-6">
      <Panel as="section" className="w-full min-w-0 max-w-md p-5">
        <h1 className="page-title mb-2 wrap-anywhere">{formatSeasonLabel(seasonCode)} is unavailable</h1>
        <p className="muted mb-5">This season is missing from the archive. Choose another season to open its Home page.</p>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Season archive
          <CompactFilterSelect
            label="Season archive"
            className="touch-target w-full"
            defaultValue=""
            onChange={(event) => navigate(`/${event.target.value}/home`)}
          >
            <option value="" disabled>Choose a season</option>
            {seasons.map((season) => (
              <option key={season.seasonCode} value={season.seasonCode}>{formatSeasonLabel(season.seasonCode)}</option>
            ))}
          </CompactFilterSelect>
        </label>
        <Link to="/" className="btn btn-primary mt-4 min-h-11 w-full">Current season Home</Link>
      </Panel>
    </main>
  );
}

export default function SeasonLayout({ themePreference }) {
  const { seasonCode } = useParams();
  const location = useLocation();
  const fallback = location.state?.phaseFallback;
  // Set by a detail page's back link: on a phone the sticky bar's page name becomes a link back to that page's list.
  const [backTarget, setBackTarget] = useState(null);
  const goBack = useBackLinkClick(backTarget?.to);
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });
  // An address from before the year-only form ("E2025") goes on to the year ("2025"), keeping the rest of the address.
  const legacy = isLegacySeasonCode(seasonCode);
  // A failed background refresh keeps the last catalog, so the guards read the data, not the query's status: a page
  // already open stays open, and only a first load without any catalog shows the full-screen loading or error state.
  const catalog = seasonsQuery.data;
  const isSupported = catalog?.seasons.some((season) => season.seasonCode === seasonCode) ?? false;

  if (legacy && catalog?.seasons.some((season) => season.seasonCode === seasonSlug(seasonCode))) {
    const segments = location.pathname.split("/");
    segments[1] = seasonSlug(seasonCode);
    return <Navigate replace to={{ pathname: segments.join("/"), search: location.search, hash: location.hash }} />;
  }

  if (!catalog) {
    if (!seasonsQuery.isError) return <AsyncState status="loading" label="Loading seasons" fullScreen />;
    return (
      <AsyncState status="error" fullScreen
        message="Could not load seasons. Check your connection and try again."
        onRetry={() => seasonsQuery.refetch()}
      />
    );
  }

  if (!catalog.seasons.length) return <AsyncState status="error" fullScreen message="No seasons are currently available." />;
  if (!isSupported) return <UnavailableSeason seasonCode={seasonCode} seasons={catalog.seasons} />;

  return (
    <BackTargetContext.Provider value={setBackTarget}>
      <div className="flex min-h-screen flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <header className="app-nav">
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-3 sm:px-5 lg:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <Link to={`/${seasonCode}/home`} aria-label="Home" className="flex shrink-0 items-center gap-2">
                <img src="/logo-header.png" alt="" aria-hidden="true" className="brand-mark" />
                <span className="eyebrow hidden sm:inline">EuroLeague</span>
              </Link>
              {backTarget ? (
                <Link
                  to={backTarget.to}
                  onClick={(event) => {
                    if (backTarget.onBack && isPlainClick(event)) {
                      event.preventDefault();
                      backTarget.onBack();
                    } else goBack(event);
                  }}
                  aria-label={backTarget.action ?? `Back to ${backTarget.label}`}
                  className="flex min-w-0 items-center gap-1.5 font-semibold sm:hidden"
                >
                  <span aria-hidden="true">←</span>
                  <span data-testid="page-name" className={backTarget.action ? "truncate text-sm" : "truncate"}>
                    {backTarget.action ?? pageLabel(location.pathname)}
                  </span>
                </Link>
              ) : (
                <span data-testid="page-name" className="truncate font-semibold sm:hidden">
                  {pageLabel(location.pathname)}
                </span>
              )}
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <SeasonSelector />
              <ThemeToggle themePreference={themePreference} />
            </div>
            <span className="ms-auto shrink-0 text-xs font-semibold text-base-content/80 sm:hidden">
              <span className="sr-only">Season </span>{formatSeasonLabel(seasonCode)}
            </span>
            <SiteMenu>
              <SeasonSelector />
              <ThemeToggle themePreference={themePreference} />
            </SiteMenu>
          </div>
          <NavBar />
        </header>
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 p-3 outline-none sm:p-5 lg:p-8">
          {fallback && new URLSearchParams(location.search).get("phase") === fallback.phaseCode ? (
            <p role="status" className="panel mb-4 p-3 text-sm wrap-anywhere">
              Phase {fallback.requested || "(blank)"} is unavailable this season. Showing {fallback.phaseName} instead.
            </p>
          ) : null}
          {seasonSlug(seasonCode) === "2021" && location.pathname.split("/")[2] === "home" && (
            <aside aria-labelledby="season-data-caveat" className="panel mb-6 border-t-2 border-t-primary p-4 text-sm sm:p-5">
              <h2 id="season-data-caveat" className="subhead mb-2">2021-22 season: data caveat</h2>
              <p>
                CSKA Moscow, UNICS Kazan and Zenit St Petersburg were excluded from this season, and their results were removed from the official standings.
                {" "}The season began with 18 clubs and a planned 34-game regular season; the corrected final standings cover 15 eligible clubs with 28 counted games each.
                {" "}Some historical standings snapshots are inconsistent, and available statistics and records may count games differently.
                {" "}Keep this in mind when comparing teams, players or rounds.
              </p>
            </aside>
          )}
          <RouteErrorBoundary>
            <Suspense fallback={<AsyncState status="loading" label="Loading page" skeleton={pageSkeleton(location.pathname)} />}>
              {/* Keyed by season so each page's local view-level filters reset
                  when the archive-level season selection changes. */}
              <Outlet key={seasonCode} />
            </Suspense>
          </RouteErrorBoundary>
        </main>
        <SiteFooter />
      </div>
    </BackTargetContext.Provider>
  );
}
