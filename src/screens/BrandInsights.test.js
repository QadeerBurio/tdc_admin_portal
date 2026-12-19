import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import analyticsApi from "../services/analyticsApi";
import { BrandInsights } from "./BusinessAnalytics";

// the insights tabs need a router (InsightsTabs.test.js covers them)
jest.mock("./InsightsTabs", () => () => null);
jest.mock("./CareerRatings", () => ({ EmployerRatingCard: () => null }));
jest.mock("../services/analyticsApi", () => ({
  __esModule: true,
  default: { brandInsights: jest.fn() },
  defaultRange: () => ({ from: "2026-11-01", to: "2026-11-30" }),
}));

test("brand insights shows confirmed totals and applies only valid date ranges", async () => {
  analyticsApi.brandInsights.mockResolvedValue({
    range: { from: "2026-11-03T19:00:00.000Z", to: "2026-12-03T18:59:59.999Z" },
    discounts: { redemptions: 12, billTotal: 42000, savedTotal: 3000, uniqueStudents: null },
    loyalty: {},
    surpriseBox: {},
  });
  render(<BrandInsights />);
  expect(await screen.findByText("PKR 42,000")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Customers" })).toBeTruthy();

  expect(screen.getByText("4 Nov 2026 to 3 Dec 2026")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Loyalty" }));
  expect(screen.queryByRole("heading", { name: "Customers" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Loyalty" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Surprise Boxes" })).toBeNull();
  expect(analyticsApi.brandInsights).toHaveBeenCalledTimes(1);

  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
  const apply = screen.getByRole("button", { name: "Apply" });
  expect(apply.disabled).toBe(true);
  expect(analyticsApi.brandInsights).toHaveBeenCalledTimes(1);

  fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-03" } });
  expect(analyticsApi.brandInsights).toHaveBeenCalledTimes(1);
  fireEvent.click(apply);
  await waitFor(() => expect(analyticsApi.brandInsights).toHaveBeenLastCalledWith({ from: "2026-12-01", to: "2026-12-03" }));
  const lastWeek = screen.getByRole("button", { name: "Last 7 days" });
  await waitFor(() => expect(lastWeek.disabled).toBe(false));
  fireEvent.click(lastWeek);
  await waitFor(() => expect(analyticsApi.brandInsights).toHaveBeenCalledTimes(3));
  const [{ from, to }] = analyticsApi.brandInsights.mock.calls[2];
  expect(Date.parse(to) - Date.parse(from)).toBe(6 * 864e5);
});
