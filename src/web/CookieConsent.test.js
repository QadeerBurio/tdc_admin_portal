// feat/privacy-meta-pixel: the cookie banner. Public pages only, signed out only, a Pixel id only; "accept" and
// "decline" look the same; decline loads nothing; "cookie choices" opens it again; the domain-verification fallback.
import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { CookieBanner, PixelTracker, CookieChoicesLink } from "./CookieConsent";
import * as P from "./metaPixel";
const { addTag } = require("../../scripts/domain-verification");

let mockPath = "/";
jest.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: mockPath }),
  Link: ({ to, children }) => require("react").createElement("a", { href: to }, children),
}));

const ID = "123456789012345"; // made-up test id
const scripts = () => document.querySelectorAll('script[src*="facebook"]').length;
beforeEach(() => {
  P._test.reset();
  localStorage.clear();
  document.head.querySelectorAll("script").forEach((s) => s.remove());
  delete window.fbq;
  mockPath = "/";
  P.deps.pixelId = () => ID;
  P.deps.signedIn = () => false;
  P.deps.reload = () => {};
});
const page = () => render(<><PixelTracker /><CookieBanner /><CookieChoicesLink /></>);

test("first visit to a public page: the banner, with accept and decline the same size and style", () => {
  page();
  const region = screen.getByRole("region", { name: "cookie choices" });
  const accept = screen.getByRole("button", { name: "accept" });
  const decline = screen.getByRole("button", { name: "decline" });
  expect(region).toBeInTheDocument();
  expect(accept.className).toBe(decline.className);
  expect(screen.getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "/privacy");
  expect(scripts()).toBe(0); // nothing before an answer
});

test("decline: the banner goes, nothing loads, the choice is kept", () => {
  page();
  fireEvent.click(screen.getByRole("button", { name: "decline" }));
  expect(screen.queryByRole("region", { name: "cookie choices" })).toBeNull();
  expect(scripts()).toBe(0);
  expect(window.fbq).toBeUndefined();
  expect(P.getChoice()).toBe("declined");
});

test("accept: Meta's script and a PageView for the page the visitor is on", () => {
  page();
  fireEvent.click(screen.getByRole("button", { name: "accept" }));
  expect(scripts()).toBe(1);
  expect(window.fbq.queue.map((a) => [...a]).filter((c) => c[0] === "track")).toEqual([["track", "PageView"]]);
});

test("\"cookie choices\" opens the banner again; declining then reloads (cookies deleted)", () => {
  let reloads = 0;
  P.deps.reload = () => { reloads++; };
  localStorage.setItem(P._test.KEY, JSON.stringify({ choice: "accepted", at: "2026-12-16T00:00:00Z" }));
  page();
  expect(screen.queryByRole("region", { name: "cookie choices" })).toBeNull();
  act(() => { fireEvent.click(screen.getByRole("button", { name: "cookie choices" })); });
  fireEvent.click(screen.getByRole("button", { name: "decline" }));
  expect(reloads).toBe(1);
  expect(P.getChoice()).toBe("declined");
});

test("never on a portal or private page, never signed in, never without a Pixel id", () => {
  for (const p of ["/login", "/admin", "/home", "/event-creator", "/verify-otp", "/r/x"]) {
    mockPath = p;
    const { unmount } = page();
    expect(screen.queryByRole("region", { name: "cookie choices" })).toBeNull();
    unmount();
  }
  mockPath = "/";
  P.deps.signedIn = () => true;
  let r = page();
  expect(screen.queryByRole("region", { name: "cookie choices" })).toBeNull();
  r.unmount();
  P.deps.signedIn = () => false;
  P.deps.pixelId = () => "";
  r = page();
  expect(screen.queryByRole("region", { name: "cookie choices" })).toBeNull();
  expect(screen.queryByRole("button", { name: "cookie choices" })).toBeNull(); // nothing to choose
  r.unmount();
});

test("wired in: tracker and banner for signed-out visitors only; the link in the footer and on /privacy", () => {
  const fs = require("fs");
  const path = require("path");
  const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  const nav = read("AppNavigator.js");
  const signedOut = nav.slice(nav.indexOf("if (!user) {"), nav.indexOf("if (user.role === \"admin\")"));
  expect(signedOut).toMatch(/<PixelTracker \/>\s*<CookieBanner \/>/);
  expect(nav.match(/<CookieBanner \/>/g)).toHaveLength(1);
  expect(read("web/site.js")).toMatch(/<Link to="\/privacy">privacy<\/Link>\s*<CookieChoicesLink \/>/);
  expect(read("screens/roles/PrivacyPolicy.js")).toMatch(/<CookieChoicesLink \/>/);
  const signup = read("screens/SignUp.js");
  expect(signup).toMatch(/signupEvent\("sent", role\);/);
  expect(signup.indexOf('signupEvent("done", role)')).toBeLessThan(signup.indexOf("const loginResult = await autoLogin(formData.email, formData.password);\n\n      if (loginResult.success) {\n        const { user } = loginResult;".replace(/\n/g, signup.includes("\r\n") ? "\r\n" : "\n")));
  expect(signup).not.toMatch(/signupEvent\([^)]*(email|phone|password|brandName|fullName)/);
});

test("domain verification fallback: the tag only with a plain token; empty = no tag; never twice", () => {
  const html = "<html><head><title>tdc.</title></head><body></body></html>";
  expect(addTag(html, "").added).toBe(false);
  expect(addTag(html, undefined).html).toBe(html);
  expect(addTag(html, "bad value <script>").added).toBe(false);
  const r = addTag(html, "abc123def456ghi789");
  expect(r.added).toBe(true);
  expect(r.html).toContain('<meta name="facebook-domain-verification" content="abc123def456ghi789" /></head>');
  expect(addTag(r.html, "abc123def456ghi789").added).toBe(false);
  const pkg = JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", "..", "package.json"), "utf8"));
  expect(pkg.scripts.postbuild).toBe("node scripts/domain-verification.js");
});
