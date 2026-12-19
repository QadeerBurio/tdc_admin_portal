// fix/batch1-push-center: the Push Center's inactive and streak tabs
//   the lists come from the server (every matching student, not the first 500 profiles loaded in the browser)
//   "send to all" asks the server to send to ALL of them (it used to stop at 100) and shows sent / skipped / failed
//   with the reasons in words; broadcasts show the same summary; the profiles are loaded in full (limit 5000)
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import api, { engagementApi } from "../services/api";
import { confirmDialog } from "../portal/kit";
import PushCenter from "./TestPush";

jest.mock("../services/api", () => {
  const fns = {};
  const engagementApi = new Proxy(fns, { get: (t, k) => (k in t ? t[k] : (t[k] = jest.fn(() => Promise.resolve({})))) });
  return { __esModule: true, default: { get: jest.fn(), post: jest.fn() }, engagementApi };
});
jest.mock("../portal/kit", () => ({ ...jest.requireActual("../portal/kit"), toast: jest.fn(), confirmDialog: jest.fn(() => Promise.resolve(true)) }));

const person = (i, extra = {}) => ({ _id: `u${i}`, name: `Student ${i}`, email: `s${i}@uni.pk`, role: "student", ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  confirmDialog.mockResolvedValue(true);
  api.get.mockImplementation((url) => Promise.resolve(url === "/admin/users/all" ? { data: [person(1)] } : { data: { items: [], total: 0 } }));
  engagementApi.nudgeTargets.mockImplementation((kind) => Promise.resolve(kind === "win_back"
    ? { kind, total: 520, items: [person(1, { daysSinceActive: 999, profile: { points: 3 } }), person(2, { daysSinceActive: 12, profile: { points: 8, lastActiveAt: "2026-12-01T00:00:00Z" } })] }
    : { kind, total: 130, items: [person(3, { profile: { streakCount: 6, streakBest: 9, freezesLeft: 0, streakLastAction: "2026-12-18" } })] }));
  engagementApi.nudgeBulk.mockResolvedValue({ kind: "win_back", total: 520, sent: 400, skipped: 100, failed: 20, reasons: { no_token: 70, quiet_hours: 30, send_failed: 20 } });
  engagementApi.broadcastCustom.mockResolvedValue({ ok: true, total: 334, sent: 300, skipped: 30, failed: 4, reasons: { no_valid_token: 30, DeviceNotRegistered: 4 } });
});

const openTab = async (name) => {
  render(<PushCenter />);
  fireEvent.click(await screen.findByRole("tab", { name: new RegExp(name, "i") }));
};

test("profiles are loaded in full, not the first 500", async () => {
  render(<PushCenter />);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/admin/engagement/profiles", { params: { limit: 5000 } }));
});

test("inactive: the server's list and total; send to all goes to every one of them", async () => {
  await openTab("inactive");
  expect(await screen.findByText(/520 total/)).toBeInTheDocument();
  expect(engagementApi.nudgeTargets).toHaveBeenCalledWith("win_back", 50);
  expect(screen.getByText("never")).toBeInTheDocument();
  expect(screen.getByText("12d")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /send to all \(520\)/ }));
  await waitFor(() => expect(engagementApi.nudgeBulk).toHaveBeenCalledWith("win_back"));
  expect(confirmDialog).toHaveBeenCalledWith(expect.stringMatching(/all 520 inactive/));
  expect(await screen.findByText(/sent 400 of 520 · skipped 100 \(no phone registered 70, quiet hours 30\) · failed 20 \(Expo refused 20\)/)).toBeInTheDocument();
  expect(engagementApi.nudgeWinBack).not.toHaveBeenCalled(); // no browser loop any more
});

test("inactive: answering no to the confirm sends nothing", async () => {
  confirmDialog.mockResolvedValue(false);
  await openTab("inactive");
  fireEvent.click(await screen.findByRole("button", { name: /send to all \(520\)/ }));
  await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
  expect(engagementApi.nudgeBulk).not.toHaveBeenCalled();
});

test("inactive: a failed send shows the server's message", async () => {
  engagementApi.nudgeBulk.mockRejectedValue({ response: { data: { message: "This send is already running. Wait for it to finish." } } });
  await openTab("inactive");
  fireEvent.click(await screen.findByRole("button", { name: /send to all/ }));
  expect(await screen.findByText(/already running/)).toBeInTheDocument();
});

test("streaks: the server's list; warn all sends to all 130", async () => {
  engagementApi.nudgeBulk.mockResolvedValue({ kind: "streak", total: 130, sent: 130, skipped: 0, failed: 0, reasons: {} });
  await openTab("streaks");
  expect(await screen.findByText(/130 students/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /warn all \(130\)/ }));
  await waitFor(() => expect(engagementApi.nudgeBulk).toHaveBeenCalledWith("streak"));
  expect(await screen.findByText("sent 130 of 130")).toBeInTheDocument();
});

test("a list that can't load says so, with try again", async () => {
  engagementApi.nudgeTargets.mockRejectedValue(new Error("Network Error"));
  await openTab("streaks");
  expect(await screen.findByText(/couldn't load the list/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /try again/ })).toBeInTheDocument();
});

test("broadcasts: sent / skipped / failed with the reasons", async () => {
  await openTab("broadcasts");
  fireEvent.click(screen.getByRole("button", { name: /new feature/ }));
  expect(await screen.findByText(/sent 300 of 334 · skipped 30 \(no usable phone token 30\) · failed 4 \(app uninstalled 4\)/)).toBeInTheDocument();
});
