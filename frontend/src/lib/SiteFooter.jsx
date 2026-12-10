import { Link } from "react-router";
import { openCookieSettings } from "./analyticsConsent";
import { SITE_NAME } from "./useDocumentTitle";

export const CONTACT_EMAIL = "contact@jmpeuroleague.com";

const LINK_CLASS = "panel-link touch-target inline-flex items-center";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="flex flex-col gap-3 px-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 lg:px-8">
        <p className="muted text-xs">
          © {new Date().getFullYear()} {SITE_NAME} · An independent fan site, not affiliated with or endorsed by Euroleague
          Basketball. Club names and logos belong to their owners.
        </p>
        <nav aria-label="Footer" className="shrink-0">
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            <li>
              <Link to="/privacy" className={LINK_CLASS}>
                Privacy
              </Link>
            </li>
            <li>
              <button type="button" className={LINK_CLASS} onClick={openCookieSettings}>
                Cookie settings
              </button>
            </li>
            <li>
              <a href={`mailto:${CONTACT_EMAIL}`} className={LINK_CLASS}>
                Contact
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
