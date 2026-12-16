// feat/account-suspension (portal admin): the Suspended accounts page.
//   - rows: account, until (Karachi) or permanently, reason, by (or "earlier report action"), since, appeal waiting
//   - filters go to the server (role, length, reason, appeals); counts; orange note while enforcement is off
//   - appeals: lift, or keep with a required reply
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AdminSuspensions from "./AdminSuspensions";
import { suspensionsApi } from "../portal/suspension";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));
jest.mock("../portal/suspension", () => {
  const real = jest.requireActual("../portal/suspension");
  return { ...real, suspensionsApi: { list: jest.fn(), appeals: jest.fn(), decide: jest.fn() } };
});

const list = (o = {}) => ({
  total: 2, page: 1, pageSize: 25, appealsWaiting: 1, enforcementConfigured: true,
  rows: [
    { id: "s1", name: "Student One", role: "student", roleLabel: "student", university: "NED", permanent: false, until: "2026-12-20T10:00:00Z", untilText: "20 Dec 2026, 3:00 pm", code: "code_misuse", source: "portal", byName: "Admin One", at: "2026-12-13T10:00:00Z", appealWaiting: true },
    { id: "b1", name: "Brand One", role: "brand", roleLabel: "brand", permanent: true, until: null, untilText: null, code: null, reason: "older report flow", source: "older", at: null, appealWaiting: false },
  ], ...o,
});
const lastParams = () => suspensionsApi.list.mock.calls[suspensionsApi.list.mock.calls.length - 1][0];

beforeEach(() => jest.clearAllMocks());

test("the list: until, permanently, reason, by, appeal waiting; counts; a row opens the profile", async () => {
  suspensionsApi.list.mockResolvedValue(list());
  render(<AdminSuspensions />);
  expect(await screen.findByText("Student One")).toBeTruthy();
  expect(screen.getByText("20 Dec 2026, 3:00 pm")).toBeTruthy();
  expect(screen.getByText("permanently", { selector: ".k-pill" })).toBeTruthy();
  expect(screen.getByText("code misuse", { selector: "td" })).toBeTruthy();
  expect(screen.getByText("earlier report action")).toBeTruthy();
  expect(screen.getByText("Admin One")).toBeTruthy();
  expect(screen.getByText("waiting")).toBeTruthy();
  expect(screen.getByText("appeals (1)")).toBeTruthy();
  expect(screen.queryByTestId("enforcement-off")).toBeNull();
  fireEvent.click(screen.getByText("Brand One"));
  expect(mockNavigate).toHaveBeenCalledWith("/admin/users/brand/b1");
});

test("filters go to the server", async () => {
  suspensionsApi.list.mockResolvedValue(list());
  render(<AdminSuspensions />);
  await screen.findByText("Student One");
  fireEvent.click(screen.getByText("brands"));
  await waitFor(() => expect(lastParams()).toMatchObject({ role: "brand" }));
  fireEvent.click(screen.getByText("permanently", { selector: "button" }));
  await waitFor(() => expect(lastParams()).toMatchObject({ role: "brand", permanent: "yes" }));
  fireEvent.change(screen.getByLabelText("reason"), { target: { value: "spam" } });
  await waitFor(() => expect(lastParams()).toMatchObject({ code: "spam" }));
  fireEvent.click(screen.getByText("appeal waiting"));
  await waitFor(() => expect(lastParams()).toMatchObject({ appeals: "waiting" }));
});

test("'suspended now' is everyone, not the filtered rows (fix/suspension-check)", async () => {
  suspensionsApi.list.mockResolvedValue(list({ total: 1, allTotal: 4, rows: [list().rows[1]] }));
  render(<AdminSuspensions />);
  await screen.findByText("Brand One");
  expect(screen.getByText("suspended now").parentElement).toHaveTextContent("4");
});

test("enforcement off: the orange note", async () => {
  suspensionsApi.list.mockResolvedValue(list({ enforcementConfigured: false }));
  render(<AdminSuspensions />);
  expect(await screen.findByTestId("enforcement-off")).toBeTruthy();
});

test("appeals: keep needs a reply; lift sends the decision", async () => {
  suspensionsApi.list.mockResolvedValue(list());
  suspensionsApi.appeals.mockResolvedValue({ rows: [{ id: "a1", status: "open", text: "it was my sister", at: "2026-12-14T10:00:00Z", user: { id: "s1", name: "Student One", roleLabel: "student" }, current: { permanent: false, untilText: "20 Dec 2026, 3:00 pm", code: "code_misuse", note: "shared codes" } }] });
  suspensionsApi.decide.mockResolvedValue({ ok: true });
  render(<AdminSuspensions />);
  await screen.findByText("Student One");
  fireEvent.click(screen.getByText("appeals (1)"));
  const card = await screen.findByTestId("appeal-card");
  expect(within(card).getByText("it was my sister")).toBeTruthy();
  expect(within(card).getByText(/admin note: shared codes/)).toBeTruthy();
  fireEvent.click(within(card).getByText("keep, with a reply"));
  const keep = screen.getByText("keep with reply").closest("button");
  expect(keep.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/reply to the account/), { target: { value: "the codes went to 40 people" } });
  fireEvent.click(keep);
  await waitFor(() => expect(suspensionsApi.decide).toHaveBeenCalledWith("a1", "keep", "the codes went to 40 people"));
  fireEvent.click(within(await screen.findByTestId("appeal-card")).getByText("lift suspension"));
  fireEvent.click(screen.getByText("lift now").closest("button"));
  await waitFor(() => expect(suspensionsApi.decide).toHaveBeenCalledWith("a1", "lift", ""));
});
