import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { getLeaderForm } from "../lib/api";
import { formatSignedDecimal } from "../lib/format";
import { PHASE_NAMES } from "../lib/phaseSummary";
import { useCurrentPhaseCode } from "../lib/useCurrentPhaseCode";
import { displayName } from "../lib/playerName";
import RevealImage from "../lib/RevealImage";
import { PORTRAIT_WIDTH, sizedImageUrl } from "../lib/imageSize";
import { playerPath } from "../lib/pagePaths";
import { WidgetPanel } from "./Dashboard";
import { upcomingGamesOptions } from "./homeQueries";
import { HighlightRowsSkeleton } from "./HomeSkeleton";

// The Leaders page's form window and rule: only players who played all of their last five games count.
const FORM_GAMES = 5;
const STATS = [
  { key: "pts", label: "Points" },
  { key: "reb", label: "Rebounds" },
  { key: "ast", label: "Assists" },
  { key: "pir", label: "PIR" },
];

function useForm(seasonCode, phaseCode, enabled = true) {
  return useQuery({
    queryKey: ["leaders-form-highlights", seasonCode, phaseCode, FORM_GAMES],
    queryFn: () => getLeaderForm(seasonCode, { phase: phaseCode, games: FORM_GAMES, view: "highlights" }),
    enabled: Boolean(phaseCode) && enabled,
  });
}

function FormRow({ seasonCode, stat, player }) {
  const recent = player?.recent?.toFixed(1);
  const season = player?.season?.toFixed(1);
  // Compare the figures fans can see, including their rounding.
  const change = recent && season ? Number(recent) - Number(season) : null;
  return (
    <tr className="border-b border-base-300 last:border-0">
      <th scope="row" className="py-2 text-left font-semibold sm:pr-2">
        <div className="sm:flex sm:items-center sm:gap-2">
          <span className="muted text-xs sm:w-16 sm:shrink-0">{stat.label}</span>
          {player && (
            <Link className="link-hover mt-1 flex min-w-0 items-center gap-2 wrap-anywhere sm:mt-0" to={playerPath(seasonCode, player.personKey, player.playerName)}>
              {player.imageUrl && (
                <RevealImage src={sizedImageUrl(player.imageUrl, PORTRAIT_WIDTH)} className="hidden size-9 shrink-0 rounded-full bg-base-200 object-cover object-top sm:block lg:hidden xl:block" />
              )}
              <span>
                <span className="sr-only">Player profile for </span>
                {displayName(player.playerName ?? player.personKey)}
                <span className="muted block text-xs font-normal">{player.clubName ?? player.clubCode}</span>
              </span>
            </Link>
          )}
        </div>
      </th>
      {player ? (
        <>
          <td className="pl-1 text-base font-bold tabular-nums sm:text-lg">{recent ?? "-"}</td>
          <td className="muted pl-1 tabular-nums">{season ?? "-"}</td>
          <td className={`pl-1 font-bold tabular-nums ${change > 0 ? "text-success" : change < 0 ? "text-error" : ""}`}>
            {change == null ? "-" : formatSignedDecimal(change)}
          </td>
        </>
      ) : <td colSpan={3} className="muted">Not available yet</td>}
    </tr>
  );
}

// Who is hot: the best average over each player's last five games, per stat, in the current stage. A stage too young for
// five games (the playoffs' first weeks, the Final Four) falls back to the regular season's closing stretch.
export default function HotRightNow() {
  const { seasonCode } = useParams();
  const currentPhase = useCurrentPhaseCode(seasonCode);
  const currentQuery = useForm(seasonCode, currentPhase);
  const fallback = currentPhase !== "RS" && currentQuery.isSuccess && !currentQuery.data.hasEligiblePlayers;
  const regularQuery = useForm(seasonCode, "RS", fallback);
  const query = fallback ? regularQuery : currentQuery;
  const phaseCode = fallback ? "RS" : currentPhase;

  const nextQuery = useQuery(upcomingGamesOptions(seasonCode));
  const live = !fallback && (nextQuery.data?.games.length ?? 0) > 0;
  const title = live ? "Hot right now" : "Closing stretch";
  const stageName = PHASE_NAMES[phaseCode] ?? phaseCode;

  return (
    <WidgetPanel
      compact
      className="min-w-0 only:col-span-full"
      title={title}
      trailing={<span className="muted text-sm font-semibold">{stageName}</span>}
      isLoading={query.isLoading || currentQuery.isLoading}
      isError={query.isError}
      onRetry={() => query.refetch()}
      isEmpty={query.isSuccess && !query.data.hasEligiblePlayers}
      emptyMessage={`Player form appears once players have ${FORM_GAMES} games in the ${stageName}.`}
      skeleton={<HighlightRowsSkeleton />}
    >
      <p className="muted mb-3 text-sm">Per-game leaders over each player’s last {FORM_GAMES} games</p>
      <table className="w-full flex-1 text-right text-xs sm:text-sm" aria-label={title}>
        <thead className="bg-base-200 text-xs">
          <tr>
            <th scope="col" className="py-2 pl-1 text-left"><span className="hidden sm:inline">Stat / </span>Player profile</th>
            <th scope="col" className="pl-1 whitespace-nowrap sm:w-[14%] sm:min-w-14">Last {FORM_GAMES}</th>
            <th scope="col" className="pl-1 sm:w-[14%] sm:min-w-16">Season</th>
            <th scope="col" className="pl-1 sm:w-[14%] sm:min-w-16">Change</th>
          </tr>
        </thead>
        <tbody>
          {STATS.map(stat => <FormRow key={stat.key} stat={stat} seasonCode={seasonCode} player={query.data?.leaders[stat.key]} />)}
        </tbody>
      </table>
      <Link className="panel-link mt-auto self-start pt-3" to={`/${seasonCode}/leaders?phase=${phaseCode}#player-form`}>All form leaders &rarr;</Link>
    </WidgetPanel>
  );
}
