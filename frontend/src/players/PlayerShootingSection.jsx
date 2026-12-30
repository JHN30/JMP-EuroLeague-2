import { useMemo, useState } from "react";
import AsyncState from "../lib/AsyncState";
import { SkeletonShooting } from "../lib/Skeleton";
import EmptyText from "../lib/EmptyText";
import { formatCount } from "../lib/format";
import { displayName, nameParts } from "../lib/playerName";
import { usePlayerShots, usePositionShots, useShotSummary } from "../lib/shootingData";
import { SHOT_ZONES, summarizeZones } from "../lib/shotZones";
import ShootingStudio from "../games/ShootingStudio";
import ShotRivalPicker from "./ShotRivalPicker";

// The two sides of the studio: the player's own shots, and the chosen player's (or every other player of his position).
const PLAYER_CODE = "PLAYER";
const OTHER_CODE = "OTHER";
// The picker's choice for the whole position, pooled.
const POOL_KEY = "all";
// A player is suggested as the closest match only with this many attempts, so a handful of shots never makes a profile.
const SIMILAR_MIN_ATTEMPTS = 20;

// "Guard" → "guard"; a season without positions compares with every player.
function positionLabel(position) {
  return position ? position.toLowerCase() : "player";
}

const plural = (label) => `${label}s`;
const surname = (fullName) => nameParts(fullName).last;
const gamesText = (count) => `${formatCount(count)} ${count === 1 ? "game" : "games"}`;

// Each zone's kind: left and right count as one, so a profile is where on the floor he shoots from, not which side.
const ZONE_KINDS = SHOT_ZONES.map((zone) => zone.replace(/^(Left|Right) /, ""));

// A player's shot profile: attempts, and the share of his located attempts in each kind of zone. `zones` counts his attempts
// from each of SHOT_ZONES in order.
function shotProfile(attempts, zones) {
  const located = zones.reduce((sum, count) => sum + count, 0);
  const shares = new Map();
  zones.forEach((count, index) => {
    if (count > 0) shares.set(ZONE_KINDS[index], (shares.get(ZONE_KINDS[index]) ?? 0) + count / located);
  });
  return { attempts, shares };
}

// How far apart two profiles are: the zone shares that differ (0 to 2), plus how different the attempts per game are
// (half the log of their ratio, so twice as many weighs about as much as a third of the shares moved).
function profileDistance(a, aGames, b, bGames) {
  const kinds = new Set([...a.shares.keys(), ...b.shares.keys()]);
  let shares = 0;
  for (const kind of kinds) shares += Math.abs((a.shares.get(kind) ?? 0) - (b.shares.get(kind) ?? 0));
  const volume = Math.abs(Math.log(a.attempts / Math.max(1, aGames) / (b.attempts / Math.max(1, bGames))));
  return shares + 0.5 * volume;
}

// The team Shooting tab's studio over one player: his shots against one other player of his position, picked from a search
// (the closest shot profile first), or against all of them pooled. Paint points and play-context counts are per game, since
// two players rarely play the same number. Everyone's zone counts are enough to list the players and suggest one, so the only
// shots loaded are his and the chosen player's, and the whole position's when that is chosen. `games` is the player's game
// log, used to tell a phase with no games from one with no shots, and to count his games.
export default function PlayerShootingSection({ seasonCode, phaseCode, phaseName, player, games, personKey }) {
  const playedGames = games.filter((game) => game.phaseCode === phaseCode);
  const hasGames = playedGames.length > 0;
  const position = player.positionName ?? null;
  const own = usePlayerShots(seasonCode, personKey, phaseCode, hasGames);
  const field = useShotSummary(seasonCode, phaseCode, position, hasGames);
  const [choice, setChoice] = useState(null);
  const name = surname(player.name ?? player.jerseyName ?? "Player");
  const label = positionLabel(position);
  const poolName = `All ${plural(label)}`;

  // Every other shooter of the position, most attempts first, and the one whose profile is closest to his.
  const { others, similar } = useMemo(() => {
    const rows = field.players
      .filter((entry) => entry.personCode !== personKey)
      .map((entry) => ({ ...entry, profile: shotProfile(entry.attempts, entry.zones) }))
      .sort((a, b) => b.attempts - a.attempts);
    const mine = shotProfile(own.shots.length, summarizeZones(own.shots).map((row) => row.attempts));
    const eligible = rows.filter((row) => row.attempts >= SIMILAR_MIN_ATTEMPTS && row.games > 0);
    let closest = null;
    if (mine.attempts > 0) {
      for (const row of eligible.length > 0 ? eligible : rows) {
        const distance = profileDistance(mine, playedGames.length, row.profile, row.games);
        if (!closest || distance < closest.distance) closest = { key: row.personCode, distance };
      }
    }
    return { others: rows, similar: closest?.key ?? null };
  }, [field.players, own.shots, personKey, playedGames.length]);

  // Nobody is suggested until both answers are in, so nothing is loaded for the other side before that. The pool is loaded
  // only when chosen: without other players it is what is left, and empty.
  const selectedKey = choice ?? similar ?? POOL_KEY;
  const rival = selectedKey === POOL_KEY ? null : others.find((row) => row.personCode === selectedKey) ?? null;
  const rivalShots = usePlayerShots(seasonCode, rival?.personCode ?? null, phaseCode, rival !== null);
  const pool = usePositionShots(seasonCode, phaseCode, position, choice === POOL_KEY && others.length > 0);
  const comparison = rival ? rivalShots : pool;

  const sideShots = useMemo(
    () => [
      ...own.shots.map((shot) => ({ ...shot, clubCode: PLAYER_CODE })),
      ...comparison.shots.filter((shot) => shot.personCode && shot.personCode !== personKey).map((shot) => ({ ...shot, clubCode: OTHER_CODE })),
    ],
    [own.shots, comparison.shots, personKey],
  );
  const options = useMemo(
    () => [
      { key: POOL_KEY, name: poolName, detail: `Every other ${label} pooled: ${formatCount(others.length)} players` },
      ...others.map((row) => ({
        key: row.personCode,
        name: displayName(row.name ?? row.personCode),
        short: row.club,
        detail: [row.club, `${formatCount(row.attempts)} shots`, gamesText(row.games)].filter(Boolean).join(" · "),
        tag: row.personCode === similar ? "Most similar" : null,
      })),
    ],
    [others, similar, label, poolName],
  );

  if (!hasGames) {
    return <EmptyText>No played games yet this phase to map shot locations from.</EmptyText>;
  }
  if (own.loading || field.loading) {
    return <AsyncState status="loading" label={`Loading ${label} shots`} skeleton={<SkeletonShooting />} />;
  }
  if (own.errored || field.errored) {
    return (
      <AsyncState
        status="error"
        message="Could not load this player's shot locations."
        onRetry={() => {
          if (own.errored) own.retry();
          if (field.errored) field.retry();
        }}
      />
    );
  }
  if (own.shots.length === 0) {
    return <EmptyText>No shot locations recorded for this player in this phase yet.</EmptyText>;
  }

  const poolGames = others.reduce((sum, row) => sum + row.games, 0);
  const otherName = rival ? surname(rival.name ?? rival.personCode) : poolName;
  const otherGames = rival ? rival.games : poolGames;
  const playerSide = { clubCode: PLAYER_CODE, name, abbreviatedName: name, tvCode: name, crestUrl: null };
  const otherSide = { clubCode: OTHER_CODE, name: otherName, abbreviatedName: otherName, tvCode: otherName, crestUrl: null };
  const otherShots = `${rival ? otherName : `every ${label}`}'s shots`;
  const otherState = comparison.loading
    ? { status: "loading", message: `Loading ${otherShots}` }
    : comparison.errored
      ? { status: "error", message: `Could not load ${otherShots}.`, retry: comparison.retry }
      : { status: "ready" };

  return (
    <>
      <ShootingStudio
        shots={sideShots}
        roadState={otherState}
        localTeam={playerSide}
        roadTeam={otherSide}
        countScale={[1 / playedGames.length, 1 / Math.max(1, otherGames)]}
        initialPresentation="zones"
        playerTableTeams={[]}
        sidePickers={[null, <ShotRivalPicker key="picker" label={`Compare with a ${label}`} options={options} value={selectedKey} onChange={setChoice} />]}
        title={`${name} against ${rival ? otherName : `every ${label}`}`}
        subtitle={phaseName}
        emptyText="No shot locations recorded in this phase yet."
      />
      <p className="muted mt-3 text-xs">
        {rival
          ? `The 2PT and 3PT lines and the zones are each player's ${phaseName ?? "phase"} totals.`
          : `${poolName}: every other ${label}'s shots in the ${phaseName ?? "phase"} pooled (${formatCount(others.length)} players), so their percentages and zones are the position's.`}{" "}
        Paint points and the play-context baskets and points are per game: {name} {gamesText(playedGames.length)}, {otherName}{" "}
        {rival ? gamesText(otherGames) : `${formatCount(otherGames)} player games`}.
      </p>
    </>
  );
}
