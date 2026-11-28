// How long after tip-off a game without a result still counts as on. Results arrive only when the data pipeline loads them,
// and the live site's Cloudflare can hold the current season's answers for up to 2 hours, so a finished game can look unplayed
// for a while; without a limit it would keep sending visitors to the live app until midnight. 2½ hours covers overtime and a
// late start. Home's "should be live" wording (dashboard/roundStatus.js) is a separate estimate.
const STILL_ON_MS = 2.5 * 60 * 60 * 1000;

const NOT_PLAYED_TODAY = new Set(["postponed", "cancelled"]);

const sameLocalDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// Whether any game is still to finish today, the viewer's own calendar day: it tips off today, is not postponed or cancelled,
// has no result, and is not long past its tip-off. `games` are the games list's rows (`scheduledAt` a UTC instant or null).
export function hasGameStillToFinishToday(games, now) {
  return games.some((game) => {
    if (!game.scheduledAt || game.played === true || NOT_PLAYED_TODAY.has(game.status)) return false;
    const start = new Date(game.scheduledAt);
    return sameLocalDay(start, now) && now.getTime() < start.getTime() + STILL_ON_MS;
  });
}
