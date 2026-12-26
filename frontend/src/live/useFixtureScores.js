import { useEffect, useMemo, useState } from "react";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { useLocation } from "react-router";
import { gamePath } from "../lib/pagePaths";
import { useCardReturn } from "./useCardReturn";
import { useDefaultSeasonCode } from "../season/useDefaultSeasonCode";
import { scoreWindow, published, unavailable } from "./gameDay";
import { fixtureStatus } from "./fixtureStatus";
import { gameKey } from "./scores";
import { useGameClock } from "./useGameClock";
import { useKnownResults, useLiveScore } from "./useLive";

const empty = [];

// Observe the actual links, including CSS-collapsed cards. One callback changes the
// selection for a whole viewport, so the shared client can batch the visible keys.
export function useFixtureScores(season, rows, format, rendered = rows, placement, layout) {
  const current = useDefaultSeasonCode();
  const enabled = current.data === season && !!format && !["cancelled", "completed"].includes(format.status);
  const games = enabled && rows ? rows : empty;
  const resolve = useKnownResults(season);
  const now = useGameClock(games);
  const [list, setList] = useState(null);
  const { pathname, search } = useLocation();
  const { remember, expanded } = useCardReturn(Boolean(list), true, placement);
  const [observed, setObserved] = useState(null);
  // A compact game action can first appear when its live window opens.
  const ids = enabled ? rendered?.map(game => placement || layout
    ? `${game.gameCode}:${scoreWindow(game, now)}` : game.gameCode).join(",") : null;
  // A newly mounted round must earn visibility again, even if it contains a previous key.
  const selection = useMemo(() => ({ list, ids, season }), [list, ids, season]);
  const visible = observed?.selection === selection ? observed.codes : null;
  useEffect(() => {
    if (!selection.list || !selection.ids) return;
    const visibleNodes = new Set();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio > 0) visibleNodes.add(entry.target);
        else visibleNodes.delete(entry.target);
      }
      // A score in the round overview and its full card can both be visible.
      const codes = new Set(Array.from(visibleNodes, el => el.dataset.fixtureCode ?? el.dataset.scoreJump));
      setObserved({ selection, codes });
    }, { threshold: [0, 0.001] });
    selection.list.querySelectorAll("[data-fixture-code], [data-score-jump]").forEach(link => observer.observe(link));
    return () => observer.disconnect();
  }, [selection, layout]);

  return { resolve, observe: setList, season: enabled ? season : null, now, visible, remember, expanded,
    placement, origin: { pathname, search } };
}

function eligibleFixture(game, list) {
  return list?.season && gameKey(list.season, game.gameCode) &&
    !unavailable(game) && !published(game) && Number.isFinite(Date.parse(game.scheduledAt));
}

export function useFixtureView(game, list) {
  const eligible = eligibleFixture(game, list);
  const level = eligible && scoreWindow(game, list.now);
  const open = !!level;
  return useLiveScore(eligible ? list.season : null, game, level, open && list.visible?.has(String(game.gameCode)));
}

export function useFixtureScore(game, season, list, expanded = false) {
  return fixtureDetails(game, season, list, useFixtureView(game, list), expanded);
}

export function fixtureDetails(game, season, list, view, expanded = false) {
  const eligible = eligibleFixture(game, list);
  const level = eligible && scoreWindow(game, list.now);
  const open = !!level;
  const tip = view?.scheduled ? new Date(view.opensAt + 300_000).toISOString() : game.scheduledAt;
  const link = {
    to: gamePath(season, game),
    "data-fixture-code": list ? game.gameCode : undefined,
    "data-fixture-place": list?.placement,
    state: eligible ? { fixtureFrom: list.origin, fixture: view?.score ? game : undefined } : undefined,
    onClick: eligible ? event => list.remember(event, game.gameCode, expanded, list.context) : undefined,
  };
  let status = fixtureStatus(view);
  if (list?.season && unavailable(game)) status = game.status === "postponed" ? "Postponed" : "Cancelled";
  if (open && !view) status = level === "saved" ? "Awaiting result" : "Awaiting update";
  // Before tip-off the schedule is still the best information, also when collection has stopped.
  if (status?.startsWith("Awaiting") && Date.parse(tip) > list.now) status = null;
  return { link, view, tip, status, eligible, open };
}

export function useFixtureList(season, games, placement, context) {
  const format = useSeasonFormat(games.length ? season : null);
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
