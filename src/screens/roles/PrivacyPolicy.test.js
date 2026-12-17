// /privacy (PR #8, brought up to date): the page says what the app does now (app main: anonymous Meta measurement
// by default, install at first open, Android advertising ID on with an opt-out, iPhone only after "continue" +
// Apple's Allow, hashed email / phone only after "continue", the two switches), and the footer links to it.
import React from "react";
import fs from "fs";
import path from "path";
import { render, screen } from "@testing-library/react";

jest.mock("react-router-dom", () => ({ Link: ({ to, children }) => <a href={to}>{children}</a>, NavLink: ({ to, children }) => <a href={to}>{children}</a>, useNavigate: () => jest.fn(), useLocation: () => ({ pathname: "/privacy" }) }));
// eslint-disable-next-line import/first
import PrivacyPolicy from "./PrivacyPolicy";

test("the Meta section matches the app on main", () => {
  render(<PrivacyPolicy />);
  const text = document.body.textContent;
  expect(screen.getByRole("heading", { name: /privacy policy/i })).toBeInTheDocument();
  // the 19 Meta activities, the same words as the app's Privacy Center (app/src/components/Privacy.js, checked by the
  // app's tests/app/privacy-center-events.test.js: job and offer views and searches added by fix/meta-measurement)
  expect(text).toContain("the install (counted when the app first connects), app opens, sign-up, finishing the app tour, offer claims, discounts redeemed, job applications, AI resumes, event registrations, scholarship applications, new posts, new confessions, likes and comments, AI chat use, travel assistant use, new skillshare listings, new skillshare offers, job and offer views and searches");
  expect(text).toContain("only that it happened (and, for some, which offer, job, scholarship or listing, and for a discount the amount you saved), never what you wrote or searched for.");
  expect(text).not.toMatch(/counted the first time you open the app/);
  expect(text).toMatch(/so Meta can tell us which ads worked/);
  expect(text).toMatch(/on Android, your phone's advertising ID is included unless you turn off "ads with your details"/);
  expect(text).toMatch(/on iPhone, nothing that identifies you is shared unless you tap "continue" when the app asks and then choose Allow when Apple asks/);
  expect(text).toMatch(/your email and phone number are shared with Meta only after you tap "continue" \(on iPhone, also Apple's Allow\), and only hashed/);
  expect(text).toMatch(/"ad measurement" turns off everything the app shares with Meta; "ads with your details" turns off the advertising ID and the hashed email and phone/);
  // the old wording said email and phone are never shared: no longer true
  expect(text).not.toMatch(/never share your name, email, phone number/);
  expect(text).toMatch(/last updated 17 December 2026/);
  // fix/health-portal (#15): the camera, in the same words as the app's Privacy Center (app tests/app/camera-permission)
  expect(text).toContain("the camera, only when you use it: to scan a brand's QR code at the counter and to take photos you send in chats.");
});

test("the route and the footer link", () => {
  const nav = fs.readFileSync(path.join(__dirname, "..", "..", "AppNavigator.js"), "utf8");
  const site = fs.readFileSync(path.join(__dirname, "..", "..", "web", "site.js"), "utf8");
  expect(nav).toMatch(/<Route path="\/privacy" element={<PrivacyPolicy \/>} \/>/);
  expect(site).toMatch(/<Link to="\/privacy">privacy<\/Link>/);
});

test("P5a: the contact is the one privacy address, privacy@gettdc.pk (same as the app)", () => {
  render(<PrivacyPolicy />);
  // the policy's own "contact us" card (the site footer keeps its general hello / hr addresses)
  const card = screen.getByRole("heading", { name: /contact us/i }).closest(".card");
  const mail = [...card.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute("href"));
  expect(mail).toEqual(["mailto:privacy@gettdc.pk"]);
  expect(document.body.textContent).toContain("privacy@gettdc.pk");
});

// feat/app-growth: the same sentence as the app's Privacy Center
test("anonymous install and open counts are explained, in the app's words", () => {
  render(<PrivacyPolicy />);
  expect(document.body.textContent).toContain("we count app installs and opens anonymously to understand how many people use tdc.");
});

test("feat/privacy-meta-pixel: the website's cookies and Meta Pixel are explained, decline = nothing loaded", () => {
  render(<PrivacyPolicy />);
  const text = document.body.textContent;
  expect(screen.getByRole("heading", { name: "cookies and the Meta Pixel on this website" })).toBeInTheDocument();
  expect(text).toMatch(/uses the Meta Pixel only if you choose "accept" in the cookie banner/);
  expect(text).toMatch(/if you choose "decline", or don't answer, the Pixel is never loaded: no Meta script and no Meta cookies/);
  expect(text).toMatch(/only on our public pages \(never once you sign in to a portal\)/);
  expect(text).toMatch(/it never sends your name, email, phone number or what you type/);
  expect(text).toMatch(/_fbp and _fbc/);
  expect(text).toMatch(/declining then stops the Pixel and deletes those two cookies/);
  expect(text).toMatch(/accept or decline the Meta Pixel with "cookie choices" in the site footer/);
});
