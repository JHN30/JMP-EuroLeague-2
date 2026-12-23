import { liveSources } from "./game";

const MINUTE = 60_000;
const OPEN_BEFORE_MS = 5 * MINUTE;
const FINAL_WINDOW_MS = 10 * MINUTE;
const MAX_TRACKING_MS = 6 * 60 * MINUTE;
const GRACE_MS = MINUTE;

export type LiveFixture = {
  key: string | null;
  // The schedule owner checks the season, cancellations and postponements.
  eligible: boolean;
  startAt: number | null;
  // First confirmation, unchanged by subsequent score corrections.
  finalAt: number | null;
};

export type ViewerDemand = {
  key: string;
  level: "score" | "full";
  // Null while active. Record the departure once so rechecking never extends grace.
  endedAt: number | null;
};

const off = { level: "off", sources: [] } as const;
const score = { level: "score", sources: ["header"] } as const;
const full = { level: "full", sources: liveSources } as const;

export function stopTime(startAt: number, finalAt: number | null) {
  return finalAt === null ? startAt + MAX_TRACKING_MS : finalAt + FINAL_WINDOW_MS;
}

// All times are UTC epoch milliseconds. A fixture's hard limits always override viewer demand.
export function liveCoverage(fixture: LiveFixture, viewers: readonly ViewerDemand[], now: number) {
  const { key, eligible, startAt, finalAt } = fixture;
  if (!key || !eligible || startAt === null || !Number.isFinite(startAt) || !Number.isFinite(now)) return off;
  const opensAt = startAt - OPEN_BEFORE_MS;
  if (now < opensAt) return off;

  if (finalAt !== null && (!Number.isFinite(finalAt) || finalAt > now || finalAt < opensAt)) return off;
  const stopsAt = stopTime(startAt, finalAt);
  if (now >= stopsAt) return off;

  let wantsScore = false;
  for (const viewer of viewers) {
    if (viewer.key !== key) continue;
    const { endedAt } = viewer;
    // A viewer who left before collection could start cannot turn it on.
    if (endedAt !== null && !(endedAt >= opensAt && endedAt <= now && now - endedAt < GRACE_MS)) continue;
    if (viewer.level === "full") return full;
    if (viewer.level === "score") wantsScore = true;
  }
  return wantsScore ? score : off;
}
