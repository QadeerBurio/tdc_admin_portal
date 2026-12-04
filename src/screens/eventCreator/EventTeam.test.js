// Event Creator Phase 3a (flag eventTeamV1): the menu by role, check-in staff see only check-in, the check-in screen
// (result, counter, undo only for owner / manager), the CSV export button, the daily summary setting, the team page's
// invitation and the invitation link page.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import api from "../../services/api";
import axios from "axios";
import { AuthContext } from "../../context/AuthContext";
import EventCreator, { menuFor } from "./EventCreator";
import { Registrations, Settings } from "./ecScreens";
import CheckIn from "./CheckIn";
import { Team, InvitePage } from "./Team";

let mockPath = "";
let mockParams = {};
jest.mock("react-router-dom", () => {
  const R = require("react");
  const Route = () => null;
  const Routes = ({ children }) => {
    const list = R.Children.toArray(children);
    const hit = list.find((c) => (mockPath === "" ? c.props.index : c.props.path === mockPath)) || list.find((c) => c.props.path === "*") || null;
    return hit ? hit.props.element : null;
  };
  return { Routes, Route, Navigate: ({ to }) => R.createElement("div", { "data-navigate": to }), useNavigate: () => jest.fn(), useLocation: () => ({ pathname: `/event-creator${mockPath ? `/${mockPath}` : ""}`, search: "" }), useParams: () => mockParams, Link: ({ to, children, ...p }) => R.createElement("a", { href: to, ...p }, children) };
}, { virtual: true });
jest.mock("../../services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn(), defaults: { headers: { common: {} } } } }));
jest.mock("../../portal/UniversitySelect", () => ({ __esModule: true, default: () => null }));
jest.mock("../../portal/assets/tdc-logo-ink.png", () => "logo.png", { virtual: true });
jest.mock("html5-qrcode", () => ({ Html5Qrcode: function () { this.start = () => Promise.resolve(); this.stop = () => Promise.resolve(); } }), { virtual: true });

const ws = (extra = {}) => ({ id: "w1", name: "IBA Debating Society", type: "university_society", city: "Karachi", status: "active", verification: { method: "document", documents: 1 }, ...extra });
const EV = { draftId: "d1", eventId: "e1", title: "Debate Night", date: "Sat 6 Dec", startAt: "2026-12-06T13:00:00Z", endAt: "2026-12-06T16:00:00Z", status: "approved", open: true, window: { opensAt: "2026-12-06T10:00:00Z", closesAt: "2026-12-06T22:00:00Z" }, checkedIn: 3, registered: 40 };
beforeEach(() => { jest.resetAllMocks(); mockPath = ""; mockParams = {}; localStorage.clear(); });

test("the menu follows the role; without the flag it's Phase 1's menu", () => {
  const keys = (role, team) => menuFor(role, team).map((i) => i[0]).join();
  expect(keys("checkin", true)).toBe("checkin");
  expect(keys("manager", true)).toBe("dashboard,events,create,registrations,inbox,checkin");
  expect(keys("owner", true)).toBe("dashboard,events,create,registrations,inbox,checkin,team");
  expect(keys("owner", false)).toBe("dashboard,events,create,registrations,inbox");
});

test("check-in staff: only the check-in screen, no registrations, no settings", async () => {
  mockPath = "registrations";
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me" ? { memberships: [{ role: "checkin", draftIds: ["d1"], workspace: ws() }], canApply: true, team: true } : { items: [EV], canUndo: false, canOverride: false } }));
  render(<AuthContext.Provider value={{ user: { role: "organizer" }, logout: jest.fn() }}><EventCreator /></AuthContext.Provider>);
  // the registrations path sends them to check-in (the only route they have)
  expect(await screen.findByText((_, el) => el?.getAttribute?.("data-navigate") === "/event-creator/check-in")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /registrations/ })).toBeNull();
  expect(screen.queryByLabelText("settings")).toBeNull();
  expect(screen.getAllByText("check-in staff").length).toBeGreaterThan(0);
  expect(api.get.mock.calls.map((c) => c[0])).not.toContain("/organizer/workspaces/w1/events/d1/registrations");
});

test("check-in: a typed code → the big green result, the counter moves; staff get no undo", async () => {
  api.get.mockResolvedValue({ data: { items: [EV], canUndo: false, canOverride: false } });
  api.post.mockResolvedValue({ data: { result: "valid", ticket: { name: "Sara Student", university: "IBA", seat: 1, seats: 2, tier: null, code: "TDC-AAAA-2222" }, checkedIn: 4, registered: 40 } });
  const { container } = render(<CheckIn wid="w1" />);
  expect(await screen.findByText("Debate Night")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("ticket code"), { target: { value: "tdc-aaaa-2222" } });
  fireEvent.click(screen.getByRole("button", { name: "check in" }));
  expect(await screen.findByText("valid: let them in")).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/checkin/events/d1/scan", { code: "TDC-AAAA-2222" });
  expect(screen.getByText("Sara Student")).toBeInTheDocument();
  expect(container.querySelector("[data-counter]").textContent).toMatch(/^4 \/ 40 checked in/);
  expect(container.querySelector("[data-result='valid']").style.background).toBeTruthy();
  expect(screen.queryByRole("button", { name: "undo this check-in" })).toBeNull();
});

test("check-in: already checked in shows when and by whom; a manager can undo", async () => {
  api.get.mockResolvedValue({ data: { items: [EV], canUndo: true, canOverride: false } });
  api.post.mockResolvedValueOnce({ data: { result: "already", ticket: { name: "Sara Student", seat: 1, seats: 1, code: "TDC-AAAA-2222" }, checkedInAt: "2026-12-06T13:05:00Z", checkedInBy: "Sami Staff", checkedIn: 4, registered: 40 } });
  render(<CheckIn wid="w1" />);
  await screen.findByText("Debate Night");
  fireEvent.change(screen.getByLabelText("ticket code"), { target: { value: "TDC-AAAA-2222" } });
  fireEvent.click(screen.getByRole("button", { name: "check in" }));
  expect(await screen.findByText("already checked in")).toBeInTheDocument();
  expect(screen.getByText(/by Sami Staff/)).toBeInTheDocument();
  api.post.mockResolvedValueOnce({ data: { success: true, checkedIn: 3, registered: 40 } });
  fireEvent.click(screen.getByRole("button", { name: "undo this check-in" }));
  await waitFor(() => expect(api.post).toHaveBeenLastCalledWith("/organizer/workspaces/w1/checkin/events/d1/undo", { code: "TDC-AAAA-2222" }));
});

test("check-in: wrong event, cancelled and invalid are red and say nothing about the other event", async () => {
  api.get.mockResolvedValue({ data: { items: [EV], canUndo: true, canOverride: false } });
  render(<CheckIn wid="w1" />);
  await screen.findByText("Debate Night");
  for (const [result, title] of [["wrong_event", "wrong event"], ["cancelled", "cancelled ticket"], ["invalid", "not a valid ticket"]]) {
    api.post.mockResolvedValueOnce({ data: { result, checkedIn: 3, registered: 40 } });
    fireEvent.change(screen.getByLabelText("ticket code"), { target: { value: `TDC-${result.length}AAA-2222` } });
    fireEvent.click(screen.getByRole("button", { name: "check in" }));
    expect(await screen.findByText(title)).toBeInTheDocument();
  }
  expect(screen.queryByRole("button", { name: "undo this check-in" })).toBeNull();
});

test("registrations: the export button only with the team flag (owner / manager)", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith("/events") ? { items: [{ id: "d1", title: "Debate Night", published: { live: true } }] } : { items: [], questions: [], pages: 1 } }));
  const { unmount } = render(<Registrations wid="w1" canExport />);
  expect(await screen.findByRole("button", { name: /export CSV/ })).toBeInTheDocument();
  expect(screen.getByText(/only for students who chose to share them/)).toBeInTheDocument();
  unmount();
  render(<Registrations wid="w1" />);
  await screen.findByText("Debate Night");
  expect(screen.queryByRole("button", { name: /export CSV/ })).toBeNull();
});

test("settings: the opt-in daily summary is saved as dailySummary", async () => {
  api.get.mockResolvedValue({ data: { workspace: { ...ws(), contact: { email: "s@x.pk", phone: "03001112222" }, notificationPrefs: { reviewEmails: true, registrationDigest: true, dailySummary: false } } } });
  api.put.mockResolvedValue({ data: {} });
  render(<Settings wid="w1" team />);
  const box = await screen.findByLabelText(/daily registrations summary \(8 pm/);
  expect(box.checked).toBe(false);
  fireEvent.click(box);
  fireEvent.click(screen.getByRole("button", { name: "save" }));
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  expect(api.put.mock.calls[0][1].notificationPrefs).toEqual({ reviewEmails: true, dailySummary: true });
});

test("team: inviting check-in staff needs an event; the invitation is sent with it", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith("/team") ? { members: [], invites: [], limit: 20 } : { items: [{ id: "d1", title: "Debate Night", published: { live: true } }] } }));
  api.post.mockResolvedValue({ data: { invite: { id: "i1", email: "sami@x.pk", role: "checkin" }, inviteUrl: "https://gettdc.pk/event-creator/invite/abc", emailed: true } });
  render(<Team wid="w1" />);
  fireEvent.change(await screen.findByLabelText("e-mail"), { target: { value: "sami@x.pk" } });
  fireEvent.change(screen.getByLabelText("role"), { target: { value: "checkin" } });
  expect(screen.getByRole("button", { name: "send invitation" })).toBeDisabled();
  fireEvent.click(await screen.findByLabelText("Debate Night"));
  fireEvent.click(screen.getByRole("button", { name: "send invitation" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/team/invites", { email: "sami@x.pk", role: "checkin", draftIds: ["d1"] }));
  expect(await screen.findByText(/e-mailed to sami@x.pk/)).toBeInTheDocument();
});

test("the invitation link: signed out without an account → sign up with the invited e-mail; another account → told to switch", async () => {
  mockParams = { token: "tok" };
  axios.get.mockResolvedValue({ data: { invite: { workspace: "IBA Debating Society", role: "manager", email: "manny@x.pk", expiresAt: "2026-12-12T00:00:00Z" }, hasAccount: false } });
  const { unmount } = render(<AuthContext.Provider value={{ user: null, login: jest.fn() }}><InvitePage /></AuthContext.Provider>);
  expect(await screen.findByText("join IBA Debating Society")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "make an account and join" })).toBeInTheDocument();
  expect(localStorage.getItem("tdc.eventCreator.invite")).toBe("tok");
  unmount();
  render(<AuthContext.Provider value={{ user: { email: "other@x.pk", role: "organizer" }, login: jest.fn() }}><InvitePage /></AuthContext.Provider>);
  expect(await screen.findByText(/log in with manny@x.pk to accept/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "accept and join" })).toBeNull();
});

test("the invitation link: expired or cancelled → the server's reason", async () => {
  mockParams = { token: "tok" };
  axios.get.mockRejectedValue({ response: { status: 410, data: { message: "This invitation has expired. Ask the owner for a new one." } } });
  render(<AuthContext.Provider value={{ user: null, login: jest.fn() }}><InvitePage /></AuthContext.Provider>);
  expect(await screen.findByText(/has expired/)).toBeInTheDocument();
  expect(localStorage.getItem("tdc.eventCreator.invite")).toBeNull();
});
