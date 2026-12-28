import { useEffect, useRef, useState } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import { useMediaQuery } from "../lib/useMediaQuery";
import { Evolution, EvolutionLegend } from "./components/Evolution";
import { LeaderComparison, Leaders } from "./components/KeyPlayers";
import { KeyPlayFeed } from "./components/KeyPlays";
import { ShootingPanel, ShotLegend } from "./components/ShootingPanel";
import { Empty } from "./components/ui";
import { lagging } from "./lib/sources";
import { gameCodes } from "./lib/teams";
import { FeedNotice, LiveScoreboard } from "./LiveScoreboard";
import "./dashboard.css";

// Only says what is known: updates have ended, or this feed has not answered while others may have.
function Missing({ text, game }) {
  const next = game.done ? "Live updates have ended." : text.startsWith("Waiting") && game.mode !== "playback"
    ? "This panel updates on its own." : null;
  return <div className="missing"><Empty text={text} />{next && <p>{next}</p>}</div>;
}

function Choices({ label, options, value, onChange, children }) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {children}
      {options.map(option => (
        <button type="button" key={option.label} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

const COURT_VIEWS = [{ value: "zones", label: "Zones" }, { value: "shots", label: "Shots" }];

export default function Dashboard({
  game, fixture, season, integrated, plays, tabs, open, shooting, onShooting, boxNote,
  back, views, feedSide, setFeedSide, court, setCourt,
}) {
  const board = useRef(null);
  const [focused, setFocused] = useState(false);
  const small = useMediaQuery("(width < 64rem)");
  const phone = useMediaQuery("(max-width: 680px)");
  const view = shooting === "Chart" ? "shots" : "zones";
  const setView = key => onShooting(key === "shots" ? "Chart" : "Zones");
  const { boxscore, points } = game.data;
  const { sides } = game;
  const codes = gameCodes(game);
  const missing = { ...game.missing };
  if (!sides && plays.length) missing.playbyplay ??= missing.header;
  if (!sides && points?.length) missing.points ??= missing.header;
  const notes = [
    game.partial && "Some plays are missing. Full-game statistics are limited.",
    boxNote,
    game.data.playbyplay && game.playsLate && "Play-by-play updates delayed.",
    game.data.evolution && lagging(game, "evolution") && "Score evolution updates delayed.",
    points && lagging(game, "points") && "Shot updates delayed.",
  ].filter(Boolean);
  useEffect(() => {
    function changed() {
      setFocused(document.fullscreenElement === board.current);
    }
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  function fit() {
    board.current.focus({ preventScroll: true });
    board.current.scrollIntoView({ block: "center" });
  }
  function expand() {
    if (document.fullscreenElement === board.current) document.exitFullscreen();
    else board.current.requestFullscreen().catch(() => board.current.focus());
  }
  function jump(key, side) {
    const label = tabs.find(t => t.key === key).label;
    return (
      <button
        type="button"
        className="jump"
        aria-label={`Open ${label}${side == null ? "" : " (" + codes[side] + ")"}`}
        onClick={() => open(key, side)}
      >
        {label}
        <IconChevronRight size={14} />
      </button>
    );
  }
  function cap(title, tab, side, extra) {
    return (
      <div className="cap">
        <h2 aria-label={side == null ? undefined : `${codes[side]} ${title}`}>
          {small && !phone && side != null && <span className={side ? "cyan" : "orange"}>{codes[side]} </span>}
          {title}
        </h2>
        {extra}
        {jump(tab, side)}
      </div>
    );
  }
  const available = !missing.points && !!sides;
  const clubs = [sides?.homeCode, sides?.awayCode];
  const teams = codes.map((label, value) => ({ label, value }));
  const playsFrom = !missing.playbyplay && sides && (
    <Choices label="Key plays from" options={[{ label: "All", value: null }, ...teams]} value={feedSide} onChange={setFeedSide} />
  );
  function feed(side, scroll) {
    if (missing.playbyplay) return <Missing text={missing.playbyplay} game={game} />;
    return <KeyPlayFeed plays={plays} clubs={clubs} side={side} header={sides} team={side == null ? null : codes[side]}
      gameKey={game.key} scroll={scroll} />;
  }
  return (
    <>
      {!integrated && <FeedNotice notes={notes} />}
      <div ref={board} tabIndex={-1} data-testid="dashboard" className="game-dashboard">
        {integrated && (
          <LiveScoreboard
            game={game}
            fixture={fixture}
            season={season}
            plays={plays}
            title={tabs.find(t => t.key === "dashboard").label}
            views={views}
            back={back}
            fit={fit}
            notes={notes}
            small={small}
            expand={expand}
            focused={focused}
          />
        )}
        <div className="contents" data-testid="leaders">
          {small ? (
            <section className="panel players">
              {cap("Leaders", "box-score")}
              {missing.boxscore ? <Missing text={missing.boxscore} game={game} /> : <LeaderComparison boxscore={boxscore} codes={codes} />}
            </section>
          ) : [0, 1].map(i => (
            <section key={i} className={"panel players side" + i}>
              {cap("Key players", "box-score", i)}
              {missing.boxscore ? <Missing text={missing.boxscore} game={game} /> : <Leaders boxscore={boxscore} side={i} code={codes[i]} />}
            </section>
          ))}
        </div>
        {small ? (
          <section className="panel keyplays">
            {cap("Key plays", "play-by-play", null, !phone && playsFrom)}
            {phone && playsFrom}
            {feed(feedSide, false)}
          </section>
        ) : [0, 1].map(i => (
          <section key={i} className={"panel keyplays side" + i}>
            {cap("Key plays", "play-by-play", i)}
            {feed(i, true)}
          </section>
        ))}
        {!phone && available && (
          <div className="both-courts">
            <span aria-hidden="true">Both courts</span>
            <Choices label="Both courts" options={COURT_VIEWS} value={view} onChange={setView} />
          </div>
        )}
        {(phone ? [court] : [0, 1]).map(i => (
          <section key={phone ? "phone" : i} className={"panel floor side" + i}>
            {cap("Shooting", "shooting", i, available && view === "shots" && <ShotLegend side={i ? "away" : "home"} />)}
            {phone && available && (
              <div className="court-tools">
                <Choices label="Shooting team" options={teams} value={court} onChange={setCourt} />
                <Choices label="Shooting view" options={COURT_VIEWS} value={view} onChange={setView} />
              </div>
            )}
            {available ? (
              <ShootingPanel key={i} game={game} side={i ? "away" : "home"} view={view} onView={setView} turn={!phone && !!i} />
            ) : (
              <Missing text={missing.points || missing.header || "Waiting for shots."} game={game} />
            )}
          </section>
        ))}
        <section className="panel trend">
          <div className="cap">
            <h2>Score evolution</h2>
            {!integrated && jump("overview")}
            {jump("game-flow")}
          </div>
          {missing.evolution ? (
            <Missing text={missing.evolution} game={game} />
          ) : (
            <>
              <Evolution game={game} fill animate />
              <EvolutionLegend game={game} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
