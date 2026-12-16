// RewardsAdmin (fix/rewards-batch-a): the per-user limit is at least 1 or "unlimited per student" (sent as null, shown as
// "no limit per student"), and deleting a reward students still hold codes for is refused by the server; the page then
// offers to pause it instead.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import RewardsAdmin from "./RewardsAdmin";
import { engagementApi } from "../services/api";

jest.mock("./VoucherCampaigns", () => () => null);
jest.mock("./events/eventsApi", () => ({ uploadImage: jest.fn(), IMAGE_TYPES: ["image/png"], MAX_IMAGE_BYTES: 5e6 }));
jest.mock("../services/api", () => ({
  __esModule: true,
  default: {},
  engagementApi: {
    listRewards: jest.fn(), listBrands: jest.fn(), deleteReward: jest.fn(), toggleReward: jest.fn(), createReward: jest.fn(),
    updateReward: jest.fn(), rewardRedemptions: jest.fn(), rewardAudienceOptions: jest.fn(), previewRewardAudience: jest.fn(), searchRewardStudents: jest.fn(),
  },
}));

const reward = (over) => ({
  _id: "r1", title: "free coffee", description: "", costPoints: 100, claimMode: "points", active: true, perUserLimit: 1, validDays: 30,
  kind: "promo_code", brands: [{ _id: "b1", name: "Alpha" }], stats: { redeemed: 3, active: 1, used: 2, expired: 0, stockLeft: null }, ...over,
});

// new rewards name their brands (feat/brand-privacy): pick "Alpha"
const pickBrand = async (dialog) => {
  fireEvent.click(within(dialog).getByLabelText(/Eligible brands/));
  fireEvent.mouseDown(await within(dialog).findByRole("option", { name: /Alpha/ }));
};

beforeEach(() => {
  jest.clearAllMocks();
  engagementApi.listBrands.mockResolvedValue([{ _id: "b1", name: "Alpha" }]);
  engagementApi.rewardAudienceOptions.mockResolvedValue({ universities: [], cities: [], branches: [] });
});

test("a reward with no per-student limit says so on its card", async () => {
  engagementApi.listRewards.mockResolvedValue([reward({ perUserLimit: 0 }), reward({ _id: "r2", title: "cake", perUserLimit: 2 })]);
  render(<RewardsAdmin />);
  expect(await screen.findByText("no limit per student")).toBeTruthy();
  expect(screen.getByText("limit 2/user")).toBeTruthy();
});

test("delete refused (students hold active codes) → offers to pause, and pausing sends active: false", async () => {
  engagementApi.listRewards.mockResolvedValue([reward()]);
  const message = "1 student still holds an active code for this reward. Pause it instead: no new claims, and their codes keep working.";
  engagementApi.deleteReward.mockRejectedValue({ response: { status: 409, data: { code: "REWARD_HAS_ACTIVE_CODES", activeCodes: 1, message } } });
  engagementApi.toggleReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: /delete/ }));
  fireEvent.click(await screen.findByRole("button", { name: "yes, continue" })); // "Delete …? This cannot be undone."
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.getByText("this reward can't be deleted")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "pause it" }));
  await waitFor(() => expect(engagementApi.toggleReward).toHaveBeenCalledWith("r1", false));
  expect(await screen.findByText(/Paused\. No new claims; students keep their codes\./)).toBeTruthy();
});

test("delete refused, admin keeps it active → nothing is paused", async () => {
  engagementApi.listRewards.mockResolvedValue([reward()]);
  engagementApi.deleteReward.mockRejectedValue({ response: { status: 409, data: { code: "REWARD_HAS_ACTIVE_CODES", message: "2 students still hold active codes for this reward. Pause it instead: no new claims, and their codes keep working." } } });
  render(<RewardsAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: /delete/ }));
  fireEvent.click(await screen.findByRole("button", { name: "yes, continue" }));
  fireEvent.click(await screen.findByRole("button", { name: "keep it active" }));
  await new Promise((ok) => setTimeout(ok, 20));
  expect(engagementApi.toggleReward).not.toHaveBeenCalled();
});

test("another delete error shows the server's message, not \"failed\"", async () => {
  engagementApi.listRewards.mockResolvedValue([reward()]);
  engagementApi.deleteReward.mockRejectedValue({ response: { status: 500, data: { message: "Something went wrong. Please try again." } } });
  render(<RewardsAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: /delete/ }));
  fireEvent.click(await screen.findByRole("button", { name: "yes, continue" }));
  expect(await screen.findByText("Something went wrong. Please try again.")).toBeTruthy();
});

test("per-user limit: 0 is refused in the form; \"unlimited per student\" sends null", async () => {
  engagementApi.listRewards.mockResolvedValue([]);
  engagementApi.createReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("title"), { target: { value: "free coffee" } });
  fireEvent.change(within(dialog).getByLabelText(/Reward type/), { target: { value: "campaign" } });
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "code" } });
  await pickBrand(dialog);
  const limit = within(dialog).getByLabelText(/per-user limit/);
  fireEvent.change(limit, { target: { value: "0" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  expect(await screen.findByText(/per-user limit of at least 1, or tick "unlimited per student"/)).toBeTruthy();
  expect(engagementApi.createReward).not.toHaveBeenCalled();

  fireEvent.click(within(dialog).getByLabelText("unlimited per student"));
  expect(limit.disabled).toBe(true);
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  await waitFor(() => expect(engagementApi.createReward).toHaveBeenCalled());
  expect(engagementApi.createReward.mock.calls[0][0].perUserLimit).toBeNull();
});

test("per-user limit 3 is sent as 3; editing a reward saved with 0 opens with \"unlimited\" ticked", async () => {
  engagementApi.listRewards.mockResolvedValue([reward({ perUserLimit: 0 })]);
  engagementApi.updateReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByLabelText("unlimited per student").checked).toBe(true);
  fireEvent.click(within(dialog).getByLabelText("unlimited per student"));
  fireEvent.change(within(dialog).getByLabelText(/per-user limit/), { target: { value: "3" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "save changes" }));
  await waitFor(() => expect(engagementApi.updateReward).toHaveBeenCalled());
  expect(engagementApi.updateReward.mock.calls[0][1].perUserLimit).toBe(3);
});
