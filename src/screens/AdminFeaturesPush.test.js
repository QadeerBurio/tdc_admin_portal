// Push switches on the features page (owner, 15 Dec 2026): every push flag has a role switch (server: defaults[role] with
// push: true), on by default. Off means "Railway decides", as before the switch existed; turning one on or off asks for a reason (kept in
// the admin log) and saves the role's default; who / when / why is shown. pushTargeting has an admins switch (on by
// default) and a students one.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AdminFeatures from "./AdminFeatures";
import featuresApi from "../services/featuresApi";

jest.mock("react-router-dom", () => ({ useNavigate: () => () => {} }), { virtual: true });
jest.mock("../services/featuresApi", () => ({ __esModule: true, default: { flags: jest.fn(), list: jest.fn(), setState: jest.fn(), setDefault: jest.fn() } }));

const base = (flag, label, roles, defaults, extra) => ({ flag, label, roles, killed: false, railway: "", railwayIdCount: 0, adminAccessCount: 0, forcedOffCount: 0, defaults, launch: null, ...extra });
const off = { enabled: null, set: false, reason: null, setAt: null, setBy: null, push: true };
const DROPS = base("placePushDrops", "Daily drop by place", ["student"], { student: off });
const TARGETING = base("pushTargeting", "Push targeting", ["admin", "student"], { student: off, admin: { ...off, enabled: true } });
const PROMOTE = base("brandPromoteV1", "Promote my offer", ["brand"], { brand: { enabled: true, set: true, reason: "pilot with 3 brands", setAt: "2026-12-14T10:00:00.000Z", setBy: { id: "a1", name: "Ayesha Admin" }, push: true } });

beforeEach(() => {
  jest.clearAllMocks();
  featuresApi.list.mockResolvedValue({ accounts: [], total: 0 });
  featuresApi.setDefault.mockResolvedValue({ changed: true });
});

const typeReason = (text) => fireEvent.change(screen.getByLabelText(/reason/), { target: { value: text } });

test("a push switch turned off: unchecked, 'off: Railway decides'", async () => {
  featuresApi.flags.mockResolvedValue([DROPS]);
  render(<AdminFeatures />);
  const sw = await screen.findByRole("switch", { name: /Daily drop by place: default for all students/ }, { timeout: 5000 });
  expect(sw).toHaveAttribute("aria-checked", "false");
  expect(screen.getByText("off: Railway decides")).toBeInTheDocument();
  expect(screen.getByText(/Off: the Railway rules decide, as before this switch/)).toBeInTheDocument();
});

test("turning a push switch on asks for a reason, then saves the students' default", async () => {
  featuresApi.flags.mockResolvedValue([DROPS]);
  render(<AdminFeatures />);
  fireEvent.click(await screen.findByRole("switch", { name: /Daily drop by place: default for all students/ }, { timeout: 5000 }));
  expect(screen.getByText("turn on Daily drop by place for every student")).toBeInTheDocument();
  typeReason("drops by city for everyone");
  fireEvent.click(screen.getByRole("button", { name: "turn on for every student" }));
  await waitFor(() => expect(featuresApi.setDefault).toHaveBeenCalledWith("placePushDrops", true, "drops by city for everyone", "student"));
});

test("pushTargeting: an admins switch (on by default) and a students one; admins off says back to Railway", async () => {
  featuresApi.flags.mockResolvedValue([TARGETING]);
  render(<AdminFeatures />);
  const admins = await screen.findByRole("switch", { name: /Push targeting: default for all admins/ }, { timeout: 5000 });
  expect(admins).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText("on by default")).toBeInTheDocument();
  expect(screen.getByRole("switch", { name: /Push targeting: default for all students/ })).toHaveAttribute("aria-checked", "false");
  fireEvent.click(admins);
  expect(screen.getByText(/Back to the Railway rules for every admin, as before this switch/)).toBeInTheDocument();
  typeReason("admin tools by Railway only");
  fireEvent.click(screen.getByRole("button", { name: "turn off for every admin" }));
  await waitFor(() => expect(featuresApi.setDefault).toHaveBeenCalledWith("pushTargeting", false, "admin tools by Railway only", "admin"));
});

test("a brand push switch on: who, when and why", async () => {
  featuresApi.flags.mockResolvedValue([PROMOTE]);
  render(<AdminFeatures />);
  expect(await screen.findByRole("switch", { name: /Promote my offer: default for all brands on/ }, { timeout: 5000 })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText(/set on by Ayesha Admin on 14 Dec 2026: “pilot with 3 brands”/)).toBeInTheDocument();
});

test("at deploy every push switch is on by default; turning one off asks for a reason and says back to Railway", async () => {
  const onByDefault = { enabled: true, set: false, reason: null, setAt: null, setBy: null, push: true };
  featuresApi.flags.mockResolvedValue([base("pushReachV1", "Push reach", ["student"], { student: onByDefault })]);
  render(<AdminFeatures />);
  const sw = await screen.findByRole("switch", { name: /Push reach: default for all students on/ }, { timeout: 5000 });
  expect(sw).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText("on by default")).toBeInTheDocument();
  fireEvent.click(sw);
  expect(screen.getByText(/Back to the Railway rules for every student, as before this switch/)).toBeInTheDocument();
  typeReason("pause the soft ask");
  fireEvent.click(screen.getByRole("button", { name: "turn off for every student" }));
  await waitFor(() => expect(featuresApi.setDefault).toHaveBeenCalledWith("pushReachV1", false, "pause the soft ask", "student"));
});
