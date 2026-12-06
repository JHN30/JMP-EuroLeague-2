import { useSearchParams } from "react-router";
import { SkeletonPageHeader, SkeletonPanelHead } from "../lib/Skeleton";

// Compare's skeletons: the landing's upcoming games, an opened comparison's sections, and the whole page (while its code, its
// phases or its teams load), so the page and its parts always match. This file imports none of the page's code, so the page
// skeleton stays out of its bundle.

const range = (length) => Array.from({ length }, (_, index) => index);

// A round's games: 10 in the modern league.
const ROUND_GAMES = 10;

// One club of a game row: the crest, then bars for the short name and the record (reversed for the away club).
function SideSkeleton({ alignEnd = false }) {
  return (
    <span className={`flex min-w-0 items-center gap-1.5 sm:gap-2 ${alignEnd ? "flex-row-reverse" : ""}`}>
      <span className="skeleton size-7 flex-none rounded-full sm:size-8" />
      <span className={`flex h-8 min-w-0 flex-col justify-center gap-1.5 ${alignEnd ? "items-end" : ""}`}>
        <span className="skeleton block h-3.5 w-12 max-w-full" />
        <span className="skeleton block h-3 w-8" />
      </span>
    </span>
  );
}

// A section panel's kicker and title bars, as the Compare panels draw them.
function PanelHeading({ titleClassName = "w-24" }) {
  return (
    <div className="mb-3 flex flex-col gap-2">
      <div className="skeleton h-3 w-28" />
      <div className={`skeleton my-0.5 h-6 max-w-full ${titleClassName}`} />
    </div>
  );
}

// The upcoming games panel, laid out as `CompareFixtures` lays it out: the round's name over its games as compact rows (home
// club, date and time, away club), in two columns from lg.
export function UpcomingGamesSkeleton() {
  return (
    <div aria-hidden="true" className="panel p-4">
      <PanelHeading />
      <ul className="grid gap-2 lg:grid-cols-2">
        {Array.from({ length: ROUND_GAMES }, (_, index) => (
          <li
            key={index}
            className="grid grid-cols-[minmax(0,1fr)_4.25rem_minmax(0,1fr)] items-center gap-1.5 rounded-field border border-base-300 bg-base-100 px-2 py-2 sm:grid-cols-[minmax(0,1fr)_4.75rem_minmax(0,1fr)_1rem] sm:gap-2 sm:px-3"
          >
            <SideSkeleton />
            <span className="flex flex-col items-center gap-1.5">
              <span className="skeleton block h-3 w-12" />
              <span className="skeleton block h-3 w-9" />
            </span>
            <SideSkeleton alignEnd />
            <span className="hidden sm:block" />
          </li>
        ))}
      </ul>
    </div>
  );
}

// The two pickers with the swap button between them: a label bar over each box.
function PickersSkeleton() {
  const picker = (
    <div className="flex flex-col gap-2">
      <div className="skeleton h-3.5 w-16" />
      <div className="skeleton h-8 w-full" />
    </div>
  );
  return (
    <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      {picker}
      <div className="skeleton mx-auto size-8 sm:mt-7" />
      {picker}
    </div>
  );
}

// ---- An opened comparison ----

// A list of `rows` rows, each a face or crest, a name with a line under it and a figure.
function ListRows({ rows, rowClassName = "h-13" }) {
  return range(rows).map((index) => (
    <div key={index} className={`flex items-center gap-3 border-b border-base-300 last:border-0 ${rowClassName}`}>
      <div className="skeleton size-8 flex-none rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="skeleton h-4 w-36 max-w-full" />
        <div className="skeleton h-3 w-20" />
      </div>
      <div className="skeleton h-4 w-24" />
    </div>
  ));
}

// One side of the pair header: the crest or portrait over the name and a line under it.
function PairSide({ players, alignEnd = false }) {
  if (!players) {
    // A club: the crest over its name and place below sm, beside them from sm, mirrored on the road side.
    return (
      <div className={`flex flex-col items-center gap-1 sm:gap-3 ${alignEnd ? "sm:flex-row-reverse" : "sm:flex-row"}`}>
        <div className="skeleton size-9 flex-none rounded-box sm:size-12" />
        <div className={`flex min-w-0 flex-col items-center gap-1.5 sm:flex-1 ${alignEnd ? "sm:items-end" : "sm:items-start"}`}>
          <div className="skeleton h-5 w-24 max-w-full sm:w-48" />
          <div className="skeleton h-3 w-16" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`skeleton flex-none ${players ? "h-24 w-20 rounded-box sm:h-28 sm:w-24" : "size-16 rounded-box sm:size-20"}`} />
      <div className="skeleton h-5 w-28 max-w-full sm:w-40" />
      <div className="skeleton h-3 w-20" />
    </div>
  );
}

// The top of an opened comparison: the way back, the pair header (two clubs or players either side), then the section tabs
// beside the selects.
function OpenedTop({ players }) {
  return (
    <>
      <div className="mb-1 flex h-8 items-center max-sm:hidden">
        <div className="skeleton h-4 w-16" />
      </div>
      <div className={`panel relative mb-6 overflow-hidden p-4 ${players ? "sm:p-5" : ""}`}>
        <div className="absolute inset-x-0 top-0 h-0.5 bg-primary" />
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
          <PairSide players={players} />
          <div className="skeleton h-6 w-8" />
          <PairSide players={players} alignEnd />
        </div>
        {players ? null : (
          <div className="mt-3 flex justify-center border-t border-base-300 pt-3">
            <div className="skeleton h-8 w-48" />
          </div>
        )}
      </div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="skeleton h-11 w-96 max-w-full" />
        <div className="skeleton h-14 w-44 max-sm:w-full" />
      </div>
    </>
  );
}

// A panel heading with the line of explanation under it, as most comparison panels have.
function HeadWithNote({ title }) {
  return (
    <>
      <SkeletonPanelHead title={title} />
      <div className="skeleton -mt-2 mb-4 h-3.5 w-80 max-w-full" />
    </>
  );
}

// The team Overview's recent form panel body: each club's last five games over its home and away record.
export function TeamFormBodySkeleton() {
  return (
    <div aria-hidden="true">
      <SkeletonPanelHead title="w-48" />
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {range(2).map((side) => (
          <div key={side} className="flex flex-col gap-2.5">
            <div className="skeleton h-5 w-40" />
            {range(5).map((index) => (
              <div key={index} className="flex h-6 items-center gap-2">
                <div className="skeleton size-5 rounded-full" />
                <div className="skeleton h-3.5 w-28" />
                <div className="skeleton ml-auto h-3.5 w-12" />
              </div>
            ))}
            <div className="skeleton h-4 w-36" />
          </div>
        ))}
      </div>
    </div>
  );
}

// The team Overview's players to watch panel body: the heading beside the compare button, then each club's three top scorers.
export function TeamWatchBodySkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <HeadWithNote title="w-32" />
        </div>
        <div className="skeleton h-8 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 sm:grid-cols-2">
        {range(2).map((side) => (
          <div key={side}>
            <div className="skeleton mb-2 h-5 w-32" />
            <ListRows rows={3} rowClassName="h-11" />
          </div>
        ))}
      </div>
    </div>
  );
}

// The matchup panel: each club's measures ranked higher, side by side.
export function TeamMatchupSkeleton() {
  return (
    <div aria-hidden="true" className="panel p-4">
      <HeadWithNote title="w-56" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="skeleton h-44 rounded-box" />
        <div className="skeleton h-44 rounded-box" />
      </div>
    </div>
  );
}

// The team Overview, as `CompareTeamOverview` lays it out: the matchup over recent form, beside the players to watch over the
// meetings from lg.
export function TeamOverviewSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-6">
        <TeamMatchupSkeleton />
        <div className="panel p-4">
          <TeamFormBodySkeleton />
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <div className="panel p-4">
          <TeamWatchBodySkeleton />
        </div>
        <div className="panel p-4">
          <HeadWithNote title="w-28" />
          {range(2).map((index) => (
            <div key={index} className="flex h-9 items-center justify-between border-b border-base-300 last:border-0">
              <div className="skeleton h-3.5 w-36" />
              <div className="skeleton h-3.5 w-48" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// The team Statistics section: the heading and summary, then the stat families in two columns from xl, a thin row per stat.
export function TeamStatsSkeleton() {
  const column = (groups) => (
    <div className="flex flex-col gap-6">
      {groups.map((rows, group) => (
        <div key={group}>
          <div className="skeleton mb-1 h-5 w-28" />
          {range(rows).map((index) => (
            <div key={index} className="flex h-9 items-center gap-2 border-b border-base-300 last:border-0">
              <div className="skeleton h-3.5 w-28 max-sm:hidden" />
              <div className="skeleton h-3.5 w-10" />
              <div className="skeleton h-2 flex-1 rounded-full" />
              <div className="skeleton h-2 flex-1 rounded-full" />
              <div className="skeleton h-3.5 w-10" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
  return (
    <div aria-hidden="true" className="panel p-4">
      <div className="skeleton mb-2 h-6 w-64 max-w-full" />
      <div className="skeleton mb-1 h-4 w-80 max-w-full" />
      <div className="skeleton mb-4 h-3 w-full" />
      <div className="grid gap-x-10 gap-y-6 xl:grid-cols-2">
        {column([3, 3, 9, 6])}
        {column([5, 5, 11])}
      </div>
    </div>
  );
}

// The "Most impactful players" tables while their numbers load: each club's top five.
export function ImpactRowsSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      {range(2).map((side) => (
        <div key={side} className="panel p-3">
          <div className="skeleton mb-3 h-9 w-40" />
          <div className="skeleton h-8 w-full" />
          <ListRows rows={5} rowClassName="h-12 max-sm:h-10" />
        </div>
      ))}
    </div>
  );
}

// The Rosters section: the squads compared, the most impactful players, then each squad's table.
export function RostersSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      {/* The squads (two groups of thin rows) beside the three position matchups from xl. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
        <div className="panel p-4">
          <div className="skeleton mb-3 h-6 w-56" />
          {[7, 4].map((rows, group) => (
            <div key={group} className="mb-4 last:mb-0">
              <div className="skeleton mb-1 h-5 w-28" />
              {range(rows).map((index) => (
                <div key={index} className="flex h-9 items-center gap-2 border-b border-base-300 last:border-0">
                  <div className="skeleton h-3.5 w-32" />
                  <div className="skeleton ml-auto h-3.5 w-10" />
                  <div className="skeleton h-2 flex-1 rounded-full max-sm:hidden" />
                  <div className="skeleton h-2 flex-1 rounded-full max-sm:hidden" />
                  <div className="skeleton h-3.5 w-10" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="panel p-4">
          <div className="skeleton mb-3 h-6 w-56" />
          {range(3).map((index) => (
            <div key={index} className="border-b border-base-300 py-3 last:border-0">
              <div className="skeleton mb-2 h-3 w-20" />
              <div className="mb-2 flex justify-between">
                <div className="skeleton h-8 w-36" />
                <div className="skeleton h-8 w-36" />
              </div>
              <div className="skeleton mx-auto h-20 w-56" />
            </div>
          ))}
        </div>
      </div>
      <div>
        <HeadWithNote title="w-52" />
        <ImpactRowsSkeleton />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        {range(2).map((side) => (
          <div key={side} className="panel p-3">
            <div className="skeleton mb-3 h-9 w-40" />
            <div className="skeleton h-8 w-full" />
            <ListRows rows={15} rowClassName="h-10" />
          </div>
        ))}
      </div>
    </div>
  );
}

// A thin row of a compact panel: a name and two short figures.
function ThinRows({ rows }) {
  return range(rows).map((index) => (
    <div key={index} className="flex h-9 items-center gap-3 border-b border-base-300 last:border-0">
      <div className="skeleton h-3.5 w-36" />
      <div className="skeleton ml-auto h-3.5 w-12" />
      <div className="skeleton h-3.5 w-12" />
    </div>
  ));
}

// The team Trends section: the two form lines, records by type of game beside the common opponents, the two scoring charts and the two
// margin charts, all compact.
export function TeamTrendsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="panel p-4">
        <div className="skeleton mb-3 h-6 w-72 max-w-full" />
        {range(2).map((index) => (
          <div key={index} className="flex h-12 items-center gap-4 border-b border-base-300 last:border-0">
            <div className="skeleton h-7 w-40" />
            <div className="skeleton h-2 flex-1 rounded-full" />
            <div className="skeleton h-4 w-48 max-sm:hidden" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="panel p-4">
          <div className="skeleton mb-3 h-6 w-48" />
          <ThinRows rows={4} />
        </div>
        <div className="panel p-4">
          <div className="skeleton mb-3 h-6 w-48" />
          <ThinRows rows={6} />
        </div>
      </div>
      {range(2).map((pair) => (
        <div key={pair} className="grid gap-6 xl:grid-cols-2">
          {range(2).map((side) => (
            <div key={side} className="panel p-4">
              <div className="skeleton mb-2 h-5 w-48" />
              <div className={`skeleton w-full ${pair === 0 ? "h-44" : "h-40"}`} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// The player Trends section: the slim pair header, the form chart, the splits beside the consistency rows, then the compact charts
// three a row.
export function TrendsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="panel p-4">
        <div className="grid grid-cols-2 gap-4">
          {range(2).map((side) => (
            <div key={side} className={`flex min-w-0 flex-col items-center gap-2 sm:flex-row sm:gap-3 ${side ? "sm:flex-row-reverse" : ""}`}>
              <div className="skeleton size-12 flex-none rounded-full sm:size-14" />
              <div className="flex min-w-0 flex-col items-center gap-1.5">
                <div className="skeleton h-4 w-32 max-w-full" />
                <div className="skeleton h-3 w-24 max-w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="panel p-4">
        <div className="skeleton mb-3 h-6 w-72 max-w-full" />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 sm:gap-6">
          {range(2).map((index) => (
            <div key={index} className="flex items-center gap-2.5">
              <div className="skeleton size-9 flex-none rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="skeleton h-4 w-36 max-w-full" />
                <div className="skeleton h-3.5 w-56 max-w-full" />
              </div>
            </div>
          ))}
        </div>
        <div className="skeleton mt-5 h-36 w-full sm:h-40" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
        {[9, 7].map((rows, index) => (
          <div key={index} className="panel p-4">
            <div className="skeleton mb-3 h-6 w-48" />
            <ThinRows rows={rows} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-3">
        {range(6).map((index) => (
          <div key={index} className="panel p-4">
            <div className="skeleton mb-2 h-5 w-48" />
            <div className="skeleton h-44 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

// The player Overview's form panel body while the recent games load: each player's averages and last five games.
export function PlayerFormBodySkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {range(2).map((side) => (
        <div key={side} className="flex flex-col gap-2.5">
          <div className="skeleton h-5 w-44" />
          <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-4">
            <div className="grid grid-cols-4 gap-2 lg:grid-cols-2 lg:gap-y-3">
              {range(4).map((index) => (
                <div key={index} className="flex flex-col gap-1.5">
                  <div className="skeleton h-3 w-8" />
                  <div className="skeleton h-5 w-14" />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {range(5).map((index) => (
                <div key={index} className="flex h-5 items-center gap-2 max-sm:h-11">
                  <div className="skeleton size-5 rounded-full" />
                  <div className="skeleton h-3.5 w-24" />
                  <div className="skeleton ml-auto h-3.5 w-28" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// A row of two aligned halves with a label between them, as the season line and the season highs lay them out.
function MirroredRows({ rows }) {
  return range(rows).map((index) => (
    <div key={index} className="flex h-9 items-center gap-3 border-b border-base-300 last:border-0">
      <div className="skeleton h-3.5 w-10" />
      <div className="skeleton h-2 flex-1" />
      <div className="skeleton h-2 flex-1" />
      <div className="skeleton h-3.5 w-10" />
    </div>
  ));
}

// The player Overview's "When they met" body while the game logs load.
export function PlayerMeetingsBodySkeleton() {
  return (
    <div aria-hidden="true">
      <MirroredRows rows={2} />
    </div>
  );
}

// The player Overview's "Season highs" body while the game logs load: one row per stat (PTS, REB, AST, STL, BLK, PIR).
export function PlayerHighsBodySkeleton() {
  return (
    <div aria-hidden="true">
      <MirroredRows rows={6} />
    </div>
  );
}

// The player Overview, as `ComparePlayerOverview` lays it out: the slim pair header, the profile radar beside the season line, recent
// form, then the games they met in beside their season highs.
export function PlayerOverviewSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="panel p-4">
        <div className="grid grid-cols-2 gap-4">
          {range(2).map((side) => (
            <div key={side} className={`flex flex-col items-center gap-2 sm:flex-row sm:gap-3 ${side ? "sm:flex-row-reverse" : ""}`}>
              <div className="skeleton size-12 rounded-full sm:size-14" />
              <div className={`flex flex-col items-center gap-1.5 ${side ? "sm:items-end" : "sm:items-start"}`}>
                <div className="skeleton h-4 w-32" />
                <div className="skeleton h-3 w-24" />
                <div className="skeleton h-3 w-36 max-w-full" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex justify-center border-t border-base-300 pt-2">
          <div className="skeleton h-4 w-64 max-w-full" />
        </div>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="panel p-4">
          <SkeletonPanelHead title="w-20" />
          <div className="skeleton mx-auto size-60 rounded-full" />
        </div>
        <div className="panel p-4">
          <SkeletonPanelHead title="w-28" />
          <MirroredRows rows={7} />
        </div>
      </div>
      <div className="panel p-4">
        <SkeletonPanelHead title="w-32" />
        <PlayerFormBodySkeleton />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="panel p-4">
          <SkeletonPanelHead title="w-32" />
          <PlayerMeetingsBodySkeleton />
        </div>
        <div className="panel p-4">
          <SkeletonPanelHead title="w-28" />
          <PlayerHighsBodySkeleton />
        </div>
      </div>
    </div>
  );
}

// The player Statistics tab: the compact pair and its note, then the groups of one-line rows in two columns from xl.
export function PlayerStatsSkeleton() {
  const group = (rows, index) => (
    <div key={index} className="flex flex-col">
      <div className="flex h-7 items-center gap-3 border-b border-base-300 pb-1">
        <div className="skeleton h-4 w-28" />
      </div>
      {range(rows).map((row) => (
        <div key={row} className="flex h-9 items-center gap-3 border-b border-base-300 last:border-0 max-sm:h-14">
          <div className="skeleton h-3.5 w-24 max-sm:hidden" />
          <div className="skeleton h-3.5 w-10" />
          <div className="skeleton h-2 flex-1" />
          <div className="skeleton h-2 flex-1" />
          <div className="skeleton h-3.5 w-10" />
        </div>
      ))}
    </div>
  );
  return (
    <div aria-hidden="true" className="panel p-4">
      <div className="grid grid-cols-2 gap-4">
        {range(2).map((side) => (
          <div key={side} className={`flex flex-col items-center gap-2 sm:flex-row sm:gap-3 ${side ? "sm:flex-row-reverse" : ""}`}>
            <div className="skeleton size-12 rounded-full sm:size-14" />
            <div className="flex flex-col items-center gap-1.5">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 mb-4 flex justify-center border-t border-base-300 pt-2">
        <div className="skeleton h-3 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-x-8">
        <div className="flex flex-col gap-4">{[9, 14, 5, 8, 6].map(group)}</div>
        <div className="flex flex-col gap-4">{[6, 6, 5, 5, 6, 6, 5].map(group)}</div>
      </div>
    </div>
  );
}

// The whole page, laid out as `ComparisonsPage` lays it out: the landing (the header, the Teams and Players tabs, then the
// upcoming games over the team pickers, or the player pickers alone), or, with both sides in the address, the opened
// comparison's top over its Overview.
export default function CompareSkeleton() {
  const [searchParams] = useSearchParams();
  const players = searchParams.get("view") === "players";
  const opened = players
    ? searchParams.get("playerA") && searchParams.get("playerB")
    : searchParams.get("teamA") && searchParams.get("teamB");
  if (opened) {
    return (
      <div aria-hidden="true">
        <OpenedTop players={players} />
        {players ? <PlayerOverviewSkeleton /> : <TeamOverviewSkeleton />}
      </div>
    );
  }

  return (
    <div aria-hidden="true">
      <div className="mb-6">
        <SkeletonPageHeader />
      </div>
      {/* The Teams and Players tabs, as tall as the level-1 tab strip with its underline. */}
      <div className="skeleton mb-6 h-11 w-36" />
      {players ? (
        <div className="mb-6">
          <PickersSkeleton />
        </div>
      ) : (
        <div className="mb-6 flex flex-col gap-6">
          <UpcomingGamesSkeleton />
          <div className="panel p-4">
            <PanelHeading titleClassName="w-52" />
            <PickersSkeleton />
          </div>
        </div>
      )}
    </div>
  );
}
