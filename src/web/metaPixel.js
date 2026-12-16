// src/web/metaPixel.js: the Meta Pixel on gettdc.pk, consent first (feat/privacy-meta-pixel, owner 16 Dec 2026).
//   - REACT_APP_META_PIXEL_ID (Vercel environment variable, read at build time; never in the repo). Unset or not a
//     Pixel id: none of this runs, no banner, no script.
//   - Only on the public pages in PUBLIC_PATHS, and only while nobody is signed in: never on a portal page, never on
//     log in / password / OTP / invite / credential / shared resume or confession pages.
//   - Only after "accept" in the cookie banner. "decline" or no answer: Meta's script is never added to the page, so
//     nothing is requested from facebook.net and Meta sets no cookie.
//   - Advanced matching off (init with the id only: no email, phone or name), automatic configuration off (no button
//     or page data collected by the script), the script's own history tracking off (PageView only from here).
//   - Events: PageView on each public page, ViewContent on the deals and partner pages, Lead when a partner sign-up
//     form is sent, CompleteRegistration when it succeeds. Params: a type / category word, never what was typed.
//   - "cookie choices" (footer, privacy page) opens the banner again; declining after an accept deletes _fbp / _fbc and
//     reloads the page, so the script is gone too.
const KEY = "tdc.cookieConsent.v1"; // { choice: "accepted" | "declined", at: ISO date }
const SCRIPT_SRC = "https://connect.facebook.net/en_US/fbevents.js";
const OPEN_EVENT = "tdc:cookie-choices";

export const PUBLIC_PATHS = new Set([
  "/", "/signup", "/ambassador", "/brands", "/company_profile", "/for-events", "/OfferImagesGallery",
  "/AppStoreReviews", "/universities", "/privacy", "/child-safety", "/delete-account", "/founder",
]);
// ViewContent: the deals page and the partner pages (gettdc.pk has no job pages: jobs are on jobs.gettdc.pk)
export const VIEW_PAGES = {
  "/OfferImagesGallery": { content_type: "product_group", content_category: "deals" },
  "/brands": { content_category: "for brands" },
  "/company_profile": { content_category: "for employers" },
  "/for-events": { content_category: "for events" },
};
const SIGNUP_KINDS = ["brand", "employee", "events"];

// ── dependencies (tests replace them) ──
export const deps = {
  pixelId: () => process.env.REACT_APP_META_PIXEL_ID,
  win: () => (typeof window !== "undefined" ? window : null),
  doc: () => (typeof document !== "undefined" ? document : null),
  signedIn: () => {
    try { return !!(localStorage.getItem("user") && localStorage.getItem("token")); } catch { return false; }
  },
  reload: () => window.location.reload(),
  now: () => new Date(),
};

/** the Pixel id when it looks like one (digits only), else "" */
export function pixelId() {
  const v = String(deps.pixelId() || "").trim();
  return /^\d{6,20}$/.test(v) ? v : "";
}
export const configured = () => !!pixelId();

export function getChoice() {
  try {
    const v = JSON.parse(deps.win()?.localStorage?.getItem(KEY) || "null");
    return v && (v.choice === "accepted" || v.choice === "declined") ? v.choice : null;
  } catch { return null; }
}

export const isPublicPath = (pathname) => PUBLIC_PATHS.has(String(pathname || "").replace(/\/+$/, "") || "/");

/** may the Pixel run on this page right now? */
export function allowed(pathname) {
  return configured() && getChoice() === "accepted" && isPublicPath(pathname) && !deps.signedIn();
}

let loaded = false;

/** adds Meta's script once (only when allowed); returns true when the Pixel is on the page */
export function ensureLoaded(pathname) {
  if (loaded) return true;
  if (!allowed(pathname)) return false;
  const w = deps.win();
  const d = deps.doc();
  if (!w || !d) return false;
  if (!w.fbq) {
    // Meta's standard queue (what the official snippet sets up), without the snippet's own init or PageView
    const n = function fbq() { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    w.fbq = n;
    if (!w._fbq) w._fbq = n;
    n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
    n.disablePushState = true; // no automatic PageView on route changes: only ours, only on public pages
  }
  const s = d.createElement("script");
  s.async = true;
  s.src = SCRIPT_SRC;
  s.setAttribute("data-tdc", "meta-pixel");
  d.head.appendChild(s);
  const id = pixelId();
  w.fbq("set", "autoConfig", false, id); // before init: no automatic button / page data
  w.fbq("init", id); // the id only: advanced matching off (no email, phone or name)
  loaded = true;
  return true;
}

/** sends one event when allowed; returns "sent" | "off" */
export function track(event, params, pathname = deps.win()?.location?.pathname) {
  if (!ensureLoaded(pathname)) return "off";
  try {
    if (params && Object.keys(params).length) deps.win().fbq("track", event, params);
    else deps.win().fbq("track", event);
    return "sent";
  } catch { return "off"; }
}

/** a public page was shown: PageView, plus ViewContent on the deals and partner pages */
export function pageShown(pathname) {
  const out = track("PageView", null, pathname);
  if (out === "sent" && VIEW_PAGES[pathname]) track("ViewContent", VIEW_PAGES[pathname], pathname);
  return out;
}

/** a partner sign-up form was sent (Lead) or succeeded (CompleteRegistration); the portal kind only */
export function signupEvent(stage, kind) {
  const k = SIGNUP_KINDS.includes(kind) ? kind : "partner";
  const name = stage === "done" ? "CompleteRegistration" : "Lead";
  return track(name, { content_category: k === "employee" ? "employer" : k }, "/signup");
}

function deleteMetaCookies() {
  const d = deps.doc();
  if (!d) return;
  const host = deps.win()?.location?.hostname || "";
  const parts = host.split(".");
  const domains = ["", host, ...parts.map((_, i) => "." + parts.slice(i).join(".")).filter((x) => x.split(".").length > 2)];
  for (const name of ["_fbp", "_fbc"]) {
    for (const dom of [...new Set(domains)]) {
      d.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${dom ? `; domain=${dom}` : ""}`;
    }
  }
}

/** keeps the choice; declining after an accept deletes Meta's cookies and reloads (the script can't be unloaded) */
export function setChoice(choice) {
  if (choice !== "accepted" && choice !== "declined") return;
  const before = getChoice();
  try { deps.win()?.localStorage?.setItem(KEY, JSON.stringify({ choice, at: deps.now().toISOString() })); } catch { /* private mode */ }
  if (choice === "declined") {
    deleteMetaCookies();
    if (before === "accepted" || loaded) deps.reload();
  }
}

/** "cookie choices": opens the banner again */
export function openChoices() {
  try { deps.win()?.dispatchEvent(new Event(OPEN_EVENT)); } catch { /* nothing to do */ }
}
export const OPEN_CHOICES_EVENT = OPEN_EVENT;

// tests only
export const _test = { KEY, SCRIPT_SRC, reset: () => { loaded = false; } };
