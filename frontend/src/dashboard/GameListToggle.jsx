import { VISIBLE_ON_MOBILE } from "./HomeSkeleton";

export default function GameListToggle({ listId, hiddenCount, expanded, setExpanded }) {
  if (hiddenCount <= 0) return null;

  function toggle(event) {
    const button = event.currentTarget;
    setExpanded(!expanded);
    // Only move focus for a deliberate toggle, never when returning from a live game.
    requestAnimationFrame(() => {
      const target = expanded ? button : document.getElementById(listId)?.querySelectorAll("a")[VISIBLE_ON_MOBILE];
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    });
  }

  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm mt-3 min-h-11 w-full sm:hidden"
      aria-expanded={expanded}
      aria-controls={listId}
      onClick={toggle}
    >
      {expanded ? "Show fewer" : `Show ${hiddenCount} more`}
    </button>
  );
}
