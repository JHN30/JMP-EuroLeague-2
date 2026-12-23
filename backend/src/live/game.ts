export const liveSources = [
  "header",
  "boxscore",
  "playbyplay",
  "points",
  "evolution",
  "comparison",
  "shootinggraphic",
] as const;

export type LiveSource = (typeof liveSources)[number];

// Site paths use the year, the feed uses E plus the year, and the warehouse stores numeric game codes.
// This only establishes identity. The fixture decides whether a game is eligible for live coverage.
export function liveGameKey(season: unknown, game: unknown): string | null {
  if (typeof season !== "string" || !/^E?\d{4}$/.test(season)) return null;
  if (typeof game !== "number" && !(typeof game === "string" && /^\d{1,4}$/.test(game))) return null;
  const code = Number(game);
  if (!Number.isInteger(code) || code < 1 || code > 9999) return null;
  return `E${season.slice(-4)}:${code}`;
}
