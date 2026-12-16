// CreateOffer (fix/rewards-batch-a): an offer needs a redeem method (in-store and / or online) before it is sent, the
// "valid until" day can't be in the past (Karachi time) and is sent as the plain day; the server's message is shown.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import axios from "axios";
import CreateOffer from "./CreateOffer";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("react-router-dom", () => ({ Link: ({ children }) => children, useOutletContext: () => ({ offers: [] }) }));

const karachiToday = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);

function fill() {
  render(<CreateOffer />);
  fireEvent.change(screen.getByLabelText(/brand name/), { target: { value: "Alpha" } });
  fireEvent.change(screen.getByLabelText(/what do students get/), { target: { value: "20% off" } });
  fireEvent.change(screen.getByLabelText(/category/), { target: { value: "Restaurant" } });
  fireEvent.click(screen.getByRole("button", { name: /^20%$/ }));
  const file = new File(["x"], "offer.png", { type: "image/png" });
  global.URL.createObjectURL = jest.fn(() => "blob:offer");
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: /publish|create|save/i }));

beforeEach(() => jest.clearAllMocks());

test("neither in-store nor online → a plain message, nothing sent", async () => {
  fill();
  submit();
  expect(await screen.findByText("Choose how students redeem this offer: in-store, online, or both.")).toBeTruthy();
  expect(axios.post).not.toHaveBeenCalled();
});

test("valid until: today at the earliest (Karachi), with a plain hint", () => {
  render(<CreateOffer />);
  const until = screen.getByLabelText("valid until");
  expect(until.getAttribute("min")).toBe(karachiToday());
  expect(screen.getByText(/after this day ends \(Karachi time\) the offer is hidden from students/)).toBeTruthy();
});

test("a past valid-until day → refused before sending", async () => {
  fill();
  fireEvent.click(screen.getByLabelText("in-store"));
  fireEvent.change(screen.getByLabelText("valid until"), { target: { value: "2020-01-01" } });
  submit();
  expect(await screen.findByText("The end date has already passed. Choose today or a later day.")).toBeTruthy();
  expect(axios.post).not.toHaveBeenCalled();
});

test("in-store with an end day → sent with isInStore true and the plain day; a server refusal is shown as is", async () => {
  axios.post.mockRejectedValue({ response: { data: { message: "Choose how students redeem this offer: in-store (QR at the counter), online (promo code), or both." } } });
  fill();
  fireEvent.click(screen.getByLabelText("in-store"));
  fireEvent.change(screen.getByLabelText("valid until"), { target: { value: "2099-12-31" } });
  submit();
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  const body = axios.post.mock.calls[0][1];
  expect(body.get("isInStore")).toBe("true");
  expect(body.get("isOnline")).toBe("false");
  expect(body.get("validUntil")).toBe("2099-12-31");
  expect(await screen.findByText(/in-store \(QR at the counter\), online \(promo code\), or both/)).toBeTruthy();
});
