import { liveGameKey, type LiveSource } from "./game";

type RecordingEvent = {
  at: number;
  endpoint: LiveSource;
  httpStatus: number;
  data?: unknown;
  error?: string;
};

export type Recording = {
  season: string;
  game: string;
  events: readonly RecordingEvent[];
};

// Select the last successful observation of each requested source as of a replay time.
// Keep the original observation time so a failed refresh cannot make stale data look fresh.
export function recordedObservations(recording: Recording, key: string, sources: readonly LiveSource[], at: number) {
  const latest = new Map<LiveSource, RecordingEvent>();
  if (!Number.isFinite(at) || !sources.length || liveGameKey(recording.season, recording.game) !== key) return latest;

  for (const event of recording.events) {
    if (!Number.isFinite(event.at) || event.at > at) break;
    if (!sources.includes(event.endpoint)) continue;
    if (event.httpStatus !== 200 || event.error || event.data == null) continue;
    latest.set(event.endpoint, event);
  }
  return latest;
}
