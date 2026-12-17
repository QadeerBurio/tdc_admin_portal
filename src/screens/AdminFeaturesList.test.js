// feat/features-page (owner, 17 Dec 2026): the Features page is easy to read: every feature as a row grouped by area,
// with what it does in plain words and an on / partly on / off status; search and a filter (on / off / by role); a row
// opens the detail card (where it is on, the role switches) and the accounts list. Organizers have their own switch.
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import AdminFeatures, { statusOf } from "./AdminFeatures";
import featuresApi from "../services/featuresApi";

jest.mock("react-router-dom", () => ({ useNavigate: () => () => {} }));
jest.mock("../services/featuresApi", () => ({ __esModule: true, default: { flags: jest.fn(), list: jest.fn(), setState: jest.fn(), setDefault: jest.fn() } }));

const on = { enabled: true, set: false, reason: null, setAt: null, setBy: null };
const base = (flag, label, roles, defaults = {}, extra) => ({ flag, label, roles, killed: false, railway: "", railwayIdCount: 0, adminAccessCount: 0, forcedOffCount: 0, defaults, launch: null, ...extra });
const EVENT = base("eventCreatorV1", "Event Creator", ["brand", "employee", "organizer"], { brand: on, employee: on, organizer: on });
const STORE = base("storeConnectV1", "Store Connect", ["brand"], { brand: on });
const RESUME = base("resumeV2", "Resume v2", ["student"], {}, { launch: { by: "launchV2", onForStudents: true } });
const VOTING = base("confessionsVoting", "Confession voting (auto-hide only)", ["student"]);
const LOYALTY = base("loyaltyV2", "Loyalty", ["brand", "student"], { brand: on, student: { ...on, enabled: false, set: true } });
const KILLED = base("surplusBoxes", "Surprise Box", ["brand", "student"], { brand: on, student: on }, { killed: true });
const FLAGS = [RESUME, VOTING, EVENT, STORE, LOYALTY, KILLED];

beforeEach(() => {
  jest.clearAllMocks();
  featuresApi.list.mockResolvedValue({ accounts: [], total: 0 });
  featuresApi.flags.mockResolvedValue(FLAGS);
});
const rows = () => within(screen.getByTestId("feature-list")).getAllByRole("button");

test("status in plain words", () => {
  expect(statusOf(EVENT)).toMatchObject({ on: "all", text: "on for brands, employers and organizers" });
  expect(statusOf(RESUME)).toMatchObject({ on: "all", text: "on for students (via launch)" });
  expect(statusOf(VOTING)).toMatchObject({ on: "none", text: "off" });
  expect(statusOf(LOYALTY)).toMatchObject({ on: "some", text: "on for brands" });
  expect(statusOf(KILLED)).toMatchObject({ on: "none", text: "off for everyone (Railway kill switch)" });
  expect(statusOf({ ...VOTING, adminAccessCount: 2 })).toMatchObject({ on: "some", text: "off, on for 2 accounts" });
  expect(statusOf({ ...VOTING, railway: "on" })).toMatchObject({ on: "all", text: "on for everyone (Railway)" });
});

test("every feature as a row, grouped by area, with what it does", async () => {
  render(<AdminFeatures />);
  const list = await screen.findByTestId("feature-list", {}, { timeout: 5000 });
  expect(rows()).toHaveLength(6);
  for (const area of ["Resume", "Rewards & brands", "Events"]) expect(within(list).getByText(area)).toBeInTheDocument();
  expect(within(list).getByText("Confessions & community")).toBeInTheDocument();
  expect(within(list).getByText(/Event Creator: brands, employers and organizers create and publish their own events/)).toBeInTheDocument();
  const ev = list.querySelector('[data-flag="eventCreatorV1"]');
  expect(within(ev).getByText("on")).toBeInTheDocument();
  expect(within(list.querySelector('[data-flag="confessionsVoting"]')).getByText("off")).toBeInTheDocument();
  expect(within(list.querySelector('[data-flag="loyaltyV2"]')).getByText("partly on")).toBeInTheDocument();
});

test("search and filter", async () => {
  render(<AdminFeatures />);
  await screen.findByTestId("feature-list", {}, { timeout: 5000 });
  fireEvent.change(screen.getByLabelText("search features"), { target: { value: "shopify" } });
  expect(rows().map((b) => b.dataset.flag)).toEqual(["storeConnectV1"]);
  fireEvent.change(screen.getByLabelText("search features"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: /^off/ }));
  expect(rows().map((b) => b.dataset.flag).sort()).toEqual(["confessionsVoting", "surplusBoxes"]);
  fireEvent.click(screen.getByRole("button", { name: /^organizers/ }));
  expect(rows().map((b) => b.dataset.flag)).toEqual(["eventCreatorV1"]);
  fireEvent.change(screen.getByLabelText("search features"), { target: { value: "zzz" } });
  expect(screen.getByText("no feature matches")).toBeInTheDocument();
});

test("a row opens the feature: what it does, where it is on, a switch per role (organizers too)", async () => {
  render(<AdminFeatures />);
  await screen.findByTestId("feature-list", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("feature-list").querySelector('[data-flag="eventCreatorV1"]'));
  expect(screen.getByTestId("feature-what")).toHaveTextContent("Event Creator: brands, employers and organizers create and publish their own events.");
  expect(screen.getAllByText("on for brands, employers and organizers").length).toBeGreaterThan(0);
  for (const who of ["brands", "employers", "organizers"]) {
    expect(screen.getByRole("switch", { name: new RegExp(`Event Creator: default for all ${who} on`) })).toHaveAttribute("aria-checked", "true");
  }
  fireEvent.click(screen.getByRole("switch", { name: /Event Creator: default for all organizers/ }));
  expect(screen.getByText("turn off Event Creator for every organizer")).toBeInTheDocument();
});
