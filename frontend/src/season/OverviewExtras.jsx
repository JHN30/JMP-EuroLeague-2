import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import IconArrowRight from "@tabler/icons-react/dist/esm/icons/IconArrowRight.mjs";
import { Link } from "react-router";
import { getAdvancedLeaders, getSeasonHighs, getSeasonTeams, getSeasonLeaders } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { formatDate, formatSignedDecimal } from "../lib/format";
import { isForfeit } from "../lib/forfeit";
import PlayerPortrait from "../lib/PlayerPortrait";
import { PHASE_NAMES } from "../lib/phaseSummary";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { listContainer, listItem } from "../lib/motion";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { displayName } from "../lib/playerName";
import ShortLabel from "../lib/ShortLabel";
import { Avatar, BOARD_AVATAR, RankBadge, TeamTag } from "../leaders/LeaderParts";
import Crest from "../lib/Crest";
import { gamePath, playerPath, teamPath } from "../lib/pagePaths";


const HIGH_LABELS = { pointsScored: "Points", totalRebounds: "Rebounds", assists: "Assists", steals: "Steals", blocks: "Blocks", pir: "PIR" };
const WIN_SHARES_COUNT = 5;

// A leader card's club: its short name (Olympiacos) from sm, its TV code (OLY) on a phone, and the full name as the tip. A traded
// player's TV codes ("PAR;MAD") stay codes at every width, joined by a slash. The season's teams are the request the Compare
// pages share.
export function ClubLabel({ seasonCode, clubCode, tvCodes, fullName }) {
  const teamsQuery = useQuery({ queryKey: ["teams", seasonCode], queryFn: () => getSeasonTeams(seasonCode) });
  const team = (teamsQuery.data?.teams ?? []).find((entry) => entry.clubCode === clubCode);
  const codes = (tvCodes ?? team?.tvCode ?? clubCode ?? "").replaceAll(";", "/");
  const short = tvCodes?.includes(";") ? codes : (team?.abbreviatedName ?? fullName ?? codes);
  return (
    <span className="club" title={fullName ?? undefined}>
      <ShortLabel short={codes} full={short} />
    </span>
  );
}

const signed = (value) => formatSignedDecimal(value);

function Lineup({ seasonCode, phase }) {
  const query = useQuery({
    queryKey: ["season-leaders", seasonCode, phase, "perGame"],
    queryFn: () => getSeasonLeaders(seasonCode, { phase, mode: "perGame", stats: Object.keys(HIGH_LABELS) }),
  });
  const players = new Map();
  const missing = [];
  for (const [key, label] of Object.entries(HIGH_LABELS)) {
    const player = query.data?.leaders[key];
    const value = player?.traditional?.[key];
    if (value == null) {
      missing.push(label);
      continue;
    }
    if (!players.has(player.personKey)) players.set(player.personKey, { player, stats: [] });
    players.get(player.personKey).stats.push({ label, value });
  }
  const status = query.isLoading ? "loading" : query.isError ? "error" : players.size ? "ready" : "empty";
  return (
    <AsyncState status={status} compact onRetry={() => query.refetch()} skeleton={<div className="skeleton h-64" />}
      message={query.isError ? "Could not load the player leaders." : "No qualifying leaders yet."}>
      <div className="lineup" role="group" aria-label={(PHASE_NAMES[phase] ?? phase) + " leaders"}>
        {[...players.values()].map(({ player, stats }) => {
          const games = player.traditional.gamesPlayed;
          return (
            <Link className="starter" key={player.personKey} to={playerPath(seasonCode, player.personKey, player.playerName)}>
              <div className="kit">
                <Crest url={player.clubImageUrl} header animate={false} className="club-backdrop" />
                <PlayerPortrait className="line-photo" imageUrl={player.playerImageUrl} sizes="200px" />
              </div>
              <div className="starter-info">
                <h3>{displayName(player.playerName ?? player.personKey)}</h3>
                <small title={player.clubName}>{(player.clubTvCodes ?? player.clubCode)?.replaceAll(";", "/")}
                  {games != null && " · " + Number(games) + (Number(games) === 1 ? " game" : " games")}
                </small>
                <div className="figures">
                  {stats.map(stat => <span key={stat.label}><b>{stat.value}</b> {stat.label}</span>)}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      {missing.length > 0 && <p className="muted p-3 text-xs">Unavailable · {missing.join(", ")}</p>}
    </AsyncState>
  );
}

export function SeasonPlayers({ seasonCode, current = "RS" }) {
  const [choice, select] = useState("RS");
  const phase = choice === current ? current : "RS";
  return (
    <>
      <Panel as="section" className="overflow-hidden">
        <div className="match-heading">
          <h2>Player leaders</h2>
          {current === "RS" ? <span>Regular season</span> : (
            <TabStrip tabs={["RS", current].map(key => ({ key, label: PHASE_NAMES[key] ?? key }))}
              ariaLabel="Leaders by phase" activeKey={phase} onChange={select} panelId="phase-leaders" />
          )}
          <small>Per game</small>
          <Link className="panel-link ml-auto" to={`/${seasonCode}/leaders?phase=${phase}`}>All leaders →</Link>
        </div>
        {current === "RS" ? <Lineup seasonCode={seasonCode} phase={phase} /> : (
          <TabPanel id="phase-leaders" focusKey={phase} scroll={false}><Lineup seasonCode={seasonCode} phase={phase} /></TabPanel>
        )}
      </Panel>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <SeasonHighs seasonCode={seasonCode} />
        <WinShares seasonCode={seasonCode} />
      </div>
      <p className="muted mt-2 text-xs">PIR = Performance Index Rating</p>
    </>
  );
}

function SeasonHighs({ seasonCode }) {
  const query = useQuery({ queryKey: ["season-highs", seasonCode], queryFn: () => getSeasonHighs(seasonCode) });
  const cards = query.data?.cards ?? [];
  const status = query.isLoading ? "loading" : query.isError ? "error" : cards.every(card => !card.record) ? "empty" : "ready";
  return (
    <Panel as="section" className="p-4">
      <PanelHeader compact title="Single-game highs" trailing={<small>All phases</small>} />
      <AsyncState status={status} compact onRetry={() => query.refetch()} skeleton={<div className="skeleton h-64" />}
        message={query.isError ? "Could not load the season highs." : "No single-game highs available."}>
        <div role="group" aria-label="Season highs">
          {cards.map(({ metric, label, record }) => {
            const category = HIGH_LABELS[metric] ?? label;
            if (record?.value == null) return <p key={metric} className="muted py-3">{category} · Unavailable</p>;
            return (
              <Link key={metric} className="high-row" to={gamePath(seasonCode, record)}>
                <span className="muted">{category}</span>
                <Avatar imageUrl={record.playerImageUrl} size="hidden h-10 w-10 sm:block" />
                <span>
                  <strong>{displayName(record.playerName ?? record.personKey)}</strong>
                  <small className="block">{record.clubTvCode?.replaceAll(";", "/") ?? record.clubCode}
                    {record.opponentTvCode && " vs " + record.opponentTvCode} · {formatDate(record.scheduledAt)}
                  </small>
                </span>
                <b className="value">{Number(record.value)}</b>
                <IconArrowRight size={16} aria-hidden className="shrink-0" />
              </Link>
            );
          })}
        </div>
      </AsyncState>
    </Panel>
  );
}

// The top five by win shares over the whole season (the Leaders page's advanced board, its default games rule), with each
// player's RAPM beside it when the season has one. A stat ranking, not an award.
function WinShares({ seasonCode }) {
  const sharesQuery = useQuery({
    queryKey: ["overview-win-shares", seasonCode],
    queryFn: () => getAdvancedLeaders(seasonCode, { metric: "winShares", scope: "all", limit: WIN_SHARES_COUNT }),
  });
  const rapmQuery = useQuery({
    queryKey: ["overview-rapm", seasonCode],
    queryFn: () => getAdvancedLeaders(seasonCode, { metric: "rapm", scope: "all", games: "all", limit: 100 }),
  });
  const entries = sharesQuery.data?.entries ?? [];
  const rapmByPlayer = new Map((rapmQuery.data?.entries ?? []).map((entry) => [String(entry.personKey), Number(entry.value)]));
  const status = sharesQuery.isLoading ? "loading" : sharesQuery.isError ? "error" : entries.length === 0 ? "empty" : "ready";

  return (
    <Panel as="section" className="flex h-full min-w-0 flex-col p-4">
      <PanelHeader
        compact
        title="Win shares"
        trailing={
          <Link to={`/${seasonCode}/leaders?scope=advanced&metric=winShares&ascope=all`} className="panel-link">
            Full ranking →
          </Link>
        }
      />
      <p className="muted mb-2 text-xs">Estimated wins contributed across all phases</p>
      <AsyncState
        status={status}
        compact
        message={sharesQuery.isError ? "Could not load win shares." : "Win shares are not available for this season."}
        onRetry={() => sharesQuery.refetch()}
        skeleton={
          <div className="flex flex-col gap-2" aria-hidden="true">
            {Array.from({ length: WIN_SHARES_COUNT }, (_, index) => <div key={index} className="skeleton h-10" />)}
          </div>
        }
      >
        <m.ol className="flex flex-1 flex-col" aria-label="Top five by win shares" variants={listContainer} initial="hidden" animate="show">
          {entries.map((entry, index) => {
            const rapm = rapmByPlayer.get(String(entry.personKey));
            return (
              <m.li key={entry.personKey} variants={listItem} className="flex flex-1 border-b border-base-300 last:border-0">
                <Link to={playerPath(seasonCode, entry.personKey, entry.playerName)} className="board-row-link flex flex-1 items-center gap-2 py-2 sm:gap-3">
                  <RankBadge rank={index + 1} compact />
                  <Avatar imageUrl={entry.imageUrl} size={BOARD_AVATAR} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold max-sm:line-clamp-2 sm:truncate">{displayName(entry.playerName ?? entry.personKey)}</p>
                    <TeamTag code={entry.clubCode} name={entry.clubName} tvCode={entry.clubTvCode} crestUrl={entry.crestUrl} />
                  </div>
                  <div className="flex-none text-right">
                    <p className="text-lg font-display font-bold leading-tight tabular-nums">{Number(entry.value).toFixed(1)}</p>
                    <p className="muted text-xs tabular-nums">
                      WS{Number.isFinite(rapm) ? ` · RAPM ${signed(rapm)}` : ""}
                    </p>
                  </div>
                </Link>
              </m.li>
            );
          })}
        </m.ol>
      </AsyncState>
    </Panel>
  );
}

// Compare the same regular-season games for both venues. Exclude awarded scores.
function homeRoadSummary(playedGames) {
  const games = playedGames.filter(game => game.phaseCode === "RS" && !isForfeit(game) &&
    game.localScore != null && game.roadScore != null && game.localScore !== game.roadScore);
  if (!games.length) return null;
  const home = new Map();
  const away = new Map();
  function record(clubs, team, won) {
    if (!team?.clubCode) return;
    if (!clubs.has(team.clubCode)) clubs.set(team.clubCode, { team, wins: 0, losses: 0 });
    clubs.get(team.clubCode)[won ? "wins" : "losses"] += 1;
  }
  let homeWins = 0;
  let homePoints = 0;
  let awayPoints = 0;
  for (const game of games) {
    const won = game.localScore > game.roadScore;
    if (won) homeWins++;
    homePoints += game.localScore;
    awayPoints += game.roadScore;
    record(home, game.localTeam, won);
    record(away, game.roadTeam, !won);
  }
  function leaders(clubs) {
    const rows = Array.from(clubs.values());
    const most = Math.max(...rows.map(row => row.wins));
    return rows.filter(row => row.wins === most).sort((a, b) => a.losses - b.losses);
  }
  const total = games.length;
  return {
    total, homeWins, home: leaders(home), away: leaders(away),
    homePoints: homePoints / total, awayPoints: awayPoints / total,
    margin: (homePoints - awayPoints) / total,
  };
}

export function HomeVsRoad({ seasonCode, playedGames }) {
  const summary = homeRoadSummary(playedGames);
  const percent = summary && Math.round(100 * summary.homeWins / summary.total);
  return (
    <Panel as="section" className="flex flex-col p-4">
      <PanelHeader compact title="Home and away" trailing={<small>Regular season</small>} />
      {!summary ? <p className="muted">No regular-season results available.</p> : (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <div>
            <div className="flex justify-between gap-2">
              <span>Home wins <b className="stat-value text-2xl">{percent}%</b></span>
              <span>Away wins <b className="stat-value text-2xl">{100 - percent}%</b></span>
            </div>
            <div className="my-2 h-2 overflow-hidden rounded-full bg-base-300" aria-hidden="true">
              <div className="h-full bg-primary" style={{ width: percent + "%" }} />
            </div>
            <div className="flex flex-wrap justify-between gap-x-3">
              <small>{summary.homeWins} of {summary.total} games won at home</small>
              <small>{summary.total - summary.homeWins} away wins</small>
            </div>
          </div>
          {["home", "away"].map(side => (
            <div key={side} className="border-t border-base-300 pt-2">
              <small>Most {side} wins</small>
              {summary[side].map(({ team, wins, losses }) => (
                <Link key={team.clubCode} to={teamPath(seasonCode, team)} className="board-row-link flex items-center gap-3 py-1">
                  <Crest url={team.crestUrl} animate={false} className="h-8 w-8 shrink-0" />
                  <strong>{team.abbreviatedName ?? team.name ?? team.clubCode}</strong>
                  <b className="stat-value ml-auto whitespace-nowrap text-2xl">{wins}-{losses}</b>
                </Link>
              ))}
            </div>
          ))}
          <dl className="venue-numbers">
            <div><dt>Home PPG</dt><dd>{summary.homePoints.toFixed(1)}</dd></div>
            <div><dt>Away PPG</dt><dd>{summary.awayPoints.toFixed(1)}</dd></div>
            <div><dt>Home margin</dt><dd>{signed(summary.margin)}</dd></div>
          </dl>
        </div>
      )}
    </Panel>
  );
}
