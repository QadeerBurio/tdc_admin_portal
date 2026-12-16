// RewardsAdmin (feat/redeem-method): one required "Redeems by" choice (QR at counter / Promo code) instead of "Reward
// type" + "kind"; every card says how it is redeemed, also for rewards saved before the choice existed (derived from
// the voucher type, like the server does).
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import RewardsAdmin, { redeemMethodOf } from "./RewardsAdmin";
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
  brands: [{ _id: "b1", name: "Alpha" }], stats: { redeemed: 0, active: 0, used: 0, expired: 0, stockLeft: null }, ...over,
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

test("the method of a reward saved before the choice existed follows its voucher type", () => {
  expect(redeemMethodOf({ kind: "tdc_card_discount" })).toBe("code");
  expect(redeemMethodOf({ kind: "brand_perk", voucher: { totalStock: 3 } })).toBe("code");
  expect(redeemMethodOf({ voucher: { version: 2 } })).toBe("qr");
  expect(redeemMethodOf({ redeemMethod: "qr" })).toBe("qr");
});

test("every card says how it is redeemed; no \"kind\" is shown", async () => {
  engagementApi.listRewards.mockResolvedValue([
    reward({ kind: "tdc_card_discount", redeemMethod: "code" }),
    reward({ _id: "r2", title: "qr drop", kind: "promo_code", voucher: { version: 2, totalStock: 5 } }),
  ]);
  render(<RewardsAdmin />);
  expect(await screen.findByText("Redeems by: Promo code")).toBeTruthy();
  expect(screen.getByText("Redeems by: QR at counter")).toBeTruthy();
  expect(screen.queryByText(/tdc card discount|promo code$/)).toBeNull();
});

test("a new reward needs the choice; \"Promo code\" sends redeemMethod code and no kind", async () => {
  engagementApi.listRewards.mockResolvedValue([]);
  engagementApi.createReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryByLabelText("kind")).toBeNull();
  expect(within(dialog).queryByLabelText("Reward type")).toBeNull();
  const method = within(dialog).getByLabelText(/Redeems by/);
  expect(method.value).toBe("");
  expect([...method.options].map((o) => o.textContent)).toEqual(["Choose how students redeem", "QR at counter (brand voucher)", "Promo code (reward campaign)"]);
  fireEvent.change(within(dialog).getByLabelText("title"), { target: { value: "free coffee" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  expect(await screen.findByText(/Choose how students redeem this reward: QR at counter or promo code/)).toBeTruthy();
  expect(engagementApi.createReward).not.toHaveBeenCalled();

  fireEvent.change(method, { target: { value: "code" } });
  await pickBrand(dialog);
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  await waitFor(() => expect(engagementApi.createReward).toHaveBeenCalled());
  const sent = engagementApi.createReward.mock.calls[0][0];
  expect(sent.redeemMethod).toBe("code");
  expect("kind" in sent).toBe(false);
  expect(sent.voucher).toBeUndefined();
});

test("\"QR at counter\" turns on the brand-voucher form (one brand, free to claim)", async () => {
  engagementApi.listRewards.mockResolvedValue([]);
  render(<RewardsAdmin />);
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "qr" } });
  expect(within(dialog).getByLabelText(/Redeems by/).value).toBe("qr");
  expect(within(dialog).getByText("Partner brand")).toBeTruthy();
  expect(within(dialog).getByText(/Use Verify Reward at the counter/)).toBeTruthy();
});

test("editing an older reward: the method is shown, locked, and sent back unchanged", async () => {
  engagementApi.listRewards.mockResolvedValue([reward({ kind: "brand_perk" })]);
  engagementApi.updateReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
  const dialog = await screen.findByRole("dialog");
  const method = within(dialog).getByLabelText(/Redeems by/);
  expect(method.value).toBe("code");
  expect(method.disabled).toBe(true);
  fireEvent.click(within(dialog).getByRole("button", { name: "save changes" }));
  await waitFor(() => expect(engagementApi.updateReward).toHaveBeenCalled());
  const sent = engagementApi.updateReward.mock.calls[0][1];
  expect(sent.redeemMethod).toBe("code");
  expect("kind" in sent).toBe(false);
});
