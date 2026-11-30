import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AdminAppGrowth from "./AdminAppGrowth";
import analyticsApi, { downloadCsv } from "../services/analyticsApi";

jest.mock("../services/analyticsApi", () => {
  const api = { appGrowth: jest.fn() };
  return { __esModule: true, default: api, downloadCsv: jest.fn() };
});

const m = (value, previous, definition, source, extra = {}) => ({ value, previous, change: previous == null ? null : { delta: value - previous, pct: previous ? Math.round(((value - previous) / previous) * 1000) / 10 : null }, definition, source, ...extra });
export const SAMPLE = {
  range: { preset: "custom", from: "2026-11-11", to: "2026-11-17", days: 7, previous: { from: "2026-11-04", to: "2026-11-10" } },
  stores: {
    play: { connected: true, missing: [], lastRun: { at: "2026-11-18T21:00:00Z", status: "ok", message: "", rows: 4 }, lastImported: { at: "2026-11-18T21:00:00Z", firstDay: "2026-11-05", lastDay: "2026-11-12" } },
    appstore: { connected: false, missing: ["APPSTORE_CONNECT_ISSUER_ID", "APPSTORE_CONNECT_KEY_ID", "APPSTORE_CONNECT_PRIVATE_KEY", "APPSTORE_APP_ID"], lastRun: null, lastImported: null },
  },
  downloads: {
    total: m(19, 6, "Google Play device installs plus App Store first-time downloads and redownloads in the range.", "Google Play + App Store"),
    android: m(19, 6, "Google Play: Daily Device Installs.", "Google Play"),
    ios: m(0, 0, "App Store: first-time downloads plus redownloads.", "App Store", { firstTime: 0, redownloads: 0 }),
    byDay: [{ day: "2026-11-11", android: 11, ios: 0, total: 11 }, { day: "2026-11-12", android: 8, ios: 0, total: 8 }],
    byCountry: [{ country: "PK", android: 18, ios: 0, total: 18, uninstalls: 3 }, { country: "US", android: 1, ios: 0, total: 1, uninstalls: 0 }],
    connected: { android: true, ios: false },
  },
  uninstalls: {
    total: m(3, 1, "uninstalls", "Google Play + App Store"), android: m(3, 1, "android uninstalls", "Google Play"), ios: m(0, 0, "deletions (undercount)", "App Store"),
    net: m(16, 5, "downloads minus uninstalls", "Google Play + App Store"), rate: m(15.8, 16.7, "uninstalls as a % of downloads", "Google Play + App Store", { unit: "%" }),
    byDay: [{ day: "2026-11-11", uninstalls: 2 }, { day: "2026-11-12", uninstalls: 1 }],
  },
  funnel: [
    { key: "downloads", label: "downloads", value: 19, previous: 6, change: null, conversion: null, conversionKind: null, source: "Google Play + App Store", kind: "count", definition: "store downloads" },
    { key: "first_open", label: "app opened", value: 3, previous: 1, change: null, conversion: 15.8, conversionKind: "ratio", source: "tdc", kind: "count", definition: "first opens" },
    { key: "account", label: "account created", value: 6, previous: 1, change: null, conversion: 200, conversionKind: "ratio", source: "tdc", kind: "count", definition: "sign-ups" },
    { key: "verified", label: "verified", value: 2, previous: 0, change: null, conversion: 33.3, conversionKind: "people", source: "tdc", kind: "cohort", definition: "verified now" },
    { key: "first_action", label: "first action", value: 2, previous: 0, change: null, conversion: 100, conversionKind: "people", source: "tdc", kind: "cohort", definition: "claimed, applied or ordered" },
  ],
  accounts: {
    totalStudents: { value: 7, previous: null, change: null, snapshot: true, source: "tdc", definition: "students now" },
    signups: m(6, 1, "student accounts created in the range.", "tdc"),
    byDay: [{ day: "2026-11-11", signups: 2 }, { day: "2026-11-12", signups: 2 }],
    byUniversity: [{ name: "not set", count: 5 }, { name: "Institute of Business Management", count: 1 }],
    byCity: [{ name: "not set", count: 4 }, { name: "Karachi", count: 1 }, { name: "Lahore", count: 1 }],
  },
  active: {
    dau: m(0.7, 0.3, "average daily active students", "tdc"),
    wau: { value: 4, previous: null, change: null, snapshot: true, source: "tdc", definition: "weekly" },
    mau: { value: 5, previous: null, change: null, snapshot: true, source: "tdc", definition: "monthly" },
    byDay: [{ day: "2026-11-11", students: 1 }, { day: "2026-11-12", students: 2 }],
    retention: [{ week: "2026-11-09", students: 6, d1: { pct: 66.7, cohort: 6, retained: 4 }, d7: { pct: 33.3, cohort: 6, retained: 2 }, d30: { pct: null, cohort: 0, note: "not yet" } }],
    retentionDefinition: "active exactly 1, 7 or 30 days after sign-up",
  },
  features: [
    { key: "offers_claimed", label: "offers claimed", students: 1, times: 2, timesKind: "times", previousStudents: 0, change: { delta: 1, pct: null }, definition: "claims", source: "tdc", since: "app growth release" },
    { key: "ai_chat", label: "AI chat", students: 1, times: 1, timesKind: "days", previousStudents: 0, change: { delta: 1, pct: null }, definition: "AI chat replies", source: "tdc" },
  ],
  uninstallSignal: { students: 2, removals: 2, android: 1, ios: 1, byDay: [{ day: "2026-11-15", removals: 1 }], trackingSince: "2026-11-01T00:00:00Z", pushLogStudents: 0, previous: 1, change: { delta: 1, pct: 100 }, estimate: true, source: "tdc", definition: "an estimate from our side: DeviceNotRegistered" },
};

beforeEach(() => { jest.resetAllMocks(); analyticsApi.appGrowth.mockResolvedValue(SAMPLE); });

test("every section with its numbers; store connections; asks the server for the last 30 days first", async () => {
  render(<AdminAppGrowth />);
  await waitFor(() => expect(analyticsApi.appGrowth).toHaveBeenCalledWith({ preset: "30d" }));
  for (const t of ["downloads", "uninstalls and net growth", "funnel", "accounts", "active students", "feature usage", "uninstall signal (our estimate)"]) {
    expect(await screen.findByRole("heading", { level: 2, name: t })).toBeInTheDocument();
  }
  const stores = screen.getByRole("list", { name: "store connections" });
  expect(within(stores).getByText("connected")).toBeInTheDocument();
  expect(within(stores).getByText("not connected")).toBeInTheDocument();
  expect(within(stores).getByText(/set APPSTORE_CONNECT_ISSUER_ID, APPSTORE_CONNECT_KEY_ID, APPSTORE_CONNECT_PRIVATE_KEY, APPSTORE_APP_ID in Railway/)).toBeInTheDocument();
  expect(within(stores).getByText(/imported up to 2026-11-12/)).toBeInTheDocument();
  expect(screen.getByText(/a store that isn't connected counts as 0/)).toBeInTheDocument();
  const funnel = screen.getByRole("list", { name: "funnel steps" });
  expect(within(funnel).getAllByRole("listitem").map((li) => li.getAttribute("data-step"))).toEqual(["downloads", "first_open", "account", "verified", "first_action"]);
  expect(within(funnel).getByText("33.3% of account created")).toBeInTheDocument();
  expect(within(funnel).getByText("200% of app opened (totals)")).toBeInTheDocument();
  const retention = screen.getByRole("table", { name: "retention by sign-up week" });
  expect(within(retention).getByText("66.7%")).toBeInTheDocument();
  expect(within(retention).getByText("not yet")).toBeInTheDocument();
  const features = screen.getByRole("table", { name: "feature usage" });
  expect(within(features).getByText("1 days")).toBeInTheDocument();
});

test("every number has an \"i\" with its definition and source", async () => {
  render(<AdminAppGrowth />);
  const tip = await screen.findByRole("button", { name: "what “android” counts" });
  fireEvent.focus(tip);
  expect(document.getElementById(tip.getAttribute("aria-describedby"))).toHaveTextContent("Google Play: Daily Device Installs. source: Google Play.");
  fireEvent.blur(tip);
  const buttons = screen.getAllByRole("button", { name: /^what “/ });
  expect(buttons.length).toBe(24); // 3 downloads + 5 uninstalls + 5 funnel + 2 accounts + 3 active + retention + 2 features + 3 signal
  const signal = screen.getByRole("button", { name: "what “students (estimate)” counts" });
  fireEvent.focus(signal);
  expect(document.getElementById(signal.getAttribute("aria-describedby"))).toHaveTextContent(/an estimate from our side.*source: tdc\./);
  // every "i" button's label is unique (no two read the same to a screen reader)
  const names = buttons.map((b) => b.getAttribute("aria-label"));
  expect(new Set(names).size).toBe(names.length);
});

test("CSV export per section", async () => {
  render(<AdminAppGrowth />);
  for (const [name, file] of [["downloads", "downloads"], ["uninstalls and net growth", "uninstalls"], ["funnel", "funnel"], ["accounts", "accounts"], ["active students", "active"], ["feature usage", "features"], ["uninstall signal (our estimate)", "uninstall-signal"]]) {
    fireEvent.click(await screen.findByRole("button", { name: `export ${name} as csv` }));
    expect(downloadCsv).toHaveBeenLastCalledWith(`tdc-app-growth-${file}-2026-11-11-to-2026-11-17.csv`, expect.any(Array));
  }
  const funnelRows = downloadCsv.mock.calls.find((c) => c[0].includes("funnel"))[1];
  expect(funnelRows.some((r) => r[0] === "verified" && r[1] === 2 && r[3] === 33.3)).toBe(true);
  const featureRows = downloadCsv.mock.calls.find((c) => c[0].includes("features"))[1];
  expect(featureRows.some((r) => r[0] === "AI chat" && r[5] === "days used")).toBe(true);
});

test("a range change asks again; an error shows a retry", async () => {
  render(<AdminAppGrowth />);
  await screen.findByRole("heading", { level: 2, name: "downloads" });
  fireEvent.click(screen.getByRole("button", { name: "7 days" }));
  await waitFor(() => expect(analyticsApi.appGrowth).toHaveBeenLastCalledWith({ preset: "7d" }));
  analyticsApi.appGrowth.mockRejectedValueOnce(new Error("Not allowed for your account"));
  fireEvent.click(screen.getByRole("button", { name: "30 days" }));
  expect(await screen.findByText("couldn't load app growth")).toBeInTheDocument();
  expect(screen.getByText("Not allowed for your account")).toBeInTheDocument();
  analyticsApi.appGrowth.mockResolvedValueOnce(SAMPLE);
  fireEvent.click(screen.getByRole("button", { name: "try again" }));
  expect(await screen.findByRole("heading", { level: 2, name: "downloads" })).toBeInTheDocument();
});

test("both stores not connected: both say so, no tracking yet for the signal", async () => {
  analyticsApi.appGrowth.mockResolvedValue({ ...SAMPLE, stores: { play: { connected: false, missing: ["GOOGLE_PLAY_REPORTS_BUCKET", "GOOGLE_PLAY_PACKAGE_NAME", "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"], lastRun: null, lastImported: null }, appstore: SAMPLE.stores.appstore }, uninstallSignal: { ...SAMPLE.uninstallSignal, trackingSince: null, pushLogStudents: 3 } });
  render(<AdminAppGrowth />);
  const stores = await screen.findByRole("list", { name: "store connections" });
  expect(within(stores).getAllByText("not connected")).toHaveLength(2);
  expect(screen.getByText(/not counted yet \(starts with this release\).*3 students in this range/)).toBeInTheDocument();
});
