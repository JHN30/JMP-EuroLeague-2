import { m } from "motion/react";
import { Link } from "react-router";
import { listContainer, listItem } from "../lib/motion";
import Matchup from "./Matchup";
import Crest from "../lib/Crest";

// Where each cell sits on a wide screen. The Playoffs column is ordered so the two matchups that feed one semifinal are
// neighbours (1 v 8 over 4 v 5, 2 v 7 over 3 v 6); a semifinal then spans their two rows, and the final spans all four, which
// lines every winner up with the matchup it goes to. On a narrow screen the cells simply stack, stage by stage.
const PLACE = {
  pi1: "lg:col-start-1 lg:row-start-2",
  pi2: "lg:col-start-1 lg:row-start-3",
  pi3: "lg:col-start-1 lg:row-start-4",
  po1: "lg:col-start-2 lg:row-start-2 bk-out",
  po4: "lg:col-start-2 lg:row-start-3 bk-out",
  po2: "lg:col-start-2 lg:row-start-4 bk-out",
  po3: "lg:col-start-2 lg:row-start-5 bk-out",
  sf1: "lg:col-start-3 lg:row-start-2 lg:row-span-2 bk-in bk-out",
  sf2: "lg:col-start-3 lg:row-start-4 lg:row-span-2 bk-in bk-out",
  final: "lg:col-start-4 lg:row-start-2 lg:row-span-4 bk-in",
  third: "lg:col-start-4 lg:row-start-6",
};

const NOTES = {
  pi1: "Winner plays the 2nd seed",
  pi2: "Winner plays the loser of 7 v 8",
  pi3: "Winner plays the 1st seed",
};

const DIRECT_PLACE = {
  po1: "lg:col-start-1 lg:row-start-2 bk-out",
  po4: "lg:col-start-1 lg:row-start-3 bk-out",
  po2: "lg:col-start-1 lg:row-start-4 bk-out",
  po3: "lg:col-start-1 lg:row-start-5 bk-out",
  sf1: "lg:col-start-2 lg:row-start-2 lg:row-span-2 bk-in bk-out",
  sf2: "lg:col-start-2 lg:row-start-4 lg:row-span-2 bk-in bk-out",
  final: "lg:col-start-3 lg:row-start-2 lg:row-span-4 bk-in",
  third: "lg:col-start-3 lg:row-start-6",
};

const HEADINGS = [
  { id: "PI", title: "Play-In", sub: "Seeds 7 to 10", col: "lg:col-start-1" },
  { id: "PO", title: "Playoffs", sub: "Best of 5", col: "lg:col-start-2" },
  { id: "SF", title: "Final Four", sub: "Semifinals", col: "lg:col-start-3" },
  { id: "F", title: "Final", sub: "The champion", col: "lg:col-start-4" },
];

function Cell({ slot, selectedId, focusClub, onSelect, onFocusClub, note, place, moves, movesSince, hidden, dialog }) {
  return (
    <m.div variants={listItem} data-hidden={hidden || undefined} className={"bk-cell " + place[slot.id]}>
      <div className="w-full">
        <Matchup dialog={dialog} slot={slot} selected={selectedId === slot.id} focusClub={focusClub} onSelect={onSelect} onFocusClub={onFocusClub} moves={moves} movesSince={movesSince} />
        {note ? <p className="muted mt-1 hidden px-1 text-xs lg:block">{note}</p> : null}
      </div>
    </m.div>
  );
}

function Heading({ heading }) {
  return (
    <div className={"bk-heading lg:row-start-1 " + heading.col}>
      <p className="eyebrow mb-0.5">{heading.sub.toUpperCase()}</p>
      <h3 className="panel-title">{heading.title}</h3>
    </div>
  );
}

// Last season's champion, in the empty top of the Final column from lg. It shares the Final's rows without moving the Final,
// which stays centred on them, so the lines into it do not change. Hidden below lg, where the bracket stacks.
function Holders({ holders, column }) {
  return (
    <div className={"hidden items-start lg:row-start-2 lg:flex " + column}>
      <Link to={"/" + holders.seasonCode + "/postseason"} className="flex w-full items-center gap-3 rounded-box border border-base-300 bg-base-100 p-3 transition-colors hover:border-primary">
        <Crest url={holders?.club?.crestUrl} className="h-10 w-10 flex-none" />
        <span className="min-w-0">
          <span className="eyebrow block">HOLDERS · {holders.seasonLabel}</span>
          <span className="block truncate font-semibold">{holders.club.name ?? holders.club.abbreviatedName}</span>
          <span className="muted block text-xs">Won the {holders.seasonLabel} final</span>
        </span>
      </Link>
    </div>
  );
}

// The bracket: Play-In, Playoffs, Final Four and Final as columns joined by lines (stacked stage by stage on a phone).
export default function Bracket({ bracket, selectedId, focusClub, onSelect, onFocusClub, moves = null, movesSince = null, holders = null, stage, onStage }) {
  const hasPlayIn = bracket.playIn.length > 0;
  const place = hasPlayIn ? PLACE : DIRECT_PLACE;
  const groupedOrder = bracket.grouped && bracket.connected ? bracket.semis.flatMap((slot) => slot.sourceSlotIds).map((id) => bracket.playoffs.find((slot) => slot.id === id)) : bracket.playoffs;
  const groupedPlace = { ...DIRECT_PLACE };
  if (bracket.grouped) {
    const rows = ["lg:row-start-2", "lg:row-start-3", "lg:row-start-4", "lg:row-start-5"];
    groupedOrder.forEach((slot, index) => { groupedPlace[slot.id] = `lg:col-start-1 ${rows[index]}${bracket.connected ? " bk-out" : ""}`; });
    // Without quarterfinals (the Top 16 goes straight to the Final Four) the semifinals open the bracket in the first column.
    const semiColumn = bracket.direct ? "lg:col-start-1" : "lg:col-start-2";
    const semiIn = bracket.connected && !bracket.direct ? " bk-in" : "";
    groupedPlace.sf1 = `${semiColumn} lg:row-start-2 lg:row-span-2${semiIn}${bracket.final.sourceSlotIds.length === 2 ? " bk-out" : ""}`;
    groupedPlace.sf2 = `${semiColumn} lg:row-start-4 lg:row-span-2${semiIn}${bracket.final.sourceSlotIds.length === 2 ? " bk-out" : ""}`;
    groupedPlace.final = `${bracket.direct ? "lg:col-start-2" : "lg:col-start-3"} lg:row-start-2 lg:row-span-4${bracket.final.sourceSlotIds.length === 2 ? " bk-in" : ""}`;
    groupedPlace.third = `${bracket.direct ? "lg:col-start-2" : "lg:col-start-3"} lg:row-start-6`;
  }
  // The Playoffs column names its series length from the stage's win target (best of 3 in E2004-E2007, best of 5 elsewhere).
  const winTarget = bracket.playoffs[0]?.winTarget;
  const sized = winTarget > 1 ? HEADINGS.map((heading) => (heading.id === "PO" ? { ...heading, sub: "Best of " + (2 * winTarget - 1) } : heading)) : HEADINGS;
  const headings = bracket.direct
    ? [{ id: "SF", title: "Final Four", sub: "Top 16 group winners", col: "lg:col-start-1" }, { id: "F", title: "Final", sub: "The champion", col: "lg:col-start-2" }]
    : hasPlayIn ? sized : sized.slice(1).map((heading, index) => ({ ...heading, col: ["lg:col-start-1", "lg:col-start-2", "lg:col-start-3"][index] }));
  const stageOf = slot => slot.stage !== "FF" ? slot.stage : slot.id.startsWith("sf") ? "SF" : "F";
  const active = stage ?? (bracket.champion ? "F" : stageOf(bracket.all.find(slot => slot.state === "live") ?? bracket.all.find(slot => slot.state !== "done") ?? bracket.final));
  const cell = (slot) => <Cell hidden={!!onStage && stageOf(slot) !== active} dialog={!!onStage} key={slot.id} slot={slot} selectedId={selectedId} focusClub={focusClub} onSelect={onSelect} onFocusClub={onFocusClub} note={NOTES[slot.id]} place={bracket.grouped ? groupedPlace : place} moves={moves} movesSince={movesSince} />;
  const [pi1, pi2, pi3] = bracket.playIn;
  const [po1, po2, po3, po4] = bracket.playoffs;
  const [sf1, sf2] = bracket.semis;
  return (
    <>
      {onStage && (
        <div className="stage-tabs ps-choice" role="group" aria-label="Bracket stage">
          {headings.map(heading => (
            <button key={heading.id} aria-pressed={heading.id === active} onClick={() => onStage(heading.id)}>
              {heading.id === "SF" ? "Semis" : heading.title}
            </button>
          ))}
        </div>
      )}
      <m.div
        className={"bk-grid grid grid-cols-1 gap-x-9 gap-y-3 lg:grid-rows-[auto_repeat(4,7.6rem)_auto] " + (hasPlayIn ? "lg:grid-cols-4" : bracket.direct ? "lg:grid-cols-2" : "lg:grid-cols-3")}
        variants={listContainer}
        initial={onStage ? false : "hidden"}
        animate="show"
      >
        {hasPlayIn ? <><Heading heading={headings[0]} />{cell(pi1)}{cell(pi2)}{cell(pi3)}</> : null}
        {bracket.direct ? null : <Heading heading={headings[hasPlayIn ? 1 : 0]} />}
        {bracket.direct ? null : bracket.grouped ? groupedOrder.map(cell) : <>{cell(po1)}{cell(po4)}{cell(po2)}{cell(po3)}</>}
        <Heading heading={headings[bracket.direct ? 0 : hasPlayIn ? 2 : 1]} />
        {cell(sf1)}
        {cell(sf2)}
        <Heading heading={headings[bracket.direct ? 1 : hasPlayIn ? 3 : 2]} />
        {holders && !bracket.grouped ? <Holders holders={holders} column={hasPlayIn ? "lg:col-start-4" : "lg:col-start-3"} /> : null}
        {cell(bracket.final)}
        {bracket.third ? cell(bracket.third) : null}
      </m.div>
    </>
  );
}
