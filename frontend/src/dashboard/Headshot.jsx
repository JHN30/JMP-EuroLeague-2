import { useState } from "react";
import { PORTRAIT_WIDTH, sizedImageUrl } from "../lib/imageSize";
import RevealImage from "../lib/RevealImage";

// A small round photo beside a player's name, zoomed onto the head (the feed's portraits are full length). Nothing at all when
// the photo is missing or fails, so the row stays text only.
export default function Headshot({ imageUrl }) {
  const [failedUrl, setFailedUrl] = useState(null);
  if (!imageUrl || failedUrl === imageUrl) return null;
  return (
    <span className="size-8 shrink-0 overflow-hidden rounded-full bg-base-200 sm:size-9">
      <RevealImage
        src={sizedImageUrl(imageUrl, PORTRAIT_WIDTH)}
        effect="wipe"
        className="h-full w-full origin-top scale-[1.7] object-cover object-top"
        onError={() => setFailedUrl(imageUrl)}
      />
    </span>
  );
}
