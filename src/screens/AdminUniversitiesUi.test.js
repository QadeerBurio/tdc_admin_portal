// feat/universities-ui: the redesign (stat cards, tabs, search / filters, alias chips, side panel, confirm wording,
// bulk match, duplicate warning, empty and error states). Same calls as before: only the screen changed.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AdminUniversities from "./AdminUniversities";
import UnmatchedUniversities from "./UnmatchedUniversities";
import universitiesApi from "../services/universitiesApi";
import adminActionsApi from "../services/adminActionsApi";
import { toast } from "../portal/kit";
import { similarTo } from "./universitiesUi";

jest.mock("../services/universitiesApi", () => {
  const api = { available: jest.fn(), list: jest.fn(), cities: jest.fn(), countries: jest.fn(), search: jest.fn(), add: jest.fn(), edit: jest.fn(), hide: jest.fn(), show: jest.fn(), merge: jest.fn(), unmatched: jest.fn(), unmatchedSummary: jest.fn(), matchBulk: jest.fn(), matchTo: jest.fn(), addUnmatched: jest.fn() };
  return {
    __esModule: true,
    default: api,
    STATUS_LABEL: { approved: "shown", pending: "not shown (old request)", hidden: "hidden", unmatched: "unmatched (old name)" },
    STATUS_TONE: { approved: "green", pending: "yellow", hidden: "sand", unmatched: "orange" },
  };
});
jest.mock("../services/adminActionsApi", () => ({ __esModule: true, default: { list: jest.fn() } }));
jest.mock("../portal/kit", () => ({ ...jest.requireActual("../portal/kit"), toast: jest.fn() }));

// feat/universities-pages: row actions are behind "⋯"; the page is in the address (reset before each test)
const menu = async (name, item) => {
  fireEvent.click(await screen.findByRole("button", { name: `actions for ${name}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
const P = (filters = {}, merged = true) => ({ ...filters, page: 1, limit: 50, sort: "students", ...(merged ? { merged: "0" } : {}) });

const IOBM = { id: "u1", name: "Institute of Business Management", shortName: "IoBM", city: "Karachi", aliases: ["CBM", "IBM Karachi", "iobm karachi", "Business Mgmt Inst"], status: "approved", source: "seed", students: 12, rejectReason: "", mergedInto: null };
const NED = { id: "u2", name: "NED University of Engineering & Technology", shortName: "NED", city: "Karachi", aliases: ["NED Univ"], status: "approved", source: "seed", students: 30, rejectReason: "", mergedInto: null };
const HID = { id: "h1", name: "Global Institute, Lahore", shortName: "", city: "Lahore", aliases: [], status: "hidden", source: "seed", students: 0, rejectReason: "", mergedInto: null };
const OLD = { id: "o1", name: "alpha college karachi", shortName: "", city: "", aliases: [], status: "unmatched", source: "signup", students: 6, rejectReason: "", mergedInto: null };
const PEND = { id: "p1", name: "Old Request Academy", shortName: "", city: "Quetta", aliases: [], status: "pending", source: "signup", students: 2, rejectReason: "", mergedInto: null };
const GONE = { id: "m1", name: "IoBM Korangi", shortName: "", city: "Karachi", aliases: [], status: "hidden", source: "seed", students: 0, rejectReason: "", mergedInto: "u1" };
const ALL = [OLD, IOBM, NED, HID, PEND, GONE];

const LOG = [
  { id: "a1", at: "2026-12-10T07:00:00Z", admin: { id: "x", name: "Admin One" }, action: "university.edit", targetType: "University", targetId: "u1", before: {}, after: {}, reason: "" },
  { id: "a2", at: "2026-12-11T07:00:00Z", admin: { id: null, name: "script" }, action: "university.merge", targetType: "University", targetId: "m1", before: {}, after: { moved: { students: 4 } }, reason: "same campus" },
];

const forbidden = () => Object.assign(new Error("Forbidden"), { status: 403 });
const offline = () => Object.assign(new Error("Network Error"), { status: undefined });

beforeEach(() => {
  jest.resetAllMocks();
  window.history.replaceState(null, "", "/");
  universitiesApi.available.mockResolvedValue(true);
  universitiesApi.cities.mockResolvedValue(["Karachi", "Lahore", "Quetta"]);
  universitiesApi.countries.mockResolvedValue([]);
  universitiesApi.list.mockResolvedValue(ALL);
  universitiesApi.unmatchedSummary.mockResolvedValue({ unmatched: 1, students: 6, matchedToday: 0 });
  universitiesApi.unmatched.mockResolvedValue([]);
  universitiesApi.search.mockResolvedValue([{ id: "u1", name: IOBM.name, shortName: "IoBM", city: "Karachi", status: "approved" }]);
  adminActionsApi.list.mockResolvedValue({ rows: [], next: null });
});

const stats = () => screen.getByRole("group", { name: "university counts" });

describe("stat cards", () => {
  test("four counts, each a button that opens its tab", async () => {
    render(<AdminUniversities />);
    // wait on text (cheap), then role queries inside the counts only: a whole-page findByRole re-walks every node on
    // each poll and, as the first test of the file in a loaded full run, ran out of its 1 s (fix/portalnav-flaky)
    await screen.findByText("42 students of 50 on an approved university");
    expect(within(stats()).getByRole("button", { name: "open the list of approved universities (2)" })).toBeInTheDocument();
    // approved 12 + 30 of every linked student (12 + 30 + 6 + 2) = 42 / 50
    expect(within(stats()).getByRole("button", { name: "open every university: 84% of students matched" })).toBeInTheDocument();
    expect(within(stats()).getByText("42 students of 50 on an approved university")).toBeInTheDocument();
    expect(within(stats()).getByText("6 students on them")).toBeInTheDocument();
    const pending = within(stats()).getByRole("button", { name: "open pending (1)" });
    expect(pending).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(pending);
    expect(screen.getByRole("tab", { name: /pending/ })).toHaveAttribute("aria-selected", "true");
    expect(pending).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("region", { name: "pending entries" })).getByText("Old Request Academy")).toBeInTheDocument();

    fireEvent.click(within(stats()).getByRole("button", { name: "open unmatched names (1)" }));
    expect(screen.getByRole("tab", { name: /unmatched names/ })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(universitiesApi.unmatched).toHaveBeenCalled());

    fireEvent.click(within(stats()).getByRole("button", { name: "open the list of approved universities (2)" }));
    expect(screen.getByRole("tab", { name: /all universities/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("filter by status")).toHaveValue("approved");
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(P({ status: "approved" })));
  });
});

describe("tabs, search and filters", () => {
  test("tabs carry counts; the list is sorted by students; search and filters go to the server", async () => {
    render(<AdminUniversities />);
    const tabs = await screen.findByRole("tablist", { name: "universities" });
    await waitFor(() => expect(within(tabs).getByRole("tab", { name: /all universities/ })).toHaveTextContent("all universities5")); // the merged-away entry doesn't count
    expect(within(tabs).getByRole("tab", { name: /unmatched names/ })).toHaveTextContent("unmatched names1");
    expect(within(tabs).getByRole("tab", { name: /pending/ })).toHaveTextContent("pending1");
    expect(within(tabs).getByRole("tab", { name: /merge history/ })).toBeInTheDocument();

    const table = await screen.findByRole("region", { name: "universities" });
    const names = within(table).getAllByRole("button", { name: /^open / }).map((b) => b.textContent);
    expect(names.slice(0, 3)).toEqual([NED.name, IOBM.name, OLD.name]);
    expect(screen.getByText("showing 1–5 of 5")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "cbm" } });
    fireEvent.change(screen.getByLabelText("filter by city"), { target: { value: "Karachi" } });
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(P({ search: "cbm", city: "Karachi" })));
  });

  test("merged-away entries: hidden by default and out of the counts; \"show merged\" shows them (hidden, no actions)", async () => {
    render(<AdminUniversities />);
    const table = await screen.findByRole("region", { name: "universities" });
    await screen.findByRole("button", { name: `open ${NED.name}` });
    expect(within(table).queryByText("IoBM Korangi")).toBeNull();
    expect(within(stats()).getByRole("button", { name: "open the list of approved universities (2)" })).toBeInTheDocument();
    const toggle = screen.getByRole("checkbox", { name: "show merged (1)" });
    expect(toggle).not.toBeChecked();
    expect(universitiesApi.list).toHaveBeenLastCalledWith(P({})); // merged=0: the server leaves them out
    fireEvent.click(toggle);
    const table2 = await screen.findByRole("region", { name: "universities" });
    expect(await within(table2).findByRole("button", { name: "open IoBM Korangi" })).toBeInTheDocument();
    expect(universitiesApi.list).toHaveBeenLastCalledWith(P({}, false));
    expect(screen.getByText("showing 1–6 of 6")).toBeInTheDocument();
    expect(within(table2).getByText("IoBM Korangi").closest("tr")).toHaveTextContent("hidden");
    fireEvent.click(within(table2).getByRole("button", { name: "actions for IoBM Korangi" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["open details"]); // no actions
    expect(screen.getByRole("tab", { name: /all universities/ })).toHaveTextContent("all universities5"); // the count stays
    fireEvent.click(screen.getByRole("checkbox", { name: "show merged (1)" }));
    await waitFor(() => expect(screen.queryByText("IoBM Korangi")).toBeNull());
  });

  test("no merged entries: no toggle", async () => {
    universitiesApi.list.mockResolvedValue([IOBM, NED]);
    render(<AdminUniversities />);
    await screen.findByRole("button", { name: `open ${NED.name}` });
    expect(screen.queryByRole("checkbox", { name: /show merged/ })).toBeNull();
  });

  test("nothing matches: a plain empty state, and clear filters brings everything back", async () => {
    render(<AdminUniversities />);
    await screen.findByRole("button", { name: `open ${NED.name}` });
    universitiesApi.list.mockImplementation((p) => Promise.resolve(p && p.search ? [] : ALL));
    fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "zzz" } });
    expect(await screen.findByText("no university matches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "clear filters" }));
    expect(screen.getByLabelText("search universities")).toHaveValue("");
    expect(await screen.findByRole("button", { name: `open ${NED.name}` })).toBeInTheDocument();
  });

  test("other names: the first two, then +N opens the rest", async () => {
    render(<AdminUniversities />);
    const more = await screen.findByRole("button", { name: `show all 4 other names of ${IOBM.name}` });
    expect(more).toHaveTextContent("+2");
    expect(more).toHaveAttribute("aria-expanded", "false");
    const table = screen.getByRole("region", { name: "universities" });
    expect(within(table).queryByText("Business Mgmt Inst")).toBeNull();
    fireEvent.click(more);
    expect(within(table).getByText("Business Mgmt Inst")).toBeInTheDocument();
    expect(screen.queryByTestId("university-panel")).toBeNull(); // the +N click doesn't open the row
  });
});

describe("alias chips and the duplicate warning", () => {
  test("Enter and a comma add a chip, × and Backspace remove one; chips and what's typed are saved", async () => {
    universitiesApi.add.mockResolvedValue({ id: "n1", name: "Test Institute of Design" });
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("button", { name: "add university" }));
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Test Institute of Design" } });
    fireEvent.change(screen.getByLabelText("city"), { target: { value: "Lahore" } });
    const box = screen.getByLabelText("other names (aliases)");
    fireEvent.change(box, { target: { value: "TID" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(box).toHaveValue("");
    fireEvent.change(box, { target: { value: "Design Lahore, Lahore Design" } });
    expect(box).toHaveValue("Lahore Design");
    const chips = () => within(screen.getByRole("list", { name: "other names (aliases): added" })).getAllByRole("listitem").map((li) => li.firstChild.textContent);
    expect(chips()).toEqual(["TID", "Design Lahore"]);
    fireEvent.change(box, { target: { value: "tid," } }); // the same name twice: once
    expect(chips()).toEqual(["TID", "Design Lahore"]);
    fireEvent.click(screen.getByRole("button", { name: "remove TID" }));
    expect(chips()).toEqual(["Design Lahore"]);
    fireEvent.keyDown(box, { key: "Backspace" });
    expect(screen.queryByRole("list", { name: "other names (aliases): added" })).toBeNull();
    fireEvent.change(box, { target: { value: "TID, DL" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(universitiesApi.add).toHaveBeenCalledWith({ name: "Test Institute of Design", shortName: "", city: "Lahore", aliases: "TID, DL" }));
    expect(toast).toHaveBeenCalledWith("added: it shows in the app and portal within a minute", "ok");
  });

  test("a live warning when the name (or one of its other names) is already on the list", async () => {
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("button", { name: "add university" }));
    await waitFor(() => expect(universitiesApi.list).toHaveBeenCalledWith({}));
    const name = screen.getByLabelText("name");
    fireEvent.change(name, { target: { value: "Nova Arts" } });
    expect(screen.queryByTestId("duplicate-warning")).toBeNull();
    fireEvent.change(name, { target: { value: "ned univ" } });
    const warn = await screen.findByTestId("duplicate-warning");
    expect(warn).toHaveTextContent("this name is already on the list:");
    expect(warn).toHaveTextContent(`${NED.name} (Karachi) · 30 students`);
    expect(warn).toHaveTextContent("match or merge into it instead");
    expect(name).toHaveAttribute("aria-describedby", "uni-dupe");
    fireEvent.change(name, { target: { value: "Institute of Business Management Karachi" } });
    expect(screen.getByTestId("duplicate-warning")).toHaveTextContent("a similar name is already on the list:");
    expect(screen.getByTestId("duplicate-warning")).toHaveTextContent(IOBM.name);
  });

  test("similarTo skips the entry itself, merged entries and hidden ones it isn't given", () => {
    expect(similarTo(ALL, "IoBM", "u1")).toEqual([]);
    expect(similarTo(ALL, "IoBM Korangi")).toEqual([]); // merged away
    expect(similarTo(ALL, "the University of NED").map((x) => x.u.id)).toEqual(["u2"]);
    expect(similarTo(ALL, "ab")).toEqual([]);
  });

  test("edit: saved other names come in as chips", async () => {
    universitiesApi.edit.mockResolvedValue(IOBM);
    render(<AdminUniversities />);
    await menu(IOBM.name, "edit");
    const chips = screen.getByRole("list", { name: "other names (aliases): added" });
    expect(within(chips).getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "remove CBM" }));
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(universitiesApi.edit).toHaveBeenCalledWith("u1", expect.objectContaining({ aliases: "IBM Karachi, iobm karachi, Business Mgmt Inst" })));
    expect(screen.queryByTestId("duplicate-warning")).toBeNull(); // its own name isn't a duplicate
  });
});

describe("side panel", () => {
  test("a row opens it: details, every other name, what was merged into it, its history", async () => {
    adminActionsApi.list.mockImplementation((p) => Promise.resolve({ rows: LOG.filter((r) => r.targetId === p.targetId), next: null }));
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("button", { name: `open ${IOBM.name}` }));
    const panel = await screen.findByRole("dialog", { name: IOBM.name });
    expect(within(panel).getByText("12")).toBeInTheDocument();
    const aliases = within(panel).getByRole("list", { name: "every other name" });
    expect(within(aliases).getAllByRole("listitem").map((li) => li.textContent)).toEqual(IOBM.aliases);
    expect(within(panel).getByText("merged entries · 1")).toBeInTheDocument();
    expect(within(panel).getByText("IoBM Korangi")).toBeInTheDocument();
    const history = await within(panel).findByRole("list", { name: "history" });
    const items = within(history).getAllByRole("listitem").map((li) => li.textContent);
    expect(items[0]).toMatch(/merged "IoBM Korangi" into Institute of Business Management \(4 students moved\).*by script.*why: same campus/);
    expect(items[1]).toMatch(/edited it.*2026-12-10 12:00 Karachi · by Admin One/);
    expect(adminActionsApi.list).toHaveBeenCalledWith({ targetType: "University", targetId: "u1", limit: 50 });
    expect(adminActionsApi.list).toHaveBeenCalledWith({ targetType: "University", targetId: "m1", limit: 50 });
    fireEvent.click(within(panel).getByRole("button", { name: "close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("clicking anywhere on a row opens it too; edit / hide from the panel", async () => {
    universitiesApi.hide.mockResolvedValue({ ...NED, status: "hidden" });
    render(<AdminUniversities />);
    const table = await screen.findByRole("region", { name: "universities" });
    fireEvent.click(within(table).getByText("NED Univ").closest("tr"));
    const panel = await screen.findByRole("dialog", { name: NED.name });
    fireEvent.click(within(panel).getByRole("button", { name: "hide" }));
    await waitFor(() => expect(universitiesApi.hide).toHaveBeenCalledWith("u2"));
    expect(toast).toHaveBeenCalledWith("hidden: \"show\" brings it back", "ok");
  });

  test("history without access: plain words and try again", async () => {
    adminActionsApi.list.mockRejectedValueOnce(forbidden()).mockRejectedValueOnce(forbidden()).mockResolvedValue({ rows: [], next: null });
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("button", { name: `open ${IOBM.name}` }));
    const panel = await screen.findByRole("dialog", { name: IOBM.name });
    expect(await within(panel).findByRole("alert")).toHaveTextContent("you don't have access to its history.");
    fireEvent.click(within(panel).getByRole("button", { name: "try again" }));
    expect(await within(panel).findByText("nothing in the log yet.")).toBeInTheDocument();
  });
});

describe("confirm wording", () => {
  test("match to…: who moves where, the alias, and that it can't be undone", async () => {
    universitiesApi.matchTo.mockResolvedValue({ from: { name: OLD.name }, to: { name: IOBM.name }, moved: { students: 6 } });
    render(<AdminUniversities />);
    await menu(OLD.name, /^(merge into|match to)…$/);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "pick a university" })).toBeDisabled();
    fireEvent.click(await within(dialog).findByRole("option", { name: /Institute of Business Management/ }));
    expect(within(dialog).getByTestId("merge-what")).toHaveTextContent(`6 students move to ${IOBM.name}. "${OLD.name}" becomes an alias of it. This can't be undone.`);
    fireEvent.click(within(dialog).getByRole("button", { name: "move to IoBM" }));
    await waitFor(() => expect(universitiesApi.matchTo).toHaveBeenCalledWith("o1", "u1"));
    expect(toast).toHaveBeenCalledWith(`6 students moved to ${IOBM.name}; "${OLD.name}" kept as an alias`, "ok");
  });

  test("merge into…: offers and confessions move too", async () => {
    render(<AdminUniversities />);
    await menu(HID.name, /^(merge into|match to)…$/);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("option", { name: /Institute of Business Management/ }));
    expect(within(dialog).getByTestId("merge-what")).toHaveTextContent(`0 students move to ${IOBM.name}. "${HID.name}" becomes an alias of it, and its offers and confessions move too. This can't be undone.`);
  });
});

describe("unmatched names: bulk match and after an action", () => {
  const SUG = { id: "u1", name: IOBM.name, shortName: "IoBM", city: "Karachi" };
  const ROWS = [
    { id: "o1", name: "iobm karachi", students: 7, confidence: "high", exact: true, score: 1, reason: "short name", suggestion: SUG, alternatives: [] },
    { id: "o2", name: "I.o.B.M", students: 5, confidence: "high", exact: true, score: 1, reason: "initials", suggestion: SUG, alternatives: [] },
    { id: "o3", name: "Alpha College — Karachi", students: 12, confidence: "medium", score: 0.8, reason: "close", suggestion: { id: "u9", name: "Alpha College", shortName: "", city: "Karachi" }, alternatives: [] },
  ];

  test("the explainer line, then: bulk confirm says how many students move and that it can't be undone", async () => {
    universitiesApi.unmatched.mockResolvedValueOnce(ROWS).mockResolvedValue(ROWS.slice(2));
    universitiesApi.unmatchedSummary.mockResolvedValueOnce({ unmatched: 3, students: 24, matchedToday: 0 }).mockResolvedValue({ unmatched: 1, students: 12, matchedToday: 2 });
    universitiesApi.matchBulk.mockResolvedValue({ matched: 2, students: 12, failed: [] });
    const onChanged = jest.fn();
    render(<UnmatchedUniversities onAddNew={() => {}} onChanged={onChanged} />);
    expect(screen.getByText("names students typed that aren't on the list yet. Match them to a university, or add them as new.")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "match all selected (2)" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/^12 students move to the official university shown next to each name\..*this can't be undone\.$/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "match 2" }));
    await waitFor(() => expect(universitiesApi.matchBulk).toHaveBeenCalledWith([{ id: "o1", toId: "u1" }, { id: "o2", toId: "u1" }]));
    expect(toast).toHaveBeenCalledWith("2 names matched, 12 students moved", "ok");
    await waitFor(() => expect(screen.queryByText("iobm karachi")).toBeNull()); // the rows leave the list
    const counts = screen.getByRole("group", { name: "unmatched counts" });
    await waitFor(() => expect(within(counts).getByText("2")).toBeInTheDocument()); // matched today
    expect(onChanged).toHaveBeenCalled(); // the page's counters reload
  });

  test("one name: the confirm names the target and the alias", async () => {
    universitiesApi.unmatched.mockResolvedValue(ROWS);
    render(<UnmatchedUniversities onAddNew={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "match Alpha College — Karachi" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText('12 students move to Alpha College. "Alpha College — Karachi" becomes an alias of it. this can\'t be undone.')).toBeInTheDocument();
    expect(universitiesApi.matchTo).not.toHaveBeenCalled();
  });

  test("an error loading: plain words and try again", async () => {
    universitiesApi.unmatched.mockRejectedValueOnce(offline()).mockResolvedValue([]);
    render(<UnmatchedUniversities onAddNew={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't reach the server to load the unmatched names. check your connection.");
    fireEvent.click(screen.getByRole("button", { name: "try again" }));
    expect(await screen.findByText("every name is matched")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("empty and error states", () => {
  test("the list can't load: plain words, try again", async () => {
    universitiesApi.list.mockRejectedValue(Object.assign(new Error("Request failed with status code 500"), { status: 500 }));
    render(<AdminUniversities />);
    await waitFor(() => expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toMatch(/the server couldn't load the universities just now\./));
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toMatch(/the server couldn't load the counts just now\./);
    universitiesApi.list.mockResolvedValue(ALL);
    screen.getAllByRole("button", { name: "try again" }).forEach((b) => fireEvent.click(b));
    expect(await screen.findByRole("button", { name: `open ${NED.name}` })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  test("loading shows skeletons; nothing pending; no merges yet", async () => {
    render(<AdminUniversities />);
    expect(await screen.findByRole("status", { name: "loading universities" })).toBeInTheDocument();
    universitiesApi.list.mockResolvedValue([IOBM]);
    fireEvent.click(await screen.findByRole("tab", { name: /merge history/ }));
    expect(await screen.findByText("no merges yet")).toBeInTheDocument();
    expect(adminActionsApi.list).toHaveBeenCalledWith({ action: "university.*", limit: 200 });
  });

  test("merge history lists matches, merges and adds (not edits), in plain words", async () => {
    adminActionsApi.list.mockResolvedValue({ rows: [...LOG, { id: "a3", at: "2026-12-12T07:00:00Z", admin: { id: "x", name: "Admin One" }, action: "university.add_unmatched", targetType: "University", targetId: "p1", before: {}, after: {}, reason: "" }], next: null });
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("tab", { name: /merge history/ }));
    const list = await screen.findByRole("list", { name: "merge history" });
    const items = within(list).getAllByRole("listitem").map((li) => li.firstChild.textContent);
    expect(items).toEqual([`merged "IoBM Korangi" into ${IOBM.name} (4 students moved)`, 'added "Old Request Academy" as a new university']);
  });

  test("nothing pending: an empty state", async () => {
    universitiesApi.list.mockResolvedValue([IOBM]);
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("tab", { name: /pending/ }));
    expect(await screen.findByText("nothing pending")).toBeInTheDocument();
  });
});

describe("type (feat/university-type)", () => {
  const T = [{ ...IOBM, type: "university" }, { ...NED, type: "" }, { ...HID, type: "college" }, { ...OLD, type: "" }];

  test("an older server (no type in the list): no column, filter, field or panel line", async () => {
    universitiesApi.add.mockResolvedValue({ id: "n1" });
    render(<AdminUniversities />);
    await screen.findByRole("button", { name: `open ${NED.name}` });
    expect(screen.queryByLabelText("filter by type")).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "type" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "add university" }));
    expect(screen.queryByLabelText("type")).toBeNull();
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Old Server College" } });
    fireEvent.change(screen.getByLabelText("city"), { target: { value: "Lahore" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(universitiesApi.add).toHaveBeenCalledWith({ name: "Old Server College", shortName: "", city: "Lahore", aliases: "" }));
  });

  test("a column (or 'not set'), a filter that goes to the server, and a line in the panel", async () => {
    universitiesApi.list.mockResolvedValue(T);
    render(<AdminUniversities />);
    const table = await screen.findByRole("region", { name: "universities" });
    await screen.findByRole("button", { name: `open ${NED.name}` });
    expect(within(table).getByText("type")).toBeInTheDocument();
    expect(within(table).getByText(IOBM.name).closest("tr")).toHaveTextContent("university");
    expect(within(table).getByText(NED.name).closest("tr")).toHaveTextContent("not set");
    expect(within(table).getByText(OLD.name).closest("tr")).not.toHaveTextContent("not set"); // a typed name has no type: "–"
    const filter = screen.getByLabelText("filter by type");
    expect([...filter.options].map((o) => [o.value, o.textContent])).toEqual([["", "every type"], ["university", "university"], ["college", "college"], ["school", "school"], ["none", "not set yet"]]);
    fireEvent.change(filter, { target: { value: "college" } });
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(P({ type: "college" })));
    fireEvent.change(filter, { target: { value: "none" } });
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(P({ type: "none" })));
    fireEvent.change(filter, { target: { value: "" } });
    fireEvent.click(await screen.findByRole("button", { name: `open ${IOBM.name}` }));
    const panel = await screen.findByRole("dialog", { name: IOBM.name });
    expect(within(panel).getByText("type").nextSibling || within(panel).getByText("type").parentElement).toHaveTextContent("university");
    fireEvent.click(within(panel).getByRole("button", { name: "close" }));
    fireEvent.click(await screen.findByRole("button", { name: `open ${NED.name}` }));
    expect((await screen.findByRole("dialog", { name: NED.name }))).toHaveTextContent(/type\s*not set/);
  });

  test("add and edit: the type field (not set, university, college, school) is sent", async () => {
    universitiesApi.list.mockResolvedValue(T);
    universitiesApi.add.mockResolvedValue({ id: "n1" });
    universitiesApi.edit.mockResolvedValue({ ...IOBM, type: "college" });
    render(<AdminUniversities />);
    await screen.findByRole("button", { name: `open ${NED.name}` });
    fireEvent.click(screen.getByRole("button", { name: "add university" }));
    const field = screen.getByLabelText("type");
    expect(field).toHaveValue("");
    expect([...field.options].map((o) => o.textContent)).toEqual(["not set", "university", "college", "school"]);
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "New Sample School" } });
    fireEvent.change(screen.getByLabelText("city"), { target: { value: "Lahore" } });
    fireEvent.change(field, { target: { value: "school" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(universitiesApi.add).toHaveBeenCalledWith(expect.objectContaining({ name: "New Sample School", type: "school" })));
    await menu(IOBM.name, "edit");
    expect(screen.getByLabelText("type")).toHaveValue("university");
    fireEvent.change(screen.getByLabelText("type"), { target: { value: "college" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(universitiesApi.edit).toHaveBeenCalledWith("u1", expect.objectContaining({ type: "college" })));
    await menu(NED.name, "edit");
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(universitiesApi.edit).toHaveBeenLastCalledWith("u2", expect.objectContaining({ type: "" }))); // not set stays not set
  });

  test("nothing of a type: the empty state clears the type filter too", async () => {
    universitiesApi.list.mockImplementation((p) => Promise.resolve(p && p.type ? [] : T));
    render(<AdminUniversities />);
    await screen.findByRole("button", { name: `open ${NED.name}` });
    fireEvent.change(screen.getByLabelText("filter by type"), { target: { value: "school" } });
    fireEvent.click(await screen.findByRole("button", { name: "clear filters" }));
    expect(screen.getByLabelText("filter by type")).toHaveValue("");
    expect(await screen.findByRole("button", { name: `open ${NED.name}` })).toBeInTheDocument();
  });
});
