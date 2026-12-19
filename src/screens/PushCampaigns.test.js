// Push targeting phase 2: the push campaigns page (list, editor, live count, placeholders, preview, test, approval,
// send now / schedule in Karachi time, pause / resume / cancel, results and CSV). The server checks everything again.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import PushCampaigns, { renderText, previewOf } from "./PushCampaigns";
import { pushCampaignsApi } from "../services/api";
import { toast, confirmDialog } from "../portal/kit";
import { brandRequestsApi } from "../services/brandPromoteApi";

jest.mock("../services/api", () => ({
  __esModule: true,
  pushCampaignsApi: {
    list: jest.fn(), deepLinks: jest.fn(), audiences: jest.fn(), count: jest.fn(), create: jest.fn(), get: jest.fn(), update: jest.fn(),
    remove: jest.fn(), preview: jest.fn(), test: jest.fn(), action: jest.fn(), results: jest.fn(), resultsCsv: jest.fn(),
  },
}));
// submit, send now and cancel ask first (the redesign): the dialog answers yes here
jest.mock("../portal/kit", () => ({ ...jest.requireActual("../portal/kit"), toast: jest.fn(), confirmDialog: jest.fn() }));
jest.mock("../services/brandPromoteApi", () => ({ __esModule: true, default: {}, brandPromoteApi: {}, brandRequestsApi: { list: jest.fn(), edit: jest.fn(), approve: jest.fn(), decline: jest.fn() } }));

const LINKS = {
  items: [{ route: "Home", label: "home", param: null }, { route: "Career", label: "jobs (or one job)", param: "jobId", optional: true }, { route: "Events", label: "events (or one event)", param: "eventId", optional: true }],
  placeholders: { first_name: "there", university: "your campus", city: "your city" }, titleMax: 65, bodyMax: 178,
};
const camp = (over = {}) => ({ _id: "c1", name: "Lahore lunch", status: "draft", category: "dealsNearMe", title: "{first_name}, lunch", body: "deals in {city}", deepLink: { route: "Home", params: {} }, alsoInbox: false, audience: { savedAudienceId: null, filters: { cities: ["Lahore"] } }, approval: {}, counts: { sent: 0 }, reachableAtSubmit: null, scheduleAt: null, scheduleAtKarachi: null, ...over });
const COUNT = { total: 8, reachable: 6, notReachable: { noToken: 1, otherProject: 0, pushOff: 0, categoryOff: 1, overCap: 0 } };

beforeEach(() => {
  jest.resetAllMocks();
  pushCampaignsApi.list.mockResolvedValue({ items: [], approvalOver: 1000 });
  pushCampaignsApi.deepLinks.mockResolvedValue(LINKS);
  pushCampaignsApi.audiences.mockResolvedValue({ items: [{ _id: "a1", name: "Karachi seniors", filters: { cities: ["Karachi"] } }] });
  pushCampaignsApi.count.mockResolvedValue(COUNT);
  confirmDialog.mockResolvedValue(true);
});
const openNew = async () => {
  render(<PushCampaigns />);
  fireEvent.click(await screen.findByRole("button", { name: "new campaign" }));
};
const openCampaign = async (c) => {
  pushCampaignsApi.list.mockResolvedValue({ items: [c] });
  render(<PushCampaigns />);
  fireEvent.click(await screen.findByText(c.name));
};

test("placeholders render like the server: a value, the {x|own} fallback, else the default; the preview cuts", () => {
  expect(renderText("hi {first_name|friend} at {university} in {city}", { first_name: "Ali" })).toBe("hi Ali at your campus in your city");
  expect(renderText("hi {first_name|friend}", {})).toBe("hi friend");
  const p = previewOf("{first_name}, lunch", "x".repeat(120));
  expect(p.android.title).toBe("Ayesha, lunch");
  expect(p.android.body).toHaveLength(48);
  expect(p.android.body.endsWith("…")).toBe(true);
  expect(p.ios.body).toHaveLength(110);
});

test("the list: name, status in words, category, reachable, the Karachi schedule; nothing yet says so", async () => {
  pushCampaignsApi.list.mockResolvedValue({ items: [camp({ status: "scheduled", reachableAtSubmit: 1200, scheduleAtKarachi: "2026-12-20 18:30" }), camp({ _id: "c2", name: "Old one", status: "pending_approval" })] });
  render(<PushCampaigns />);
  expect(await screen.findByText("Lahore lunch")).toBeInTheDocument();
  expect(screen.getByText("scheduled")).toBeInTheDocument();
  expect(screen.getByText("waiting for approval")).toBeInTheDocument();
  expect(screen.getByText("2026-12-20 18:30")).toBeInTheDocument();
  expect(screen.getByText("1,200")).toBeInTheDocument();
  expect(screen.getAllByText("deals near you").length).toBeGreaterThan(0);
});

test("empty list", async () => {
  render(<PushCampaigns />);
  expect(await screen.findByText("no campaigns yet")).toBeInTheDocument();
});

test("new campaign: the live count (category counted), a big audience says it needs a second admin", async () => {
  await openNew();
  expect(await screen.findByText(/reachable of/)).toBeInTheDocument();
  expect(screen.getByTestId("live-count")).toHaveTextContent("6 reachable of 8 students");
  expect(screen.getByTestId("live-count")).toHaveTextContent("category off 1");
  expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({}, "dealsNearMe");
  pushCampaignsApi.count.mockResolvedValue({ ...COUNT, total: 1500, reachable: 1200 });
  fireEvent.change(screen.getByLabelText("cities"), { target: { value: "Lahore, Karachi" } });
  fireEvent.change(screen.getByLabelText(/category/), { target: { value: "events" } });
  await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({ cities: ["Lahore", "Karachi"] }, "events"));
  expect(await screen.findByText(/another admin has to approve it/)).toBeInTheDocument();
});

test("a saved audience is counted with its own filters", async () => {
  await openNew();
  await screen.findByText(/reachable of/);
  await waitFor(() => expect(screen.getByRole("option", { name: "saved: Karachi seniors" })).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText("audience"), { target: { value: "a1" } });
  await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({ cities: ["Karachi"] }, "dealsNearMe"));
  expect(screen.queryByLabelText("cities")).not.toBeInTheDocument();
});

test("placeholder chips, the character limits, the Android / iOS preview", async () => {
  await openNew();
  fireEvent.change(screen.getByLabelText(/^message/), { target: { value: "deals near" } });
  fireEvent.focus(screen.getByLabelText(/^message/));
  fireEvent.click(screen.getByRole("button", { name: "{university}" }));
  expect(screen.getByLabelText(/^message/)).toHaveValue("deals near {university}");
  fireEvent.focus(screen.getByLabelText(/^title/));
  fireEvent.click(screen.getByRole("button", { name: "{first_name}" }));
  expect(screen.getByLabelText(/^title/)).toHaveValue("{first_name}");
  expect(within(screen.getByTestId("preview-android")).getByText("Ayesha")).toBeInTheDocument();
  expect(within(screen.getByTestId("preview-ios")).getByText("deals near LUMS")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "x".repeat(66) } });
  expect(screen.getByText("title (66/65)")).toBeInTheDocument();
  expect(screen.getByText("at most 65 characters")).toBeInTheDocument();
});

test("a screen with an id asks for it; save draft sends the campaign", async () => {
  pushCampaignsApi.create.mockResolvedValue(camp({ name: "Job push", deepLink: { route: "Career", params: { jobId: "j1" } } }));
  await openNew();
  await waitFor(() => expect(screen.getByRole("option", { name: "jobs (or one job)" })).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Job push" } });
  fireEvent.change(screen.getByLabelText("cities"), { target: { value: "Lahore" } });
  fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "new job" } });
  fireEvent.change(screen.getByLabelText(/^message/), { target: { value: "for {first_name}" } });
  fireEvent.change(screen.getByLabelText("opens"), { target: { value: "Career" } });
  fireEvent.change(screen.getByLabelText("jobId (optional)"), { target: { value: "j1" } });
  fireEvent.click(screen.getByLabelText("also add to their inbox"));
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(pushCampaignsApi.create).toHaveBeenCalledWith({
    name: "Job push", category: "dealsNearMe", title: "new job", body: "for {first_name}", alsoInbox: true,
    deepLink: { route: "Career", params: { jobId: "j1" } }, audience: { filters: { cities: ["Lahore"] } },
  }));
  expect(await screen.findByRole("button", { name: "submit" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "send test to me" })).toBeInTheDocument();
});

test("send test to me; submit", async () => {
  pushCampaignsApi.test.mockResolvedValue({ sent: true });
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "approved", reachableAtSubmit: 6 }));
  await openCampaign(camp());
  fireEvent.click(await screen.findByRole("button", { name: "send test to me" }));
  await waitFor(() => expect(pushCampaignsApi.test).toHaveBeenCalledWith("c1"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("test sent to your phone", "ok"));
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "submit", {}));
  expect(await screen.findByRole("button", { name: "send now" })).toBeInTheDocument();
});

test("waiting for approval: approve; a refusal shows the server's words", async () => {
  pushCampaignsApi.action.mockRejectedValue({ response: { data: { message: "Another admin has to approve this: not whoever made, last changed or submitted it." } } });
  await openCampaign(camp({ status: "pending_approval", approval: { required: true }, reachableAtSubmit: 1500 }));
  expect(await screen.findByText(/changing anything puts this campaign back to draft/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "approve" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "approve", {}));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Another admin has to approve/), "bad"));
  expect(screen.queryByRole("button", { name: "send now" })).not.toBeInTheDocument();
});

test("approved: send now, or schedule in Karachi time", async () => {
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "scheduled", scheduleAtKarachi: "2026-12-20 18:30" }));
  await openCampaign(camp({ status: "approved" }));
  expect(await screen.findByRole("button", { name: "send now" })).toBeInTheDocument();
  const when = screen.getByLabelText("schedule (Karachi time)");
  expect(when).toHaveAttribute("type", "datetime-local");
  fireEvent.change(when, { target: { value: "2026-12-20T18:30" } });
  fireEvent.click(screen.getByRole("button", { name: "schedule" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "send", { scheduleAt: "2026-12-20T18:30" }));
  expect(await screen.findByText("scheduled for 2026-12-20 18:30 Karachi time.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "reschedule" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "cancel campaign" })).toBeInTheDocument();
});

test("send now", async () => {
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "sending" }));
  await openCampaign(camp({ status: "approved" }));
  fireEvent.click(await screen.findByRole("button", { name: "send now" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "send", { scheduleAt: null }));
  expect(await screen.findByRole("button", { name: "pause" })).toBeInTheDocument();
});

test("scheduled: reschedule and cancel", async () => {
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "scheduled", scheduleAtKarachi: "2026-12-21 09:15" }));
  await openCampaign(camp({ status: "scheduled", scheduleAtKarachi: "2026-12-20 18:30" }));
  const when = await screen.findByLabelText("schedule (Karachi time)");
  expect(when).toHaveValue("2026-12-20T18:30");
  fireEvent.change(when, { target: { value: "2026-12-21T09:15" } });
  fireEvent.click(screen.getByRole("button", { name: "reschedule" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "reschedule", { scheduleAt: "2026-12-21T09:15" }));
  expect(await screen.findByText("scheduled for 2026-12-21 09:15 Karachi time.")).toBeInTheDocument();
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "cancelled" }));
  fireEvent.click(screen.getByRole("button", { name: "cancel campaign" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenLastCalledWith("c1", "cancel", {}));
  await waitFor(() => expect(screen.queryByRole("button", { name: "cancel campaign" })).not.toBeInTheDocument());
});

test("sending: pause; paused: resume", async () => {
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "paused" }));
  await openCampaign(camp({ status: "sending", counts: { sent: 400 } }));
  fireEvent.click(await screen.findByRole("button", { name: "pause" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "pause", {}));
  pushCampaignsApi.action.mockResolvedValue(camp({ status: "sending" }));
  fireEvent.click(await screen.findByRole("button", { name: "resume" }));
  await waitFor(() => expect(pushCampaignsApi.action).toHaveBeenCalledWith("c1", "resume", {}));
  expect(screen.queryByRole("button", { name: "save changes" })).not.toBeInTheDocument();
});

test("results: counts, 48 h actions, groups; CSV download", async () => {
  pushCampaignsApi.results.mockResolvedValue({
    targeted: 8, sent: 6, failed: 0, inbox: 8, delivered: 4, opened: 3, skipped: { pref_off: 1, no_token: 1 },
    actions48h: { appOpen: 1, dealClaim: 1, rewardClaim: 1, eventRegistration: 0, jobApplication: 0, any: 2 },
    byUniversity: [{ name: "Sample University", students: 5, sent: 5, opened: 3 }, { name: "other", students: 1, sent: 1, opened: 0 }],
    byCity: [{ name: "Lahore", students: 6, sent: 6, opened: 3 }],
  });
  pushCampaignsApi.resultsCsv.mockResolvedValue(new Blob(["section,name\n"], { type: "text/csv" }));
  global.URL.createObjectURL = jest.fn(() => "blob:x");
  global.URL.revokeObjectURL = jest.fn();
  await openCampaign(camp({ status: "sent", counts: { sent: 6 } }));
  fireEvent.click(await screen.findByRole("button", { name: "results" }));
  expect(await screen.findByText("Sample University")).toBeInTheDocument();
  expect(screen.getByText("skipped: pref off")).toBeInTheDocument();
  expect(screen.getByText("did any of these")).toBeInTheDocument();
  expect(screen.getByText("other")).toBeInTheDocument();
  expect(screen.getByText("Lahore")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "download CSV" }));
  await waitFor(() => expect(pushCampaignsApi.resultsCsv).toHaveBeenCalledWith("c1"));
  expect(global.URL.createObjectURL).toHaveBeenCalled();
});

// phase 3: brands' "promote my offer" requests
test("a 'brand requests' tab: the brands' requests; back on campaigns, 'new campaign' again", async () => {
  brandRequestsApi.list.mockResolvedValue({ items: [{ _id: "r1", status: "pending", date: "2026-12-20", brand: { name: "Sample Cafe" }, offer: { title: "Two for one", active: true }, reachableNow: { reachable: 120, under: null } }] });
  render(<PushCampaigns />);
  expect(await screen.findByRole("button", { name: "new campaign" })).toBeInTheDocument();
  expect(brandRequestsApi.list).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "brand requests" }));
  expect(await screen.findByText("Sample Cafe")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "new campaign" })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "campaigns" }));
  expect(await screen.findByRole("button", { name: "new campaign" })).toBeInTheDocument();
});

test("an approved brand request is a campaign marked 'brand request'", async () => {
  pushCampaignsApi.list.mockResolvedValue({ items: [camp({ _id: "c9", name: "Brand request: Sample Cafe", status: "scheduled", source: "brand_request" }), camp()] });
  render(<PushCampaigns />);
  const row = (await screen.findByText("Brand request: Sample Cafe")).closest("tr");
  expect(within(row).getByText("brand request")).toBeInTheDocument();
  expect(within(screen.getByText("Lahore lunch").closest("tr")).queryByText("brand request")).toBeNull();
});

// feat/push-reach-admin: important campaigns skip the daily / weekly limits and always need a second admin
test("important: counted with the limits skipped, saved, a second admin named on submit, marked in the list", async () => {
  pushCampaignsApi.create.mockResolvedValue(camp({ name: "Exam dates", important: true }));
  await openNew();
  await screen.findByText(/reachable of/);
  expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({}, "dealsNearMe"); // normal: as before
  fireEvent.click(screen.getByLabelText("important: skip the daily and weekly limits"));
  await waitFor(() => expect(pushCampaignsApi.count).toHaveBeenLastCalledWith({}, "dealsNearMe", true));
  expect(screen.getByText(/always needs a second admin/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Exam dates" } });
  fireEvent.change(screen.getByLabelText("cities"), { target: { value: "Lahore" } });
  fireEvent.change(screen.getByLabelText(/^title/), { target: { value: "exam dates are out" } });
  fireEvent.change(screen.getByLabelText(/^message/), { target: { value: "check them now" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(pushCampaignsApi.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Exam dates", important: true })));
  fireEvent.click(await screen.findByRole("button", { name: "submit" }));
  await waitFor(() => expect(confirmDialog).toHaveBeenCalledWith(expect.stringMatching(/marked important: another admin has to approve it first/), expect.anything()));
});

test("taking important off a campaign is sent as important: false", async () => {
  pushCampaignsApi.update.mockResolvedValue(camp({ important: false }));
  await openCampaign(camp({ important: true }));
  const box = await screen.findByLabelText("important: skip the daily and weekly limits");
  expect(box).toBeChecked();
  fireEvent.click(box);
  fireEvent.click(screen.getByRole("button", { name: /save/ }));
  await waitFor(() => expect(pushCampaignsApi.update).toHaveBeenCalledWith("c1", expect.objectContaining({ important: false })));
});

test("the list marks important campaigns", async () => {
  pushCampaignsApi.list.mockResolvedValue({ items: [camp({ important: true }), camp({ _id: "c2", name: "Normal one" })] });
  render(<PushCampaigns />);
  expect(await screen.findByText("important")).toBeInTheDocument();
  expect(screen.getAllByText("important")).toHaveLength(1);
});
