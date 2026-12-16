// RewardsAdmin (feat/redeem-method, feat/redeem-methods): "Reward type" (brand voucher / reward campaign) and "Redeems by"
// (QR at counter / Promo code / Both), both required on a new reward; on edit the type is locked and methods can only be added. Was: one "Redeems by" choice instead of "Reward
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

test("a new reward needs both choices; Reward campaign + Promo code sends redeemMethods [code] and no kind", async () => {
  engagementApi.listRewards.mockResolvedValue([]);
  engagementApi.createReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryByLabelText("kind")).toBeNull();
  const type = within(dialog).getByLabelText(/Reward type/);
  const method = within(dialog).getByLabelText(/Redeems by/);
  expect([...type.options].map((o) => o.textContent)).toEqual(["Choose the reward type", "Brand voucher", "Reward campaign"]);
  expect([...method.options].map((o) => o.textContent)).toEqual(["Choose how students redeem", "QR at counter", "Promo code", "Both (QR at counter or promo code)"]);
  fireEvent.change(within(dialog).getByLabelText("title"), { target: { value: "free coffee" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  expect(await screen.findByText(/Choose the reward type: brand voucher or reward campaign/)).toBeTruthy();
  fireEvent.change(type, { target: { value: "campaign" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  expect(await screen.findByText(/Choose how students redeem this reward: QR at counter, promo code or both/)).toBeTruthy();
  expect(engagementApi.createReward).not.toHaveBeenCalled();
  fireEvent.change(method, { target: { value: "code" } });
  fireEvent.click(within(dialog).getByLabelText(/Eligible brands/));
  fireEvent.mouseDown(await within(dialog).findByRole("option", { name: /Alpha/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
  await waitFor(() => expect(engagementApi.createReward).toHaveBeenCalled());
  const sent = engagementApi.createReward.mock.calls[0][0];
  expect(sent.redeemMethods).toEqual(["code"]);
  expect("kind" in sent).toBe(false);
  expect("redeemMethod" in sent).toBe(false);
  expect(sent.voucher).toBeUndefined();
});

test("Brand voucher turns on the voucher form; Both sends [qr, code]; promo code only warns about older apps", async () => {
  engagementApi.listRewards.mockResolvedValue([]);
  render(<RewardsAdmin />);
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/Reward type/), { target: { value: "voucher" } });
  expect(within(dialog).getByText("Partner brand")).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "code" } });
  expect(within(dialog).getByText("Students on older app versions won't see this code. Use Both until everyone has updated.").getAttribute("data-tone")).toBe("warn");
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "both" } });
  expect(within(dialog).queryByText(/Students on older app versions/)).toBeNull();
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "qr" } });
  expect(within(dialog).queryByText(/Students on older app versions/)).toBeNull();
});

test("a reward campaign can redeem by QR at counter too (no older-app warning for campaigns)", async () => {
  engagementApi.listRewards.mockResolvedValue([]);
  render(<RewardsAdmin />);
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/Reward type/), { target: { value: "campaign" } });
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "code" } });
  expect(within(dialog).queryByText(/Students on older app versions/)).toBeNull();
  fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "qr" } });
  expect(within(dialog).getByLabelText(/Redeems by/).value).toBe("qr");
  expect(within(dialog).queryByText("Partner brand")).toBeNull();
});

test("editing: the type is locked; methods can only be added; both are listed on the card", async () => {
  engagementApi.listRewards.mockResolvedValue([reward({ kind: "brand_perk" }), reward({ _id: "r2", title: "both ways", redeemMethods: ["qr", "code"] })]);
  engagementApi.updateReward.mockResolvedValue({});
  render(<RewardsAdmin />);
  expect(await screen.findByText("Redeems by: QR at counter · Promo code")).toBeTruthy();
  fireEvent.click((await screen.findAllByRole("button", { name: /edit/ }))[0]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByLabelText(/Reward type/).disabled).toBe(true);
  expect(within(dialog).getByLabelText(/Reward type/).value).toBe("campaign");
  const method = within(dialog).getByLabelText(/Redeems by/);
  expect(method.value).toBe("code");
  expect([...method.options].map((o) => o.value)).toEqual(["code", "both"]);
  fireEvent.change(method, { target: { value: "both" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "save changes" }));
  await waitFor(() => expect(engagementApi.updateReward).toHaveBeenCalled());
  const sent = engagementApi.updateReward.mock.calls[0][1];
  expect(sent.redeemMethods).toEqual(["qr", "code"]);
  expect("kind" in sent).toBe(false);
});
