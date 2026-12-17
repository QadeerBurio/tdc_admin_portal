// feat/university-rules: the Features page's "university rules" panel: pick a group (or one feature), search and pick
// universities (unmatched names say "merge first" and can't be picked), "hide their existing posts", a reason;
// preview shows the counts, look-alike names to merge first and "what <university> students will see"; save sends
// restrict only; the rules list (counts only, who / when / why); remove with a reason; changes of university waiting
// for an OK: approve / decline with a reason.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import UniversityRules from "./UniversityRules";
import featuresApi from "../services/featuresApi";

jest.mock("../services/featuresApi", () => ({ __esModule: true, default: {
  uniTargets: jest.fn(), uniRules: jest.fn(), uniChanges: jest.fn(), uniSearch: jest.fn(), uniPreview: jest.fn(), uniCreate: jest.fn(), uniRemove: jest.fn(), uniDecide: jest.fn(),
} }));

const TARGETS = {
  groups: [
    { key: "social", label: "Social", what: "The social feed, posts, comments…", content: true, flags: ["confessionsV2"] },
    { key: "messages", label: "Messages", what: "Direct messages between students…", content: false, flags: [] },
    { key: "skillshare", label: "Skillshare", what: "Skillshare listings…", content: true, flags: [] },
    { key: "ai", label: "AI assistant", what: "The tdc AI assistant…", content: false, flags: [] },
  ],
  flags: [{ key: "confessionsV2", label: "Confessions v2", groups: ["social"] }],
};
const RULE = { id: "r1", target: { kind: "group", key: "social" }, label: "Social", universities: [{ id: "u1", name: "Mehran University of Engineering and Technology" }], effect: "restrict", hideExisting: true, reason: "campus pilot", setBy: { name: "Ayesha Admin" }, setAt: "2026-12-17T10:00:00.000Z", active: true, students: 1240 };
const PREVIEW = { target: { kind: "group", key: "social" }, students: 1240, universities: [{ id: "u1", name: "Mehran University of Engineering and Technology", students: 1240 }],
  unmatched: [{ id: "x1", name: "Mehran Engg Univ", students: 12, like: "Mehran University of Engineering and Technology" }],
  theyLose: ["no Social tab (the centre button)", "no Social tile in Explore", "their existing posts / listings are hidden from other students while the rule is on", "a link or an old notification into it shows \"this isn't available for your campus yet\""] };

beforeEach(() => {
  jest.clearAllMocks();
  featuresApi.uniTargets.mockResolvedValue(TARGETS);
  featuresApi.uniRules.mockResolvedValue([RULE]);
  featuresApi.uniChanges.mockResolvedValue([{ id: "c1", student: "Sara Example", fromName: "Mehran University of Engineering and Technology", toName: "NED University", via: "profile", at: "2026-12-17T11:00:00.000Z" }]);
  featuresApi.uniSearch.mockResolvedValue([
    { id: "u1", name: "Mehran University of Engineering and Technology", city: "Jamshoro", students: 1240, approved: true, mergeFirst: false },
    { id: "x1", name: "Mehran Engg Univ", city: "", students: 12, approved: false, mergeFirst: true },
  ]);
  featuresApi.uniPreview.mockResolvedValue(PREVIEW);
  featuresApi.uniCreate.mockResolvedValue({ ...RULE, id: "r2" });
  featuresApi.uniRemove.mockResolvedValue({ id: "r1", active: false });
  featuresApi.uniDecide.mockResolvedValue({ id: "c1", status: "approved" });
});

test("the rules list: what, universities, students (a count), who / when / why", async () => {
  render(<UniversityRules />);
  const table = await screen.findByRole("table", {}, { timeout: 5000 });
  expect(within(table).getByText("Social")).toBeInTheDocument();
  expect(within(table).getByText("Mehran University of Engineering and Technology")).toBeInTheDocument();
  expect(within(table).getByText("1240")).toBeInTheDocument();
  expect(within(table).getByText(/Ayesha Admin on 17 Dec 2026: “campus pilot”/)).toBeInTheDocument();
  expect(within(table).getByText("hidden from others")).toBeInTheDocument();
});

test("search, pick (unmatched names: merge first, can't be picked), preview, then save with a reason", async () => {
  render(<UniversityRules />);
  await screen.findByTestId("university-rules", {}, { timeout: 5000 });
  expect(screen.getByTestId("ur-what")).toHaveTextContent("The social feed");
  fireEvent.change(screen.getByLabelText("search a university"), { target: { value: "mehran" } });
  const found = await screen.findByTestId("ur-found", {}, { timeout: 3000 });
  const opts = within(found).getAllByRole("option");
  expect(opts[1]).toBeDisabled();
  expect(within(opts[1]).getByText("merge first")).toBeInTheDocument();
  fireEvent.click(opts[0]);
  expect(within(screen.getByTestId("ur-picked")).getByText(/Mehran University of Engineering and Technology/)).toBeInTheDocument();
  const save = screen.getByRole("button", { name: /switch it off for 1 university/ });
  expect(save).toBeDisabled(); // preview first
  fireEvent.click(screen.getByRole("button", { name: "preview" }));
  const pv = await screen.findByTestId("ur-preview");
  expect(featuresApi.uniPreview).toHaveBeenCalledWith({ target: { kind: "group", key: "social" }, universityIds: ["u1"], hideExisting: true, effect: "restrict" });
  expect(pv).toHaveTextContent("1240 students affected");
  expect(screen.getByTestId("ur-merge-first")).toHaveTextContent("Mehran Engg Univ (12 students)");
  expect(pv).toHaveTextContent("what Mehran University of Engineering and Technology students will see");
  expect(within(screen.getByTestId("ur-they-lose")).getByText("no Social tab (the centre button)")).toBeInTheDocument();
  expect(save).toBeDisabled(); // a reason too
  fireEvent.change(screen.getByLabelText(/reason/), { target: { value: "campus pilot: social off" } });
  fireEvent.click(save);
  await waitFor(() => expect(featuresApi.uniCreate).toHaveBeenCalledWith({ target: { kind: "group", key: "social" }, universityIds: ["u1"], hideExisting: true, effect: "restrict", reason: "campus pilot: social off" }));
});

test("phase 2: \"on ONLY for these universities\" (a pilot): who keeps it, who loses it, the admin types the feature's name", async () => {
  featuresApi.uniPreview.mockResolvedValue({ target: { kind: "group", key: "jobs" }, effect: "allow", students: 300, others: 9700, universities: [{ id: "u1", name: "NED University", students: 300 }], unmatched: [], confirmText: "jobs & career",
    theyLose: ["only the students of NED University have Jobs & career", "every other student (9700) loses it", "students with no university lose it too"] });
  featuresApi.uniTargets.mockResolvedValue({ ...TARGETS, groups: [...TARGETS.groups, { key: "jobs", label: "Jobs & career", what: "Jobs and internships…", content: false, flags: [], needs: ["Resume builder & coach"] }] });
  render(<UniversityRules />);
  await screen.findByTestId("university-rules", {}, { timeout: 5000 });
  fireEvent.change(screen.getByLabelText("what to switch off"), { target: { value: "group:jobs" } });
  expect(screen.getByTestId("ur-needs")).toHaveTextContent("works together with: Resume builder & coach");
  fireEvent.change(screen.getByLabelText("how"), { target: { value: "allow" } });
  fireEvent.change(screen.getByLabelText("search a university"), { target: { value: "ned" } });
  fireEvent.click(within(await screen.findByTestId("ur-found", {}, { timeout: 3000 })).getAllByRole("option")[0]);
  fireEvent.click(screen.getByRole("button", { name: "preview" }));
  const pv = await screen.findByTestId("ur-preview");
  expect(pv).toHaveTextContent("300 students keep it · 9700 other students lose it");
  fireEvent.change(screen.getByLabelText(/reason \(kept/), { target: { value: "pilot at one campus" } });
  const save = screen.getByRole("button", { name: /on only for 1 university/ });
  expect(save).toBeDisabled(); // not typed yet
  fireEvent.change(screen.getByTestId("ur-confirm"), { target: { value: "jobs" } });
  expect(save).toBeDisabled(); // wrong words
  fireEvent.change(screen.getByTestId("ur-confirm"), { target: { value: "Jobs & Career" } });
  expect(save).not.toBeDisabled();
  fireEvent.click(save);
  await waitFor(() => expect(featuresApi.uniCreate).toHaveBeenCalledWith(expect.objectContaining({ effect: "allow", confirm: "Jobs & Career", target: { kind: "group", key: "jobs" }, hideExisting: false })));
});

test("a group without content (messages): no 'hide their posts' choice; changing anything asks for a new preview", async () => {
  render(<UniversityRules />);
  await screen.findByTestId("university-rules", {}, { timeout: 5000 });
  expect(screen.getByLabelText(/also hide their existing posts/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("what to switch off"), { target: { value: "group:messages" } });
  expect(screen.queryByLabelText(/also hide their existing posts/)).toBeNull();
  expect(screen.getByTestId("ur-what")).toHaveTextContent("Direct messages");
});

test("remove a rule (a reason), approve a change of university (a reason)", async () => {
  render(<UniversityRules />);
  fireEvent.click(await screen.findByRole("button", { name: "remove the Social rule" }, { timeout: 5000 }));
  fireEvent.change(screen.getByLabelText(/reason/i, { selector: "textarea:not(#ur-reason)" }), { target: { value: "pilot over" } });
  fireEvent.click(screen.getByRole("button", { name: "remove the rule" }));
  await waitFor(() => expect(featuresApi.uniRemove).toHaveBeenCalledWith("r1", "pilot over"));
  const changes = screen.getByTestId("ur-changes");
  expect(changes).toHaveTextContent("Sara Example: Mehran University of Engineering and Technology → NED University");
  fireEvent.click(within(changes).getByRole("button", { name: "approve" }));
  fireEvent.change(screen.getByLabelText(/reason/i, { selector: "textarea:not(#ur-reason)" }), { target: { value: "moved campus" } });
  fireEvent.click(screen.getAllByRole("button", { name: "approve" }).pop());
  await waitFor(() => expect(featuresApi.uniDecide).toHaveBeenCalledWith("c1", true, "moved campus"));
});
