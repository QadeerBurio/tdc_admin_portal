// feat/brand-privacy (portal): brands see a student's first name and university only. The manual "verify student"
// check sends what the brand typed from the student's card to the server, which answers with the matching claim; the
// claims list shows no roll number, e-mail or contact buttons. New rewards name their brands; an older "All brands"
// reward keeps that choice and says it is platform-wide.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import axios from "axios";
import { AuthContext } from "../context/AuthContext";
import VerifyClaim from "./VerifyClaim";
import ClaimedUsers from "./ClaimedUsers";
import RewardsAdmin from "./RewardsAdmin";
import { engagementApi } from "../services/api";

jest.mock("axios");
jest.mock("qrcode", () => ({ toDataURL: jest.fn(() => Promise.resolve("data:image/png;base64,x")) }));
jest.mock("../portal/UniversitySelect", () => ({ id, value, onChange }) => (
  <input id={id} aria-label="University" value={value} onChange={(e) => onChange(e.target.value)} />
));
jest.mock("./RedemptionTabs", () => () => null);
jest.mock("./VoucherCampaigns", () => () => null);
jest.mock("./events/eventsApi", () => ({ uploadImage: jest.fn(), IMAGE_TYPES: ["image/png"], MAX_IMAGE_BYTES: 5e6 }));
jest.mock("react-router-dom", () => ({ Link: ({ children }) => <a href="/">{children}</a> }), { virtual: false });
jest.mock("../services/api", () => ({
  __esModule: true,
  default: {},
  engagementApi: {
    listRewards: jest.fn(), listBrands: jest.fn(), deleteReward: jest.fn(), toggleReward: jest.fn(), createReward: jest.fn(),
    updateReward: jest.fn(), rewardRedemptions: jest.fn(), rewardAudienceOptions: jest.fn(), previewRewardAudience: jest.fn(), searchRewardStudents: jest.fn(),
  },
}));

const asBrand = (ui) => render(<AuthContext.Provider value={{ token: "t", user: { _id: "brand1", role: "brand" } }}>{ui}</AuthContext.Provider>);
const claim = { _id: "s1", name: "Sana", universityName: "SZABIST", offerId: "o1", offerTitle: "Alpha 20%", discountPercentage: 20, claimedAt: new Date().toISOString(), redemptionsCount: 1, totalSaved: 200 };

beforeEach(() => {
  jest.clearAllMocks();
  axios.get.mockImplementation((url) => Promise.resolve({ data: /claimed-users/.test(url) ? [claim] : /pending-scans/.test(url) ? [] : {} }));
  axios.post.mockResolvedValue({ data: {} });
  engagementApi.listBrands.mockResolvedValue([{ _id: "b1", name: "Alpha" }]);
  engagementApi.rewardAudienceOptions.mockResolvedValue({ universities: [], cities: [], branches: [] });
});

describe("verify student (manual)", () => {
  const fill = () => {
    fireEvent.click(screen.getByRole("tab", { name: /Verify Student/ }));
    fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Sana Qureshi" } });
    fireEvent.change(screen.getByLabelText("Roll Number / ID"), { target: { value: "21K-1234" } });
    fireEvent.change(screen.getByLabelText("University"), { target: { value: "SZABIST" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify Identity/ }));
  };

  test("the typed details go to the server's match check; the list of claims is not fetched for it", async () => {
    axios.post.mockImplementation((url) => Promise.resolve({ data: /claimed-users\/match/.test(url) ? [] : {} }));
    asBrand(<VerifyClaim />);
    fill();
    await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/offers\/claimed-users\/match$/),
      { name: "Sana Qureshi", rollNo: "21K-1234", university: "SZABIST" }, expect.anything()));
    expect(axios.get.mock.calls.some(([url]) => /claimed-users$/.test(url))).toBe(false);
    expect(await screen.findByText("No active claim found")).toBeTruthy();
  });

  test("a match shows the first name and university, never a roll number", async () => {
    axios.post.mockImplementation((url) => Promise.resolve({ data: /claimed-users\/match/.test(url) ? [claim] : {} }));
    asBrand(<VerifyClaim />);
    fill();
    expect((await screen.findAllByText("Sana")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("SZABIST").length).toBeGreaterThan(0);
    expect(screen.queryByText(/roll no/i)).toBeNull();
  });

  test("too many checks: the server's message is shown", async () => {
    axios.post.mockImplementation((url) => /claimed-users\/match/.test(url)
      ? Promise.reject({ response: { status: 429, data: { message: "Too many checks. Wait a minute and try again." } } })
      : Promise.resolve({ data: {} }));
    asBrand(<VerifyClaim />);
    fill();
    expect(await screen.findByText("Too many checks. Wait a minute and try again.")).toBeTruthy();
  });
});

test("claimed users: first name and university; no roll number, e-mail or contact buttons", async () => {
  asBrand(<ClaimedUsers />);
  expect((await screen.findAllByText("Sana")).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Roll No/i)).toBeNull();
  expect(screen.queryByRole("button", { name: /^email$/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /whatsapp/ })).toBeNull();
});

describe("rewards: brands are required for new rewards", () => {
  const reward = (over) => ({
    _id: "r1", title: "free coffee", description: "", costPoints: 100, claimMode: "points", active: true, perUserLimit: 1, validDays: 30,
    stats: { redeemed: 0, active: 0, used: 0, expired: 0, stockLeft: null }, ...over,
  });

  test("a new reward has no \"All brands\" choice and can't be saved without a brand", async () => {
    engagementApi.listRewards.mockResolvedValue([]);
    render(<RewardsAdmin />);
    fireEvent.click((await screen.findAllByRole("button", { name: /new reward|create reward/ }))[0]);
    const dialog = await screen.findByRole("dialog");
    const scope = within(dialog).getByLabelText(/Brand access/);
    expect([...scope.options].map((o) => o.textContent)).toEqual(["Selected brands"]);
    fireEvent.change(within(dialog).getByLabelText("title"), { target: { value: "free coffee" } });
    fireEvent.change(within(dialog).getByLabelText(/Reward type/), { target: { value: "campaign" } });
    fireEvent.change(within(dialog).getByLabelText(/Redeems by/), { target: { value: "code" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "create reward" }));
    expect(await screen.findByText("Select at least one brand.")).toBeTruthy();
    expect(engagementApi.createReward).not.toHaveBeenCalled();
  });

  test("an older \"All brands\" reward keeps that choice, says platform-wide, and saves with no brands", async () => {
    engagementApi.listRewards.mockResolvedValue([reward({ brand: null })]);
    engagementApi.updateReward.mockResolvedValue({});
    render(<RewardsAdmin />);
    expect(await screen.findByText("platform-wide · any brand")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
    const dialog = await screen.findByRole("dialog");
    const scope = within(dialog).getByLabelText(/Brand access/);
    expect(scope.value).toBe("all");
    expect(within(dialog).getByText(/Platform-wide reward: any partner brand can accept its codes/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "save changes" }));
    await waitFor(() => expect(engagementApi.updateReward).toHaveBeenCalled());
    expect(engagementApi.updateReward.mock.calls[0][1].brands).toEqual([]);
    expect(await screen.findByText(/This is a platform-wide reward/)).toBeTruthy();
  });

  test("a reward with brands can't be switched to all brands", async () => {
    engagementApi.listRewards.mockResolvedValue([reward({ brands: [{ _id: "b1", name: "Alpha" }] })]);
    render(<RewardsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: /edit/ }));
    const dialog = await screen.findByRole("dialog");
    expect([...within(dialog).getByLabelText(/Brand access/).options].map((o) => o.textContent)).toEqual(["Selected brands"]);
  });
});
