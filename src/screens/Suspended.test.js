// feat/account-suspension (portal): the suspended screen for a brand / employer.
//   - until (Karachi time) or "permanently", the reason in plain words, what is hidden
//   - one appeal (at least 10 characters), then "waiting"; a kept appeal shows our reply; no second appeal box
//   - sign out, delete account and privacy links; an ended suspension opens the portal again
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Suspended from "./Suspended";
import { AuthContext } from "../context/AuthContext";
import { accountApi, getSuspension, setSuspension } from "../portal/suspension";

jest.mock("react-router-dom", () => ({ Link: ({ to, children }) => <a href={to}>{children}</a> }));
jest.mock("../web/site", () => ({ Logo: () => null, LINKS: { hello: "hello@test" } }));
jest.mock("../portal/suspension", () => {
  const real = jest.requireActual("../portal/suspension");
  return { ...real, accountApi: { suspension: jest.fn(), appeal: jest.fn() } };
});

const logout = jest.fn();
const show = (role = "brand") => render(<AuthContext.Provider value={{ user: { role }, logout }}><Suspended /></AuthContext.Provider>);
const timed = (o = {}) => ({ suspended: true, until: "2026-12-20T10:00:00Z", untilText: "20 Dec 2026, 3:00 pm (Karachi time)", permanent: false, reason: "misusing discount codes", reasonCode: "code_misuse", appeal: null, canAppeal: true, ...o });

beforeEach(() => { jest.clearAllMocks(); setSuspension(null); });

test("until in Karachi time, the reason, what is hidden; sign out; delete and privacy links", async () => {
  accountApi.suspension.mockResolvedValue(timed());
  show("brand");
  expect(await screen.findByText("until 20 Dec 2026, 3:00 pm (Karachi time)")).toBeTruthy();
  expect(screen.getByText(/misusing discount codes/)).toBeTruthy();
  expect(screen.getByText(/offers and Surprise Boxes are/)).toBeTruthy();
  expect(screen.getByText("delete your account").getAttribute("href")).toBe("/delete-account#web");
  expect(screen.getByText("privacy policy").getAttribute("href")).toBe("/privacy");
  fireEvent.click(screen.getAllByText("sign out")[0]);
  expect(logout).toHaveBeenCalled();
});

test("permanently, for an employer", async () => {
  accountApi.suspension.mockResolvedValue(timed({ until: null, untilText: null, permanent: true, reason: "a fake or duplicate account" }));
  show("employee");
  expect(await screen.findByTestId("suspended-until")).toHaveTextContent("permanently");
  expect(screen.getByText(/tdc employer account/)).toBeTruthy();
  expect(screen.getByText(/jobs are/)).toBeTruthy();
  expect(screen.queryByText(/opens again on its own/)).toBeNull();
});

test("one appeal: too short is refused, then sent and shown as waiting", async () => {
  accountApi.suspension.mockResolvedValue(timed());
  accountApi.appeal.mockResolvedValue({ appeal: { id: "a1", status: "open", text: "it was my sister, sorry about that" } });
  show();
  const box = await screen.findByLabelText("appeal");
  fireEvent.change(box, { target: { value: "short" } });
  fireEvent.click(screen.getByText("send appeal"));
  expect(await screen.findByText(/at least 10 characters/)).toBeTruthy();
  expect(accountApi.appeal).not.toHaveBeenCalled();
  fireEvent.change(box, { target: { value: "it was my sister, sorry about that" } });
  fireEvent.click(screen.getByText("send appeal"));
  await waitFor(() => expect(accountApi.appeal).toHaveBeenCalledWith("it was my sister, sorry about that"));
  expect(await screen.findByText(/your appeal is waiting for review/)).toBeTruthy();
  expect(screen.queryByLabelText("appeal")).toBeNull();
});

test("a kept appeal shows the reply and no new appeal box", async () => {
  accountApi.suspension.mockResolvedValue(timed({ appeal: { status: "kept", reply: "The codes went to 40 people." }, canAppeal: false }));
  show();
  expect(await screen.findByText("The codes went to 40 people.")).toBeTruthy();
  expect(screen.queryByLabelText("appeal")).toBeNull();
});

test("the suspension has ended: the store is cleared (the portal opens again)", async () => {
  setSuspension(timed());
  accountApi.suspension.mockResolvedValue({ suspended: false });
  show();
  await waitFor(() => expect(getSuspension()).toBeNull());
});
