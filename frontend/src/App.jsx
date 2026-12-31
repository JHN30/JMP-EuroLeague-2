import { lazy, Suspense } from "react";
import { MotionConfig } from "motion/react";
import { createRoutesFromElements, matchRoutes, Navigate, Route, Routes, useLocation } from "react-router";
import SeasonLayout from "./season/SeasonLayout";
import AsyncState from "./lib/AsyncState";
import CookieBanner from "./lib/CookieBanner";
import ScrollToTop from "./lib/ScrollToTop";
import NotFoundPage from "./NotFoundPage";
import { useDefaultSeasonCode } from "./season/useDefaultSeasonCode";
import { useThemePreference } from "./lib/useThemePreference";

const loadDashboard = () => import("./dashboard/Dashboard");
const loadLive = () => import("./live/LivePage");
const loadOverview = () => import("./season/SeasonOverviewPage");
const loadStandings = () => import("./standings/StandingsPage");
const loadFixtures = () => import("./games/FixturesPage");
const loadGame = () => import("./games/GameDetailPage");
const loadTeams = () => import("./teams/TeamsPage");
const loadTeam = () => import("./teams/TeamPage");
const loadPlayers = () => import("./players/PlayersPage");
const loadPlayer = () => import("./players/PlayerPage");
const loadLeaders = () => import("./leaders/LeadersPage");
const loadComparisons = () => import("./comparisons/ComparisonsPage");
const loadHeadToHead = () => import("./comparisons/HeadToHeadPage");
const loadRecords = () => import("./records/RecordsPage");
const loadPostseason = () => import("./postseason/PostseasonPage");

const Dashboard = lazy(loadDashboard);
const LivePage = lazy(loadLive);
const SeasonOverviewPage = lazy(loadOverview);
const StandingsPage = lazy(loadStandings);
const FixturesPage = lazy(loadFixtures);
const GameDetailPage = lazy(loadGame);
const TeamsPage = lazy(loadTeams);
const TeamPage = lazy(loadTeam);
const PlayersPage = lazy(loadPlayers);
const PlayerPage = lazy(loadPlayer);
const LeadersPage = lazy(loadLeaders);
const ComparisonsPage = lazy(loadComparisons);
const HeadToHeadPage = lazy(loadHeadToHead);
const RecordsPage = lazy(loadRecords);
const PostseasonPage = lazy(loadPostseason);
const PrivacyPage = lazy(() => import("./PrivacyPage"));

// An old address sent on to the page's current one, keeping the query string (a shared comparison or leaderboard link) and the hash.
function RedirectTo({ to, relative = "path" }) {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: to, search, hash }} relative={relative} />;
}

// Use the same routes to match the initial address and render the page. Redirects preload their destination.
const seasonPages = (
  <>
    <Route index handle={loadDashboard} element={<RedirectTo to="home" relative="route" />} />
    <Route path="home" handle={loadDashboard} element={<Dashboard />} />
    <Route path="live" handle={loadLive} element={<LivePage />} />
    <Route path="overview" handle={loadOverview} element={<SeasonOverviewPage />} />
    <Route path="standings" handle={loadStandings} element={<StandingsPage />} />
    <Route path="games" handle={loadFixtures} element={<FixturesPage />} />
    <Route path="games/:gameCode" handle={loadGame} element={<GameDetailPage />} />
    <Route path="teams" handle={loadTeams} element={<TeamsPage />} />
    <Route path="teams/:clubCode" handle={loadTeam} element={<TeamPage />} />
    <Route path="players" handle={loadPlayers} element={<PlayersPage />} />
    <Route path="players/:personKey" handle={loadPlayer} element={<PlayerPage />} />
    <Route path="leaders" handle={loadLeaders} element={<LeadersPage />} />
    <Route path="compare" handle={loadComparisons} element={<ComparisonsPage />} />
    <Route path="compare/head-to-head" handle={loadHeadToHead} element={<HeadToHeadPage />} />
    <Route path="statistics" handle={loadLeaders} element={<RedirectTo to="../leaders" />} />
    <Route path="comparisons" handle={loadComparisons} element={<RedirectTo to="../compare" />} />
    <Route path="comparisons/head-to-head" handle={loadHeadToHead} element={<RedirectTo to="../../compare/head-to-head" />} />
    <Route path="records" handle={loadRecords} element={<RecordsPage />} />
    <Route path="postseason" handle={loadPostseason} element={<PostseasonPage />} />
    <Route path="playoffs" handle={loadPostseason} element={<RedirectTo to="../postseason" />} />
  </>
);

function pageLoader(pathname) {
  if (pathname === "/") return loadDashboard;
  const routes = createRoutesFromElements(<Route path="/:seasonCode">{seasonPages}</Route>);
  const match = matchRoutes(routes, pathname)?.at(-1);
  if (!match || !/^[a-z]*\d{4}$/i.test(match.params.seasonCode)) return null;
  return match.route.handle;
}

// Start loading the page's code while the landing redirect or season layout checks the catalog.
void pageLoader(window.location.pathname)?.().catch(() => {});

function DefaultSeasonRedirect() {
  const defaultSeasonQuery = useDefaultSeasonCode();

  if (defaultSeasonQuery.isLoading) {
    return <AsyncState status="loading" label="Loading seasons" fullScreen />;
  }

  if (defaultSeasonQuery.isError || !defaultSeasonQuery.data) {
    return (
      <AsyncState
        status="error"
        fullScreen
        message="Could not load seasons. Check your connection and try again."
        onRetry={() => defaultSeasonQuery.refetch()}
      />
    );
  }

  return <Navigate replace to={`/${defaultSeasonQuery.data}/home`} />;
}

function App() {
  const themePreference = useThemePreference();

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell min-h-screen">
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<DefaultSeasonRedirect />} />
          {/* Before the season routes, so "privacy" isn't read as a season and redirected. */}
          <Route
            path="/privacy"
            element={
              <Suspense fallback={<AsyncState status="loading" label="Loading page" fullScreen />}>
                <PrivacyPage />
              </Suspense>
            }
          />
          <Route path="/:seasonCode" element={<SeasonLayout themePreference={themePreference} />}>
            {seasonPages}
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <CookieBanner />
      </div>
    </MotionConfig>
  );
}

export default App;
