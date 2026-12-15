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
      <main id="main-content" tabIndex={-1} className="flex-1 p-3 outline-none sm:p-5 lg:p-8">
        <Panel as="article" className="mx-auto max-w-3xl space-y-6 p-4 text-sm leading-relaxed sm:p-6">
          <header>
            <h1 className="page-title mb-1">Privacy</h1>
            <p className="muted">Last updated 15 December 2026</p>
          </header>

          <Section title="The short version">
            <p>
              {SITE_NAME} is an independent fan site. There are no accounts, no ads, and nothing is sold. The only thing the
              site collects is Google Analytics data, and only if you click Accept.
            </p>
          </Section>

          <Section title="What Google Analytics collects">
            <p>
              Which pages you visit, how you found the site, your device and browser type, and your rough location (country
              and city). It helps us see which pages people use.
            </p>
            <p>
              Its cookies last up to 2 years, and Google keeps the data for 2 months. Google Analytics is run by Google, which
              may process the data in the United States. See{" "}
              <a href="https://policies.google.com/privacy" className="link" rel="noreferrer" target="_blank">
                Google's privacy policy
              </a>
              .
            </p>
          </Section>

          <Section title="Your choice">
            <p>
              Choose Accept or Reject on the banner. You can change your mind at any time with{" "}
              <button type="button" className="link" onClick={openCookieSettings}>
                Cookie settings
              </button>{" "}
              at the bottom of every page. Rejecting stops Google Analytics and deletes its cookies.
            </p>
          </Section>

          <Section title="Nothing else">
            <p>
              Like any website, this site is delivered through a hosting service (Cloudflare), and club logos and player
              photos come from the image servers of the EuroLeague data feed, so these see your IP address when your browser
              loads a page or picture. This site doesn't store it or use it to follow you. Your browser also remembers your
              theme and your cookie choice on your device.
            </p>
          </Section>

          <Section title="Questions">
            <p>
              To ask what data exists about you or to have it deleted, write to{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="link">
                {CONTACT_EMAIL}
              </a>
              . You can also contact the data protection authority in your country.
            </p>
          </Section>
        </Panel>
      </main>
      <SiteFooter />
    </div>
  );
}
