const DAY_MS = 86_400_000;

const localMidnight = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
// Whole local calendar days from `now`'s date to `date`'s (a day is not always 24 hours, so the difference is rounded).
const daysBetween = (date, now) => Math.round((localMidnight(date) - localMidnight(now)) / DAY_MS);

const timeOfDay = (date) => date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const shortDate = (date) => date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

// "today at 18:45", "tomorrow at 18:45", or the short date and time from two days on. Times and days are the viewer's own.
function when(date, now) {
  const days = daysBetween(date, now);
  if (days === 0) return `today at ${timeOfDay(date)}`;
  if (days === 1) return `tomorrow at ${timeOfDay(date)}`;
  return `${shortDate(date)}, ${timeOfDay(date)}`;
}

// Start times describe the schedule. Only observed scores can confirm play.
export function roundStatus(games, now, live = 0) {
  const dated = games.filter((game) => game.scheduledAt).map((game) => ({ ...game, start: new Date(game.scheduledAt) }));
  if (dated.length === 0) return null;

  const firstStart = new Date(Math.min(...dated.map((game) => game.start.getTime())));
  if (!live && now < firstStart) {
    const days = daysBetween(firstStart, now);
    return { line: days <= 1 ? `Starts ${when(firstStart, now)}` : `Starts in ${days} days (${shortDate(firstStart)}, ${timeOfDay(firstStart)})` };
  }

  const played = games.filter((game) => game.played).length;
  const next = dated.filter((game) => !game.played && game.start > now).sort((a, b) => a.start - b.start)[0];
  const parts = ["Under way"];
  if (live > 0) parts.push(`${live} ${live === 1 ? "game" : "games"} confirmed live`);
  parts.push(`${played} of ${games.length} games played`);
  if (next) parts.push(`next game ${when(next.start, now)}`);
  return { line: parts.join(" · ") };
}
