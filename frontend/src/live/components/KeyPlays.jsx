import { useFreshIds } from "../fresh.js";
import { momentRow, teamKeyPlays } from "../lib/moments.js";
import { EventRow } from "./events.jsx";
import { Empty } from "./ui.jsx";

const FEED_ROWS = 12;
const PAGE_ROWS = 5;

/** `clubs` are both permanent club codes, `side` picks one of them, or null for both. `scroll` gives the list its own scrollbar. */
export function KeyPlayFeed({ plays, clubs, side, header, team, gameKey, scroll = true }) {
  const moments = teamKeyPlays(plays, clubs, Infinity, header);
  // Freshness follows every key play, so a row that a filter or a correction brings back is not marked as new.
  const fresh = useFreshIds(
    moments.map(m => m.id),
    gameKey,
  );
  const rows = moments
    .filter(m => side == null || m.play.team === clubs[side])
    .slice(0, scroll ? FEED_ROWS : PAGE_ROWS);
  return (
    <div className={scroll ? "stream" : "stream page-flow"} tabIndex={scroll ? 0 : undefined} role="region"
      aria-label={team ? `Recent key plays for ${team}` : "Recent key plays"} data-testid="key-plays">
      {rows.map(m => (
        <EventRow
          key={m.id}
          row={momentRow(m)}
          header={header}
          fresh={fresh.has(m.id)}
          compact
          chip={!scroll}
        />
      ))}
      {!rows.length && <Empty text={plays.length && team ? "No key plays for this team yet." : "No key plays received yet."} />}
    </div>
  );
}
