import { useDefaultSeasonCode } from "./useDefaultSeasonCode";

export const TABS = [
  { label: "Home", path: "home" },
  { label: "Live", path: "live", search: import.meta.env.DEV ? "?native=1" : "" },
  { label: "Overview", path: "overview" },
  { label: "Standings", path: "standings" },
  { label: "Games", path: "games" },
  { label: "Teams", path: "teams" },
  { label: "Players", path: "players" },
  { label: "Leaders", path: "leaders" },
  { label: "Records", path: "records" },
  { label: "Compare", path: "compare" },
  { label: "Postseason", path: "postseason" },
];

// The tabs a season shows: Live belongs to the current season (the one the site opens on) only, and stays out until that is known.
export function useSeasonTabs(seasonCode) {
  const { data: currentSeason } = useDefaultSeasonCode();
  return TABS.filter((tab) => tab.path !== "live" || (currentSeason != null && currentSeason === seasonCode));
}

// The section a path belongs to: /2026/games/123 is Games.
export function pageLabel(pathname) {
  const section = pathname.split("/")[2];
  const tab = TABS.find((entry) => entry.path === section);
  return tab?.label ?? "EuroLeague";
}
