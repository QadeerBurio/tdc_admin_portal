// feat/universities-pages: 50 a page (the server pages), the pager (top and bottom), the page in the address, a reset to
// page 1 on search / a filter / the type / the tab, the active filters as chips, the "⋯" menu, cards on a phone, and
// the unmatched names paged with their group sizes.
import React from "react";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import AdminUniversities from "./AdminUniversities";
import UnmatchedUniversities from "./UnmatchedUniversities";
import universitiesApi from "../services/universitiesApi";
import adminActionsApi from "../services/adminActionsApi";
import { pageNumbers } from "./universitiesUi";

jest.mock("../services/universitiesApi", () => {
  const api = { available: jest.fn(), list: jest.fn(), cities: jest.fn(), countries: jest.fn(), search: jest.fn(), add: jest.fn(), edit: jest.fn(), hide: jest.fn(), show: jest.fn(), merge: jest.fn(), unmatched: jest.fn(), unmatchedSummary: jest.fn(), matchBulk: jest.fn(), matchTo: jest.fn(), addUnmatched: jest.fn() };
  return {
    __esModule: true,
    default: api,
    STATUS_LABEL: { approved: "shown", pending: "not shown (old request)", hidden: "hidden", unmatched: "unmatched (old name)" },
    STATUS_TONE: { approved: "green", pending: "yellow", hidden: "sand", unmatched: "orange" },
  };
});
// time limits: src/setupTests.js (one measured setting for every suite)
jest.mock("../services/adminActionsApi", () => ({ __esModule: true, default: { list: jest.fn() } }));

// 301 sample universities, most students first; every 3rd in Lahore, types in turn
const TYPES = ["university", "college", "school", ""];
const MANY = Array.from({ length: 301 }, (_, i) => ({
  id: `u${i + 1}`, name: `Sample University ${String(i + 1).padStart(3, "0")}`, shortName: "", city: i % 3 === 0 ? "Lahore" : "Karachi",
  aliases: i === 0 ? ["SU1", "S U One", "Sample One"] : [], status: "approved", source: "seed", students: 400 - i, rejectReason: "", mergedInto: null, type: TYPES[i % 4],
}));
// the server: filters, then the page
function server(p = {}) {
  let list = MANY;
  if (p.city) list = list.filter((u) => u.city === p.city);
  if (p.type) list = list.filter((u) => (p.type === "none" ? !u.type : u.type === p.type));
  if (p.search) list = list.filter((u) => u.name.toLowerCase().includes(p.search.toLowerCase()));
  if (!p.page) return Promise.resolve(list);
  const pages = Math.max(1, Math.ceil(list.length / p.limit));
  return Promise.resolve({ rows: list.slice((p.page - 1) * p.limit, p.page * p.limit), total: list.length, page: p.page, limit: p.limit, pages });
}

const setNarrow = (on) => {
  window.matchMedia = jest.fn().mockImplementation((q) => ({ matches: on && /max-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
};

beforeEach(() => {
  jest.resetAllMocks();
  window.history.replaceState(null, "", "/admin");
  delete window.matchMedia;
  Element.prototype.scrollIntoView = jest.fn();
  universitiesApi.available.mockResolvedValue(true);
  universitiesApi.cities.mockResolvedValue(["Karachi", "Lahore"]);
  universitiesApi.countries.mockResolvedValue([]);
  universitiesApi.list.mockImplementation(server);
  universitiesApi.unmatchedSummary.mockResolvedValue({ unmatched: 22, students: 80, matchedToday: 0 });
  universitiesApi.unmatched.mockResolvedValue([]);
  universitiesApi.search.mockResolvedValue([]);
  adminActionsApi.list.mockResolvedValue({ rows: [], next: null });
});

const top = () => screen.getByRole("navigation", { name: "universities pages (top)" });
const bottom = () => screen.getByRole("navigation", { name: "universities pages (bottom)" });
const firstName = async () => (await within(screen.getByRole("region", { name: "universities" })).findAllByRole("button", { name: /^open / }))[0].textContent;

describe("the pager", () => {
  test("page numbers: every page up to 7, else 7 slots", () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(1, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageNumbers(1, 12)).toEqual([1, 2, 3, 4, 5, "…", 12]);
    expect(pageNumbers(6, 12)).toEqual([1, "…", 5, 6, 7, "…", 12]);
    expect(pageNumbers(12, 12)).toEqual([1, "…", 8, 9, 10, 11, 12]);
  });

  test("50 a page from the server; next, previous, a number; the ends are disabled; top and bottom", async () => {
    render(<AdminUniversities />);
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
    expect(universitiesApi.list).toHaveBeenLastCalledWith({ page: 1, limit: 50, sort: "students", merged: "0" });
    expect(within(screen.getByRole("region", { name: "universities" })).getAllByRole("row")).toHaveLength(51); // + the header
    expect(within(top()).getByRole("button", { name: "previous page" })).toBeDisabled();
    expect(within(top()).getByRole("button", { name: "page 1" })).toHaveAttribute("aria-current", "page");
    expect(within(top()).getAllByRole("button", { name: /^page \d+$/ }).map((b) => b.textContent)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    expect(within(bottom()).getByText("showing 1–50 of 301")).toBeInTheDocument();

    fireEvent.click(within(bottom()).getByRole("button", { name: "next page" }));
    await waitFor(() => expect(within(top()).getByText("showing 51–100 of 301")).toBeInTheDocument());
    expect(universitiesApi.list).toHaveBeenLastCalledWith({ page: 2, limit: 50, sort: "students", merged: "0" });
    expect(await firstName()).toBe("Sample University 051");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled(); // back to the top
    expect(document.activeElement).toHaveAttribute("aria-label", "universities, page 2 of 7"); // the bottom pager moves focus up

    fireEvent.click(within(top()).getByRole("button", { name: "page 7" }));
    await waitFor(() => expect(within(top()).getByText("showing 301–301 of 301")).toBeInTheDocument());
    expect(within(top()).getByRole("button", { name: "next page" })).toBeDisabled();
    expect(within(bottom()).getByRole("button", { name: "next page" })).toBeDisabled();
    fireEvent.click(within(top()).getByRole("button", { name: "previous page" }));
    await waitFor(() => expect(within(top()).getByText("showing 251–300 of 301")).toBeInTheDocument());
  });

  test("go to page (clamped to the last page)", async () => {
    render(<AdminUniversities />);
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
    fireEvent.change(within(top()).getByLabelText("go to page"), { target: { value: "4" } });
    fireEvent.click(within(top()).getByRole("button", { name: "go" }));
    await waitFor(() => expect(within(top()).getByText("showing 151–200 of 301")).toBeInTheDocument());
    fireEvent.change(within(top()).getByLabelText("go to page"), { target: { value: "99" } });
    fireEvent.submit(within(top()).getByLabelText("go to page").closest("form"));
    await waitFor(() => expect(within(top()).getByText("showing 301–301 of 301")).toBeInTheDocument());
  });

  test("the page is in the address: refresh keeps it, back goes to the page before", async () => {
    window.history.replaceState(null, "", "/admin?page=3");
    const { unmount } = render(<AdminUniversities />);
    await screen.findByText("showing 101–150 of 301", { selector: "[data-pager=top] *" });
    fireEvent.click(within(top()).getByRole("button", { name: "next page" }));
    await waitFor(() => expect(window.location.search).toBe("?page=4"));
    await screen.findByText("showing 151–200 of 301", { selector: "[data-pager=top] *" });

    window.history.back(); // jsdom: back is async and fires popstate
    await waitFor(() => expect(window.location.search).toBe("?page=3"));
    await screen.findByText("showing 101–150 of 301", { selector: "[data-pager=top] *" });

    unmount(); // a refresh: a new screen reads the address
    render(<AdminUniversities />);
    await screen.findByText("showing 101–150 of 301", { selector: "[data-pager=top] *" });
  });

  test("search, a filter, the type and the tab start again at page 1", async () => {
    window.history.replaceState(null, "", "/admin?page=4");
    render(<AdminUniversities />);
    await screen.findByText("showing 151–200 of 301", { selector: "[data-pager=top] *" });
    fireEvent.change(screen.getByLabelText("filter by city"), { target: { value: "Lahore" } });
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith({ city: "Lahore", page: 1, limit: 50, sort: "students", merged: "0" }));
    expect(window.location.search).toBe("");
    await screen.findByText("showing 1–50 of 101", { selector: "[data-pager=top] *" });

    fireEvent.click(within(top()).getByRole("button", { name: "page 3" }));
    await screen.findByText("showing 101–101 of 101", { selector: "[data-pager=top] *" });
    fireEvent.change(screen.getByLabelText("filter by type"), { target: { value: "college" } });
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith({ city: "Lahore", type: "college", page: 1, limit: 50, sort: "students", merged: "0" }));

    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "remove filter type: college" }));
    await screen.findByText("showing 1–50 of 101", { selector: "[data-pager=top] *" });
    fireEvent.click(within(top()).getByRole("button", { name: "next page" }));
    await waitFor(() => expect(window.location.search).toBe("?page=2"));
    fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "sample" } });
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ search: "sample", page: 1 })));

    fireEvent.click(within(top()).getByRole("button", { name: "next page" }));
    await waitFor(() => expect(window.location.search).toBe("?page=2"));
    fireEvent.click(screen.getByRole("tab", { name: /unmatched names/ }));
    expect(window.location.search).toBe("?tab=unmatched");
    await waitFor(() => expect(universitiesApi.unmatched).toHaveBeenLastCalledWith({ page: 1, limit: 50 }));
  });

  test("a page past the last one (the list got shorter) goes to the last page", async () => {
    window.history.replaceState(null, "", "/admin?page=40");
    render(<AdminUniversities />);
    await screen.findByText("showing 301–301 of 301", { selector: "[data-pager=top] *" });
    expect(window.location.search).toBe("?page=7");
  });

  test("an older server (every row, no paging): the page is made here", async () => {
    universitiesApi.list.mockImplementation((p) => server({ ...p, page: undefined }));
    render(<AdminUniversities />);
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
    fireEvent.click(within(top()).getByRole("button", { name: "page 2" }));
    await waitFor(() => expect(within(top()).getByText("showing 51–100 of 301")).toBeInTheDocument());
    expect(await firstName()).toBe("Sample University 051");
  });

  test("while a page loads: a skeleton, no pager; one page only: no controls", async () => {
    render(<AdminUniversities />);
    expect(await screen.findByRole("status", { name: "loading universities" })).toBeInTheDocument();
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
    fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "University 30" } });
    expect(await screen.findByRole("status", { name: "loading universities" })).toBeInTheDocument();
    await screen.findByText("showing 1–2 of 2", { selector: "[data-pager=top] *" });
    expect(within(top()).queryByRole("button", { name: "next page" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "universities pages (bottom)" })).toBeNull();
  });
});

describe("filters as chips", () => {
  test("each active filter is a chip with ×; clear all; the search has its own ×", async () => {
    render(<AdminUniversities />);
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
    expect(screen.queryByRole("group", { name: "active filters" })).toBeNull();
    fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "sample" } });
    fireEvent.change(screen.getByLabelText("filter by city"), { target: { value: "Lahore" } });
    fireEvent.change(screen.getByLabelText("filter by type"), { target: { value: "none" } });
    const chips = screen.getByRole("group", { name: "active filters" });
    expect(within(chips).getAllByRole("listitem").map((li) => li.firstChild.textContent)).toEqual(['"sample"', "city: Lahore", "type: not set yet"]);

    fireEvent.click(within(chips).getByRole("button", { name: "remove filter city: Lahore" }));
    expect(screen.getByLabelText("filter by city")).toHaveValue("");
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ search: "sample", type: "none", page: 1 })));

    fireEvent.click(screen.getByRole("button", { name: "clear search" }));
    expect(screen.getByLabelText("search universities")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "clear search" })).toBeNull();
    expect(screen.queryByRole("button", { name: "clear all" })).toBeNull(); // one chip: its × is enough

    fireEvent.change(screen.getByLabelText("filter by status"), { target: { value: "hidden" } });
    fireEvent.click(screen.getByRole("button", { name: "clear all" }));
    expect(screen.queryByRole("group", { name: "active filters" })).toBeNull();
    expect(screen.getByLabelText("filter by status")).toHaveValue("");
    expect(screen.getByLabelText("filter by type")).toHaveValue("");
    await waitFor(() => expect(universitiesApi.list).toHaveBeenLastCalledWith({ page: 1, limit: 50, sort: "students", merged: "0" }));
  });

  test("nothing matches: the empty state clears every filter", async () => {
    render(<AdminUniversities />);
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
    fireEvent.change(screen.getByLabelText("search universities"), { target: { value: "zzz" } });
    expect(await screen.findByText("no university matches")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /universities pages/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "clear filters" }));
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
  });

  test("the list can't load: a friendly error with try again", async () => {
    universitiesApi.list.mockImplementation((p) => (p.page ? Promise.reject(Object.assign(new Error("Network Error"), { status: undefined })) : server(p)));
    render(<AdminUniversities />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("couldn't load this page");
    expect(alert).toHaveTextContent("couldn't reach the server to load the universities. check your connection.");
    universitiesApi.list.mockImplementation(server);
    fireEvent.click(within(alert).getByRole("button", { name: "try again" }));
    await screen.findByText("showing 1–50 of 301", { selector: "[data-pager=top] *" });
  });
});

describe("the row and the ⋯ menu", () => {
  test("type pill, students with a bar, other names +N, the city under the name", async () => {
    render(<AdminUniversities />);
    const table = await screen.findByRole("region", { name: "universities" });
    const row = (await within(table).findByRole("button", { name: "open Sample University 001" })).closest("tr");
    expect(row).toHaveTextContent("Lahore");
    expect(within(row).getByText("university")).toBeInTheDocument();
    expect(within(row).getByText("400")).toBeInTheDocument();
    expect(row.querySelector(".uni-bar > span").style.width).toBe("100%");
    expect(within(row).getByRole("button", { name: "show all 3 other names of Sample University 001" })).toHaveTextContent("+1");
    const notSet = within(table).getByRole("button", { name: "open Sample University 004" }).closest("tr");
    expect(within(notSet).getByText("not set")).toBeInTheDocument();
  });

  test("every action is in the menu; keyboard: arrows, Escape; a click outside closes it", async () => {
    universitiesApi.hide.mockResolvedValue({ ...MANY[1], status: "hidden" });
    render(<AdminUniversities />);
    const btn = await screen.findByRole("button", { name: "actions for Sample University 002" });
    expect(btn).toHaveAttribute("aria-haspopup", "menu");
    expect(btn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "actions for Sample University 002" });
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((m) => m.textContent)).toEqual(["open details", "edit", "merge into…", "hide"]);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[3]); // wraps
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(btn);

    fireEvent.keyDown(btn, { key: "ArrowDown" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("menuitem", { name: "open details" }));
    expect(await screen.findByRole("dialog", { name: "Sample University 002" })).toBeInTheDocument();
    expect(screen.queryByTestId("university-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("menuitem", { name: "edit" }));
    expect(await screen.findByRole("dialog", { name: /edit Sample University 002/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));

    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("menuitem", { name: "merge into…" }));
    expect(await screen.findByRole("dialog", { name: /merge "Sample University 002"/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));

    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("menuitem", { name: "hide" }));
    await waitFor(() => expect(universitiesApi.hide).toHaveBeenCalledWith("u2"));
    const paged = () => universitiesApi.list.mock.calls.filter(([p]) => p && p.page === 1).length;
    await waitFor(() => expect(paged()).toBe(2)); // this page reloads (and the counts)
  });

  test("the panel: name, type pill, city; sections with headings", async () => {
    render(<AdminUniversities />);
    fireEvent.click(await screen.findByRole("button", { name: "open Sample University 002" }));
    const panel = await screen.findByRole("dialog", { name: "Sample University 002" });
    expect(within(panel).getAllByText("college").length).toBeGreaterThan(0);
    expect(panel.querySelector(".uni-panel-sub")).toHaveTextContent("college");
    expect(within(panel).getAllByText("Karachi").length).toBeGreaterThan(0);
    expect(within(panel).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["details", "other names · 0", "history"]);
  });
});

describe("a phone", () => {
  test("cards instead of the table; previous / next and page x of y only", async () => {
    setNarrow(true);
    render(<AdminUniversities />);
    const cards = await screen.findByRole("list", { name: "universities" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(cards).getAllByRole("listitem").filter((li) => li.classList.contains("uni-card"))).toHaveLength(50);
    const first = within(cards).getAllByRole("listitem")[0];
    expect(within(first).getByRole("button", { name: "open Sample University 001" })).toBeInTheDocument();
    expect(within(first).getByText("400 students")).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "actions for Sample University 001" })).toBeInTheDocument();
    expect(within(top()).getByText("page 1 of 7")).toBeInTheDocument();
    expect(within(top()).queryByRole("button", { name: /^page \d/ })).toBeNull();
    expect(within(top()).queryByLabelText("go to page")).toBeNull();
    fireEvent.click(within(top()).getByRole("button", { name: "next page" }));
    await waitFor(() => expect(within(top()).getByText("page 2 of 7")).toBeInTheDocument());
    fireEvent.click(within(within(screen.getByRole("list", { name: "universities" })).getAllByRole("listitem")[0]).getByRole("button", { name: /^actions for/ }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["open details", "edit", "merge into…", "hide"]);
  });
});

describe("unmatched names: paged cards", () => {
  const SUG = { id: "u1", name: "Sample University 001", shortName: "SU1", city: "Lahore" };
  const NAMES = Array.from({ length: 22 }, (_, i) => ({
    id: `o${i + 1}`, name: `typed name ${i + 1}`, students: 30 - i,
    ...(i < 8 ? { confidence: "high", exact: i < 3, suggestion: SUG, reason: "short name" } : i < 15 ? { confidence: i % 2 ? "medium" : "low", suggestion: SUG, reason: "close" } : { confidence: "none", suggestion: null }),
    alternatives: [],
  }));
  const pagedUnmatched = (p = {}) => {
    const limit = p.limit || 50;
    return Promise.resolve({ rows: NAMES.slice((p.page - 1) * limit, p.page * limit), total: NAMES.length, page: p.page, limit, pages: Math.ceil(NAMES.length / limit), groups: { high: 8, review: 7, none: 7 } });
  };

  test("cards: typed name, students, the likely university with its city, a big match button; the sticky bar", async () => {
    universitiesApi.unmatched.mockImplementation(pagedUnmatched);
    universitiesApi.matchTo.mockResolvedValue({ moved: { students: 30 }, to: SUG });
    render(<UnmatchedUniversities onAddNew={() => {}} />);
    const high = await screen.findByRole("region", { name: "high confidence names" });
    expect(universitiesApi.unmatched).toHaveBeenCalledWith({ page: 1, limit: 50 });
    const card = within(high).getAllByRole("listitem")[0];
    expect(card).toHaveTextContent("typed name 1");
    expect(card).toHaveTextContent("30 students");
    expect(card).toHaveTextContent("Sample University 001");
    expect(card).toHaveTextContent("SU1 · Lahore");
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["high confidence · 8", "check these · 7", "no match · 7"]);
    const bar = screen.getByRole("group", { name: "match the selected names" });
    expect(bar).toHaveTextContent("3 of 8 selected");
    expect(within(bar).getByRole("button", { name: "match all selected (3)" })).toBeEnabled();
    fireEvent.click(within(card).getByRole("button", { name: "match typed name 1" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "move to SU1" }));
    await waitFor(() => expect(universitiesApi.matchTo).toHaveBeenCalledWith("o1", "u1"));
  });

  test("more than 50: a pager; the page comes from the admin screen and goes to the address", async () => {
    const LOTS = Array.from({ length: 120 }, (_, i) => ({ id: `n${i}`, name: `typed ${i}`, students: 1, confidence: "none", suggestion: null, alternatives: [] }));
    universitiesApi.unmatched.mockResolvedValue(LOTS); // an older server: every name
    window.history.replaceState(null, "", "/admin?tab=unmatched&page=2");
    render(<AdminUniversities />);
    const nav = await screen.findByRole("navigation", { name: "unmatched names pages (top)" });
    expect(within(nav).getByText("showing 51–100 of 120")).toBeInTheDocument();
    expect(screen.getByText("typed 50")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("navigation", { name: "unmatched names pages (bottom)" })).getByRole("button", { name: "next page" }));
    await waitFor(() => expect(window.location.search).toBe("?tab=unmatched&page=3"));
    expect(await screen.findByText("typed 119")).toBeInTheDocument();
    await act(async () => { window.history.back(); });
    await waitFor(() => expect(window.location.search).toBe("?tab=unmatched&page=2"));
    expect(await screen.findByText("typed 50")).toBeInTheDocument();
  });
});
