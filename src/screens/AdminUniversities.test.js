import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AdminUniversities from "./AdminUniversities";
import universitiesApi from "../services/universitiesApi";

jest.mock("../services/universitiesApi", () => {
  const api = { available: jest.fn(), list: jest.fn(), cities: jest.fn(), countries: jest.fn(), search: jest.fn(), add: jest.fn(), edit: jest.fn(), hide: jest.fn(), show: jest.fn(), merge: jest.fn(), unmatched: jest.fn(), unmatchedSummary: jest.fn(), matchBulk: jest.fn(), matchTo: jest.fn(), addUnmatched: jest.fn() };
  return {
    __esModule: true,
    default: api,
    STATUS_LABEL: { approved: "shown", pending: "not shown (old request)", hidden: "hidden", unmatched: "unmatched (old name)" },
    STATUS_TONE: { approved: "green", pending: "yellow", hidden: "sand", unmatched: "orange" },
  };
});

// feat/universities-pages: row actions are behind "⋯"; the page is in the address (reset before each test)
const menu = async (name, item) => {
  fireEvent.click(await screen.findByRole("button", { name: `actions for ${name}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
const P = (filters = {}, merged = true) => ({ ...filters, page: 1, limit: 50, sort: "students", ...(merged ? { merged: "0" } : {}) });

const IOBM = { id: "u1", name: "Institute of Business Management", shortName: "IoBM", city: "Karachi", aliases: ["CBM"], status: "approved", source: "seed", students: 12, rejectReason: "", mergedInto: null };
const HID = { id: "h1", name: "Global Institute, Lahore", shortName: "", city: "Lahore", aliases: [], status: "hidden", source: "seed", students: 0, rejectReason: "", mergedInto: null };
const OLD = { id: "o1", name: "iobm karachi", shortName: "", city: "", aliases: [], status: "unmatched", source: "signup", students: 3, rejectReason: "", mergedInto: null };

beforeEach(() => {
  jest.resetAllMocks();
  window.history.replaceState(null, "", "/");
  universitiesApi.available.mockResolvedValue(true);
  universitiesApi.cities.mockResolvedValue(["Karachi", "Lahore"]);
  universitiesApi.list.mockResolvedValue([OLD, IOBM, HID]);
  universitiesApi.search.mockResolvedValue([{ id: "u1", name: "Institute of Business Management", shortName: "IoBM", city: "Karachi", status: "approved" }]);
});

test("every university (shown, hidden, unmatched) with student counts; filters go to the server; no approve / reject / requests", async () => {
  render(<AdminUniversities />);
  expect(await screen.findByText("Institute of Business Management")).toBeInTheDocument();
  expect(screen.getByText("Global Institute, Lahore")).toBeInTheDocument();
  expect(screen.getByText("iobm karachi")).toBeInTheDocument();
  expect(screen.getByText("12")).toBeInTheDocument();
  expect(screen.getAllByText("shown").length).toBeGreaterThan(1); // the filter option and the pill
  expect(screen.getAllByText("hidden").length).toBeGreaterThan(1);
  expect(screen.queryByRole("button", { name: /^approve/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^reject/ })).toBeNull();
  expect(screen.queryByText(/pending request/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "actions for Global Institute, Lahore" }));
  expect(screen.getByRole("menuitem", { name: "show" })).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  fireEvent.change(screen.getByLabelText("filter by status"), { target: { value: "hidden" } });
  fireEvent.change(screen.getByLabelText("filter by city"), { target: { value: "Karachi" } });
  fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "iobm" } });
  await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(P({ search: "iobm", city: "Karachi", status: "hidden" })));
  expect([...screen.getByLabelText("filter by status").options].map((o) => o.value)).toEqual(["", "approved", "hidden", "unmatched"]);
});

test("add a university, edit, hide", async () => {
  universitiesApi.add.mockResolvedValue({ ...IOBM, id: "n1" });
  universitiesApi.hide.mockResolvedValue({ ...IOBM, status: "hidden" });
  universitiesApi.show.mockResolvedValue({ ...HID, status: "approved" });
  universitiesApi.edit.mockResolvedValue(IOBM);
  render(<AdminUniversities />);
  fireEvent.click(await screen.findByRole("button", { name: "add university" }));
  const save = screen.getByRole("button", { name: "save" });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText("name"), { target: { value: "Test Institute of Design" } });
  fireEvent.change(screen.getByLabelText("city"), { target: { value: "Lahore" } });
  fireEvent.change(screen.getByLabelText("other names (aliases)"), { target: { value: "TID, Design Lahore" } });
  fireEvent.click(save);
  await waitFor(() => expect(universitiesApi.add).toHaveBeenCalledWith({ name: "Test Institute of Design", shortName: "", city: "Lahore", aliases: "TID, Design Lahore" }));
  await menu(IOBM.name, "edit");
  // aliases are chips now (redesign): the saved ones show as chips, the box is for new ones
  expect(within(screen.getByRole("list", { name: "other names (aliases): added" })).getByText("CBM")).toBeInTheDocument();
  expect(screen.getByLabelText("other names (aliases)")).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: "save" }));
  await waitFor(() => expect(universitiesApi.edit).toHaveBeenCalledWith("u1", expect.objectContaining({ name: IOBM.name, shortName: "IoBM" })));
  await menu(IOBM.name, "hide");
  await waitFor(() => expect(universitiesApi.hide).toHaveBeenCalledWith("u1"));
  await menu("Global Institute, Lahore", "show");
  await waitFor(() => expect(universitiesApi.show).toHaveBeenCalledWith("h1"));
});

test("unmatched names: suggestions grouped by confidence, bulk match with a confirm, add as new; reading changes nothing", async () => {
  universitiesApi.unmatched.mockResolvedValue([
    { id: "o1", name: "iobm karachi", students: 3, confidence: "high", exact: true, score: 1, reason: "short name / initials", suggestion: { id: "u1", name: IOBM.name, shortName: "IoBM", city: "Karachi" }, alternatives: [] },
    { id: "o2", name: "Some Old College", students: 1, confidence: "none", score: 0.3, reason: "", suggestion: null, alternatives: [] },
  ]);
  universitiesApi.unmatchedSummary.mockResolvedValue({ unmatched: 2, students: 4, matchedToday: 0 });
  universitiesApi.matchBulk.mockResolvedValue({ matched: 1, students: 3, failed: [] });
  universitiesApi.addUnmatched.mockResolvedValue({ id: "o2", status: "approved" });
  render(<AdminUniversities />);
  fireEvent.click(await screen.findByRole("tab", { name: /unmatched names/ }));
  const high = await screen.findByRole("region", { name: "high confidence names" });
  expect(within(high).getByText("iobm karachi")).toBeInTheDocument();
  expect(within(high).getByText(IOBM.name)).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "names with no likely match" })).getByText("Some Old College")).toBeInTheDocument();
  expect(universitiesApi.matchBulk).not.toHaveBeenCalled();
  expect(universitiesApi.matchTo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "match all selected (1)" }));
  expect(screen.getByText("match 1 name?")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "match 1" }));
  await waitFor(() => expect(universitiesApi.matchBulk).toHaveBeenCalledWith([{ id: "o1", toId: "u1" }]));
  fireEvent.click(await screen.findByRole("button", { name: "add Some Old College as new" }));
  fireEvent.change(screen.getByLabelText("city"), { target: { value: "Hyderabad" } });
  fireEvent.click(screen.getByRole("button", { name: "save" }));
  await waitFor(() => expect(universitiesApi.addUnmatched).toHaveBeenCalledWith("o2", expect.objectContaining({ name: "Some Old College", city: "Hyderabad" })));
  await waitFor(() => expect(universitiesApi.unmatched).toHaveBeenCalledTimes(3)); // after the bulk match and after adding
});

test("merge duplicates: pick the university to move students into", async () => {
  universitiesApi.list.mockResolvedValue([{ ...IOBM, id: "d1", name: "IoBM Karachi Campus", shortName: "", students: 4 }, IOBM]);
  universitiesApi.merge.mockResolvedValue({ from: { name: "IoBM Karachi Campus" }, to: { name: IOBM.name }, moved: { students: 4 } });
  render(<AdminUniversities />);
  await menu("IoBM Karachi Campus", /^(merge into|match to)…$/);
  fireEvent.click(await screen.findByRole("option", { name: /Institute of Business Management/ }));
  fireEvent.click(screen.getByRole("button", { name: "move to IoBM" }));
  await waitFor(() => expect(universitiesApi.merge).toHaveBeenCalledWith("d1", "u1"));
});

test("feat/admissions: a country filter, and a foreign university's country and official domains", async () => {
  const UNIBO = { id: "it1", name: "Universita di Esempio", shortName: "", city: "Bologna", aliases: [], status: "approved", source: "admin", students: 0, rejectReason: "", mergedInto: null, country: "IT", officialDomains: ["uni-esempio.it"] };
  universitiesApi.countries.mockResolvedValue([{ code: "PK", count: 2 }, { code: "IT", count: 1 }]);
  universitiesApi.list.mockResolvedValue([IOBM, UNIBO]);
  universitiesApi.edit.mockResolvedValue(UNIBO);
  universitiesApi.add.mockResolvedValue(UNIBO);
  render(<AdminUniversities />);
  expect(await screen.findByText("Bologna · IT · uni-esempio.it")).toBeInTheDocument();
  const filter = await screen.findByLabelText("filter by country");
  expect([...filter.options].map((o) => o.textContent)).toEqual(["every country", "Pakistan (2)", "IT (1)"]);
  fireEvent.change(filter, { target: { value: "IT" } });
  await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(P({ country: "IT" })));
  await menu(UNIBO.name, "edit");
  expect(screen.getByLabelText("country")).toHaveValue("IT");
  expect(screen.getByLabelText("official domains")).toHaveValue("uni-esempio.it");
  fireEvent.change(screen.getByLabelText("official domains"), { target: { value: "uni-esempio.it, apply.uni-esempio.it" } });
  fireEvent.click(screen.getByRole("button", { name: "save" }));
  await waitFor(() => expect(universitiesApi.edit).toHaveBeenCalledWith("it1", expect.objectContaining({ country: "IT", officialDomains: "uni-esempio.it, apply.uni-esempio.it" })));
  fireEvent.click(screen.getByRole("button", { name: "add university" }));
  expect(screen.getByLabelText("country")).toHaveValue("PK");
});
