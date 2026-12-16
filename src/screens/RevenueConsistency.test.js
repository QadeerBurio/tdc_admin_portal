// fix/revenue-consistency (portal): every money number is the server's shared answer, with one set of names.
//   - dashboard: "Transactions" and "Revenue (paid by students)" are the Revenue page's all-time totals; "claims" says
//     what it counts (saved discounts, not money)
//   - Redemptions page: the five cards and the totals row are the server's totals (the Revenue page's for the period),
//     rows without a bill say so, loyalty / Surprise Box / reward rows are listed and filterable
import React from "react";
import fs from "fs";
import path from "path";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import axios from "axios";
import { BrandDashboard } from "./Home";
import SavingsHistory from "./SavingsHistory";
import { AuthContext } from "../context/AuthContext";

jest.mock("axios");
jest.mock("../portal/revenueApi", () => ({ revenueApi: { mine: jest.fn() } }));
jest.mock("../portal/useFlagsMe", () => () => ({}));
jest.mock("react-router-dom", () => ({
  useNavigate: () => jest.fn(), useLocation: () => ({ pathname: "/home" }), Link: ({ children }) => children, Outlet: () => null, Navigate: () => null,
  useOutletContext: () => ({ stats: { totalLeads: 41, completedRedemptions: 32, totalRevenue: 50657.99 }, leads: [], offers: [], loading: false, brandName: "Quick Bites" }),
}));

beforeEach(() => jest.clearAllMocks());

test("dashboard: Transactions and Revenue (paid by students) with what they count", () => {
  render(<BrandDashboard />);
  expect(screen.getByText("Transactions")).toBeTruthy();
  expect(screen.getByText("32")).toBeTruthy();
  expect(screen.getByText(/a bill paid two ways counts once/)).toBeTruthy();
  expect(screen.getByText("Revenue (paid by students)")).toBeTruthy();
  expect(screen.getByText("rs 50,657.99")).toBeTruthy();
  expect(screen.getByText("claims")).toBeTruthy();
  expect(screen.queryByText("revenue from tdc")).toBeNull();
});

test("dashboard source: both tiles come from the Revenue page's all-time totals (not the offers list)", () => {
  const src = fs.readFileSync(path.join(__dirname, "Home.js"), "utf8");
  expect(src).toMatch(/revenueApi\.mine\(\{ period: "all", pageSize: 1 \}\)\.then\(\(d\) => d\?\.totals/);
  expect(src).toMatch(/completedRedemptions: totals\.transactions \|\| 0/);
  expect(src).toMatch(/totalRevenue: totals\.revenue \|\| 0/);
  expect(src).not.toMatch(/completedRedemptions: savingRes\.data\.length/);
});

test("Redemptions page: five named cards and the totals row = the server's totals; rows without a bill; all sources", async () => {
  axios.get.mockResolvedValue({ data: {
    items: [
      { id: "offer:1", name: "Sana", university: "SZABIST", brand: "Quick 15%", bill: 3500, saved: 700, paid: 2800, date: "2026-12-01T06:00:00Z", redemptionType: "qr", platform: "in-store", combined: true },
      { id: "loyalty:2", name: "Taha", university: "NED", brand: "free drink", bill: null, saved: 0, paid: 0, date: "2026-12-02T06:00:00Z", redemptionType: "loyalty", platform: "loyalty" },
    ],
    total: 2, page: 1, pages: 1, pageSize: 50,
    totals: { revenue: 50657.99, sales: 59600.5, discount: 8942.51, transactions: 32, students: 21, paid: 50657.99, bill: 59600.5, saved: 8942.51, online: 4, inStore: 27, topOffer: "Quick 15%" },
  } });
  render(<AuthContext.Provider value={{ token: "t", user: { role: "brand" } }}><SavingsHistory /></AuthContext.Provider>);
  const row = await screen.findByTestId("redemptions-totals");
  expect(row).toHaveTextContent("Revenue (paid by students): ₨ 50,657.99");
  expect(row).toHaveTextContent("Sales before discount: ₨ 59,600.5");
  expect(row).toHaveTextContent("Discount given: ₨ 8,942.51");
  expect(row).toHaveTextContent("Transactions: 32");
  for (const label of ["Revenue (paid by students)", "Sales before discount", "Discount given", "Transactions", "Students"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  expect(screen.getByText("21")).toBeTruthy();
  expect(await screen.findByText("no bill entered")).toBeTruthy();
  expect(await screen.findByText("loyalty reward")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Surprise Box" }));
  await waitFor(() => expect(axios.get.mock.calls[axios.get.mock.calls.length - 1][1].params).toEqual(expect.objectContaining({ type: "surprise_box" })));
});
