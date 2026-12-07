// Event Creator portal (Phase 1): who sees what at /event-creator, the apply form, and the registrations table
// (names, universities, ticket status: no contact columns).
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import api from "../../services/api";
import { AuthContext } from "../../context/AuthContext";
import EventCreator from "./EventCreator";
import { Registrations } from "./ecScreens";

let mockPath = "";
jest.mock("react-router-dom", () => {
  const R = require("react");
  const Route = () => null;
  const Routes = ({ children }) => {
    const list = R.Children.toArray(children);
    const hit = list.find((c) => (mockPath === "" ? c.props.index : c.props.path === mockPath)) || null;
    return hit ? hit.props.element : null;
  };
  return { Routes, Route, Navigate: () => null, useNavigate: () => jest.fn(), useLocation: () => ({ pathname: `/event-creator${mockPath ? `/${mockPath}` : ""}`, search: "" }), useParams: () => ({}), Link: ({ to, children, ...p }) => R.createElement("a", { href: to, ...p }, children) };
}, { virtual: true });
jest.mock("../../services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));
jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn(), defaults: { headers: { common: {} } } } }));
jest.mock("../../portal/UniversitySelect", () => ({ __esModule: true, default: ({ id, value, onChange }) => require("react").createElement("button", { type: "button", id, onClick: () => onChange("Institute of Business Administration", { id: "64b000000000000000000001" }) }, value || "pick university") }));
jest.mock("../../portal/assets/tdc-logo-ink.png", () => "logo.png", { virtual: true });

const wrap = (role = "organizer") => render(<AuthContext.Provider value={{ user: { role }, logout: jest.fn() }}><EventCreator /></AuthContext.Provider>);
const ws = (status, extra = {}) => ({ id: "w1", name: "IBA Debating Society", type: "university_society", universityName: "IBA", city: "Karachi", status, reason: "", verification: { method: "university_email", universityEmail: "p@iba.edu.pk", documents: 0 }, createdAt: "2026-12-01T00:00:00Z", ...extra });
beforeEach(() => { jest.resetAllMocks(); mockPath = ""; localStorage.clear(); });

test("workspace loading uses the shared portal loader", () => {
  api.get.mockReturnValue(new Promise(() => {}));
  wrap();
  const loader = screen.getByRole("status");
  expect(loader.closest("[data-portal-loading]")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "tdc." })).toBeInTheDocument();
  expect(screen.queryByRole("banner")).toBeNull();
});

test("the flag is off for this account: 'not open yet', nothing else", async () => {
  api.get.mockRejectedValue({ response: { status: 404 } });
  wrap("brand");
  expect(await screen.findByText("the events portal isn't open for your account yet")).toBeInTheDocument();
  expect(screen.getByText("back to your brand portal")).toBeInTheDocument();
});

test("no membership: Apply for Events access sends only the Events fields", async () => {
  api.get.mockResolvedValue({ data: { memberships: [], canApply: true } });
  api.post.mockResolvedValue({ data: { workspace: { id: "w9" } } });
  wrap("brand");
  expect(await screen.findByRole("heading", { name: /apply for events access/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("organizer / organization name"), { target: { value: "Brand Events" } });
  fireEvent.change(screen.getByLabelText("type"), { target: { value: "company" } });
  fireEvent.change(screen.getByLabelText("phone"), { target: { value: "03001234567" } });
  fireEvent.change(screen.getByLabelText("city"), { target: { value: "Lahore" } });
  fireEvent.click(screen.getByLabelText("my official university e-mail"));
  fireEvent.change(screen.getByLabelText("official university e-mail"), { target: { value: "x@lums.edu.pk" } });
  fireEvent.click(screen.getByRole("button", { name: "send application" }));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  expect(api.post.mock.calls[0][0]).toBe("/organizer/request-access");
  expect(api.post.mock.calls[0][1]).toEqual({ organizationName: "Brand Events", type: "company", phone: "03001234567", city: "Lahore", verificationMethod: "university_email", universityEmail: "x@lums.edu.pk" });
});

test("a pending application: its status, no portal", async () => {
  api.get.mockResolvedValue({ data: { memberships: [{ role: "owner", workspace: ws("pending") }], canApply: false } });
  wrap();
  expect(await screen.findByText("in review")).toBeInTheDocument();
  expect(screen.getByText(/tdc is reviewing your application/)).toBeInTheDocument();
  expect(screen.queryByText("create event")).toBeNull();
});

test("a rejected application shows the reason", async () => {
  api.get.mockResolvedValue({ data: { memberships: [{ role: "owner", workspace: ws("rejected", { reason: "We couldn't verify the society" }) }], canApply: true } });
  wrap();
  expect(await screen.findByText("not approved")).toBeInTheDocument();
  expect(screen.getByText("We couldn't verify the society")).toBeInTheDocument();
});

test("an active workspace: the portal and its dashboard", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me"
    ? { memberships: [{ role: "owner", workspace: ws("active") }], canApply: true }
    : { workspace: ws("active"), upcoming: [{ eventId: "e1", draftId: "d1", title: "Intro to Public Speaking", date: "Sat, 12 Dec 2026, 6:00 pm", seatsTaken: 3, seatsLeft: 7 }], inReview: [], changesRequested: 0, totals: { registrations: 3, seatsLeft: 7, liveEvents: 1, drafts: 0 }, activity: [{ action: "event.published", at: "2026-12-04T10:00:00Z", actorKind: "admin" }] } }));
  wrap();
  expect(await screen.findByText("Intro to Public Speaking")).toBeInTheDocument();
  expect(screen.getByText("upcoming events")).toBeInTheDocument();
  expect(screen.getByText("event published")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/organizer/workspaces/w1/dashboard");
});

test("registrations: name, university, time, seats, ticket; no contact columns", async () => {
  api.get.mockImplementation((url) => {
    if (url.endsWith("/events")) return Promise.resolve({ data: { items: [{ id: "d1", title: "Intro to Public Speaking", published: { eventId: "e1" }, cancel: { status: "none" } }] } });
    if (url.endsWith("/registrations")) return Promise.resolve({ data: { items: [{ id: "r1", name: "Sara Student", university: "IBA", registeredAt: "2026-12-04T10:00:00Z", seats: 1, ticketStatus: "valid", answers: { why: "to speak" } }], total: 1, page: 1, pages: 1, limit: 25, questions: [{ key: "why", label: "Why join?" }] } });
    return Promise.resolve({ data: { views: 12, saves: null, registrations: 1, seatsLeft: 9 } });
  });
  render(<Registrations wid="w1" />);
  expect(await screen.findByText("Sara Student")).toBeInTheDocument();
  const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
  expect(headers).toEqual(["name", "university", "registered (Karachi)", "seats", "ticket", "answers"]);
  expect(headers.join(" ")).not.toMatch(/mail|phone|whatsapp|student id|payment/i);
  fireEvent.click(screen.getByRole("button", { name: "view" }));
  expect(await screen.findByText("to speak")).toBeInTheDocument();
  expect(screen.getByText("views")).toBeInTheDocument();
  expect(screen.queryByText("saves")).toBeNull(); // not stored on the server yet: hidden
});

test("stats: the saves card appears once the server counts saves", async () => {
  api.get.mockImplementation((url) => {
    if (url.endsWith("/events")) return Promise.resolve({ data: { items: [{ id: "d1", title: "Intro to Public Speaking", published: { eventId: "e1" }, cancel: { status: "none" } }] } });
    if (url.endsWith("/registrations")) return Promise.resolve({ data: { items: [], total: 0, page: 1, pages: 1, limit: 25, questions: [] } });
    return Promise.resolve({ data: { views: 12, saves: 4, registrations: 0, seatsLeft: 10 } });
  });
  render(<Registrations wid="w1" />);
  expect(await screen.findByText("saves")).toBeInTheDocument();
});

test("create event: the audience (Phase 2): University needs a directory university and sends its id", async () => {
  mockPath = "events/new";
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me"
    ? { memberships: [{ role: "owner", workspace: ws("active") }], canApply: true }
    : { categories: [{ name: "General", detailFields: [] }], questionTypes: ["text"], contentRules: ["free events only"], checklist: [] } }));
  api.post.mockResolvedValue({ data: { draft: { id: "d9", status: "draft", content: {} } } });
  wrap();
  expect(await screen.findByRole("radio", { name: "public" })).toBeChecked();
  expect(screen.getByText(/All Events: every student/)).toBeInTheDocument(); // the preview
  fireEvent.change(screen.getByLabelText("title"), { target: { value: "Debate Night" } });
  fireEvent.click(screen.getByRole("radio", { name: "university" }));
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  expect(await screen.findByText("Choose the university from the list", { selector: ".alert div" })).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("pick university"));
  expect(screen.getByText(/My Campus: only Institute of Business Administration's students/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  expect(api.post.mock.calls[0][0]).toBe("/organizer/workspaces/w1/events");
  expect(api.post.mock.calls[0][1]).toMatchObject({ title: "Debate Night", audience: "university", universityId: "64b000000000000000000001" });
});

test("create event: the preview and the questions card say what is collected and shared (fix/university-match-contact)", async () => {
  mockPath = "events/new";
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me"
    ? { memberships: [{ role: "owner", workspace: ws("active") }], canApply: true }
    : { categories: [{ name: "General", detailFields: [] }], questionTypes: ["text"], contentRules: ["free events only"], checklist: [] } }));
  wrap();
  // the preview: the tdc account's name and university; contact only when the student ticks the box
  expect(await screen.findByText(/students register with their tdc account: name and university\. their phone and e-mail reach you only if they tick "share my contact details with the organizer"\./)).toBeInTheDocument();
  // the questions card: the same, and no contact questions
  expect(screen.getByText(/tdc asks for their name and university \(and an optional student ID only tdc sees\)\. you see names and universities\. a student's phone and e-mail \(the ones on their tdc account\) reach you only if they tick/)).toBeInTheDocument();
  expect(screen.getByText(/don't ask for phone numbers or e-mails in your questions\./)).toBeInTheDocument();
  // the old wording (it said tdc asks for a university e-mail and WhatsApp, and that contact details are never shared) is gone
  expect(screen.queryByText(/university e-mail, WhatsApp/)).toBeNull();
  expect(screen.queryByText(/never contact details/)).toBeNull();
});
