// feat/rewards-forms (portal): the reward and voucher-campaign forms in the push-campaigns style. Basic steps first,
// everything else folded under "Advanced"; one field per thing (gender, minimum order, image, dine-in); red / orange
// notes for stock 0, dates in the past or out of order and splits that don't add up; "Active (notifies students
// now)"; a redemptions error with "try again"; campaigns with an approval badge and plain words ("unlock code",
// "students get only one campaign with this key"), claiming on by default without approvals; voucher groups with
// member counts, edit and delete.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import RewardsAdmin from "./RewardsAdmin";
import VoucherCampaigns from "./VoucherCampaigns";
import { engagementApi } from "../services/api";

jest.mock("./events/eventsApi", () => ({ uploadImage: jest.fn(), IMAGE_TYPES: ["image/png"], MAX_IMAGE_BYTES: 5e6 }));
jest.mock("qrcode", () => ({ toDataURL: jest.fn(() => Promise.resolve("data:image/png;base64,x")) }));
jest.mock("../services/api", () => ({
  __esModule: true,
  default: {},
  engagementApi: {
    listRewards: jest.fn(), listBrands: jest.fn(), deleteReward: jest.fn(), toggleReward: jest.fn(), createReward: jest.fn(),
    updateReward: jest.fn(), rewardRedemptions: jest.fn(), rewardAudienceOptions: jest.fn(), previewRewardAudience: jest.fn(), searchRewardStudents: jest.fn(),
    listVoucherCampaigns: jest.fn(), listVoucherGroups: jest.fn(), createVoucherCampaign: jest.fn(), createVoucherGroup: jest.fn(),
    updateVoucherGroup: jest.fn(), deleteVoucherGroup: jest.fn(), getVoucherCampaignReport: jest.fn(), reviewVoucherCampaign: jest.fn(),
    setVoucherCampaignActive: jest.fn(),
  },
}));

const reward = (over) => ({
  _id: "r1", title: "free coffee", description: "", costPoints: 100, claimMode: "points", active: true, perUserLimit: 1, validDays: 30,
  brands: [{ _id: "b1", name: "Alpha" }], stats: { redeemed: 3, active: 1, used: 2, expired: 0, stockLeft: null }, ...over,
});
const qrVoucher = (over) => reward({ _id: "v1", title: "QR drop", claimMode: "free", costPoints: 0, redeemMethod: "qr",
  benefit: { kind: "percent", value: 20 }, voucher: { version: 2, totalStock: 10, universityStock: [], genderStock: [], branchStock: [], ...over } });
const pickBrand = async (dialog) => {
  fireEvent.click(within(dialog).getByLabelText(/Eligible brands/));
  fireEvent.mouseDown(await within(dialog).findByRole("option", { name: /Alpha/ }));
};
const openNew = async () => {
  fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
  return screen.findByRole("dialog");
};

beforeEach(() => {
  jest.clearAllMocks();
  engagementApi.listBrands.mockResolvedValue([{ _id: "b1", name: "Alpha" }]);
  engagementApi.rewardAudienceOptions.mockResolvedValue({ universities: [{ _id: "u1", name: "SZABIST" }], cities: ["karachi"], branches: [] });
  engagementApi.listVoucherCampaigns.mockResolvedValue([]);
  engagementApi.listVoucherGroups.mockResolvedValue([]);
});

describe("reward form", () => {
  test("three basic steps; audience and voucher rules are folded under Advanced (closed)", async () => {
    engagementApi.listRewards.mockResolvedValue([]);
    render(<RewardsAdmin />);
    const dialog = await openNew();
    for (const id of ["rw-step-basics", "rw-step-benefit", "rw-step-stock"]) expect(within(dialog).getByTestId(id)).toBeTruthy();
    const advanced = within(dialog).getByTestId("rw-advanced");
    expect(advanced.tagName).toBe("DETAILS");
    expect(advanced.open).toBe(false);
    expect(within(advanced).getByText("Reward audience")).toBeTruthy();
    expect(within(within(dialog).getByTestId("rw-step-basics")).queryByText("Reward audience")).toBeNull();
  });

  test("one field per thing: no second gender, no image link, no dine-in checkbox, one minimum order", async () => {
    engagementApi.listRewards.mockResolvedValue([]);
    render(<RewardsAdmin />);
    const dialog = await openNew();
    fireEvent.change(within(dialog).getByLabelText(/Reward type/), { target: { value: "voucher" } });
    fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "qr" } });
    fireEvent.change(within(dialog).getByLabelText("Reward benefit"), { target: { value: "percent" } });
    expect(within(dialog).queryByLabelText("Eligible gender")).toBeNull();
    expect(within(dialog).queryByLabelText(/Image link/)).toBeNull();
    expect(within(dialog).queryByText("Dine-in only")).toBeNull();
    expect(within(dialog).getAllByText("Minimum order (PKR)")).toHaveLength(1);
    fireEvent.change(within(dialog).getByLabelText("Reward benefit"), { target: { value: "amount" } });
    expect(within(dialog).getAllByText("Minimum order (PKR)")).toHaveLength(1);
  });

  test("an existing image can be removed; there is no image link field", async () => {
    engagementApi.listRewards.mockResolvedValue([reward({ image: "https://img.test/r.png" })]);
    engagementApi.updateReward.mockResolvedValue({});
    render(<RewardsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByAltText("Reward preview")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove image" }));
    expect(within(dialog).queryByAltText("Reward preview")).toBeNull();
  });

  test("stock 0 → a red note", async () => {
    engagementApi.listRewards.mockResolvedValue([]);
    render(<RewardsAdmin />);
    const dialog = await openNew();
    fireEvent.change(within(dialog).getByLabelText(/remaining stock/), { target: { value: "0" } });
    const note = within(dialog).getByText("Stock is 0: nobody can claim this reward.");
    expect(note.getAttribute("data-tone")).toBe("bad");
  });

  test("voucher dates in the past or out of order → red; splits that don't add up → orange", async () => {
    engagementApi.listRewards.mockResolvedValue([]);
    render(<RewardsAdmin />);
    const dialog = await openNew();
    fireEvent.change(within(dialog).getByLabelText(/Reward type/), { target: { value: "voucher" } });
    fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "qr" } });
    fireEvent.change(within(dialog).getByLabelText("Total voucher stock"), { target: { value: "10" } });
    fireEvent.change(within(dialog).getByLabelText("Claim window opens"), { target: { value: "2030-01-10T10:00" } });
    fireEvent.change(within(dialog).getByLabelText("Claim window closes"), { target: { value: "2030-01-05T10:00" } });
    expect(within(dialog).getByText("The claim window closes before it opens.").getAttribute("data-tone")).toBe("bad");
    fireEvent.change(within(dialog).getByLabelText("Final redemption deadline"), { target: { value: "2020-01-01T10:00" } });
    expect(within(dialog).getByText("The final redemption deadline has already passed.").getAttribute("data-tone")).toBe("bad");
    fireEvent.change(within(dialog).getByLabelText("Female stock allocation"), { target: { value: "3" } });
    fireEvent.change(within(dialog).getByLabelText("Male stock allocation"), { target: { value: "4" } });
    expect(within(dialog).getByText("Gender allocations add up to 7, not the total stock of 10.").getAttribute("data-tone")).toBe("warn");
  });

  test("the active checkbox says it notifies students now", async () => {
    engagementApi.listRewards.mockResolvedValue([]);
    render(<RewardsAdmin />);
    const dialog = await openNew();
    expect(within(dialog).getByText("Active (notifies students now)")).toBeTruthy();
  });

  test("a QR voucher saved with the old dine-in checkbox opens with the Dine-in order type, and still saves dine-in only", async () => {
    engagementApi.listRewards.mockResolvedValue([qrVoucher({ dineInOnly: true })]);
    engagementApi.updateReward.mockResolvedValue({});
    render(<RewardsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Dine-in")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "save changes" }));
    await waitFor(() => expect(engagementApi.updateReward).toHaveBeenCalled());
    const sent = engagementApi.updateReward.mock.calls[0][1].voucher;
    expect(sent.orderModes).toEqual(["dine_in"]);
    expect(sent.dineInOnly).toBe(true);
  });

  test("a voucher's gender is in the audience (one place), and an existing one opens there", async () => {
    engagementApi.listRewards.mockResolvedValue([{ ...qrVoucher({}), audience: { genders: ["Female"] } }]);
    render(<RewardsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Who can see and redeem this reward?").value).toBe("targeted");
  });

  test("redemptions that fail to load say so, with try again", async () => {
    engagementApi.listRewards.mockResolvedValue([reward({})]);
    engagementApi.rewardRedemptions.mockRejectedValueOnce({ response: { data: { message: "Server is busy." } } }).mockResolvedValueOnce({ items: [] });
    render(<RewardsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: /redemptions|codes/i }));
    expect(await screen.findByText(/Server is busy\./)).toBeTruthy();
    expect(screen.queryByText("no redemptions yet.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "try again" }));
    expect(await screen.findByText("no redemptions yet.")).toBeTruthy();
    expect(engagementApi.rewardRedemptions).toHaveBeenCalledTimes(2);
  });
});

describe("voucher campaigns", () => {
  const vouchers = [{ _id: "v1", title: "QR drop", brands: [{ name: "Alpha" }] }];
  const openCampaign = async () => {
    render(<VoucherCampaigns vouchers={vouchers} />);
    fireEvent.click(await screen.findByRole("button", { name: "Create campaign" }));
    return screen.findByRole("dialog");
  };

  test("steps, Advanced folded, plain names", async () => {
    const dialog = await openCampaign();
    for (const id of ["vc-step-campaign", "vc-step-vouchers", "vc-step-audience", "vc-step-limits", "vc-step-launch"]) expect(within(dialog).getByTestId(id)).toBeTruthy();
    expect(within(dialog).getByTestId("vc-advanced").open).toBe(false);
    const how = within(dialog).getByLabelText("How students unlock the campaign");
    expect([...how.options].map((o) => o.textContent)).toContain("Unlock code (students type it)");
    expect([...how.options].map((o) => o.textContent)).not.toContain("Promo code");
    fireEvent.change(how, { target: { value: "promo" } });
    expect(within(dialog).getByLabelText("Unlock code")).toBeTruthy();
    expect(within(dialog).getByText(/6–40 letters/)).toBeTruthy();
    expect(within(dialog).getByLabelText("One-per-student key")).toBeTruthy();
    expect(within(dialog).getByText(/Students get only one campaign with this key/)).toBeTruthy();
    expect(within(dialog).queryByText("Mutually exclusive group")).toBeNull();
  });

  test("no approvals: claiming is on by default; an approval turns it off with a note", async () => {
    engagementApi.createVoucherCampaign.mockResolvedValue({ _id: "c1", distribution: "open" });
    const dialog = await openCampaign();
    expect(within(dialog).getByLabelText("Open for claiming now (no approvals needed)").checked).toBe(true);
    fireEvent.click(within(dialog).getByLabelText("Require a second admin to approve"));
    expect(within(dialog).queryByLabelText("Open for claiming now (no approvals needed)")).toBeNull();
    expect(within(dialog).getByText(/Claiming opens once every approval is in/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Campaign title"), { target: { value: "Welcome" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save campaign" }));
    await waitFor(() => expect(engagementApi.createVoucherCampaign).toHaveBeenCalled());
    expect(engagementApi.createVoucherCampaign.mock.calls[0][0].active).toBe(false);
  });

  test("a campaign waiting for approval has a badge and says who it waits for", async () => {
    engagementApi.listVoucherCampaigns.mockResolvedValue([{ _id: "c1", title: "Welcome", active: false, distribution: "open", scope: "single",
      approval: { internalRequired: true, internalState: "review", brandRequired: true, requiredBrands: ["b1", "b2"], brandApprovals: [{ brand: "b1" }] } }]);
    render(<VoucherCampaigns vouchers={vouchers} />);
    expect(await screen.findByText("Needs approval")).toBeTruthy();
    expect(screen.getByTestId("approval-explainer").textContent).toMatch(/a second admin to approve and 1 brand to approve in their portal\. Students can't claim it yet\./);
  });

  test("voucher groups: member counts, edit sends the change, delete in use shows why", async () => {
    engagementApi.listVoucherGroups.mockResolvedValue([
      { _id: "g1", name: "SZABIST students", kind: "rule", members: 42, usedBy: [{ _id: "c1", title: "Welcome" }], audience: { universities: ["u1"], cities: [], genders: [], students: [] } },
      { _id: "g2", name: "Invite list", kind: "upload", members: 3, listed: 10, usedBy: [], audience: {} },
    ]);
    engagementApi.updateVoucherGroup.mockResolvedValue({});
    engagementApi.deleteVoucherGroup.mockRejectedValue({ response: { status: 409, data: { message: "1 campaign uses this group. Remove it from that campaign first." } } });
    render(<VoucherCampaigns vouchers={vouchers} />);
    const list = await screen.findByTestId("voucher-groups");
    expect(within(list).getByText("42 members")).toBeTruthy();
    expect(within(list).getByText("3 of 10 e-mails joined")).toBeTruthy();
    expect(within(list).getByText("Used by 1 campaign")).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: "edit SZABIST students" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Membership").disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Group name"), { target: { value: "SZABIST (verified)" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save group" }));
    await waitFor(() => expect(engagementApi.updateVoucherGroup).toHaveBeenCalled());
    expect(engagementApi.updateVoucherGroup.mock.calls[0][0]).toBe("g1");
    expect(engagementApi.updateVoucherGroup.mock.calls[0][1]).toMatchObject({ name: "SZABIST (verified)", kind: "rule", audience: { universities: ["u1"] } });
    fireEvent.click(within(await screen.findByTestId("voucher-groups")).getByRole("button", { name: "delete SZABIST students" }));
    fireEvent.click(await screen.findByRole("button", { name: "yes, continue" }));
    expect(await screen.findByText("1 campaign uses this group. Remove it from that campaign first.")).toBeTruthy();
  });
});
