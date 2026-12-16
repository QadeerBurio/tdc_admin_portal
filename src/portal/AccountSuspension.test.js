// feat/account-suspension (portal admin): Suspend / extend / lift on a profile.
//   - suspend needs a reason and a note (custom: a day); sends duration, code, note, e-mail choice
//   - orange "enforcement is off" while the switch is off
//   - the card: current suspension (Karachi time), actions, history; an admin account can't be suspended (why shown)
//   - lift needs a note; server errors are shown
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SuspendDialog, SuspensionCard, LiftDialog } from "./AccountSuspension";
import { suspensionsApi } from "./suspension";

jest.mock("./suspension", () => {
  const real = jest.requireActual("./suspension");
  return { ...real, suspensionsApi: { account: jest.fn(), suspend: jest.fn(), extend: jest.fn(), lift: jest.fn() } };
});

beforeEach(() => jest.clearAllMocks());

test("suspend: off until a reason and a note; sends the choice; e-mail on by default", async () => {
  suspensionsApi.suspend.mockResolvedValue({ ok: true });
  const done = jest.fn();
  render(<SuspendDialog id="u1" name="Brand One" enforced onClose={() => {}} onDone={done} />);
  const go = screen.getByTestId("suspend-confirm");
  expect(go.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("how long"), { target: { value: "30d" } });
  fireEvent.change(screen.getByLabelText("reason"), { target: { value: "code_misuse" } });
  expect(go.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("note (admins only)"), { target: { value: "shared codes in a group" } });
  expect(go.disabled).toBe(false);
  expect(screen.queryByTestId("enforcement-off")).toBeNull();
  fireEvent.click(go);
  await waitFor(() => expect(suspensionsApi.suspend).toHaveBeenCalledWith("u1", { duration: "30d", date: undefined, code: "code_misuse", note: "shared codes in a group", notify: true }));
  expect(done).toHaveBeenCalled();
});

test("custom: needs the last day; the server's refusal is shown", async () => {
  suspensionsApi.suspend.mockRejectedValue({ response: { data: { message: "that day has already ended in Karachi. choose today or a later day." } } });
  render(<SuspendDialog id="u1" enforced={false} onClose={() => {}} />);
  expect(screen.getByTestId("enforcement-off")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("how long"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("reason"), { target: { value: "spam" } });
  fireEvent.change(screen.getByLabelText("note (admins only)"), { target: { value: "spam links" } });
  expect(screen.getByTestId("suspend-confirm").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/last day/), { target: { value: "2026-12-31" } });
  fireEvent.click(screen.getByTestId("suspend-confirm"));
  expect(await screen.findByText(/already ended in Karachi/)).toBeTruthy();
  expect(suspensionsApi.suspend.mock.calls[0][1]).toMatchObject({ duration: "custom", date: "2026-12-31" });
});

test("the card: suspended until (Karachi), reason, note, history; extend and lift offered", async () => {
  suspensionsApi.account.mockResolvedValue({
    canSuspend: true, enforced: true,
    current: { permanent: false, until: "2026-12-20T10:00:00Z", untilText: "20 Dec 2026, 3:00 pm", code: "spam", note: "spam links", source: "portal", at: "2026-12-13T10:00:00Z" },
    history: [{ action: "suspend", code: "spam", note: "spam links", untilText: "20 Dec 2026, 3:00 pm", byName: "Admin One", at: "2026-12-13T10:00:00Z" }],
  });
  render(<SuspensionCard id="u1" name="Student One" />);
  expect(await screen.findByText("20 Dec 2026, 3:00 pm (Karachi time)")).toBeTruthy();
  expect(screen.getByText("spam")).toBeTruthy();
  expect(screen.getAllByText(/spam links/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Admin One/).length).toBeGreaterThan(0);
  expect(screen.getByText("extend…")).toBeTruthy();
  expect(screen.getByText("lift now…")).toBeTruthy();
  expect(screen.queryByTestId("open-suspend")).toBeNull();
});

test("an admin account: no suspend button, the reason why", async () => {
  suspensionsApi.account.mockResolvedValue({ canSuspend: false, cannotReason: "admin accounts can't be suspended here. pause their admin access on the team page.", enforced: true, current: null, history: [] });
  render(<SuspensionCard id="a1" />);
  expect(await screen.findByText(/team page/)).toBeTruthy();
  expect(screen.queryByTestId("open-suspend")).toBeNull();
});

test("enforcement off: orange note on the card", async () => {
  suspensionsApi.account.mockResolvedValue({ canSuspend: true, enforced: false, current: null, history: [] });
  render(<SuspensionCard id="u2" />);
  expect(await screen.findByTestId("enforcement-off")).toBeTruthy();
  expect(screen.getByTestId("open-suspend")).toBeTruthy();
});

test("lift needs a note", async () => {
  suspensionsApi.lift.mockResolvedValue({ ok: true });
  const done = jest.fn();
  render(<LiftDialog id="u1" onClose={() => {}} onDone={done} />);
  const go = screen.getByText("lift now").closest("button");
  expect(go.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("why (admins only)"), { target: { value: "mistake" } });
  fireEvent.click(go);
  await waitFor(() => expect(suspensionsApi.lift).toHaveBeenCalledWith("u1", "mistake"));
  expect(done).toHaveBeenCalled();
});
