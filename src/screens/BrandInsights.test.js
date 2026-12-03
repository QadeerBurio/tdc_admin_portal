import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import analyticsApi from "../services/analyticsApi";
import { BrandInsights } from "./BusinessAnalytics";

jest.mock("./CareerRatings", () => ({ EmployerRatingCard: () => null }));
jest.mock("../services/analyticsApi", () => ({
  __esModule: true,
  default: { brandInsights: jest.fn() },
  defaultRange: () => ({ from: "2026-11-01", to: "2026-11-30" }),
}));

test("brand insights shows confirmed totals and applies only valid date ranges", async () => {
  analyticsApi.brandInsights.mockResolvedValue({
    discounts: { redemptions: 12, billTotal: 42000, savedTotal: 3000, uniqueStudents: null },
    loyalty: {},
    surpriseBox: {},
  });
  render(<BrandInsights />);
  expect(await screen.findByText("PKR 42,000")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Customers" })).toBeTruthy();

  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
  const apply = screen.getByRole("button", { name: "Apply" });
  expect(apply.disabled).toBe(true);
  expect(analyticsApi.brandInsights).toHaveBeenCalledTimes(1);

  fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-03" } });
  expect(analyticsApi.brandInsights).toHaveBeenCalledTimes(1);
  fireEvent.click(apply);
  await waitFor(() => expect(analyticsApi.brandInsights).toHaveBeenLastCalledWith({ from: "2026-12-01", to: "2026-12-03" }));
});
