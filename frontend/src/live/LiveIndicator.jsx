import { useConfirmedGames } from "./useLive";

export default function LiveIndicator({ season }) {
  const confirmed = useConfirmedGames();
  if (![...confirmed].some(key => key.startsWith(`E${season}:`))) return null;
  return (
    <span className="absolute right-4 size-2 rounded-full bg-primary sm:top-1 sm:right-0 sm:size-1.5" title="Games in progress">
      <span className="sr-only">Games in progress</span>
    </span>
  );
}
