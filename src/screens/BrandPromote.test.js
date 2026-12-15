// Push targeting phase 3: "promote my offer" (src/screens/BrandPromote.js, flag brandPromoteV1 for the brand) and the
// admin "brand requests" tab (src/screens/BrandRequests.js, inside Push campaigns). The server checks everything again.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import BrandPromote, { karachiToday, addDays, countText } from "./BrandPromote";
import BrandRequests from "./BrandRequests";
import brandPromoteApi, { brandRequestsApi } from "../services/brandPromoteApi";
import useFlagsMe from "../portal/useFlagsMe";
import { AdminAccessContext } from "../portal/adminAccess";
import { BRAND_MENU } from "../portal/PortalNav";
import { confirmDialog, toast } from "../portal/kit";
import universitiesApi from "../services/universitiesApi";

// react-router 7 doesn't load under CRA's jest (Home.js is imported for its menu only)
jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn(), useLocation: () => ({ pathname: "/promote" }), Link: () => null, Outlet: () => null, useOutletContext: () => ({}) }), { virtual: true });
jest.mock("../services/brandPromoteApi", () => {
  const brand = { options: jest.fn(), count: jest.fn(), create: jest.fn(), list: jest.fn(), cancel: jest.fn() };
  const admin = { list: jest.fn(), edit: jest.fn(), approve: jest.fn(), decline: jest.fn() };
  return { __esModule: true, default: brand, brandPromoteApi: brand, brandRequestsApi: admin };
});
jest.mock("../services/universitiesApi", () => ({ __esModule: true, default: { search: jest.fn() } }));
jest.mock("../portal/useFlagsMe", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../portal/kit", () => ({ ...jest.requireActual("../portal/kit"), toast: jest.fn(), confirmDialog: jest.fn() }));

const OFFER = { _id: "o1", title: "Two for one coffee", discount: 20, template: { title: "Sample Cafe: 20% off", body: "Two for one coffee. Open tdc to claim it." } };
const OPTIONS = { cities: ["Islamabad", "Lahore"], universities: [{ _id: "u1", name: "Sample Lahore University" }], approved: true, offers: [OFFER], nextAt: null, floor: 50 };
const REQ = (over = {}) => ({ _id: "r1", status: "pending", date: "2026-12-20", offerId: "o1", offerTitle: "Two for one coffee", cities: ["Lahore"], universities: [], title: OFFER.template.title, body: OFFER.template.body, reachable: { reachable: 120, under: null }, declineReason: "", results: null, ...over });
const tomorrow = () => addDays(karachiToday(), 1);

const pick = (id, label) => {
  fireEvent.click(document.getElementById(id));
  fireEvent.mouseDown(screen.getByRole("option", { name: label }));
};

beforeEach(() => {
  jest.resetAllMocks();
  useFlagsMe.mockReturnValue({ brandPromoteV1: true });
  brandPromoteApi.options.mockResolvedValue(OPTIONS);
  brandPromoteApi.list.mockResolvedValue({ items: [] });
  brandPromoteApi.count.mockResolvedValue({ reachable: 120, under: null });
  brandPromoteApi.create.mockResolvedValue(REQ());
  brandPromoteApi.cancel.mockResolvedValue({ ok: true });
  confirmDialog.mockResolvedValue(true);
});

describe("menu", () => {
  test("the brand menu has 'promote my offer' at /promote", () => {
    expect(BRAND_MENU[0].items.find((i) => i[0] === "promote")).toEqual(["promote", "promote my offer", "megaphone", "purple", "/promote"]);
  });
  test("Home shows it only when brandPromoteV1 is on for the brand", () => {
    const { menuFor } = require("./Home");
    const ids = (flags) => menuFor(flags)[0].items.map((i) => i[0]);
    expect(ids({ promote: true })).toContain("promote");
    expect(ids({ promote: false })).not.toContain("promote");
    expect(ids({})).not.toContain("promote");
  });
});

describe("brand: promote my offer", () => {
  test("flag off: a plain message, nothing is loaded", async () => {
    useFlagsMe.mockReturnValue({ brandPromoteV1: false });
    render(<BrandPromote />);
    expect(screen.getByText(/isn't on for your account yet/)).toBeInTheDocument();
    expect(brandPromoteApi.options).not.toHaveBeenCalled();
    expect(brandPromoteApi.list).not.toHaveBeenCalled();
  });

  test("flags not loaded yet: loading, nothing is loaded", () => {
    useFlagsMe.mockReturnValue(null);
    render(<BrandPromote />);
    expect(brandPromoteApi.options).not.toHaveBeenCalled();
  });

  test("the form: the server's cities and universities, date from tomorrow to 30 days, the fixed text as a preview (no text field)", async () => {
    render(<BrandPromote />);
    expect(await screen.findByText("new request")).toBeInTheDocument();
    const preview = screen.getByTestId("promote-preview");
    expect(preview).toHaveTextContent("Sample Cafe: 20% off");
    expect(preview).toHaveTextContent("Two for one coffee. Open tdc to claim it.");
    expect(document.querySelector("textarea")).toBeNull();
    expect(screen.queryByLabelText(/title|message/i)).toBeNull();
    const date = screen.getByLabelText(/^date/);
    expect(date).toHaveAttribute("min", tomorrow());
    expect(date).toHaveAttribute("max", addDays(karachiToday(), 30));
    fireEvent.click(document.getElementById("bp-cities"));
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Islamabad", "Lahore"]);
    expect(screen.getByRole("button", { name: "send request" })).toBeDisabled();
  });

  test("the live count: 'about N students', 'under 50' below the floor", async () => {
    render(<BrandPromote />);
    await screen.findByText("new request");
    pick("bp-cities", "Lahore");
    await waitFor(() => expect(screen.getByTestId("promote-count")).toHaveTextContent("about 120 students can get this push."));
    expect(brandPromoteApi.count).toHaveBeenLastCalledWith({ cities: ["Lahore"], universityIds: [] });
    brandPromoteApi.count.mockResolvedValue({ reachable: null, under: 50 });
    pick("bp-unis", "Sample Lahore University");
    await waitFor(() => expect(screen.getByTestId("promote-count")).toHaveTextContent("under 50 students can get this push."));
    expect(brandPromoteApi.count).toHaveBeenLastCalledWith({ cities: ["Lahore"], universityIds: ["u1"] });
    expect(screen.getByTestId("promote-count")).not.toHaveTextContent(/\d{2,}(?! students)/);
  });

  test("submit: the offer, the audience and the date (no text); then the list reloads", async () => {
    render(<BrandPromote />);
    await screen.findByText("new request");
    pick("bp-cities", "Lahore");
    fireEvent.change(screen.getByLabelText(/^date/), { target: { value: tomorrow() } });
    const send = screen.getByRole("button", { name: "send request" });
    await waitFor(() => expect(send).toBeEnabled());
    brandPromoteApi.list.mockResolvedValue({ items: [REQ()] });
    fireEvent.click(send);
    await waitFor(() => expect(brandPromoteApi.create).toHaveBeenCalledWith({ offerId: "o1", cities: ["Lahore"], universityIds: [], date: tomorrow() }));
    expect(await screen.findByText("waiting for review")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/request sent/), "ok");
  });

  test("a date out of range keeps the button off", async () => {
    render(<BrandPromote />);
    await screen.findByText("new request");
    pick("bp-cities", "Lahore");
    fireEvent.change(screen.getByLabelText(/^date/), { target: { value: karachiToday() } });
    expect(screen.getByRole("button", { name: "send request" })).toBeDisabled();
    expect(screen.getByText("pick a date from tomorrow to 30 days on.")).toBeInTheDocument();
  });

  test("the server refuses (one per 14 days): its message as a toast", async () => {
    brandPromoteApi.create.mockRejectedValue(Object.assign(new Error("One request every 14 days."), { status: 429 }));
    render(<BrandPromote />);
    await screen.findByText("new request");
    pick("bp-cities", "Lahore");
    fireEvent.change(screen.getByLabelText(/^date/), { target: { value: tomorrow() } });
    fireEvent.click(screen.getByRole("button", { name: "send request" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("One request every 14 days.", "bad"));
  });

  test.each([
    [{ nextAt: "2026-12-29T08:00:00.000Z" }, /one request every 14 days\. you can ask again from 29 Dec 2026/],
    [{ approved: false }, /only an approved brand/],
    [{ offers: [] }, /add an active offer first/],
  ])("can't ask now (%o): the reason, no form", async (over, text) => {
    brandPromoteApi.options.mockResolvedValue({ ...OPTIONS, ...over });
    render(<BrandPromote />);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "send request" })).toBeNull();
  });

  test("the list: status, the decline reason, cancel while waiting, counts-only results (hidden under 50)", async () => {
    brandPromoteApi.list.mockResolvedValue({ items: [
      REQ({ _id: "p", status: "pending", offerTitle: "Waiting deal" }),
      REQ({ _id: "d", status: "declined", offerTitle: "Declined deal", declineReason: "Too few students for a push" }),
      REQ({ _id: "a", status: "approved", offerTitle: "Sent deal", results: { status: "sent", sent: 640, opened: 80, claims: 12, under: null } }),
      REQ({ _id: "s", status: "approved", offerTitle: "Small deal", results: { status: "sent", sent: null, opened: null, claims: null, under: 50 } }),
    ] });
    render(<BrandPromote />);
    expect(await screen.findByText("declined: Too few students for a push")).toBeInTheDocument();
    const sent = screen.getByText("Sent deal").closest(".k-card");
    expect(within(sent).getByText("640")).toBeInTheDocument();
    expect(within(sent).getByText("80")).toBeInTheDocument();
    expect(within(sent).getByText("claimed the offer within 72 hours")).toBeInTheDocument();
    expect(within(sent).getByText("12")).toBeInTheDocument();
    const small = screen.getByText("Small deal").closest(".k-card");
    expect(within(small).getByText(/results show once at least 50 students got the push/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "cancel request" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "cancel request" }));
    await waitFor(() => expect(brandPromoteApi.cancel).toHaveBeenCalledWith("p"));
    expect(confirmDialog).toHaveBeenCalledWith(expect.stringMatching(/still counts/));
  });

  test("cancel, then 'no' in the dialog: nothing is sent", async () => {
    brandPromoteApi.list.mockResolvedValue({ items: [REQ()] });
    confirmDialog.mockResolvedValue(false);
    render(<BrandPromote />);
    fireEvent.click(await screen.findByRole("button", { name: "cancel request" }));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
    expect(brandPromoteApi.cancel).not.toHaveBeenCalled();
  });

  test("countText", () => {
    expect(countText({ reachable: 1200, under: null })).toBe("about 1,200 students");
    expect(countText({ reachable: null, under: 50 })).toBe("under 50 students");
    expect(countText(null)).toBe("");
  });
});

describe("admin: brand requests", () => {
  const AREQ = (over = {}) => ({ _id: "r1", kind: "brand_request", status: "pending", date: "2026-12-20", brand: { _id: "b1", name: "Sample Cafe" }, offer: { _id: "o1", title: "Two for one coffee", active: true },
    cities: ["Lahore"], universities: [{ _id: "u1", name: "Sample Lahore University" }], title: OFFER.template.title, body: OFFER.template.body, reachableAtRequest: 120, reachableNow: { reachable: 118, under: null }, declineReason: "", campaign: null, ...over });
  const access = (perms) => ({ loaded: true, can: (p) => perms.includes(p) });
  const renderAdmin = (perms) => render(<AdminAccessContext.Provider value={access(perms)}><BrandRequests /></AdminAccessContext.Provider>);
  beforeEach(() => {
    brandRequestsApi.list.mockResolvedValue({ items: [AREQ(), AREQ({ _id: "r2", status: "declined", brand: { _id: "b2", name: "Other Cafe" }, declineReason: "Not now please" })] });
    brandRequestsApi.edit.mockImplementation((id, b) => Promise.resolve(AREQ({ ...b, cities: b.cities, universities: [] })));
    brandRequestsApi.approve.mockResolvedValue({ request: AREQ({ status: "approved", campaign: "c1" }), campaignId: "c1", scheduled: true });
    brandRequestsApi.decline.mockResolvedValue(AREQ({ status: "declined", declineReason: "Too few students for a push" }));
    universitiesApi.search.mockResolvedValue([{ id: "u2", name: "Sample Capital University", city: "Islamabad" }, { id: "u1", name: "Sample Lahore University", city: "Lahore" }]);
  });

  test("add a university with the admin's university picker (approved, public search); a second pick of one already in: no change", async () => {
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    const results = screen.getByRole("listbox", { name: "add a university results" });
    fireEvent.click(await within(results).findByRole("option", { name: /Sample Capital University/ }));
    expect(screen.getByRole("checkbox", { name: /Sample Capital University/ })).toBeChecked();
    fireEvent.click(within(results).getByRole("option", { name: /Sample Lahore University/ }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "save changes" }));
    await waitFor(() => expect(brandRequestsApi.edit).toHaveBeenCalledWith("r1", expect.objectContaining({ universityIds: ["u1", "u2"] })));
    expect(universitiesApi.search).toHaveBeenCalled();
  });

  test("an added university can be unticked again before saving", async () => {
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    fireEvent.click(await within(screen.getByRole("listbox", { name: "add a university results" })).findByRole("option", { name: /Sample Capital University/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sample Capital University/ }));
    fireEvent.click(screen.getByRole("button", { name: "save changes" }));
    await waitFor(() => expect(brandRequestsApi.edit).toHaveBeenCalledWith("r1", expect.objectContaining({ universityIds: ["u1"] })));
  });

  test("20 universities: the picker is replaced by the limit", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ _id: `x${i}`, name: `Uni ${i}` }));
    brandRequestsApi.list.mockResolvedValue({ items: [AREQ({ universities: many })] });
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    expect(screen.getByText("up to 20 universities.")).toBeInTheDocument();
    expect(screen.queryByRole("listbox", { name: "add a university results" })).toBeNull();
  });

  test("the list: brand, offer, date, status, reachable now", async () => {
    renderAdmin(["push.send", "push.approve"]);
    const table = await screen.findByRole("region", { name: "brand requests" });
    expect(await within(table).findByText("Sample Cafe")).toBeInTheDocument();
    expect(within(table).getAllByText("about 118 students")).toHaveLength(2);
    expect(within(table).getByText("declined")).toBeInTheDocument();
  });

  test("push.approve: edit (text, cities, universities, date), approve after a confirm", async () => {
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "Sample Cafe: 20% off this week" } });
    fireEvent.change(screen.getByLabelText("cities"), { target: { value: "Lahore, Islamabad" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("date"), { target: { value: "2026-12-22" } });
    fireEvent.click(screen.getByRole("button", { name: "save changes" }));
    await waitFor(() => expect(brandRequestsApi.edit).toHaveBeenCalledWith("r1", { title: "Sample Cafe: 20% off this week", body: OFFER.template.body, cities: ["Lahore", "Islamabad"], universityIds: [], date: "2026-12-22" }));
    fireEvent.click(screen.getByRole("button", { name: "approve" }));
    await waitFor(() => expect(brandRequestsApi.approve).toHaveBeenCalledWith("r1"));
    expect(await screen.findByText(/campaign created/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "approve" })).toBeNull();
  });

  test("approve, then 'no' in the dialog: nothing is sent", async () => {
    confirmDialog.mockResolvedValue(false);
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    fireEvent.click(screen.getByRole("button", { name: "approve" }));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
    expect(brandRequestsApi.approve).not.toHaveBeenCalled();
  });

  test("decline needs a reason (5+ characters), which is sent", async () => {
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    const decline = screen.getByRole("button", { name: "decline" });
    expect(decline).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/reason/), { target: { value: "no" } });
    expect(decline).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/reason/), { target: { value: "  Too few students for a push " } });
    expect(decline).toBeEnabled();
    fireEvent.click(decline);
    await waitFor(() => expect(brandRequestsApi.decline).toHaveBeenCalledWith("r1", "Too few students for a push"));
    expect(await screen.findByText("declined: Too few students for a push")).toBeInTheDocument();
  });

  test("an inactive offer: approve is off", async () => {
    brandRequestsApi.list.mockResolvedValue({ items: [AREQ({ offer: { _id: "o1", title: "Two for one coffee", active: false } })] });
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    expect(screen.getByRole("button", { name: "approve" })).toBeDisabled();
  });

  test("without push.approve: read only (no edit, approve or decline)", async () => {
    renderAdmin(["push.send"]);
    fireEvent.click(await screen.findByText("Sample Cafe"));
    expect(screen.queryByRole("button", { name: "approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "decline" })).toBeNull();
    expect(screen.queryByRole("button", { name: "save changes" })).toBeNull();
    expect(screen.queryByRole("listbox", { name: "add a university results" })).toBeNull();
    expect(screen.getByText(/needs the “approve push campaigns” permission/)).toBeInTheDocument();
    expect(screen.getByText(OFFER.template.body)).toBeInTheDocument();
  });

  test("a decided request: no buttons, the reason shown", async () => {
    renderAdmin(["push.send", "push.approve"]);
    fireEvent.click(await screen.findByText("Other Cafe"));
    expect(screen.getByText("declined: Not now please")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "approve" })).toBeNull();
  });
});
