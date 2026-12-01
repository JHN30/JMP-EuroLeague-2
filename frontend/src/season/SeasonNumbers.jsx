import { useQueries, useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { getAdvancedStandings, getLeagueTeamStats, getPhaseResults, getSeasons } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { formatDecimal, formatSeasonLabel } from "../lib/format";
import { listContainer, listItem } from "../lib/motion";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { leagueNumbers, NUMBER_CARDS, previousSeason } from "./seasonContext";

const PHASE = "RS";

// One season's three requests: the league team totals, the advanced standings and the Regular Season's results. The keys are the
// ones Home, Leaders and Standings use, so a season already opened there is not asked for again.
function seasonQueries(seasonCode) {
  return [
    { queryKey: ["league-team-stats", seasonCode, PHASE], queryFn: () => getLeagueTeamStats(seasonCode, PHASE), enabled: Boolean(seasonCode) },
    { queryKey: ["advanced-standings-overview", seasonCode, PHASE], queryFn: () => getAdvancedStandings(seasonCode, { scope: PHASE }), enabled: Boolean(seasonCode) },
    { queryKey: ["phase-results", seasonCode, PHASE], queryFn: () => getPhaseResults(seasonCode, PHASE), enabled: Boolean(seasonCode) },
  ];
}

const sourcesOf = ([teamStats, advanced, results]) => ({ teamStats: teamStats.data, advanced: advanced.data, results: results.data });

// The change from last season, as shown (rounded to one decimal; shares in percentage points), or null without both values.
function changeOf(value, previous) {
  return value == null || previous == null ? null : Number(formatDecimal(value - previous));
}

function changeText(diff) {
  if (diff == null) return "";
  if (diff === 0) return "0.0";
  return `${diff > 0 ? "▲" : "▼"}${formatDecimal(Math.abs(diff))}`;
}

// Green when the figure went up, red when it went down, plain when it held.
const toneOf = (diff) => (diff > 0 ? "text-success" : diff < 0 ? "text-error" : "");

// "2025-26", shortened to "25-26" on a phone so the three number columns stay narrow.
function SeasonLabel({ label }) {
  return (
    <>
      <span className="sm:hidden">{label.slice(2)}</span>
      <span className="hidden sm:inline">{label}</span>
    </>
  );
}

const valueText = (card, value) => (value == null ? "—" : `${formatDecimal(value)}${card.percent ? "%" : ""}`);

// Four figures as rows: this season, last season (when there is one) and the change. Below lg the second table sits under the
// first without its header, so the two read as one table of eight; every cell carries its column's width, so they line up.
function NumbersTable({ cards, numbers, previousNumbers, seasonLabel, previousLabel, repeatHeader }) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead className={repeatHeader ? "max-lg:hidden" : undefined}>
        <tr className="muted text-xs">
          <th scope="col" className="pb-1 text-left font-medium"><span className="sr-only">Figure</span></th>
          <th scope="col" className="w-14 pb-1 text-right font-medium sm:w-16"><SeasonLabel label={seasonLabel} /></th>
          {previousNumbers ? <th scope="col" className="w-14 pb-1 text-right font-medium sm:w-16"><SeasonLabel label={previousLabel} /></th> : null}
          {previousNumbers ? <th scope="col" className="w-12 pb-1 text-right font-medium sm:w-14">Change</th> : null}
        </tr>
      </thead>
      <tbody>
        {cards.map((card) => {
          const diff = changeOf(numbers?.[card.key] ?? null, previousNumbers?.[card.key] ?? null);
          return (
            <tr key={card.key} className="border-t border-base-300">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                {card.label}
                {card.key === "overtimeShare" && numbers?.overtimeGames != null ? (
                  <span className="muted text-xs"> · {numbers.overtimeGames} {numbers.overtimeGames === 1 ? "game" : "games"}</span>
                ) : null}
              </th>
              <td className={`w-14 py-1.5 text-right font-semibold tabular-nums sm:w-16 ${toneOf(diff)}`}>{valueText(card, numbers?.[card.key] ?? null)}</td>
              {previousNumbers ? <td className="muted w-14 py-1.5 text-right tabular-nums sm:w-16">{valueText(card, previousNumbers[card.key] ?? null)}</td> : null}
              {previousNumbers ? (
                <td className={`w-12 py-1.5 text-right text-xs tabular-nums sm:w-14 ${toneOf(diff) || "muted"}`}>{changeText(diff)}</td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// The league's Regular Season in eight figures, each beside last season's with the change: green when it went up, red when it
// went down. Without last season, or when its figures fail to load, the rows show this season's values alone.
export default function SeasonNumbers({ seasonCode }) {
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });
  const previous = previousSeason(seasonsQuery.data?.seasons ?? [], seasonCode);
  const current = useQueries({ queries: seasonQueries(seasonCode) });
  const before = useQueries({ queries: seasonQueries(previous) });

  const numbers = leagueNumbers(sourcesOf(current));
  const previousNumbers = previous ? leagueNumbers(sourcesOf(before)) : null;
  const loading = current.some((query) => query.isLoading) || seasonsQuery.isLoading || before.some((query) => query.isLoading);
  const failed = current.every((query) => query.isError);
  const status = loading ? "loading" : failed ? "error" : numbers ? "ready" : "empty";

  return (
    <Panel as="section" className="p-4">
      <PanelHeader
        compact
        kicker="IN CONTEXT"
        title="Season in numbers"
        trailing={<span className="muted text-xs">Regular Season</span>}
      />
      <AsyncState
        status={status}
        compact
        message={failed ? "Could not load the season's numbers." : "No games played yet."}
        onRetry={() => current.forEach((query) => query.refetch())}
        skeleton={<div className="skeleton h-40 lg:h-28" aria-hidden="true" />}
      >
        <m.div
          className="grid gap-x-8 lg:grid-cols-2"
          role="group"
          aria-label="Season in numbers"
          variants={listContainer}
          initial="hidden"
          animate="show"
        >
          {[NUMBER_CARDS.slice(0, 4), NUMBER_CARDS.slice(4)].map((cards, index) => (
            <m.div key={cards[0].key} variants={listItem}>
              <NumbersTable
                cards={cards}
                numbers={numbers}
                previousNumbers={previousNumbers}
                seasonLabel={formatSeasonLabel(seasonCode)}
                previousLabel={previous ? formatSeasonLabel(previous) : ""}
                repeatHeader={index > 0}
              />
            </m.div>
          ))}
        </m.div>
      </AsyncState>
    </Panel>
  );
}
