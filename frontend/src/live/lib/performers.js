// PIR is the only category where 0 or a negative maximum is a real result.
const categories = [
  { key: "points", label: "Points" },
  { key: "rebounds", label: "Rebounds" },
  { key: "assists", label: "Assists" },
  { key: "steals", label: "Steals" },
  { key: "blocks", label: "Blocks" },
  { key: "pir", label: "PIR", keepZero: true },
];

function leader(players, key, keepZero = false) {
  if (!players?.length) return null;
  const value = Math.max(...players.map((p) => p[key]));
  if (value <= 0 && !keepZero) return null;
  return { value, players: players.filter((p) => p[key] === value) };
}

// Team totals are not candidates: they include team rebounds and are not a player.
export function topPerformers(boxscore) {
  return categories.map(({ key, label, keepZero }) => ({
    key,
    label,
    teams: [leader(boxscore?.[0]?.players, key, keepZero), leader(boxscore?.[1]?.players, key, keepZero)],
  }));
}
