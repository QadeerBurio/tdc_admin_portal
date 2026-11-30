import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AdminHome from "./AdminHome";
import analyticsApi, { downloadCsv } from "../services/analyticsApi";

jest.mock("../services/analyticsApi", () => ({ __esModule: true, default: { adminMetrics: jest.fn(), breakdown: jest.fn() }, downloadCsv: jest.fn() }));

const m = (value, definition = "d") => ({ value, previous: value, change: { delta: 0, pct: 0 }, definition });
export const METRICS = (filter = null) => ({
  range: { preset: "30d", fromDay: "2026-11-01", toDay: "2026-11-30", days: 30 },
  previous: { fromDay: "2026-10-02", toDay: "2026-10-31" },
  exclusions: { test: { configured: true } },
  groups: {
    students: { signups: m(filter ? 1 : 9), verified: m(2) },
    brands: { approvedBrands: m(40), redemptions: m(filter ? 2 : 4), revenue: { ...m(1350), unit: "PKR" } },
    careers: { applications: m(filter ? 1 : 2) },
  },
  series: { signups: [{ day: "2026-11-29", count: 1 }], redemptions: [{ day: "2026-11-29", count: 2 }] },
  topBrands: [], topUniversities: [], minCohort: 5,
  funnel: { applications: 2, shortlisted: 0, interviews: 1, offers: 0, hires: 0 },
  needsAction: { brandApprovals: 0, studentVerifications: 3, companyVerifications: 0, hireDisputes: null, ratingsReports: 0, failedPushes: 0 },
  filter,
  notFiltered: filter ? ["approvedBrands", "newlyApproved", "activeOffers", "boxesListed", "jobs", "needsAction"] : [],
});
const COLUMNS = [
  { key: "students", label: "students", definition: "students now", source: "tdc", times: "times" },
  { key: "signups", label: "new sign-ups", definition: "sign-ups", source: "tdc", times: "times" },
  { key: "active30", label: "active (30 days)", definition: "active", source: "tdc", times: "times" },
  { key: "offers_claimed", label: "offers claimed", definition: "claims since 30 Nov", source: "tdc", since: "30 Nov", times: "times" },
  { key: "redemptions", label: "discounts redeemed", definition: "redemptions", source: "tdc", times: "times" },
  { key: "ai_chat", label: "AI chat", definition: "ai chat days", source: "tdc", since: "30 Nov", times: "days" },
];
const feat = (a, b) => ({ students: a, times: b });
const BD = (by, filter = null) => ({
  by, range: { preset: "30d", from: "2026-11-01", to: "2026-11-30", days: 30 }, filter, minCohort: 5, columns: COLUMNS,
  groupLabel: by === "university" ? "university" : by === "city" ? "student's city" : "campus city",
  rows: by === "university" ? [
    { key: "u-muet", label: "MUET", name: "Mehran University of Engineering & Technology", bucket: false, suppressed: false, students: 6, signups: 1, active30: 2, features: { offers_claimed: feat(1, 1), redemptions: feat(1, 2), ai_chat: feat(1, 1) } },
    { key: "u-iobm", label: "IoBM", name: "Institute of Business Management", bucket: false, suppressed: false, students: 5, signups: 1, active30: 1, features: { offers_claimed: feat(1, 1), redemptions: feat(1, 1), ai_chat: feat(0, 0) } },
    { key: "u-ned", label: "NED", name: "NED University", bucket: false, suppressed: true, students: null, signups: null, active30: null, features: { offers_claimed: null, redemptions: null, ai_chat: null } },
    { key: "unmatched", label: "unmatched names", name: "unmatched names", bucket: true, suppressed: true, students: null, signups: null, active30: null, features: { offers_claimed: null, redemptions: null, ai_chat: null } },
  ] : [
    { key: "Karachi", label: "Karachi", name: "Karachi", bucket: false, suppressed: false, students: 5, signups: 1, active30: 1, features: { offers_claimed: feat(1, 1), redemptions: feat(1, 1), ai_chat: feat(0, 0) } },
    { key: "karachi_old_default", label: "Karachi (old default, unconfirmed)", name: "Karachi (old default, unconfirmed)", bucket: true, suppressed: true, students: null, signups: null, active30: null, features: { offers_claimed: null, redemptions: null, ai_chat: null } },
  ],
  unplaced: filter ? null : { label: "can't be placed (account deleted since, or not a student)", features: { offers_claimed: 0, redemptions: 1, ai_chat: 0 } },
  totals: { students: 15, signups: 2, active30: 3, features: { offers_claimed: feat(2, 2), redemptions: feat(2, 4), ai_chat: feat(1, 1) } },
  quality: { students: 15, universityNone: 1, universityUnmatched: 1, cityNotSet: 1, cityOther: 1, cityOldDefault: 1, otherCities: [{ raw: "Dubai", count: 6 }], definitions: { universityNone: "a", universityUnmatched: "b", cityNotSet: "c", cityOther: "d", cityOldDefault: "e" } },
});

beforeEach(() => {
  jest.resetAllMocks();
  analyticsApi.adminMetrics.mockImplementation(async (q) => METRICS(q.university ? { university: q.university, city: null, label: "MUET", students: 6 } : null));
  analyticsApi.breakdown.mockImplementation(async (q) => BD(q.by, q.university ? { university: q.university, label: "MUET", students: 6 } : null));
});

test("filter by university: every student figure asked again with the filter, the chip says so, brand figures say not filtered; the chip clears it", async () => {
  render(<AdminHome go={() => {}} pages={["universities"]} />);
  const uni = await screen.findByRole("combobox", { name: "filter by university" });
  await waitFor(() => expect([...uni.options].map((o) => o.textContent)).toContain("MUET, Mehran University of Engineering & Technology"));
  expect([...uni.options].map((o) => o.textContent)).toContain("(unmatched names)");
  const city = screen.getByRole("combobox", { name: "filter by student's city" });
  expect([...city.options].map((o) => o.textContent)).toContain("(Karachi (old default, unconfirmed))");
  fireEvent.change(uni, { target: { value: "u-muet" } });
  await waitFor(() => expect(analyticsApi.adminMetrics).toHaveBeenLastCalledWith({ preset: "30d", university: "u-muet" }));
  await waitFor(() => expect(analyticsApi.breakdown).toHaveBeenCalledWith({ by: "university", preset: "30d", university: "u-muet" }));
  expect(await screen.findByText(/filtered: MUET, Mehran University/)).toBeInTheDocument();
  expect(await screen.findByText(/only MUET \(6 students\)/)).toBeInTheDocument();
  const brands = document.querySelector('[data-kpi="approvedBrands"]');
  expect(within(brands).getByText("not filtered (about brands, not students)")).toBeInTheDocument();
  expect(screen.getByText(/not filtered: everything waiting/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /clear the filter/ }));
  await waitFor(() => expect(analyticsApi.adminMetrics).toHaveBeenLastCalledWith({ preset: "30d" }));
  expect(screen.queryByText(/filtered: MUET/)).toBeNull();
});

test("the breakdown: data quality first, then the table; fewer than 5 students shows –; since 30 Nov; can't be placed and totals", async () => {
  const go = jest.fn();
  render(<AdminHome go={go} pages={["universities"]} />);
  const table = await screen.findByRole("table", { name: "students by university" });
  const section = document.querySelector('[data-section="breakdown"]');
  const quality = within(section).getByRole("heading", { level: 3, name: "data quality" });
  expect(quality.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(section).getByText(/Dubai \(6\)/)).toBeInTheDocument();
  const muet = table.querySelector('[data-row="u-muet"]');
  expect(within(muet).getByText("MUET")).toBeInTheDocument();
  expect(muet.querySelector("th").getAttribute("title")).toBe("Mehran University of Engineering & Technology");
  const ned = table.querySelector('[data-row="u-ned"]');
  expect(within(ned).getAllByLabelText("fewer than 5 students").length).toBeGreaterThanOrEqual(3);
  expect(within(ned).queryByText(/\d/)).toBeNull();
  expect(within(table).getAllByText("since 30 Nov")).toHaveLength(2);
  expect(within(table).getByText("can't be placed (account deleted since, or not a student)")).toBeInTheDocument();
  // AI chat: the days (1 day), the student count under it; numbers in their own right-aligned cells
  const aiCell = muet.querySelectorAll("td")[5];
  expect(aiCell.textContent).toBe("1 day1 student");
  expect(aiCell).toHaveClass("am-bd-num");
  expect(within(table).getByRole("columnheader", { name: /feature use in the range/ })).toBeInTheDocument();
  fireEvent.click(within(table.querySelector('[data-row="unmatched"]')).getByRole("button", { name: "match names" }));
  expect(go).toHaveBeenCalledWith("universities");
});

test("by city (student's city) and by campus city", async () => {
  render(<AdminHome go={() => {}} pages={[]} />);
  await screen.findByRole("table", { name: "students by university" });
  fireEvent.click(screen.getByRole("button", { name: "by city" }));
  await waitFor(() => expect(analyticsApi.breakdown).toHaveBeenLastCalledWith({ by: "city", preset: "30d" }));
  expect(await screen.findByRole("table", { name: "students by student's city" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "by campus city" }));
  await waitFor(() => expect(analyticsApi.breakdown).toHaveBeenLastCalledWith({ by: "campus_city", preset: "30d" }));
});

test("CSV for each table: the rows, – for small rows, can't be placed, totals, definitions", async () => {
  render(<AdminHome go={() => {}} pages={[]} />);
  fireEvent.click(await screen.findByRole("button", { name: "export students by university as csv" }));
  const [name, rows] = downloadCsv.mock.calls[0];
  expect(name).toBe("tdc-students-by-university-2026-11-01-to-2026-11-30.csv");
  expect(rows.find((r) => r[0] === "MUET")).toEqual(["MUET", "Mehran University of Engineering & Technology", 6, 1, 2, 1, 1, 1, 2, 1, 1]);
  expect(rows.find((r) => r[0] === "NED").slice(2)).toEqual(["–", "–", "–", "–", "–", "–", "–", "–", "–"]);
  expect(rows.some((r) => r[0] === "total" && r[2] === 15)).toBe(true);
  expect(rows.some((r) => r[0] === "can't be placed (account deleted since, or not a student)")).toBe(true);
  expect(rows.find((r) => /offers claimed \(since 30 Nov\): students/.test(r.join("|")))).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "by city" }));
  fireEvent.click(await screen.findByRole("button", { name: "export students by student's city as csv" }));
  expect(downloadCsv.mock.calls[1][0]).toBe("tdc-students-by-city-2026-11-01-to-2026-11-30.csv");
});
