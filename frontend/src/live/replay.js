// Only pure feed modules are shared with Express. No request or storage code runs here.
import { liveGameKey, liveSources } from "../../../backend/src/live/game";
import { newGame, observe } from "../../../backend/src/live/state";

export class RecordingError extends Error {}

function validEvent(event, previous) {
  return Number.isFinite(event?.at) && Number.isFinite(new Date(event.at).getTime()) &&
    event.at >= previous && liveSources.includes(event.endpoint) &&
    Number.isInteger(event.httpStatus) && (event.httpStatus === 0 ||
      (event.httpStatus >= 100 && event.httpStatus <= 599)) &&
    (event.error == null || typeof event.error === "string");
}

export function timeline(recording) {
  const key = liveGameKey(recording?.season, recording?.game);
  const events = recording?.events;
  if (!key || !Array.isArray(events) || !events.length) throw new RecordingError();
  const frames = [];
  let tip, game;
  for (const event of events) {
    if (!validEvent(event, frames.at(-1)?.at ?? -Infinity)) throw new RecordingError();
    game ??= newGame(key, event.at);
    // observe mutates source history and may adjust the header period on a play.
    // Copy only those parts. Unchanged plays and shots can span thousands of checks.
    const name = event.endpoint;
    const source = game.sources[name];
    game.sources = { ...game.sources, [name]: { ...source, recent: [...source.recent] } };
    game.data = { ...game.data };
    if (game.data.header) game.data.header = { ...game.data.header };
    observe(game, event);
    if (game.data.playbyplay?.plays.length) tip ??= event.at;
    const h = game.data.header;
    frames.push({ at: event.at, ...game, mode: "playback", score: h?.score, clock: h?.clock, period: h?.period });
  }
  if (!Object.keys(game.data).length) throw new RecordingError();
  return { key, frames, start: frames[0].at, end: frames.at(-1).at, tip };
}

export async function readRecording(file) {
  const stream = file.name.toLowerCase().endsWith(".gz")
    ? file.stream().pipeThrough(new DecompressionStream("gzip")) : file.stream();
  let data;
  try {
    data = await new Response(stream).json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError || error instanceof DOMException) throw new RecordingError();
    throw error;
  }
  return timeline(data);
}

const start = Date.UTC(2026, 10, 1, 19);
function score(seconds, a, b, quarter, time) {
  return { at: start + seconds * 1000, endpoint: "header", httpStatus: 200,
    data: { TeamA: "Madrid", TeamB: "Athens", CodeTeamA: "MAD", CodeTeamB: "ATH",
      ScoreA: a, ScoreB: b, Quarter: quarter, GameTime: time, Live: !!quarter && time !== "40:00" } };
}

export function example() {
  return timeline({ season: "E2026", game: "66", events: [
    score(0, 0, 0, "", "00:00"),
    score(3, 2, 0, "1", "00:18"),
    { at: start + 3000, endpoint: "playbyplay", httpStatus: 200,
      data: { Live: true, ActualQuarter: 1, FirstQuarter: [
        { NUMBEROFPLAY: 1, PLAYTYPE: "2FGM", PLAYINFO: "Layup", CODETEAM: "MAD", POINTS_A: 2, POINTS_B: 0 },
      ] } },
    { at: start + 6000, endpoint: "header", httpStatus: 503 },
    score(9, 53, 52, "3", "25:00"),
    score(12, 81, 78, "4", "40:00"),
    score(15, 80, 78, "4", "40:00"),
  ] });
}
