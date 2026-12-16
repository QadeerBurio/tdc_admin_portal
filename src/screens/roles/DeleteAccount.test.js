import React from "react";
import fs from "fs";
import path from "path";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DeleteAccount from "./DeleteAccount";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children }) => <a href={to}>{children}</a>,
  NavLink: ({ to, children }) => <a href={to}>{children}</a>,
  useLocation: () => ({ pathname: "/delete-account" }),
}));

const API = "https://the-deft-crew-production.up.railway.app/api";
const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

beforeEach(() => {
  jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  global.fetch = jest.fn();
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetch; });

test("public page: the app name, every section Google Play needs, the #data anchor and the help contact, without an account", () => {
  render(<DeleteAccount />);
  expect(screen.getByRole("heading", { level: 1, name: "Delete your tdc account" })).toBeInTheDocument();
  for (const name of ["Delete in the app", "Delete without the app", "What we delete", "What we keep and for how long", "Delete some data without deleting your account", "Help"]) {
    expect(screen.getByRole("heading", { name })).toBeInTheDocument();
  }
  expect(document.getElementById("data")).toHaveTextContent("Delete some data without deleting your account");
  expect(document.getElementById("app")).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "privacy@gettdc.pk" })[0]).toHaveAttribute("href", "mailto:privacy@gettdc.pk");
  expect(screen.getByRole("link", { name: "delete account" })).toHaveAttribute("href", "/delete-account"); // the footer
});

test("the in-app steps are the app's real labels: profile → settings → delete account (older apps: settings → log out)", () => {
  render(<DeleteAccount />);
  const list = document.getElementById("app").nextElementSibling;
  const steps = list.textContent;
  for (const label of ["profile", "settings", "delete account", "continue", "still delete", "delete my account", "delete permanently"]) expect(steps).toContain(label);
  expect(steps).not.toContain("log out");
  expect(list.nextElementSibling.textContent).toMatch(/older versions of the app, delete account is under settings → log out/);
  expect(document.getElementById("app").parentElement.textContent).toMatch(/A suspended or banned account can be deleted too/);
});

test("what we keep: every record kept with its time limit (or none)", () => {
  render(<DeleteAccount />);
  const kept = document.getElementById("kept").nextElementSibling.nextElementSibling.textContent;
  expect(kept).toMatch(/180 days after the event ends/);
  expect(kept).toMatch(/400 days/);
  expect(kept).toMatch(/90 days/);
  expect(kept).toMatch(/suspended or banned.*hashed.*email address and phone number.*until it would have ended.*ban, kept with no time limit/);
  expect(kept).toMatch(/verification documents.*90 days after your application is decided, or 180 days after you uploaded them if it's never decided/i);
  expect(kept).toMatch(/server logs and backups.*Meta and Sentry.*removed when they expire under our normal cycle/);
  expect((kept.match(/no time limit/g) || []).length).toBeGreaterThanOrEqual(5);
  // feat/partner-delete: what employers and organizers leave behind, each with its period
  expect(kept).toMatch(/Hiring fee records.*kept for 6 years for tax records, then deleted/);
  expect(kept).toMatch(/organizer agreement.*kept for 6 years as proof of the terms, then deleted/);
  expect(kept).toMatch(/Open refunds and disputes on paid events stay until they're settled/);
  expect(kept).toMatch(/activity log.*your entries, and those of the workspaces you owned, are kept for 2 years, then deleted/);
  expect(kept).not.toMatch(/activity log[^.]*no time limit/);
  expect(kept).toMatch(/record of the deletion.*if a tdc admin deleted the account, the reason they gave/);
});

test("employer and organizer accounts: everything they created is deleted, upcoming events cancelled first", () => {
  render(<DeleteAccount />);
  const partners = document.getElementById("partners").nextElementSibling.textContent;
  expect(partners).toMatch(/job posts are taken down.*company details and company verification with its documents/);
  expect(partners).toMatch(/Interviews still to come are cancelled and open job offers withdrawn.*are told/);
  expect(partners).toMatch(/upcoming events are cancelled first and everyone registered is told/);
  expect(partners).toMatch(/workspace, its drafts, its team and its invites.*deleted; your team is told/);
  expect(document.body.textContent).not.toMatch(/stay until you ask us to delete them/);
});

test("delete without the app: email → code → the code + \"delete my account\" → deleted (signed out, no auth header)", async () => {
  global.fetch
    .mockImplementationOnce(() => reply(200, { success: true, message: "If a tdc account uses this email, we've sent it a 6-digit code. The code works for 10 minutes." }))
    .mockImplementationOnce(() => reply(200, { success: true, message: "Your tdc account has been deleted." }));
  render(<DeleteAccount />);
  fireEvent.change(screen.getByLabelText("email of your tdc account"), { target: { value: " sana@uni.pk " } });
  fireEvent.click(screen.getByRole("button", { name: "send me a code" }));
  await screen.findByLabelText("6-digit code from the email");
  expect(global.fetch).toHaveBeenNthCalledWith(1, `${API}/auth/delete-account/request-code`, expect.objectContaining({ method: "POST", body: JSON.stringify({ email: "sana@uni.pk" }) }));
  expect(global.fetch.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
  expect(screen.getByRole("status")).toHaveTextContent("If a tdc account uses this email");

  fireEvent.change(screen.getByLabelText("6-digit code from the email"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "delete my account permanently" }));
  expect(await screen.findByRole("alert")).toHaveTextContent('Type "delete my account" to confirm.');
  expect(global.fetch).toHaveBeenCalledTimes(1); // not sent without the phrase

  fireEvent.change(screen.getByLabelText('type "delete my account" to confirm'), { target: { value: "Delete my account" } });
  fireEvent.click(screen.getByRole("button", { name: "delete my account permanently" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Your tdc account has been deleted."));
  expect(global.fetch).toHaveBeenNthCalledWith(2, `${API}/auth/delete-account/confirm`, expect.objectContaining({ body: JSON.stringify({ email: "sana@uni.pk", code: "123456", confirmText: "Delete my account" }) }));
});

test("a wrong code or the rate limit: the server's message is shown, nothing else happens", async () => {
  global.fetch
    .mockImplementationOnce(() => reply(200, { success: true, message: "sent" }))
    .mockImplementationOnce(() => reply(400, { success: false, code: "BAD_CODE", message: "That code is wrong or has expired. Request a new code." }))
    .mockImplementationOnce(() => reply(429, { success: false, code: "RATE_LIMITED", message: "Too many tries. Please try again in an hour." }));
  render(<DeleteAccount />);
  fireEvent.change(screen.getByLabelText("email of your tdc account"), { target: { value: "sana@uni.pk" } });
  fireEvent.click(screen.getByRole("button", { name: "send me a code" }));
  await screen.findByLabelText("6-digit code from the email");
  fireEvent.change(screen.getByLabelText("6-digit code from the email"), { target: { value: "000000" } });
  fireEvent.change(screen.getByLabelText('type "delete my account" to confirm'), { target: { value: "delete my account" } });
  fireEvent.click(screen.getByRole("button", { name: "delete my account permanently" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That code is wrong or has expired.");
  fireEvent.click(screen.getByRole("button", { name: "delete my account permanently" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Too many tries."));
  expect(screen.queryByText("Your tdc account has been deleted.")).not.toBeInTheDocument();
});

test("a bad email is caught before anything is sent", async () => {
  render(<DeleteAccount />);
  fireEvent.change(screen.getByLabelText("email of your tdc account"), { target: { value: "not-an-email" } });
  fireEvent.click(screen.getByRole("button", { name: "send me a code" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Enter the email address of your tdc account.");
  expect(global.fetch).not.toHaveBeenCalled();
});

test("every router has the route, and Vercel serves the page itself on a direct visit (no redirect)", () => {
  const root = path.join(__dirname, "..", "..", "..");
  const navigation = fs.readFileSync(path.join(root, "src", "AppNavigator.js"), "utf8");
  // 7 routers: signed out, admin, traveler, employer, organizer, brand / student, suspended (feat/account-suspension)
  expect(navigation.match(/path="\/delete-account" element=\{<DeleteAccount \/>\}/g)).toHaveLength(7);
  expect(navigation.match(/path="\/child-safety"/g)).toHaveLength(7); // one per router, next to it
  const hosting = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const rule = hosting.rewrites.find(({ source }) => new RegExp(`^${source.replace(/:path\*/g, ".*").replace(/:[a-z]+/g, "[^/]+")}$`).test("/delete-account"));
  expect(rule && rule.destination).toBe("/index.html");
  expect(hosting.redirects || []).toEqual([]);
  const mw = fs.readFileSync(path.join(root, "middleware.js"), "utf8");
  expect(mw).toMatch(/matcher: \["\/r\/:path\*", "\/c\/:path\*"\]/); // the edge middleware doesn't touch it
});
