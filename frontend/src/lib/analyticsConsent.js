import { useSyncExternalStore } from "react";

const GA_ID = "G-Q1XY6JTPWF";
const CONSENT_KEY = "analytics-consent";
// Consent is asked again after a year, the usual ceiling EU regulators accept for a stored answer.
const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const CHOICES = ["accepted", "rejected"];

function readStoredChoice() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(CONSENT_KEY));
    const age = Date.now() - Date.parse(stored?.at);
    return CHOICES.includes(stored?.choice) && age >= 0 && age < CONSENT_MAX_AGE_MS ? stored.choice : null;
  } catch {
    return null;
  }
}

function storeChoice(choice) {
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, at: new Date().toISOString() }));
  } catch {
    // Without storage the choice holds for this page view only, and the banner asks again on the next load.
  }
}

let analyticsLoaded = false;

function loadAnalytics() {
  if (analyticsLoaded) return;
  analyticsLoaded = true;
  window.dataLayer = window.dataLayer || [];
  // gtag.js reads the Arguments object itself, not an array, so this must stay a `function` using `arguments`.
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", GA_ID);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(script);
}

// GA sets its cookies on the widest domain it can (".jmpeuroleague.com"), so each is expired on the host and every parent.
function deleteAnalyticsCookies() {
  const names = document.cookie
    .split(";")
    .map((pair) => pair.split("=")[0].trim())
    .filter((name) => name.startsWith("_ga"));
  const parts = window.location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < parts.length - 1; i += 1) domains.push(`; domain=.${parts.slice(i).join(".")}`);
  for (const name of names) {
    for (const domain of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
  }
}

let state = { choice: readStoredChoice(), bannerOpen: false, reopened: false };
state.bannerOpen = state.choice === null;
const listeners = new Set();

function setState(next) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Loads GA on startup when the visitor accepted within the last year. Otherwise clears any GA cookies left behind: by an
 * acceptance that has since expired, or by the tag that ran on every visit before consent was asked.
 */
export function applyStoredConsent() {
  if (state.choice === "accepted") loadAnalytics();
  else deleteAnalyticsCookies();
  window.addEventListener("storage", applyOtherTabAnswer);
}

// A loaded gtag.js can't be removed, so it is switched off and the page reloads without it.
function stopLoadedAnalytics() {
  window[`ga-disable-${GA_ID}`] = true;
  window.location.reload();
}

// The storage event fires only in the other tabs, so an answer given in one tab reaches every tab already open. A null key
// means the whole storage was cleared.
function applyOtherTabAnswer(event) {
  if (event.key !== CONSENT_KEY && event.key !== null) return;
  const choice = readStoredChoice();
  if (choice === "accepted") {
    setState({ choice, bannerOpen: false, reopened: false });
    loadAnalytics();
    return;
  }
  deleteAnalyticsCookies();
  if (analyticsLoaded) stopLoadedAnalytics();
  else setState({ choice, bannerOpen: choice === null, reopened: false });
}

export function acceptAnalytics() {
  storeChoice("accepted");
  setState({ choice: "accepted", bannerOpen: false, reopened: false });
  loadAnalytics();
}

export function rejectAnalytics() {
  storeChoice("rejected");
  setState({ choice: "rejected", bannerOpen: false, reopened: false });
  deleteAnalyticsCookies();
  if (analyticsLoaded) stopLoadedAnalytics();
}

export function openCookieSettings() {
  setState({ bannerOpen: true, reopened: true });
}

export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribe, () => state);
}
