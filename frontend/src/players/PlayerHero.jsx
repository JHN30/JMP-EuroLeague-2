import { m } from "motion/react";
import { Link } from "react-router";
import { EASE_OUT, sectionContainer, sectionItem } from "../lib/motion";
import Panel from "../lib/Panel";
import { ageAtSeasonStart, formatBirthDate } from "../lib/playerAge";
import PlayerPortrait from "../lib/PlayerPortrait";
import { nameParts } from "../lib/playerName";
import ShortLabel from "../lib/ShortLabel";
import Crest from "../lib/Crest";
import { teamPath } from "../lib/pagePaths";
import { toNumber } from "../lib/number";

function Fact({ label, value, sub }) {
  return (
    <m.div className="flex flex-col max-sm:w-1/3 max-sm:items-center max-sm:text-center" variants={sectionItem}>
      <span className="micro-label">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      {sub ? <span className="muted text-xs">{sub}</span> : null}
    </m.div>
  );
}

// One club on the player's registrations this season; a traded player has several.
function ClubChip({ registration, seasonCode }) {
  const team = registration.team;
  const former = registration.active === false;
  const label = team?.name ?? registration.clubCode ?? "Unknown team";
  // Below sm the club goes by the code it has this season.
  const short = team?.tvCode ?? team?.abbreviatedName ?? registration.clubCode ?? label;
  const content = (
    <>
      <Crest url={team?.crestUrl} eager className="h-6 w-6 flex-none" />
      <span className="truncate font-semibold">
        <ShortLabel short={short} full={label} />
      </span>
      {former ? <span className="badge badge-ghost badge-sm">Former</span> : null}
    </>
  );
  const className = "flex min-w-0 items-center gap-2";
  return team ? (
    <Link to={teamPath(seasonCode, team)} className={`${className} link-hover`}>
      {content}
    </Link>
  ) : (
    <span className={className}>{content}</span>
  );
}

function CompareLink({ player, seasonCode, className }) {
  return (
    <Link to={`/${seasonCode}/compare?view=players&playerA=${encodeURIComponent(player.personKey)}`} className={`btn btn-outline btn-sm ${className}`}>
      Compare with another player
    </Link>
  );
}

// The top of a player page, above every tab: photo, name and number, club, and the facts that do not change by tab.
export default function PlayerHero({ player, registrations, stats, seasonCode }) {
  const { last, first } = nameParts(player.name ?? player.jerseyName ?? player.personKey);
  // The season feed's age, else the age at the season's start from the birth date.
  const age = toNumber(stats?.playerAge) ?? ageAtSeasonStart(player.birthDate, seasonCode);
  const born = formatBirthDate(player.birthDate);
  const gamesPlayed = toNumber(stats?.traditional?.gamesPlayed);
  const gamesStarted = toNumber(stats?.traditional?.gamesStarted ?? stats?.misc?.gamesStarted);
  const wins = toNumber(stats?.misc?.wins);
  const losses = toNumber(stats?.misc?.losses);
  const initials = [first, last].map((part) => part.charAt(0)).join("").toUpperCase();
  const photoUrl = player.imageUrl ?? stats?.playerImageUrl ?? null;
  // The registrations arrive on their own request; until then the club the player is listed with stands in for them.
  const clubs =
    registrations ??
    (player.clubCode
      ? [{ registrationKey: player.clubCode, clubCode: player.clubCode, active: true, team: { clubCode: player.clubCode, name: player.clubName, tvCode: player.clubTvCode, crestUrl: player.crestUrl } }]
      : []);

  return (
    // Below sm everything is centred in one column under the portrait; from sm the portrait is the left side of the whole panel.
    <Panel as="section" className="relative mb-6 grid overflow-hidden sm:grid-cols-[auto_minmax(0,1fr)]">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 z-10 h-0.5 bg-primary" />
      <PlayerPortrait
        imageUrl={photoUrl}
        className="max-sm:mx-auto max-sm:mt-5 max-sm:aspect-4/5 max-sm:w-36 max-sm:rounded-box sm:row-span-2 sm:w-44"
        sizes="(max-width: 639px) 144px, 176px"
        eager
        fallback={
          <span
            aria-hidden="true"
            className="font-display mt-5 grid size-14 place-items-center rounded-full bg-base-200 text-2xl font-bold max-sm:mx-auto sm:row-span-2 sm:ml-5 sm:size-20 sm:text-3xl"
          >
            {initials || player.dorsal}
          </span>
        }
      />
      <m.div className="min-w-0 p-3 pb-0 max-sm:text-center sm:p-5 sm:pb-0" variants={sectionContainer} initial="hidden" animate="show">
        <m.div className="flex flex-col items-center gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3" variants={sectionItem}>
          <div className="min-w-0">
            <p className="eyebrow mb-1">PLAYER{player.positionName ? ` · ${player.positionName.toUpperCase()}` : ""}</p>
            <h1 className="min-w-0 break-words">
              <span className="muted block text-xs font-bold uppercase tracking-[0.2em] max-sm:mb-1 sm:text-sm">{first}</span>
              <span className="page-title block uppercase max-sm:wrap-break-word">{last}</span>
            </h1>
          </div>
          {player.dorsal ? (
            <m.p
              className="stat-value flex-none text-3xl sm:text-5xl"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.15 }}
            >
              <span className="muted font-display mr-0.5 text-xl font-bold sm:text-3xl">#</span>
              {player.dorsal}
            </m.p>
          ) : null}
        </m.div>
      </m.div>

      <m.div className="flex min-w-0 flex-col gap-3 p-3 sm:px-5 sm:pb-5 sm:pt-3" variants={sectionContainer} initial="hidden" animate="show">
        {/* From sm the Compare button shares the club row, on its right, instead of taking a row of its own. */}
        <m.div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:justify-between" variants={sectionItem}>
          {clubs.length > 0 ? (
            <div className="flex min-w-0 flex-wrap justify-center gap-x-5 gap-y-2 sm:justify-start">
              {clubs.map((registration) => (
                <ClubChip key={registration.registrationKey} registration={registration} seasonCode={seasonCode} />
              ))}
            </div>
          ) : null}
          <CompareLink player={player} seasonCode={seasonCode} className="max-sm:hidden sm:ml-auto" />
        </m.div>

        <div className="flex flex-wrap justify-center gap-y-3 sm:justify-start sm:gap-x-8">
          <Fact label="Country" value={player.countryCode ?? "—"} />
          <Fact label="Height" value={player.heightCm ? `${player.heightCm} cm` : "—"} />
          {/* Many older seasons have no weight, so the fact is left out rather than shown empty. */}
          {player.weightKg ? <Fact label="Weight" value={`${player.weightKg} kg`} /> : null}
          <Fact label="Age" value={age ?? "—"} sub={born ? `born ${born}` : null} />
          {gamesPlayed !== null ? (
            <Fact label="Games" value={gamesPlayed} sub={gamesStarted !== null ? `${gamesStarted} started` : null} />
          ) : null}
          {wins !== null && losses !== null ? <Fact label="Team record" value={`${wins}–${losses}`} sub="with the player" /> : null}
        </div>
        {/* Below sm it is the last row, full width, under the facts. */}
        <m.div className="sm:hidden" variants={sectionItem}>
          <CompareLink player={player} seasonCode={seasonCode} className="w-full" />
        </m.div>
      </m.div>
    </Panel>
  );
}
