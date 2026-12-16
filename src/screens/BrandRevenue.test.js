// feat/brand-revenue (portal): the brand's Revenue page and the admin's Brands revenue read the same server answer.
//   - the explainer line, the six totals, the four sources, the trend, the transactions (first name + university)
//   - period / branch / source / page go to the server (Karachi days there), errors say so with try again
//   - admin: every brand with each source and a 30-day trend, search, sort, a totals row; a brand opens the brand's
//     own view, with "show combined bills separately"
//   - savings history: dates, filters, sort and paging on the server
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import api from "../services/api";
import axios from "axios";
import BrandRevenue from "./BrandRevenue";
import AllBrandsRevenue from "./AllBrandsRevenue";
import SavingsHistory from "./SavingsHistory";
import { AuthContext } from "../context/AuthContext";

jest.mock("../services/api", () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock("axios");
jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn(), useLocation: () => ({ pathname: "/" }), Link: ({ children }) => children, Navigate: () => null }));

const totals = (o = {}) => ({ revenue: 14700, sales: 18800, discount: 4100, transactions: 18, uniqueStudents: 3, withoutBill: 2, combined: 1, ...o });
const src = (revenue, transactions, withoutBill = 0) => totals({ revenue, transactions, withoutBill, combined: 0 });
const brandView = (o = {}) => ({
  period: { period: "30d", from: "2026-11-17", to: "2026-12-16" },
  totals: totals(), bySource: { offer: src(8560, 10), loyalty: src(1080, 2, 1), surprise_box: src(1200, 2), reward: src(3860, 4, 1) },
  byBranch: [], branches: [{ id: "b1", name: "Main counter" }],
  trend: [{ day: "2026-12-15", revenue: 500, transactions: 2 }, { day: "2026-12-16", revenue: 360, transactions: 1 }],
  transactions: { total: 2, page: 1, pages: 1, pageSize: 25, rows: [
    { id: "offer:1", at: "2026-12-12T05:00:00Z", day: "2026-12-12", source: "offer", sources: ["offer", "reward"], combined: true, branch: null, bill: 2500, discount: 750, paid: 1750, detail: "Alpha 20%", student: { name: "Sana", university: "SZABIST" } },
    { id: "reward:2", at: "2026-12-11T05:00:00Z", day: "2026-12-11", source: "reward", sources: ["reward"], combined: false, branch: { id: "b1", name: "Main counter" }, bill: null, discount: 0, paid: 0, detail: "Free cookie", student: { name: "Taha", university: "NED University" } },
  ] }, ...o,
});

beforeEach(() => jest.clearAllMocks());
const lastParams = () => api.get.mock.calls[api.get.mock.calls.length - 1][1]?.params;

describe("brand Revenue page", () => {
  test("the explainer, six totals, four sources, the trend and the transactions", async () => {
    api.get.mockResolvedValue({ data: brandView() });
    render(<BrandRevenue />);
    expect(await screen.findByText("Revenue is what students paid you through tdc, after their discount.")).toBeTruthy();
    const cards = await screen.findByTestId("revenue-totals");
    for (const [label, value] of [["Revenue (paid by students)", "Rs 14,700"], ["Sales before discount", "Rs 18,800"], ["Discount given", "Rs 4,100"], ["Transactions", "18"], ["Students", "3"], ["without a bill", "2"]]) {
      expect(within(cards).getByText(label)).toBeTruthy();
      expect(within(cards).getByText(value)).toBeTruthy();
    }
    const sources = screen.getByTestId("revenue-sources");
    for (const label of ["Offers", "Loyalty", "Surprise Box", "Rewards"]) expect(within(sources).getByText(label)).toBeTruthy();
    expect(within(sources).getByText("Rs 8,560")).toBeTruthy();
    expect(screen.getByTestId("revenue-trend").querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByText("Offers + Rewards")).toBeTruthy();
    expect(screen.getByText("combined")).toBeTruthy();
    expect(screen.getByText("Sana")).toBeTruthy();
    expect(screen.getByText("SZABIST")).toBeTruthy();
    expect(screen.getByText("no bill")).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("/brand-revenue/me", expect.objectContaining({ params: expect.objectContaining({ period: "30d", page: 1 }) }));
  });

  test("period, branch and source go to the server", async () => {
    api.get.mockResolvedValue({ data: brandView() });
    render(<BrandRevenue />);
    await screen.findByTestId("revenue-totals");
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    await waitFor(() => expect(lastParams().period).toBe("7d"));
    fireEvent.change(screen.getByLabelText("branch"), { target: { value: "b1" } });
    await waitFor(() => expect(lastParams().branch).toBe("b1"));
    fireEvent.change(screen.getByLabelText("branch"), { target: { value: "none" } });
    await waitFor(() => expect(lastParams().branch).toBe("none"));
    fireEvent.click(within(screen.getByRole("group", { name: "source" })).getByRole("button", { name: "Rewards" }));
    await waitFor(() => expect(lastParams().source).toBe("reward"));
    fireEvent.click(screen.getByRole("button", { name: "custom" }));
    fireEvent.change(screen.getByLabelText("from"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("to"), { target: { value: "2026-12-15" } });
    fireEvent.click(screen.getByRole("button", { name: "show" }));
    await waitFor(() => expect(lastParams()).toEqual(expect.objectContaining({ period: "custom", from: "2026-12-01", to: "2026-12-15" })));
    expect(screen.queryByLabelText("show combined bills separately")).toBeNull();
  });

  test("an error says so, with try again", async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: "The server is busy." } } }).mockResolvedValue({ data: brandView() });
    render(<BrandRevenue />);
    expect(await screen.findByText(/The server is busy\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "try again" }));
    expect(await screen.findByTestId("revenue-totals")).toBeTruthy();
  });
});

describe("admin Brands revenue", () => {
  const brands = {
    period: { period: "30d", from: "2026-11-17", to: "2026-12-16" },
    totals: totals({ revenue: 20100 }), bySource: { offer: src(13060, 11), loyalty: src(1080, 2), surprise_box: src(1200, 2), reward: src(3860, 4) },
    brands: [
      { brandId: "A", name: "Alpha Cafe", ...totals(), bySource: brandView().bySource, trend30: Array(30).fill(0).map((_, i) => (i === 29 ? 360 : 0)) },
      { brandId: "B", name: "Beta", ...totals({ revenue: 4500, transactions: 1 }), bySource: { offer: src(4500, 1), loyalty: src(0, 0), surprise_box: src(0, 0), reward: src(0, 0) }, trend30: Array(30).fill(0) },
    ],
    deletedBrands: totals({ revenue: 900, transactions: 1 }),
  };

  test("every brand, each source, a 30-day trend, the totals row; search and sort", async () => {
    api.get.mockResolvedValue({ data: brands });
    render(<AllBrandsRevenue />);
    const table = await screen.findByRole("table", { name: "brands revenue" });
    expect(within(table).getAllByRole("row").map((r) => r.querySelector("td")?.textContent).filter(Boolean)).toEqual(["Alpha Cafe", "Beta", "deleted brands", "all brands"]);
    expect(within(screen.getByTestId("brands-total-row")).getByText("Rs 20,100")).toBeTruthy();
    expect(within(table).getAllByRole("img", { name: /last 30 days/ })).toHaveLength(2);
    fireEvent.click(within(table).getByRole("button", { name: /^revenue/ }));
    expect(within(table).getAllByRole("row")[1].textContent).toMatch(/^Beta/);
    fireEvent.change(screen.getByLabelText("search brands"), { target: { value: "alp" } });
    expect(within(table).queryByText("Beta")).toBeNull();
    expect(api.get).toHaveBeenCalledWith("/brand-revenue/admin/brands", expect.objectContaining({ params: { period: "30d" } }));
  });

  test("a brand opens the brand's own view, with show combined bills separately", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/brand-revenue/admin/brands" ? brands : brandView() }));
    render(<AllBrandsRevenue />);
    fireEvent.click(await screen.findByRole("button", { name: "Alpha Cafe" }));
    expect(await screen.findByTestId("revenue-totals")).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("/brand-revenue/admin/brands/A", expect.anything());
    fireEvent.click(screen.getByLabelText("show combined bills separately"));
    await waitFor(() => expect(lastParams().separate).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "all brands" }));
    expect(await screen.findByRole("table", { name: "brands revenue" })).toBeTruthy();
  });
});

test("savings history: dates, filters, sort and paging go to the server; the cards are its totals", async () => {
  axios.get.mockResolvedValue({ data: { items: [{ name: "Sana", university: "SZABIST", brand: "Alpha 20%", bill: 400, saved: 40, paid: 360, date: "2026-12-09T19:00:00Z", redemptionType: "qr", platform: "in-store" }],
    total: 120, page: 1, pages: 3, pageSize: 50, totals: { paid: 9060, saved: 940, bill: 10000, online: 2, inStore: 118, averageDiscount: 7.8, topOffer: "Alpha 20%" } } });
  render(<AuthContext.Provider value={{ token: "t", user: { role: "brand" } }}><SavingsHistory /></AuthContext.Provider>);
  expect(await screen.findByText("Page 1 of 3 · 120 transactions")).toBeTruthy();
  expect(screen.getAllByText(/9,060/).length).toBeGreaterThan(0);
  const params = () => axios.get.mock.calls[axios.get.mock.calls.length - 1][1]?.params;
  expect(params()).toEqual(expect.objectContaining({ page: 1, pageSize: 50, sort: "date", dir: "desc" }));
  fireEvent.click(screen.getByRole("button", { name: "next" }));
  await waitFor(() => expect(params().page).toBe(2));
  fireEvent.click(screen.getByRole("button", { name: "dates" }));
  fireEvent.change(screen.getByLabelText("from date"), { target: { value: "2026-12-10" } });
  await waitFor(() => expect(params()).toEqual(expect.objectContaining({ from: "2026-12-10", to: "2026-12-10", page: 1 })));
});
