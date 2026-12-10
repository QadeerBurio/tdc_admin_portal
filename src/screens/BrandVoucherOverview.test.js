import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import axios from "axios";
import BrandVoucherOverview from "./BrandVoucherOverview";

jest.mock("axios");

const approval = { _id: "campaign-1", title: "Campus coffee", approved: false };
const report = { from: "2026-11-12", to: "2026-12-11", claims: 4, redeemed: 2, vouchers: [] };

test("approves a campaign without reloading or changing the displayed report", async () => {
  axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("voucher-approvals") ? [approval] : report }));
  axios.post.mockResolvedValue({ data: { approved: true } });
  render(<BrandVoucherOverview token="test-token" />);

  const approve = await screen.findByRole("button", { name: "Approve for this brand" });
  fireEvent.click(approve);
  expect(await screen.findByText("Campaign approved for your brand.")).toBeTruthy();
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining("/voucher-approvals/campaign-1"), {}, {
    headers: { Authorization: "Bearer test-token" },
  });
  expect(within(screen.getByRole("article")).getByText("Approved")).toBeTruthy();
  expect(screen.getByText("Direct claims")).toBeTruthy();
  expect(axios.get).toHaveBeenCalledTimes(2);
});

test("preserves the loaded report when applying a date range fails", async () => {
  axios.get.mockReset();
  axios.get
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: report })
    .mockRejectedValueOnce({ response: { status: 400, data: { message: "Choose a report range of 1 to 90 days." } } });
  render(<BrandVoucherOverview token="test-token" />);

  await screen.findByText("Direct claims");
  fireEvent.change(screen.getByLabelText("From (PKT)"), { target: { value: "2026-01-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a report range of 1 to 90 days.");
  expect(screen.getByText("Direct claims")).toBeTruthy();
});
