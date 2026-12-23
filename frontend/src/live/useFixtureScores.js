import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { useLocation } from "react-router";
import { gamePath } from "../lib/pagePaths";
import { useCardReturn } from "./useCardReturn";
import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";
import { inWindow, published, unavailable } from "./gameDay";
import { fixtureStatus } from "./fixtureStatus";
import { gameKey } from "./scores";
import { useGameClock } from "./useGameClock";
import { useLiveScore } from "./useLive";

const empty = [];

// Observe the actual links, including CSS-collapsed cards. One callback changes the
// selection for a whole viewport, so the shared client can batch the visible keys.
export function useFixtureScores(season, rows, format, rendered = rows, placement) {
  const client = useQueryClient();
  const current = useDefaultSeasonCode(import.meta.env.DEV);
  const enabled = import.meta.env.DEV && current.data === season && !!format && !["cancelled", "completed"].includes(format.status);
  const games = enabled && rows ? rows : empty;
  const now = useGameClock(games);
  const [list, setList] = useState(null);
  const { pathname, search } = useLocation();
  const { remember, expanded } = useCardReturn(Boolean(list), true, placement);
  const [observed, setObserved] = useState(null);
  // A compact game action can first appear when its live window opens.
  const ids = enabled ? rendered?.map(game => placement
    ? `${game.gameCode}:${inWindow(game, now)}` : game.gameCode).join(",") : null;
  // A newly mounted round must earn visibility again, even if it contains a previous key.
  const selection = useMemo(() => ({ list, ids, season }), [list, ids, season]);
  const visible = observed?.selection === selection ? observed.codes : null;
  useEffect(() => {
    if (!selection.list || !selection.ids) return;
    const codes = new Set();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const code = entry.target.dataset.fixtureCode;
        if (entry.isIntersecting && entry.intersectionRatio > 0) codes.add(code);
        else codes.delete(code);
      }
      setObserved({ selection, codes: new Set(codes) });
    }, { threshold: [0, 0.001] });
    selection.list.querySelectorAll("[data-fixture-code]").forEach(link => observer.observe(link));
    return () => observer.disconnect();
  }, [selection]);

  // A report opened from this list can publish while the schedule query is still fresh.
  // Prefer that known result on return without writing a played game into a scheduled-only query.
  function resolve(game) {
    if (!enabled || published(game) || unavailable(game)) return game;
    const report = client.getQueryData(["game", season, String(game.gameCode)])?.game;
    return report?.played && report.gameCode === game.gameCode ? { ...game, ...report } : game;
  }

  return { resolve, observe: import.meta.env.DEV ? setList : undefined, season: enabled ? season : null, now, visible, remember, expanded,
    placement, origin: { pathname, search } };
}

export function useFixtureScore(game, season, list, expanded = false) {
  const eligible = list?.season && gameKey(list.season, game.gameCode) &&
    !unavailable(game) && !published(game) && Number.isFinite(Date.parse(game.scheduledAt));
  const open = eligible && inWindow(game, list.now);
  const score = useLiveScore(eligible ? list.season : null, game.gameCode, open && list.visible?.has(String(game.gameCode)));
  const view = eligible && (open || score?.phase === "final") ? score : null;
  const tip = view?.scheduled ? new Date(view.opensAt + 300_000).toISOString() : game.scheduledAt;
  const link = {
    to: gamePath(season, game) + (eligible ? "?native=1" : ""),
    "data-fixture-code": list ? game.gameCode : undefined,
    "data-fixture-place": list?.placement,
    state: eligible ? { fixtureFrom: list.origin } : undefined,
    onClick: eligible ? event => list.remember(event, game.gameCode, expanded, list.context) : undefined,
  };
  let status = fixtureStatus(view);
  if (list?.season && unavailable(game)) status = game.status === "postponed" ? "Postponed" : "Cancelled";
  if (open && !view && Date.parse(tip) <= list.now) status = "Awaiting update";
  return { link, view, tip, status, eligible, open };
}

export function useFixtureList(season, games, placement, context) {
  const format = useSeasonFormat(import.meta.env.DEV && games.length ? season : null);
  const active = ["notStarted", "inProgress"].includes(format.data?.status);
  const list = useFixtureScores(season, games, active ? format.data : null, games, placement);
  return { ...list, context };
}

// Only a known pairing may claim a score. Keep the official result separate from a live lead.
export function useCompactScore(game, season, list, club, expanded) {
  const home = game.localTeam?.clubCode;
  const away = game.roadTeam?.clubCode;
  const valid = home && away && home !== away && (!club || home === club || away === club) &&
    (!game.seasonCode || game.seasonCode === season || game.seasonCode === `E${season}`);
  const source = valid && list ? list.resolve(game) : game;
  const fixture = useFixtureScore(source, season, valid ? list : null, expanded);
  const official = valid && published(source) && source.localScore != null && source.roadScore != null;
  const points = official ? [source.localScore, source.roadScore] : fixture.view?.score;
  return {
    ...fixture,
    status: official ? "Final" : fixture.status,
    points: points && club === away ? [points[1], points[0]] : points,
    official,
  };
}
