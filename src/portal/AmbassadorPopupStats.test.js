// feat/ambassador-popup (portal): the crew page shows the new-student popup's counts (counts only)
import React from "react";
import { render, screen } from "@testing-library/react";
import AmbassadorPopupStats from "./AmbassadorPopupStats";
import { crewApi } from "../services/api";

jest.mock("../services/api", () => ({ crewApi: { popupStats: jest.fn() } }));

test("five counts with their names", async () => {
  crewApi.popupStats.mockResolvedValue({ success: true, data: { shown: 1200, applyTaps: 84, started: 61, submitted: 40, notNow: 610 } });
  render(<AmbassadorPopupStats />);
  expect(await screen.findByText("1,200")).toBeTruthy();
  for (const [label, n] of [["shown", "1,200"], ["apply taps", "84"], ["applications started", "61"], ["submitted", "40"], ["not now", "610"]]) {
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText(n)).toBeTruthy();
  }
});

test("an error says so", async () => {
  crewApi.popupStats.mockRejectedValue(new Error("x"));
  render(<AmbassadorPopupStats />);
  expect(await screen.findByRole("alert")).toHaveTextContent("couldn't load the popup numbers.");
});
