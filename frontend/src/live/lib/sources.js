// How long an observation stays current. Finals are only rechecked every two minutes.
export const freshFor = phase => (phase === "final" ? 150_000 : 45_000);

// Compare one feed with the scoreboard by their observation times. Both come from the server, so the
// viewer's clock does not matter. Without times, for example before a first valid response, use the reported status.
export function lagging(game, name) {
  const source = game.sources?.[name];
  const behind = Date.parse(game.validAt) - Date.parse(source?.validAt);
  if (Number.isFinite(behind)) return behind > freshFor(game.phase);
  return ["error", "blocked", "empty"].includes(source?.status);
}

const labels = {
  header: "game details", boxscore: "box score", playbyplay: "play-by-play", points: "shots", evolution: "score evolution",
};

// What to say in place of each feed that has never supplied anything. A valid empty list is not missing.
export function missingFeeds(game) {
  return Object.fromEntries(Object.entries(labels).filter(([name]) => game.data[name] === undefined).map(([name, label]) => [name,
    game.done ? `${label[0].toUpperCase()}${label.slice(1)} unavailable.`
      : game.delayed || lagging(game, name) ? `Waiting for ${label}.` : `Loading ${label}…`]));
}
