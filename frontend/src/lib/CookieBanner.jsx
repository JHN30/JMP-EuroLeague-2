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

  // The first-visit banner leaves focus alone; opened from Cookie settings, it takes focus so the request is answered.
  useEffect(() => {
    if (bannerOpen && reopened) bannerRef.current?.focus();
  }, [bannerOpen, reopened]);

  if (!bannerOpen) return null;

  return (
    <section
      ref={bannerRef}
      tabIndex={-1}
      aria-label="Cookie consent"
      aria-describedby="cookie-banner-text"
      className="cookie-banner outline-none"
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
          <button type="button" className="btn btn-sm btn-outline touch-target flex-1 sm:w-24 sm:flex-none" onClick={rejectAnalytics}>
            Reject
          </button>
          <button type="button" className="btn btn-sm btn-outline touch-target flex-1 sm:w-24 sm:flex-none" onClick={acceptAnalytics}>
            Accept
          </button>
        </div>
      </div>
    </section>
  );
}
