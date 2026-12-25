import { useQueries, useQuery } from "@tanstack/react-query";
import { getAdvancedStandings, getLeagueTeamStats, getPhaseResults, getSeasons } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { formatDecimal, formatSeasonLabel } from "../lib/format";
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

function changeText(diff, percent) {
  if (diff == null) return "";
  return (diff > 0 ? "+" : "") + formatDecimal(diff) + (percent ? " pp" : "");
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

function NumbersTable({ numbers, previousNumbers, seasonLabel, previousLabel }) {
  return (
    <table className="w-full table-fixed text-sm max-sm:text-xs">
      <thead>
        <tr className="muted text-xs">
          <th scope="col" className="pb-1 text-left font-medium">League average</th>
          <th scope="col" className="w-14 pb-1 text-right font-medium sm:w-16"><SeasonLabel label={seasonLabel} /></th>
          {previousNumbers ? <th scope="col" className="w-14 pb-1 text-right font-medium sm:w-16"><SeasonLabel label={previousLabel} /></th> : null}
          {previousNumbers ? <th scope="col" className="w-12 pb-1 text-right font-medium sm:w-16">Change</th> : null}
        </tr>
      </thead>
      <tbody>
        {NUMBER_CARDS.map((card) => {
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
              {previousNumbers ? <td className={`w-14 py-1.5 text-right tabular-nums sm:w-16 ${diff < 0 ? "font-semibold text-success" : "muted"}`}>{valueText(card, previousNumbers[card.key] ?? null)}</td> : null}
              {previousNumbers ? (
                <td className={`w-14 py-1.5 text-right text-xs tabular-nums sm:w-16 ${toneOf(diff) || "muted"}`}>{changeText(diff, card.percent)}</td>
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
export default function SeasonNumbers({ seasonCode, children }) {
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
      <PanelHeader compact title="Season in numbers" trailing={<small>Regular season comparison</small>} />
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        {children}
        <AsyncState
          status={status}
          compact
          message={failed ? "Could not load the season's numbers." : "No games played yet."}
          onRetry={() => current.forEach(query => query.refetch())}
          skeleton={<div className="skeleton h-64" aria-hidden="true" />}
        >
          <div role="group" aria-label="Season in numbers">
            <NumbersTable numbers={numbers} previousNumbers={previousNumbers}
              seasonLabel={formatSeasonLabel(seasonCode)} previousLabel={previous ? formatSeasonLabel(previous) : ""} />
            {previousNumbers && <small className="mt-2 block">Green marks the higher figure. Changes in percentages use percentage points (pp).</small>}
          </div>
        </AsyncState>
      </div>
    </Panel>
  );
}
