// feat/admissions: the admin admissions page (src/screens/AdminAdmissions.js).
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AdminAdmissions from "./AdminAdmissions";
import admissionsApi from "../services/admissionsApi";
import universitiesApi from "../services/universitiesApi";
import { AdminAccessContext } from "../portal/adminAccess";
import { bodyOf, formOf, blankForm, describeChange } from "../services/admissionsApi";

jest.mock("../services/admissionsApi", () => {
  const real = jest.requireActual("../services/admissionsApi");
  const api = { list: jest.fn(), stale: jest.fn(), review: jest.fn(), get: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn(), verify: jest.fn(), publish: jest.fn(), archive: jest.fn(), approve: jest.fn(), reject: jest.fn(), importFile: jest.fn(), template: jest.fn(), available: jest.fn() };
  return { ...real, __esModule: true, default: api, admissionsApi: api };
});
jest.mock("../services/universitiesApi", () => ({ __esModule: true, default: { list: jest.fn() } }));

const ROW = {
  id: "a1", university: { id: "u1", name: "Universita di Esempio" }, country: "IT", countryName: "Italy", city: "Bologna", intake: "2027/28", call: "first", level: "master", programme: "",
  opens: "2027-01-15", deadline: "2027-03-31", deadlineTime: "13:00", timezone: "Europe/Rome", status: { code: "open", label: "open", daysLeft: 40 }, isEstimate: false,
  fee: { none: false, amount: 30, currency: "EUR" }, english: { tests: [{ test: "IELTS", min: 6 }], moiAccepted: "yes" }, cgpa: [{ min: 2.8, scale: 4, appliesTo: "PK" }],
  extraSteps: [{ kind: "universitaly", url: "https://www.universitaly.it/", deadline: "2027-04-30" }], documents: ["Transcript"], applyUrl: "https://apply.uni-esempio.it/", sourceUrl: "https://www.uni-esempio.it/a",
  state: "published", lastVerifiedAt: null, isStale: true, pendingChanges: 0, notes: "",
};
const DRAFT = { ...ROW, id: "d1", state: "draft", status: { code: "expected", label: "expected" }, isEstimate: true, intake: "2028/29" };
const UNI = { id: "u1", name: "Universita di Esempio", country: "IT", officialDomains: ["uni-esempio.it"], status: "approved" };

const access = (permissions) => ({ loaded: true, level: "member", permissions, can: (p) => permissions.includes(p) });
const renderAs = (permissions) => render(<AdminAccessContext.Provider value={access(permissions)}><AdminAdmissions /></AdminAccessContext.Provider>);

beforeEach(() => {
  jest.resetAllMocks();
  admissionsApi.available.mockResolvedValue(true);
  admissionsApi.list.mockResolvedValue({ items: [ROW, DRAFT], total: 2 });
  admissionsApi.review.mockResolvedValue({ drafts: [DRAFT], changes: [{ id: "c1", admission: ROW, changes: { deadline: { from: "2027-03-31", to: "2027-03-25" } }, source: "editor" }] });
  admissionsApi.stale.mockResolvedValue({ items: [ROW], total: 1, days: 30 });
  universitiesApi.list.mockResolvedValue([UNI]);
});

test("the list: status (an estimate marked), state, fee, last verified; filters go to the server", async () => {
  renderAs(["scholarships.manage", "admissions.review"]);
  const table = await screen.findByRole("region", { name: "admissions" });
  await within(table).findAllByText("Universita di Esempio");
  expect(within(table).getByText("open")).toBeInTheDocument();
  expect(within(table).getByText("expected (estimate)")).toBeInTheDocument();
  expect(within(table).getAllByText("30 EUR").length).toBe(2);
  expect(within(table).getAllByText("never").length).toBe(2);
  fireEvent.change(screen.getByLabelText("filter by state"), { target: { value: "draft" } });
  fireEvent.change(screen.getByLabelText("filter by country code"), { target: { value: "it" } });
  await waitFor(() => expect(admissionsApi.list).toHaveBeenLastCalledWith({ state: "draft", country: "IT" }));
});

test("scholarships.manage only: edit / verify / delete draft, but no publish, archive or approve", async () => {
  renderAs(["scholarships.manage"]);
  await screen.findAllByText("Universita di Esempio");
  expect(screen.getByRole("button", { name: "edit Universita di Esempio 2027/28 first" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^publish/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^archive/ })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: /review queue/ }));
  expect(await screen.findByText("a reviewer decides")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^approve/ })).toBeNull();
});

test("admissions.review: publish a draft, approve a queued edit", async () => {
  admissionsApi.publish.mockResolvedValue({ admission: { ...DRAFT, state: "published" }, movedSaves: 2 });
  admissionsApi.approve.mockResolvedValue({ admission: ROW });
  renderAs(["scholarships.manage", "admissions.review"]);
  fireEvent.click(await screen.findByRole("tab", { name: /review queue/ }));
  expect(await screen.findByText("deadline: 2027-03-31 → 2027-03-25")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "publish Universita di Esempio 2028/29 first" }));
  await waitFor(() => expect(admissionsApi.publish).toHaveBeenCalledWith("d1"));
  expect(await screen.findByText(/2 saved estimates moved here/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "approve change to Universita di Esempio" }));
  await waitFor(() => expect(admissionsApi.approve).toHaveBeenCalledWith("c1"));
});

test("editing a published admission sends it for review; field errors from the server show", async () => {
  admissionsApi.update.mockRejectedValueOnce(Object.assign(new Error("Source link www.blog.com isn't one of Universita di Esempio's official domains or a government site"), { errors: [{ field: "sourceUrl", message: "Source link www.blog.com isn't one of Universita di Esempio's official domains or a government site" }] }));
  admissionsApi.update.mockResolvedValueOnce({ change: { id: "c2", changes: {}, status: "pending" } });
  renderAs(["scholarships.manage"]);
  fireEvent.click(await screen.findByRole("button", { name: "edit Universita di Esempio 2027/28 first" }));
  expect(screen.getByText(/your edit goes to the review queue/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("source (the official page the dates come from)"), { target: { value: "https://www.blog.com/" } });
  fireEvent.click(screen.getByRole("button", { name: "send for review" }));
  expect((await screen.findAllByText(/isn't one of Universita di Esempio's official domains/)).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "send for review" }));
  await waitFor(() => expect(admissionsApi.update).toHaveBeenCalledTimes(2));
  expect(admissionsApi.update.mock.calls[0][0]).toBe("a1");
  expect(admissionsApi.update.mock.calls[0][1].sourceUrl).toBe("https://www.blog.com/");
  expect(await screen.findByText(/sent to the review queue/)).toBeInTheDocument();
});

test("add a draft: university hint shows its official domains; the body has every field", async () => {
  admissionsApi.create.mockResolvedValue({ admission: { ...ROW, id: "n1", state: "draft" } });
  renderAs(["scholarships.manage"]);
  fireEvent.click(await screen.findByRole("button", { name: "add admission" }));
  await waitFor(() => expect(screen.getByRole("option", { name: "Universita di Esempio (IT)" })).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText("university"), { target: { value: "u1" } });
  expect(screen.getByText("official domains: uni-esempio.it")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("intake"), { target: { value: "2027/28" } });
  fireEvent.change(screen.getByLabelText("call"), { target: { value: "rolling" } });
  fireEvent.change(screen.getByLabelText("deadline"), { target: { value: "2027-03-31" } });
  fireEvent.click(screen.getByLabelText("no application fee"));
  fireEvent.change(screen.getByLabelText("English tests and minimum scores"), { target: { value: "IELTS 6.0; TOEFL_iBT 80" } });
  fireEvent.change(screen.getByLabelText("official apply link"), { target: { value: "https://apply.uni-esempio.it/" } });
  fireEvent.change(screen.getByLabelText("source (the official page the dates come from)"), { target: { value: "https://www.uni-esempio.it/a" } });
  fireEvent.click(screen.getByRole("button", { name: "add a step" }));
  fireEvent.change(screen.getByLabelText("extra step 1"), { target: { value: "dsu" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(admissionsApi.create).toHaveBeenCalled());
  const body = admissionsApi.create.mock.calls[0][0];
  expect(body).toMatchObject({ universityId: "u1", intake: "2027/28", call: "rolling", deadline: "2027-03-31", fee: { none: true }, english: { tests: [{ test: "IELTS", min: "6.0" }, { test: "TOEFL_iBT", min: "80" }], moiAccepted: "unknown" }, extraSteps: [{ kind: "dsu", url: "", deadline: "" }], applyUrl: "https://apply.uni-esempio.it/" });
  expect(await screen.findByText(/draft saved/)).toBeInTheDocument();
});

test("not verified in 30+ days: the source link and a verified button", async () => {
  admissionsApi.verify.mockResolvedValue({ admission: { ...ROW, isStale: false } });
  renderAs(["scholarships.manage"]);
  fireEvent.click(await screen.findByRole("tab", { name: /not verified/ }));
  const link = await screen.findByRole("link", { name: "official page" });
  expect(link).toHaveAttribute("href", "https://www.uni-esempio.it/a");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  fireEvent.click(screen.getAllByRole("button", { name: "mark verified Universita di Esempio 2027/28 first" })[0]);
  await waitFor(() => expect(admissionsApi.verify).toHaveBeenCalledWith("a1"));
});

test("import: a dry run first, then the drafts; skipped rows with their reasons", async () => {
  admissionsApi.importFile.mockResolvedValueOnce({ dryRun: true, created: 2, skipped: 1, totalRows: 3, createdRows: [], skippedRows: [{ row: 4, university: "Unknown", reason: "\"Unknown\" isn't on the university list" }] });
  admissionsApi.importFile.mockResolvedValueOnce({ dryRun: false, created: 2, skipped: 1, totalRows: 3, createdRows: [], skippedRows: [{ row: 4, university: "Unknown", reason: "\"Unknown\" isn't on the university list" }] });
  renderAs(["scholarships.manage"]);
  fireEvent.click(await screen.findByRole("tab", { name: /import/ }));
  const importBtn = screen.getByRole("button", { name: /^import/ });
  expect(importBtn).toBeDisabled();
  const file = new File(["University,Intake\n"], "a.csv", { type: "text/csv" });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "check (dry run)" }));
  await waitFor(() => expect(admissionsApi.importFile).toHaveBeenCalledWith(file, { dryRun: true }));
  expect(await screen.findByText(/isn't on the university list/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "import 2 drafts" }));
  await waitFor(() => expect(admissionsApi.importFile).toHaveBeenLastCalledWith(file, { dryRun: false }));
  expect(await screen.findByText(/2 drafts added, 1 skipped/)).toBeInTheDocument();
});

test("scholarships.manage missing (a reviewer only): no add, edit or import", async () => {
  renderAs(["admissions.review"]);
  await screen.findAllByText("Universita di Esempio");
  expect(screen.queryByRole("button", { name: "add admission" })).toBeNull();
  expect(screen.queryByRole("tab", { name: /import/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^edit/ })).toBeNull();
});

test("an older server (no admissions routes): a plain message", async () => {
  admissionsApi.available.mockResolvedValue(false);
  renderAs(["scholarships.manage"]);
  expect(await screen.findByText("couldn't load admissions")).toBeInTheDocument();
});

test("form helpers: an admission round-trips through the form; a queued change reads plainly", () => {
  const body = bodyOf(formOf(ROW));
  expect(body).toMatchObject({ universityId: "u1", intake: "2027/28", fee: { amount: "30", currency: "EUR" }, english: { tests: [{ test: "IELTS", min: "6" }], moiAccepted: "yes" }, cgpa: [{ min: "2.8", scale: "4", appliesTo: "PK" }], extraSteps: [{ kind: "universitaly", url: "https://www.universitaly.it/", deadline: "2027-04-30" }], documents: ["Transcript"] });
  expect(bodyOf(blankForm()).cgpa).toEqual([]);
  expect(describeChange({ fee: { from: { none: false, amount: 30 }, to: { none: true } }, opens: { from: null, to: "2027-01-01" } })).toEqual(['fee: {"none":false,"amount":30} → {"none":true}', "opens: – → 2027-01-01"]);
});
