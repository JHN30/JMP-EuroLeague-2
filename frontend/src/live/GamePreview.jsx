import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import UpcomingGame from "../games/UpcomingGame";
import GameScoreboard from "./GameScoreboard";
import LiveAnalysis from "./LiveAnalysis";
import { currentRun, lastScoringPlay } from "./lib/scoring";

// Development only. Save a JMP Live timeline as frontend/replays.local/E<year>-<game>.json.
// Vite serves these ignored files in development. No recording or collector request ships.
function patch(previous, delta) {
  return delta?.add ? [...(previous ?? []).slice(0, delta.keep), ...delta.add] : delta;
}

async function loadFrames(id) {
  const response = await fetch(`/replays.local/${id}.json`);
  if (!response.ok) throw Error("No local recording");
  const recording = await response.json();
  if (recording.key !== id.replace("-", ":")) throw Error("Wrong recording");
  const data = {},
    samples = [];
  for (const { changes, at, phase } of recording.frames) {
    for (const [key, value] of Object.entries(changes)) {
      data[key] = key === "playbyplay" ? { ...value, plays: patch(data[key]?.plays, value.plays) } : patch(data[key], value);
    }
    // Stop at matching score snapshots. Sources in the recording change independently.
    const { header, boxscore, playbyplay, points } = data;
    if (phase !== "in-progress" || !header?.score || !points || !boxscore || !playbyplay?.plays.length) continue;
    const last = lastScoringPlay(playbyplay.plays);
    const { score, clock, period } = header;
    if (!last || String(last.score) !== String(score) || String(boxscore.map(t => t.totals.points)) !== String(score))
      continue;
    if (last.period !== period || last.clock < clock || String(samples.at(-1)?.score) === String(score)) continue;
    samples.push({
      mode: "playback",
      phase,
      at,
      validAt: new Date(at).toISOString(),
      score,
      period,
      clock,
      data: { ...data },
      sources: {},
    });
  }
  if (!samples.length) throw Error("No playable snapshots");
  return samples;
}

function Playback({ frames, fixture, season, back }) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      frames.findIndex(f => currentRun(f.data.playbyplay.plays)?.points >= 8),
    ),
  );
  const view = frames[index];
  const scoreboard = <GameScoreboard game={fixture} season={season} view={view} now={view.at} back={back} />;
  return (
    <>
      <LiveAnalysis
        season={season}
        fixture={fixture}
        view={view}
        position={view.at}
        started
        back={back}
        scoreboard={scoreboard}
      />
      <label className="mt-6 flex items-center gap-3 text-sm">
        Local replay · {index + 1} / {frames.length}
        <input
          className="min-w-0 flex-1 accent-primary"
          type="range"
          aria-label="Replay position"
          value={index}
          min={0}
          max={frames.length - 1}
          onChange={event => setIndex(event.target.valueAsNumber)}
        />
      </label>
    </>
  );
}

export default function GamePreview({ report, season, mode, back }) {
  const fixture = { ...report.game, played: false, status: "scheduled", localScore: null, roadScore: null };
  const id = `E${season}-${fixture.gameCode}`;
  const query = useQuery({
    queryKey: ["local-game-replay", id],
    queryFn: () => loadFrames(id),
    retry: false,
    enabled: mode === "live",
  });
  if (mode === "upcoming") return <UpcomingGame season={season} game={fixture} venue={report.venue} back={back} />;
  if (query.isPending) return <p role="status">Loading local replay…</p>;
  if (query.isError)
    return (
      <div>
        {back}
        <p role="alert">No matching replay in frontend/replays.local/{id}.json.</p>
      </div>
    );
  return <Playback key={id} frames={query.data} fixture={fixture} season={season} back={back} />;
}
