import { summaryTableStage } from "../../src/lib/seasonFormat.js";

// The season's combined Home request, and nothing else under it.
export const HOME = /\/api\/seasons\/[^/]+\/home$/;

// What GET /seasons/:season/home should answer, put together from the separate routes with the rules Home's widgets follow.
// `get` reads one path under the season.
export async function homeFromParts(get) {
  const games = (query) => get(`/games?${query}`);
  const [{ format }, scheduled, recent] = await Promise.all([
    get("/format"),
    games("status=scheduled&order=asc&limit=10"),
    games("status=played&order=desc&limit=10&cards=true"),
  ]);
  const [next] = scheduled.games;
  const [latest] = recent.games;
  const stage = summaryTableStage(format);
  const underWay = latest && next?.phaseCode === latest.phaseCode && next.roundNumber === latest.roundNumber;
  const reviewed = latest && { phaseCode: latest.phaseCode, roundNumber: latest.roundNumber - (underWay ? 1 : 0) };
  const hasReview = reviewed?.roundNumber >= 1;
  const form = async (phaseCode) => ({ phaseCode, games: 5, ...await get(`/leaders/form?phase=${phaseCode}&games=5&view=highlights`) });
  const current = await form(latest?.phaseCode ?? "RS");
  const named = new Set([next && next.phaseCode !== "RS" && next.phaseCode, hasReview && reviewed.phaseCode].filter(Boolean));
  const all = (codes, read) => Promise.all([...codes].map(read));

  return {
    format,
    scheduled,
    recent,
    upcomingRound: next ? {
      phaseCode: next.phaseCode, roundNumber: next.roundNumber,
      ...await games(`phase=${next.phaseCode}&round=${next.roundNumber}&limit=100&order=asc`),
    } : null,
    regularSeasonResults: next ? await get("/phases/RS/results") : null,
    standings: await all(new Set(["RS", stage]), async (phaseCode) => ({ phaseCode, ...await get(`/phases/${phaseCode}/standings?view=summary`) })),
    teamStats: await get(`/team-stats?phase=${stage}`),
    roundHighs: hasReview ? { ...reviewed, ...await get(`/season-highs?phase=${reviewed.phaseCode}&round=${reviewed.roundNumber}`) } : null,
    rounds: await all(named, async (phaseCode) => ({ phaseCode, ...await get(`/phases/${phaseCode}/rounds`) })),
    form: current.phaseCode === "RS" || current.hasEligiblePlayers ? [current] : [current, await form("RS")],
  };
}

// Serves the real combined answer after `edit` has changed it (in place, or by returning another).
export async function serveHome(page, edit) {
  await page.route(HOME, async (route) => {
    const response = await route.fetch();
    const home = await response.json();
    await route.fulfill({ response, json: await edit(home) ?? home });
  });
}

// Puts a made-up schedule in a combined answer: the next games, and every game of the first one's round.
export function setSchedule(home, scheduled, round = scheduled) {
  const page = (games, limit) => ({ games, pagination: { limit, offset: 0, total: games.length, hasMore: false } });
  const [next] = scheduled;
  home.scheduled = page(scheduled, 10);
  home.upcomingRound = next ? { phaseCode: next.phaseCode, roundNumber: next.roundNumber, ...page(round, 100) } : null;
  if (!next) home.regularSeasonResults = null;
}
