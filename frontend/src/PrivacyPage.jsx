import { Link } from "react-router";
import { openCookieSettings } from "./lib/analyticsConsent";
import Panel from "./lib/Panel";
import SiteFooter, { CONTACT_EMAIL } from "./lib/SiteFooter";
import { SITE_NAME, useDocumentTitle } from "./lib/useDocumentTitle";

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="subhead">{title}</h2>
      {children}
    </section>
  );
}

const contactLink = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="link">
    {CONTACT_EMAIL}
  </a>
);

export default function PrivacyPage() {
  useDocumentTitle("Privacy");
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-12 items-center border-b border-base-300 px-3 sm:px-5 lg:px-8">
        <Link to="/" aria-label="Home" className="flex items-center gap-2">
          <img src="/logo-header.png" alt="" aria-hidden="true" className="brand-mark" />
          <span className="eyebrow">EuroLeague</span>
        </Link>
      </header>
      <main id="main-content" className="flex-1 p-3 sm:p-5 lg:p-8">
        <Panel as="article" className="mx-auto max-w-3xl space-y-6 p-4 text-sm leading-relaxed sm:p-6">
          <header>
            <h1 className="page-title mb-1">Privacy</h1>
            <p className="muted">Last updated 10 December 2026</p>
          </header>

          <Section title="Who runs this site">
            <p>
              {SITE_NAME} is an independent, non-commercial fan project. It is not affiliated with Euroleague Basketball. For
              any question about your data, write to {contactLink}.
            </p>
          </Section>

          <Section title="The short version">
            <ul className="list-disc space-y-1 pl-5">
              <li>There are no accounts, no ads, and no data is sold or shared for marketing.</li>
              <li>Google Analytics runs only if you click Accept. If you reject or don't answer, it is never loaded.</li>
              <li>You can change your answer at any time under Cookie settings at the bottom of every page.</li>
            </ul>
          </Section>

          <Section title="Google Analytics">
            <p>
              With your consent, the site uses Google Analytics 4 to count visits and see which pages are used, so it can be
              improved. Google Analytics records the pages you view, the site that sent you, your device type, browser and
              screen size, and your approximate location (country and city). Google uses your IP address to estimate that
              location and then discards it; Google Analytics 4 does not store IP addresses.
            </p>
            <p>
              It sets two cookies, <code>_ga</code> and <code>_ga_Q1XY6JTPWF</code>, which hold a random identifier so repeat
              visits can be counted. They last up to 2 years. Analytics data is kept for 2 months and then deleted.
            </p>
            <p>
              Google Ireland Limited processes this data for the site. Some of it may be transferred to the United States
              under the EU-US Data Privacy Framework. See{" "}
              <a href="https://policies.google.com/privacy" className="link" rel="noreferrer" target="_blank">
                Google's privacy policy
              </a>{" "}
              and{" "}
              <a href="https://policies.google.com/technologies/partner-sites" className="link" rel="noreferrer" target="_blank">
                how Google uses data from sites that use its services
              </a>
              .
            </p>
            <p>
              The legal basis is your consent. Withdrawing it under{" "}
              <button type="button" className="link" onClick={openCookieSettings}>
                Cookie settings
              </button>{" "}
              stops Google Analytics and deletes its cookies from your browser.
            </p>
          </Section>

          <Section title="Hosting and delivery">
            <p>
              Like any website, the servers that deliver this site see your IP address with each request. Cloudflare, which
              delivers and protects the site, uses it to send you the pages and to block abusive traffic. The site itself
              does not record IP addresses.
            </p>
            <p>
              Club logos and player photos are loaded from the image servers used by the EuroLeague data feed (
              <code>media-cdn.cortextech.io</code> and <code>media-cdn.incrowdsports.com</code>). Like any web server, they
              see your IP address and browser when your browser fetches an image.
            </p>
          </Section>

          <Section title="What your browser stores without consent">
            <p>
              Two settings are kept in your browser's local storage, because you chose them and the site needs them to
              remember your choice: your light or dark theme, and your answer to the cookie question (kept for 12 months,
              after which you are asked again). Neither is sent anywhere.
            </p>
          </Section>

          <Section title="Your rights">
            <p>
              You can ask for access to, correction of or deletion of data about you, object to its use, or withdraw your
              consent at any time. Write to {contactLink}. You can also complain to the data protection authority in your
              country.
            </p>
          </Section>
        </Panel>
      </main>
      <SiteFooter />
    </div>
  );
}
