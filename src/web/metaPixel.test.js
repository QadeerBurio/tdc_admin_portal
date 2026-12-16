// feat/privacy-meta-pixel: the Meta Pixel only with a Pixel id, only on public pages, only signed out, only after
// "accept"; advanced matching and automatic configuration off; decline after accept deletes _fbp / _fbc and reloads.
import * as P from "./metaPixel";

const ID = "123456789012345"; // a made-up test id, not a real Pixel
let reloads = 0;
const REAL_SIGNED_IN = P.deps.signedIn; // the module's own check, kept before the tests replace it
const scripts = () => [...document.querySelectorAll('script[src*="facebook"]')];
const fbqCalls = () => (window.fbq?.queue || []).map((a) => [...a]);

beforeEach(() => {
  P._test.reset();
  localStorage.clear();
  document.head.querySelectorAll("script").forEach((s) => s.remove());
  delete window.fbq;
  delete window._fbq;
  reloads = 0;
  P.deps.pixelId = () => ID;
  P.deps.reload = () => { reloads++; };
  P.deps.signedIn = () => false;
});
const accept = () => localStorage.setItem(P._test.KEY, JSON.stringify({ choice: "accepted", at: "2026-12-16T00:00:00Z" }));

test("no Pixel id (unset, empty or not digits): nothing at all, even after accept", () => {
  accept();
  for (const v of [undefined, "", "  ", "abc123", "12345"]) {
    P.deps.pixelId = () => v;
    expect(P.configured()).toBe(false);
    expect(P.pageShown("/")).toBe("off");
  }
  expect(scripts()).toHaveLength(0);
  expect(window.fbq).toBeUndefined();
});

test("no answer or decline: no script, no fbq, nothing sent", () => {
  expect(P.getChoice()).toBeNull();
  expect(P.pageShown("/")).toBe("off");
  P.setChoice("declined");
  expect(P.pageShown("/")).toBe("off");
  expect(P.signupEvent("sent", "brand")).toBe("off");
  expect(scripts()).toHaveLength(0);
  expect(window.fbq).toBeUndefined();
  expect(reloads).toBe(0); // nothing was loaded: no reload needed
});

test("accept on a public page: Meta's script once, autoConfig off before init, init with the id only, PageView", () => {
  accept();
  expect(P.pageShown("/")).toBe("sent");
  expect(P.pageShown("/privacy")).toBe("sent");
  expect(scripts()).toHaveLength(1);
  expect(scripts()[0].src).toBe("https://connect.facebook.net/en_US/fbevents.js");
  expect(window.fbq.disablePushState).toBe(true);
  const calls = fbqCalls();
  expect(calls[0]).toEqual(["set", "autoConfig", false, ID]);
  expect(calls[1]).toEqual(["init", ID]); // no advanced matching object
  expect(calls.filter((c) => c[0] === "init")).toHaveLength(1);
  expect(calls.filter((c) => c[0] === "track" && c[1] === "PageView")).toHaveLength(2);
});

test("ViewContent on the deals and partner pages, with a category word only", () => {
  accept();
  P.pageShown("/OfferImagesGallery");
  P.pageShown("/brands");
  P.pageShown("/company_profile");
  P.pageShown("/for-events");
  P.pageShown("/universities");
  const vc = fbqCalls().filter((c) => c[1] === "ViewContent");
  expect(vc.map((c) => c[2])).toEqual([
    { content_type: "product_group", content_category: "deals" },
    { content_category: "for brands" },
    { content_category: "for employers" },
    { content_category: "for events" },
  ]);
});

test("Lead on a sent sign-up form, CompleteRegistration on success: the portal kind only", () => {
  accept();
  P.signupEvent("sent", "brand");
  P.signupEvent("done", "employee");
  P.signupEvent("sent", "events");
  P.signupEvent("done", "something-else");
  const ev = fbqCalls().filter((c) => c[0] === "track");
  expect(ev).toEqual([
    ["track", "Lead", { content_category: "brand" }],
    ["track", "CompleteRegistration", { content_category: "employer" }],
    ["track", "Lead", { content_category: "events" }],
    ["track", "CompleteRegistration", { content_category: "partner" }],
  ]);
});

test("never on portal or private pages, never signed in, even after accept", () => {
  accept();
  for (const p of ["/login", "/forgot-password", "/verify-otp", "/reset-password", "/admin", "/home", "/discount", "/employee-dashboard", "/event-creator", "/event-creator/invite/x", "/admin/accept-invite", "/verify/abc", "/r/someone", "/c/123", "/i/CODE"]) {
    expect(P.pageShown(p)).toBe("off");
  }
  expect(scripts()).toHaveLength(0);
  P.deps.signedIn = () => true;
  expect(P.pageShown("/")).toBe("off");
  expect(P.signupEvent("done", "brand")).toBe("off");
  expect(scripts()).toHaveLength(0);
});

test("the default signed-in check: a stored user and token (what AuthContext keeps)", () => {
  expect(REAL_SIGNED_IN()).toBe(false);
  localStorage.setItem("user", JSON.stringify({ role: "brand" }));
  expect(REAL_SIGNED_IN()).toBe(false); // a user without a token isn't signed in
  localStorage.setItem("token", "t");
  expect(REAL_SIGNED_IN()).toBe(true);
  P.deps.signedIn = REAL_SIGNED_IN;
  accept();
  expect(P.pageShown("/")).toBe("off");
  expect(scripts()).toHaveLength(0);
});

test("decline after accept: _fbp and _fbc deleted, the page reloads (the script can't be unloaded)", () => {
  accept();
  P.pageShown("/");
  document.cookie = "_fbp=fb.1.123.456; path=/";
  document.cookie = "_fbc=fb.1.123.abc; path=/";
  document.cookie = "other=keep; path=/";
  expect(document.cookie).toMatch(/_fbp=/);
  P.setChoice("declined");
  expect(document.cookie).not.toMatch(/_fbp=/);
  expect(document.cookie).not.toMatch(/_fbc=/);
  expect(document.cookie).toMatch(/other=keep/);
  expect(reloads).toBe(1);
  expect(P.getChoice()).toBe("declined");
});

test("the choice is kept with its date; anything else is ignored", () => {
  P.setChoice("accepted");
  const v = JSON.parse(localStorage.getItem(P._test.KEY));
  expect(v.choice).toBe("accepted");
  expect(Number.isNaN(Date.parse(v.at))).toBe(false);
  P.setChoice("maybe");
  expect(P.getChoice()).toBe("accepted");
  localStorage.setItem(P._test.KEY, "not json");
  expect(P.getChoice()).toBeNull();
});

test("the public pages list: marketing pages only", () => {
  expect([...P.PUBLIC_PATHS].sort()).toEqual(["/", "/AppStoreReviews", "/OfferImagesGallery", "/ambassador", "/brands", "/child-safety", "/company_profile", "/delete-account", "/for-events", "/founder", "/privacy", "/signup", "/universities"]);
  expect(P.isPublicPath("/privacy/")).toBe(true);
});
