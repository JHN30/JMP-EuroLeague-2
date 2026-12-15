import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { acceptAnalytics, rejectAnalytics, useAnalyticsConsent } from "./analyticsConsent";

const CURRENT_CHOICE = {
  accepted: "You currently allow analytics cookies.",
  rejected: "You currently don't allow analytics cookies.",
};

// Reject and Accept share one style and size: EU guidance requires refusing to be as easy as accepting.
export default function CookieBanner() {
  const { choice, bannerOpen, reopened } = useAnalyticsConsent();
  const bannerRef = useRef(null);
  const returnFocusRef = useRef(null);

  // The first-visit banner leaves focus alone; opened from Cookie settings, it takes focus so the request is answered, and
  // remembers where focus was so answering can send it back.
  useEffect(() => {
    if (!bannerOpen || !reopened) return;
    // Only while focus is still outside: a second run of this effect (React's StrictMode) finds it on the banner already.
    if (!bannerRef.current?.contains(document.activeElement)) returnFocusRef.current = document.activeElement;
    bannerRef.current?.focus();
  }, [bannerOpen, reopened]);

  if (!bannerOpen) return null;

  // Answering removes the banner, which would drop focus to the top of the document. It goes back to Cookie settings, or
  // from the first-visit banner to the page's main content.
  const answer = (choose) => {
    const focusWasInside = bannerRef.current?.contains(document.activeElement);
    const returnTo = reopened ? returnFocusRef.current : null;
    returnFocusRef.current = null;
    choose();
    if (returnTo?.isConnected) returnTo.focus();
    else if (focusWasInside) document.getElementById("main-content")?.focus();
  };

  return (
    <section
      ref={bannerRef}
      tabIndex={-1}
      aria-label="Cookie consent"
      aria-describedby="cookie-banner-text"
      className="cookie-banner outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:gap-6 sm:px-5 lg:px-8">
        <p id="cookie-banner-text" className="flex-1 text-sm">
          May we use Google Analytics cookies to count visits and see which pages are used? Nothing is loaded unless you
          accept. {choice ? CURRENT_CHOICE[choice] + " " : ""}
          <Link to="/privacy" className="link">
            Privacy
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="btn btn-sm btn-outline touch-target flex-1 sm:w-24 sm:flex-none" onClick={() => answer(rejectAnalytics)}>
            Reject
          </button>
          <button type="button" className="btn btn-sm btn-outline touch-target flex-1 sm:w-24 sm:flex-none" onClick={() => answer(acceptAnalytics)}>
            Accept
          </button>
        </div>
      </div>
    </section>
  );
}
