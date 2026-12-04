// Event Creator Phase 3b (flag eventPaidV1): payments for the owner and managers only (never check-in staff), the
// editor's price and payment card (only when the server answers /paid), the required refund policy in the preview,
// verify / reject / screenshot / refunds on the payments page, and the admin disputes, open refunds and cap lift.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import api from "../../services/api";
import { AuthContext } from "../../context/AuthContext";
import EventCreator, { menuFor } from "./EventCreator";
import EventEditor, { EventPreview } from "./EventEditor";
import Payments from "./Payments";
import { EventDisputes, OpenRefunds, OrganizerApplications } from "../AdminEventCreator";
import { PAGE_PERMISSIONS } from "../../portal/adminAccess";
import { API_ORIGIN } from "../../config/api";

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
const PAID_EV = { id: "d1", title: "Debate Night", price: 1500, published: { eventId: "e1", live: true }, status: "approved" };
const ROW = { id: "r1", name: "Sara Student", university: "IBA", seats: 1, amount: 1500, method: "easypaisa", transactionId: "TX123", status: "pending", submittedAt: "2026-12-05T10:00:00Z", hasProof: true, refund: { status: "none" } };
const asOwner = (user = { role: "organizer" }) => (ui) => render(<AuthContext.Provider value={{ user, logout: jest.fn() }}>{ui}</AuthContext.Provider>);
beforeEach(() => { jest.resetAllMocks(); mockPath = ""; mockParams = {}; localStorage.clear(); });

test("the menu: payments for the owner and managers of a paid workspace, never for check-in staff", () => {
  const keys = (role, team, paid) => menuFor(role, team, paid).map((i) => i[0]);
  expect(keys("owner", true, true)).toContain("payments");
  expect(keys("manager", true, true)).toContain("payments");
  expect(keys("checkin", true, true)).toEqual(["checkin"]);
  expect(keys("owner", false, true)).toContain("payments");
  expect(keys("owner", true, false)).not.toContain("payments");
  expect(keys("owner", true)).not.toContain("payments");
});

test("check-in staff of a paid workspace never reach payments (and no payments API call)", async () => {
  mockPath = "payments";
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me" ? { memberships: [{ role: "checkin", draftIds: ["d1"], paid: true, workspace: ws() }], canApply: true, team: true } : { items: [] } }));
  asOwner()(<EventCreator />);
  expect(await screen.findByText((_, el) => el?.getAttribute?.("data-navigate") === "/event-creator/check-in")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /payments/ })).toBeNull();
  expect(api.get.mock.calls.map((c) => c[0]).some((u) => /payments/.test(u))).toBe(false);
});

test("an owner with eventPaidV1 gets the payments page; without it the path goes home", async () => {
  mockPath = "payments";
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me" ? { memberships: [{ role: "owner", paid: true, workspace: ws() }], canApply: true, team: true } : url.endsWith("/events") ? { items: [PAID_EV] } : { items: [], counts: {} } }));
  const { unmount } = asOwner()(<EventCreator />);
  expect(await screen.findByRole("heading", { name: "payments" })).toBeInTheDocument();
  unmount();
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/me" ? { memberships: [{ role: "owner", paid: false, workspace: ws() }], canApply: true, team: true } : { items: [] } }));
  asOwner()(<EventCreator />);
  expect(await screen.findByText((_, el) => el?.getAttribute?.("data-navigate") === "/event-creator")).toBeInTheDocument();
});

const editorGets = (paid) => (url) => {
  if (url === "/organizer/meta") return Promise.resolve({ data: { categories: [{ key: "General", name: "General", detailFields: [] }], questionTypes: ["text"], contentRules: [] } });
  if (url === "/organizer/workspaces/w1/paid") return paid ? Promise.resolve({ data: paid }) : Promise.reject({ response: { status: 404 } });
  return Promise.resolve({ data: {} });
};

test("editor: no price card while the flag is off (the server answers 404); the body has no paid fields", async () => {
  api.get.mockImplementation(editorGets(null));
  api.post.mockResolvedValue({ data: { draft: { id: "d9" } } });
  render(<EventEditor wid="w1" />);
  expect(await screen.findByText(/free events only/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/ticket price/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  const body = api.post.mock.calls[0][1];
  expect(body).not.toHaveProperty("fee");
  expect(body).not.toHaveProperty("paymentAccounts");
});

test("editor: with the flag, a price opens accounts + the required refund policy and contact; the cap hint shows", async () => {
  api.get.mockImplementation(editorGets({ caps: { capped: true, maxPrice: 3000, maxSeats: 100, eventsNeeded: 3, completedEvents: 1 } }));
  api.post.mockResolvedValue({ data: { draft: { id: "d9" } } });
  render(<EventEditor wid="w1" />);
  const price = await screen.findByLabelText(/ticket price/);
  expect(screen.getByText(/up to PKR 3,000 a ticket and 100 paid seats/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/refund policy/)).toBeNull();
  fireEvent.change(price, { target: { value: "1500" } });
  fireEvent.click(screen.getByRole("button", { name: "add a payment account" }));
  fireEvent.change(screen.getByLabelText(/mobile number/), { target: { value: "03001234567" } });
  fireEvent.change(screen.getByLabelText("account title"), { target: { value: "IBA Debating" } });
  fireEvent.change(screen.getByLabelText(/refund policy/), { target: { value: "Full refund if the event is cancelled, within 7 days." } });
  fireEvent.change(screen.getByLabelText(/refund contact/), { target: { value: "0300 1234567 (WhatsApp)" } });
  expect(screen.getByLabelText("student app preview")).toHaveTextContent("PKR 1,500");
  expect(screen.getByLabelText("student app preview")).toHaveTextContent("Full refund if the event is cancelled");
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  const body = api.post.mock.calls[0][1];
  expect(body.fee).toEqual({ amount: 1500, currency: "PKR" });
  expect(body.paymentAccounts).toEqual([{ method: "easypaisa", accountTitle: "IBA Debating", accountNumber: "03001234567", bankName: "", iban: "" }]);
  expect(body.refundPolicy).toMatch(/Full refund/);
  expect(body.refundContact).toMatch(/WhatsApp/);
});

test("the preview: a free event says free; a paid one shows the price and the refund policy before paying", () => {
  const { rerender } = render(<EventPreview content={{ title: "X", fee: { amount: 0 } }} />);
  expect(screen.getByLabelText("student app preview")).toHaveTextContent("free");
  expect(screen.queryByText(/refund policy/)).toBeNull();
  rerender(<EventPreview content={{ title: "X", fee: { amount: 800 }, refundPolicy: "Refund on cancellation.", refundContact: "refunds@x.pk" }} />);
  expect(screen.getByLabelText("student app preview")).toHaveTextContent("PKR 800");
  expect(screen.getByText("Refund on cancellation.")).toBeInTheDocument();
  expect(screen.getByText("register and pay")).toBeInTheDocument();
});

const payGets = (rows, counts = { pending: 1 }) => (url) => Promise.resolve({ data: url.endsWith("/events") ? { items: [PAID_EV, { id: "d2", title: "Free Talk", price: 0, published: { eventId: "e2" } }] } : { items: rows, counts } });

test("payments: only paid events are listed; verify issues the ticket", async () => {
  api.get.mockImplementation(payGets([ROW]));
  api.post.mockResolvedValue({ data: { payment: { ...ROW, status: "verified" } } });
  render(<Payments wid="w1" />);
  expect(await screen.findByText("Sara Student")).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /Free Talk/ })).toBeNull();
  expect(api.get).toHaveBeenCalledWith("/organizer/workspaces/w1/events/d1/payments", { params: { status: "pending" } });
  fireEvent.click(screen.getByRole("button", { name: "verify" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/events/d1/payments/r1/decide", { action: "verify", reason: undefined }));
});

test("payments: reject needs a reason the student sees", async () => {
  api.get.mockImplementation(payGets([ROW]));
  api.post.mockResolvedValue({ data: {} });
  render(<Payments wid="w1" />);
  fireEvent.click(await screen.findByRole("button", { name: "reject" }));
  const send = screen.getByRole("button", { name: "reject payment" });
  expect(send).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/reason/), { target: { value: "amount doesn't match" } });
  fireEvent.click(send);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/events/d1/payments/r1/decide", { action: "reject", reason: "amount doesn't match" }));
});

test("payments: the screenshot opens only through the short-lived signed link (no public URL in the list)", async () => {
  api.get.mockImplementation(payGets([ROW]));
  api.post.mockResolvedValue({ data: { url: "/api/organizer/proofs/tok.sig", expiresAt: "2026-12-05T10:05:00Z" } });
  render(<Payments wid="w1" />);
  expect(await screen.findByText("Sara Student")).toBeInTheDocument();
  expect(document.querySelector("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "screenshot" }));
  const img = await screen.findByAltText("payment screenshot from Sara Student");
  expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/events/d1/payments/r1/proof-link");
  expect(img.getAttribute("src")).toBe(`${API_ORIGIN}/api/organizer/proofs/tok.sig`);
  expect(screen.getByText(/works for 5 minutes and is logged/)).toBeInTheDocument();
});

test("payments: a cancelled paid event's refunds are marked one by one", async () => {
  api.get.mockImplementation(payGets([{ ...ROW, status: "verified", refund: { status: "refund_pending" } }], { refund_pending: 1 }));
  api.post.mockResolvedValue({ data: {} });
  render(<Payments wid="w1" />);
  fireEvent.click(await screen.findByRole("tab", { name: /refund owed/ }));
  fireEvent.click(await screen.findByRole("button", { name: "mark refunded" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/events/d1/payments/r1/refund", { status: "refunded", note: undefined }));
  expect(screen.queryByRole("button", { name: "verify" })).toBeNull();
});

const DISPUTE = { id: "x1", reason: "not_refunded", reasonLabel: "not refunded", details: "", status: "open", createdAt: "2026-12-05T10:00:00Z", event: { id: "e1", title: "Debate Night", status: "cancelled", price: 1500, refundContact: "0300" }, workspace: { id: "w1", name: "IBA Debating Society", status: "active" }, student: { name: "Sara Student", university: "IBA" }, payment: { status: "verified", amount: 1500, method: "easypaisa", hasProof: true, refund: "refund_pending" } };

test("admin disputes: a decision needs a note; uphold can pause the workspace; the screenshot is a logged link", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/organizer/admin/disputes" ? { items: [DISPUTE] } : { dispute: { ...DISPUTE, student: { ...DISPUTE.student, email: "sara@iba.edu.pk" }, payment: { ...DISPUTE.payment, transactionId: "TX123" }, upheldForWorkspace: 0 } } }));
  api.post.mockImplementation((url) => Promise.resolve({ data: url.endsWith("/proof-link") ? { url: "/api/organizer/proofs/a.b" } : { dispute: DISPUTE } }));
  render(<EventDisputes />);
  fireEvent.click(await screen.findByText("Debate Night"));
  expect(await screen.findByText("TX123")).toBeInTheDocument();
  expect(document.querySelector("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /view the payment screenshot/ }));
  expect(await screen.findByAltText("the student's payment screenshot")).toHaveAttribute("src", `${API_ORIGIN}/api/organizer/proofs/a.b`);
  expect(api.post).toHaveBeenCalledWith("/organizer/admin/disputes/x1/proof-link");
  const uphold = screen.getByRole("button", { name: "uphold" });
  expect(uphold).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/note/), { target: { value: "No refund after 3 weeks" } });
  fireEvent.click(screen.getByLabelText(/pause the organizer/));
  fireEvent.click(uphold);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/admin/disputes/x1/decide", { outcome: "upheld", note: "No refund after 3 weeks", pause: true }));
});

test("admin open refunds: cancelled paid events with refunds owed", async () => {
  api.get.mockResolvedValue({ data: { items: [{ eventId: "e1", title: "Debate Night", workspace: "IBA Debating Society", open: 3, amount: 4500, refundContact: "0300", oldest: "2026-12-01T10:00:00Z" }], total: 3 } });
  render(<OpenRefunds />);
  expect(await screen.findByText("Debate Night")).toBeInTheDocument();
  expect(screen.getByText("PKR 4,500")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/organizer/admin/refunds");
});

test("admin: lifting a workspace's paid cap needs a logged reason", async () => {
  api.get.mockResolvedValue({ data: { items: [{ ...ws(), owner: null, documents: [], verification: { method: "document" }, createdAt: "2026-11-01T00:00:00Z", paidCap: { lifted: false } }] } });
  api.post.mockResolvedValue({ data: { caps: {} } });
  render(<OrganizerApplications />);
  fireEvent.click(await screen.findByText("IBA Debating Society"));
  const lift = await screen.findByRole("button", { name: "lift the cap" });
  expect(lift).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/reason to lift the cap/), { target: { value: "Known society, 5 years of events" } });
  fireEvent.click(lift);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/admin/workspaces/w1/paid-cap", { lifted: true, reason: "Known society, 5 years of events" }));
});

test("admin pages need events.review", () => {
  expect(PAGE_PERMISSIONS.event_disputes).toBe("events.review");
  expect(PAGE_PERMISSIONS.event_refunds).toBe("events.review");
});
