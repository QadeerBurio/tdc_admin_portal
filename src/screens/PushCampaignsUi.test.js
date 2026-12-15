// Push campaigns redesign (feat/push-campaigns-ui): step checks, the count warnings, the character counters, the
// confirm dialogs, the status timeline, the results bar chart, tabs / search / empty states, the week numbers, the
// phone preview; the brand page's status line, timeline and numbers; the brand request preview. API calls mocked.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import PushCampaigns from "./PushCampaigns";
import BrandPromote from "./BrandPromote";
import BrandRequests from "./BrandRequests";
import { groupSmall, limitTone, cutText, StatusTimeline } from "./pushUi";
import { pushCampaignsApi } from "../services/api";
import brandPromoteApi, { brandRequestsApi } from "../services/brandPromoteApi";
import useFlagsMe from "../portal/useFlagsMe";
import { AdminAccessContext } from "../portal/adminAccess";
import { confirmDialog, toast } from "../portal/kit";
import universitiesApi from "../services/universitiesApi";

jest.mock("../services/api", () => ({
  __esModule: true,
  pushCampaignsApi: {
    list: jest.fn(), deepLinks: jest.fn(), audiences: jest.fn(), count: jest.fn(), create: jest.fn(), get: jest.fn(), update: jest.fn(),
    remove: jest.fn(), preview: jest.fn(), test: jest.fn(), action: jest.fn(), results: jest.fn(), resultsCsv: jest.fn(),
  },
}));
jest.mock("../services/brandPromoteApi", () => {
  const brand = { options: jest.fn(), count: jest.fn(), create: jest.fn(), list: jest.fn(), cancel: jest.fn() };
  const admin = { list: jest.fn(), edit: jest.fn(), approve: jest.fn(), decline: jest.fn() };
  return { __esModule: true, default: brand, brandPromoteApi: brand, brandRequestsApi: admin };
});
jest.mock("../services/universitiesApi", () => ({ __esModule: true, default: { search: jest.fn() } }));
jest.mock("../portal/useFlagsMe", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../portal/kit", () => ({ ...jest.requireActual("../portal/kit"), toast: jest.fn(), confirmDialog: jest.fn() }));

const LINKS = { items: [{ route: "Home", label: "home", param: null }, { route: "Career", label: "jobs (or one job)", param: "jobId", optional: true }, { route: "Events", label: "events (or one event)", param: "eventId", optional: false }], approvalOver: 1000 };
const COUNT = { total: 8, reachable: 6, notReachable: { noToken: 1, otherProject: 0, pushOff: 0, categoryOff: 1, overCap: 0 } };
const camp = (over = {}) => ({ _id: "c1", name: "Lahore lunch", status: "draft", category: "dealsNearMe", title: "{first_name}, lunch", body: "deals in {city}", deepLink: { route: "Home", params: {} }, alsoInbox: false, audience: { savedAudienceId: null, filters: { cities: ["Lahore"] } }, approval: {}, counts: { sent: 0 }, reachableAtSubmit: null, scheduleAt: null, scheduleAtKarachi: null, ...over });
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();

beforeEach(() => {
  jest.resetAllMocks();
  pushCampaignsApi.list.mockResolvedValue({ items: [] });
  pushCampaignsApi.deepLinks.mockResolvedValue(LINKS);
  pushCampaignsApi.audiences.mockResolvedValue({ items: [] });
  pushCampaignsApi.count.mockResolvedValue(COUNT);
  confirmDialog.mockResolvedValue(true);
  universitiesApi.search.mockResolvedValue([{ id: "u9", name: "Sample Karachi University", city: "Karachi" }]);
});
const openNew = async () => {
  render(<PushCampaigns />);
  fireEvent.click(await screen.findByRole("button", { name: "new campaign" }));
  await screen.findByText(/reachable of/);
};
const openCampaign = async (c) => {
  pushCampaignsApi.list.mockResolvedValue({ items: [c] });
  render(<PushCampaigns />);
  fireEvent.click(await screen.findByRole("button", { name: c.name }));
};

describe("helpers", () => {
  test("limit tone: ok, near (85%+), over", () => {
    expect(limitTone(10, 65)).toBe("ok");
    expect(limitTone(56, 65)).toBe("near");
    expect(limitTone(65, 65)).toBe("near");
    expect(limitTone(66, 65)).toBe("over");
  });
  test("cutting never splits an emoji", () => {
    const s = `${"a".repeat(38)}😀😀`;
    const out = cutText(s, 40);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/[\uD800-\uDBFF]…$/); // no half an emoji before the dots
  });
  test("groups under 5 students go into 'other' (with the server's own 'other'), biggest first", () => {
    const g = groupSmall([{ name: "A", students: 3, sent: 3, opened: 1 }, { name: "B", students: 9, sent: 9, opened: 2 }, { name: "other", students: 2, sent: 2, opened: 0 }, { name: "C", students: 12, sent: 11, opened: 5 }]);
    expect(g.map((r) => r.name)).toEqual(["C", "B", "other"]);
    expect(g[2]).toEqual({ name: "other", students: 5, sent: 5, opened: 1 });
  });
});

describe("list", () => {
  test("the week numbers, tabs with counts, opened % from results (this week's campaigns only)", async () => {
    pushCampaignsApi.list.mockResolvedValue({ items: [
      camp({ _id: "s1", name: "Week push", status: "sent", startedAt: daysAgo(2), counts: { sent: 200 } }),
      camp({ _id: "s2", name: "Old push", status: "sent", startedAt: daysAgo(30), counts: { sent: 900 } }),
      camp({ _id: "d1", name: "Draft one", status: "draft" }),
      camp({ _id: "k1", name: "Later push", status: "scheduled", scheduleAtKarachi: "2026-12-20 18:30", deepLink: { route: "Career", params: {} } }),
      camp({ _id: "p1", name: "Big push", status: "pending_approval" }),
    ] });
    pushCampaignsApi.results.mockResolvedValue({ sent: 200, opened: 50 });
    render(<PushCampaigns />);
    await screen.findByText("Week push");
    await waitFor(() => expect(pushCampaignsApi.results).toHaveBeenCalledWith("s1"));
    expect(pushCampaignsApi.results).toHaveBeenCalledTimes(1); // not the old one
    const stats = screen.getByLabelText("this week");
    expect(within(stats).getByText("sent this week")).toBeInTheDocument();
    expect(within(stats).getByText("scheduled to send")).toBeInTheDocument();
    expect(within(stats).getByText("to approve")).toBeInTheDocument();
    const row = screen.getByRole("button", { name: "Week push" }).closest("tr");
    await waitFor(() => expect(within(row).getByText("25%")).toBeInTheDocument());
    const oldCells = screen.getByRole("button", { name: "Old push" }).closest("tr").querySelectorAll("td");
    expect(oldCells[oldCells.length - 1]).toHaveTextContent(/^–$/); // opened: not fetched for an old campaign
    expect(within(screen.getByRole("button", { name: "Later push" }).closest("tr")).getByText("jobs (or one job)")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "drafts (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "scheduled (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "sent (2)" })).toBeInTheDocument();
  });

  test("tabs filter, search by name, an empty filter says so (no 'new campaign' in it)", async () => {
    pushCampaignsApi.list.mockResolvedValue({ items: [camp({ _id: "a", name: "Alpha lunch" }), camp({ _id: "b", name: "Beta dinner", status: "scheduled", scheduleAtKarachi: "2026-12-20 18:30" })] });
    render(<PushCampaigns />);
    await screen.findByText("Alpha lunch");
    fireEvent.click(screen.getByRole("tab", { name: "scheduled (1)" }));
    expect(screen.queryByText("Alpha lunch")).toBeNull();
    expect(screen.getByText("Beta dinner")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "sent (0)" }));
    expect(screen.getByText("nothing sent yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "campaigns" }));
    fireEvent.change(await screen.findByLabelText("search campaigns by name"), { target: { value: "BETA" } });
    expect(screen.getByText("Beta dinner")).toBeInTheDocument();
    expect(screen.queryByText("Alpha lunch")).toBeNull();
    fireEvent.change(screen.getByLabelText("search campaigns by name"), { target: { value: "zzz" } });
    expect(screen.getByText("no campaign matches")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "new campaign" })).toHaveLength(1); // the header one only
  });

  test("no campaigns at all: the empty state has the one 'new campaign' button; loading shows skeleton rows", async () => {
    let done;
    pushCampaignsApi.list.mockReturnValue(new Promise((r) => { done = r; }));
    render(<PushCampaigns />);
    expect(screen.getByRole("status", { name: "loading campaigns" })).toBeInTheDocument();
    done({ items: [] });
    expect(await screen.findByText("no campaigns yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "new campaign" })).toHaveLength(1);
  });

  test("the list fails: plain words and 'try again'", async () => {
    pushCampaignsApi.list.mockRejectedValueOnce(new Error("Network Error"));
    render(<PushCampaigns />);
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't reach the server");
    pushCampaignsApi.list.mockResolvedValue({ items: [camp()] });
    fireEvent.click(screen.getByRole("button", { name: "try again" }));
    expect(await screen.findByText("Lahore lunch")).toBeInTheDocument();
  });

  test("a campaign opens from the keyboard (its name is a button)", async () => {
    await openCampaign(camp());
    expect(await screen.findByRole("button", { name: "submit" })).toBeInTheDocument();
  });
});

describe("editor", () => {
  test("four steps; each gets its check once filled", async () => {
    await openNew();
    expect(screen.getByTestId("live-count").childNodes).toHaveLength(2); // the number and the breakdown: no stray "0" when not over 1,000
    const step = (id) => screen.getByTestId(id);
    expect(step("step-audience")).toHaveAttribute("data-done", "no"); // no name yet
    expect(step("step-message")).toHaveAttribute("data-done", "no");
    expect(step("step-opens")).toHaveAttribute("data-done", "yes"); // home needs nothing more
    expect(step("step-review")).toHaveAttribute("data-done", "no");
    fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Lunch" } });
    expect(step("step-audience")).toHaveAttribute("data-done", "yes");
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "lunch" } });
    fireEvent.change(screen.getByLabelText(/^message/), { target: { value: "deals" } });
    expect(step("step-message")).toHaveAttribute("data-done", "yes");
    fireEvent.change(screen.getByLabelText("opens"), { target: { value: "Events" } }); // an event id is needed
    expect(step("step-opens")).toHaveAttribute("data-done", "no");
    fireEvent.change(screen.getByLabelText("eventId"), { target: { value: "e1" } });
    expect(step("step-opens")).toHaveAttribute("data-done", "yes");
    expect(within(step("step-message")).getByRole("heading")).toHaveTextContent("2. message (done)");
  });

  test("count warnings: nobody (0) and over 1,000 (another admin approves)", async () => {
    pushCampaignsApi.count.mockResolvedValue({ ...COUNT, total: 3, reachable: 0 });
    await openNew();
    expect(screen.getByTestId("live-count")).toHaveTextContent("about 0 students");
    expect(screen.getByText(/nobody can get this push/)).toBeInTheDocument();
    pushCampaignsApi.count.mockResolvedValue({ ...COUNT, total: 2000, reachable: 1500 });
    fireEvent.click(screen.getByRole("button", { name: "add Karachi" }));
    await waitFor(() => expect(screen.getByTestId("live-count")).toHaveTextContent("about 1,500 students"));
    expect(screen.getByText(/another admin has to approve it/)).toBeInTheDocument();
    expect(screen.queryByText(/nobody can get this push/)).toBeNull();
  });

  test("type of place: chips (pressed / not), sent as universityTypes", async () => {
    await openNew();
    const group = screen.getByRole("group", { name: "type of place" });
    expect(within(group).getByText("every type")).toBeInTheDocument();
    const colleges = within(group).getByRole("button", { name: "colleges" });
    expect(colleges).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(colleges);
    expect(colleges).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({ universityTypes: ["college"] }, "dealsNearMe"));
    fireEvent.click(within(group).getByRole("button", { name: "schools" }));
    await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({ universityTypes: ["college", "school"] }, "dealsNearMe"));
    expect(within(group).queryByText("every type")).toBeNull();
    fireEvent.click(colleges);
    fireEvent.click(within(group).getByRole("button", { name: "schools" }));
    await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({}, "dealsNearMe")); // none: no filter
  });

  test("the 'no type yet' warning: how many students are left out, and where to fix it", async () => {
    await openNew();
    expect(screen.queryByTestId("untyped-warning")).toBeNull();
    pushCampaignsApi.count.mockResolvedValue({ ...COUNT, untyped: { students: 1240, universities: 37 } });
    fireEvent.click(screen.getByRole("button", { name: "universities" }));
    const warn = await screen.findByTestId("untyped-warning");
    expect(warn).toHaveTextContent("1,240 students are left out: their 37 universities have no type yet. set the types on the universities page to include them.");
    expect(warn).toHaveAttribute("role", "note");
    pushCampaignsApi.count.mockResolvedValue({ ...COUNT, untyped: { students: 1, universities: 1 } });
    fireEvent.click(screen.getByRole("button", { name: "colleges" }));
    await waitFor(() => expect(screen.getByTestId("untyped-warning")).toHaveTextContent("1 student is left out: their university has no type yet."));
    pushCampaignsApi.count.mockResolvedValue({ ...COUNT, untyped: { students: 0, universities: 0 } });
    fireEvent.click(screen.getByRole("button", { name: "schools" }));
    await waitFor(() => expect(screen.queryByTestId("untyped-warning")).toBeNull()); // every type set: no warning
  });

  test("city chips add and remove; the university picker adds one; more filters fold away", async () => {
    await openNew();
    fireEvent.click(screen.getByRole("button", { name: "add Lahore" }));
    expect(screen.getByLabelText("cities")).toHaveValue("Lahore");
    fireEvent.click(screen.getByRole("button", { name: "remove Lahore" }));
    expect(screen.getByLabelText("cities")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "add a university" }));
    fireEvent.click(await within(screen.getByRole("listbox", { name: "find a university results" })).findByRole("option", { name: /Sample Karachi University/ }));
    await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({ universityIds: ["u9"] }, "dealsNearMe"));
    expect(screen.getByRole("button", { name: "remove Sample Karachi University" })).toBeInTheDocument();
    const more = screen.getByText(/^more filters/).closest("details");
    expect(more.open).toBe(false);
    fireEvent.change(screen.getByLabelText("gender"), { target: { value: "Female" } });
    expect(screen.getByText("more filters (1 on)")).toBeInTheDocument();
  });

  test("counters turn orange near the limit and red over it; an emoji counts as 2", async () => {
    await openNew();
    const tone = (re) => screen.getByText(re).getAttribute("data-tone");
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "x".repeat(20) } });
    expect(tone(/^title \(20\/65\)/)).toBe("ok");
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "x".repeat(60) } });
    expect(tone(/^title \(60\/65\)/)).toBe("near");
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "x".repeat(70) } });
    expect(tone(/^title \(70\/65\)/)).toBe("over");
    expect(screen.getByLabelText(/^title/)).toHaveClass("invalid");
    fireEvent.change(screen.getByLabelText(/^message/), { target: { value: "hi 😀" } });
    expect(screen.getByText("message (5/178)")).toBeInTheDocument();
  });

  test("the phone preview: Android and iPhone, tdc, now, placeholders filled for a sample student", async () => {
    await openNew();
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "{first_name}, lunch in {city}" } });
    const android = screen.getByTestId("preview-android");
    const ios = screen.getByTestId("preview-ios");
    expect(within(android).getByText("Ayesha, lunch in Lahore")).toBeInTheDocument();
    expect(within(ios).getByText("Ayesha, lunch in Lahore")).toBeInTheDocument();
    expect(within(android).getByText("now")).toBeInTheDocument();
    expect(within(ios).getAllByText("tdc").length).toBeGreaterThan(0);
    expect(android).toHaveAttribute("aria-label", expect.stringMatching(/^Android notification: Ayesha, lunch in Lahore/));
  });

  test("review: the summary (who, what, opens, when)", async () => {
    await openCampaign(camp({ deepLink: { route: "Career", params: { jobId: "j1" } } }));
    const summary = await screen.findByLabelText("summary");
    await waitFor(() => expect(within(summary).getByText(/Lahore · about 6 students/)).toBeInTheDocument());
    expect(within(summary).getByText("Ayesha, lunch — deals in Lahore")).toBeInTheDocument();
    expect(within(summary).getByText("jobs (or one job) (j1)")).toBeInTheDocument();
    expect(within(summary).getByText("after approval: now or a time you pick")).toBeInTheDocument();
  });

  test.each([
    ["submit", camp(), "submit", "submit this campaign?", ["c1", "submit", {}]],
    ["send now", camp({ status: "approved", reachableAtSubmit: 6 }), "send now", "send this push now?", ["c1", "send", { scheduleAt: null }]],
    ["cancel", camp({ status: "scheduled", scheduleAtKarachi: "2026-12-20 18:30" }), "cancel campaign", "cancel this campaign?", ["c1", "cancel", {}]],
  ])("%s asks first: 'no' sends nothing, 'yes' does", async (_, c, button, title, call) => {
    pushCampaignsApi.action.mockResolvedValue(c);
    confirmDialog.mockResolvedValueOnce(false);
    await openCampaign(c);
    fireEvent.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ title })));
    expect(pushCampaignsApi.action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: button }));
    await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith(...call));
  });

  test("approve, pause and resume don't ask", async () => {
    pushCampaignsApi.action.mockResolvedValue(camp({ status: "paused" }));
    await openCampaign(camp({ status: "sending" }));
    fireEvent.click(await screen.findByRole("button", { name: "pause" }));
    await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "pause", {}));
    expect(confirmDialog).not.toHaveBeenCalled();
  });

  test("an error comes back as a toast in plain words", async () => {
    pushCampaignsApi.test.mockRejectedValue(new Error("Network Error"));
    await openCampaign(camp());
    fireEvent.click(await screen.findByRole("button", { name: "send test to me" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("couldn't reach the server. check your connection and try again.", "bad"));
  });
});

describe("status timeline", () => {
  const steps = () => within(screen.getByTestId("status-timeline")).getAllByRole("listitem");
  test.each([
    ["draft", 0, "draft"], ["pending_approval", 1, "submitted"], ["approved", 2, "approved"], ["scheduled", 3, "scheduled / sending"], ["sending", 3, "sending"], ["sent", 4, "sent"],
  ])("%s: step %i is the current one", (status, i, label) => {
    render(<StatusTimeline status={status} />);
    expect(steps()[i]).toHaveAttribute("aria-current", "step");
    expect(steps()[i]).toHaveTextContent(label);
    steps().slice(0, i).forEach((li) => expect(li).toHaveClass("done"));
  });
  test("cancelled: shown where it stopped", () => {
    render(<StatusTimeline status="cancelled" stoppedAt={2} />);
    expect(steps()[2]).toHaveClass("stop");
    expect(steps()[2]).toHaveTextContent("cancelled");
    expect(steps().some((li) => li.getAttribute("aria-current"))).toBe(false);
  });
  test("in the editor: an approved campaign", async () => {
    await openCampaign(camp({ status: "approved" }));
    await screen.findByRole("button", { name: "send now" });
    expect(within(screen.getByTestId("status-timeline")).getByText("approved").closest("li")).toHaveAttribute("aria-current", "step");
  });
});

describe("results", () => {
  test("big numbers, bar charts by city and university (small groups in 'other'), CSV", async () => {
    pushCampaignsApi.results.mockResolvedValue({
      targeted: 30, sent: 20, failed: 0, inbox: 0, delivered: 18, opened: 5, skipped: {},
      actions48h: { appOpen: 1, dealClaim: 0, rewardClaim: 0, eventRegistration: 0, jobApplication: 0, any: 1 },
      byUniversity: [{ name: "Sample University", students: 12, sent: 12, opened: 4 }, { name: "Tiny College", students: 2, sent: 2, opened: 1 }, { name: "Small School", students: 3, sent: 3, opened: 0 }],
      byCity: [{ name: "Karachi", students: 15, sent: 15, opened: 4 }, { name: "Quetta", students: 1, sent: 1, opened: 0 }],
    });
    pushCampaignsApi.resultsCsv.mockResolvedValue(new Blob(["x"], { type: "text/csv" }));
    global.URL.createObjectURL = jest.fn(() => "blob:x");
    global.URL.revokeObjectURL = jest.fn();
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {}); // jsdom can't navigate
    await openCampaign(camp({ status: "sent", counts: { sent: 20 } }));
    fireEvent.click(await screen.findByRole("button", { name: "results" }));
    const nums = await screen.findByTestId("results-numbers");
    expect(within(nums).getByText("open rate")).toBeInTheDocument();
    expect(within(nums).getByText("25%")).toBeInTheDocument();
    const unis = screen.getByTestId("bars-by university");
    expect(within(unis).getAllByRole("listitem").map((li) => li.querySelector(".pc-bar-name").textContent)).toEqual(["Sample University", "other"]);
    expect(within(unis).getByText("5 students · 1 opened (20%)")).toBeInTheDocument();
    expect(within(screen.getByTestId("bars-by city")).getByText("other")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "download CSV" }));
    await waitFor(() => expect(pushCampaignsApi.resultsCsv).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });
});

describe("brand pages", () => {
  const OFFER = { _id: "o1", title: "Two for one coffee", discount: 20, template: { title: "Sample Cafe: 20% off", body: "Two for one coffee. Open tdc to claim it." } };
  const REQ = (over = {}) => ({ _id: "r1", status: "pending", date: "2026-12-20", offerTitle: "Two for one coffee", cities: ["Lahore"], universities: [], title: OFFER.template.title, body: OFFER.template.body, reachable: { reachable: 120 }, declineReason: "", results: null, ...over });
  beforeEach(() => {
    useFlagsMe.mockReturnValue({ brandPromoteV1: true });
    brandPromoteApi.options.mockResolvedValue({ cities: ["Lahore"], universities: [], approved: true, offers: [OFFER], nextAt: null });
    brandPromoteApi.count.mockResolvedValue({ reachable: 120 });
  });

  test("/promote: the phone preview of the fixed text; each request's status in plain words", async () => {
    brandPromoteApi.list.mockResolvedValue({ items: [
      REQ({ _id: "p", offerTitle: "Waiting deal" }),
      REQ({ _id: "a", status: "approved", offerTitle: "Approved deal", results: { status: "scheduled" } }),
      REQ({ _id: "s", status: "approved", offerTitle: "Sent deal", results: { status: "sent", sent: 400, opened: 100, claims: 9 } }),
      REQ({ _id: "d", status: "declined", offerTitle: "Declined deal", declineReason: "Not this month" }),
    ] });
    render(<BrandPromote />);
    const android = await screen.findByTestId("promote-android");
    expect(within(android).getByText("Sample Cafe: 20% off")).toBeInTheDocument();
    const card = (t) => screen.getByText(t).closest(".k-card");
    expect(within(card("Waiting deal")).getByText(/tdc is checking it/)).toBeInTheDocument();
    expect(within(card("Approved deal")).getByText(/approved: it goes out on 2026-12-20/)).toBeInTheDocument();
    expect(within(card("Sent deal")).getByText("25%")).toBeInTheDocument();
    expect(within(card("Sent deal")).getByText("tdc review").closest("li")).toHaveClass("done");
    expect(within(card("Declined deal")).getByText("not sent").closest("li")).toHaveClass("stop");
    expect(within(card("Declined deal")).getByText("declined: Not this month")).toBeInTheDocument();
  });

  test("/promote while the brand can't ask yet: no empty phone preview", async () => {
    brandPromoteApi.options.mockResolvedValue({ cities: ["Lahore"], universities: [], approved: true, offers: [OFFER], nextAt: "2026-12-29T00:00:00.000Z" });
    brandPromoteApi.list.mockResolvedValue({ items: [] });
    render(<BrandPromote />);
    expect(await screen.findByText(/one request every 14 days. you can ask again/)).toBeInTheDocument();
    expect(screen.queryByTestId("promote-preview")).toBeNull();
  });

  test("admin brand request: while editing, the phone preview follows the text", async () => {
    brandRequestsApi.list.mockResolvedValue({ items: [{ _id: "r1", status: "pending", date: "2026-12-20", brand: { _id: "b1", name: "Sample Cafe" }, offer: { _id: "o1", title: "Two for one coffee", active: true }, cities: ["Lahore"], universities: [], title: "Old title", body: "Old body", reachableAtRequest: 120, reachableNow: { reachable: 118 } }] });
    render(<AdminAccessContext.Provider value={{ loaded: true, can: () => true }}><BrandRequests /></AdminAccessContext.Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Sample Cafe" }));
    fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "Sample Cafe: 20% off today" } });
    expect(within(screen.getByTestId("request-ios")).getByText("Sample Cafe: 20% off today")).toBeInTheDocument();
    expect(screen.getByText("title (26/65)")).toBeInTheDocument();
  });

  test("admin brand requests: skeleton rows while loading", () => {
    brandRequestsApi.list.mockReturnValue(new Promise(() => {}));
    render(<AdminAccessContext.Provider value={{ loaded: true, can: () => true }}><BrandRequests /></AdminAccessContext.Provider>);
    expect(screen.getByRole("status", { name: "loading brand requests" })).toBeInTheDocument();
  });
});
