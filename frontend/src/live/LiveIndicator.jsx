import { useConfirmedGames } from "./useLive";

export default function LiveIndicator({ season }) {
  const confirmed = useConfirmedGames();
  const count = [...confirmed].filter(key => key.startsWith(`E${season}:`)).length;
  if (!count) return null;
  return (
    <>
      <span aria-hidden="true" data-live-count className="ml-1 inline-grid h-4 min-w-4 flex-none place-items-center rounded-full bg-primary px-1 text-[10px] leading-none font-bold text-primary-content tabular-nums">{count}</span>
      <span className="sr-only">{count} {count === 1 ? "game" : "games"} in progress</span>
    </>
  );
}
