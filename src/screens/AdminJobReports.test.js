// feat/admin-job-reports: the admin "job reports" screen (GET /admin/job-reports, POST /admin/job-reports/:jobId/decide).
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import api from "../services/api";
import AdminJobReports from "./AdminJobReports";

jest.mock("../services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const HIDDEN = {
  jobId: "job1", count: 3,
  job: { title: "Sales intern", company: "Acme", location: "Lahore", external: false, hidden: true, removed: false, postedBy: "u1" },
  reports: [
    { id: "r1", reason: "asks_for_money", note: "wants a fee to apply", status: "open", at: "2026-12-01T10:00:00Z" },
    { id: "r2", reason: "scam", note: "", status: "open", at: "2026-12-02T10:00:00Z" },
    { id: "r3", reason: "fake", note: "", status: "open", at: "2026-12-03T10:00:00Z" },
  ],
};
const VISIBLE = {
  jobId: "job2", count: 1,
  job: { title: "Designer", company: "Beta", location: "Karachi", external: true, hidden: false, removed: false, postedBy: null },
  reports: [{ id: "r4", reason: "wrong_details", note: "salary is wrong", status: "open", at: "2026-12-04T10:00:00Z" }],
};
const ok = (data) => ({ data: { success: true, data } });

beforeEach(() => {
  jest.resetAllMocks();
  api.get.mockResolvedValue(ok({ status: "open", jobs: [HIDDEN, VISIBLE] }));
  api.post.mockResolvedValue(ok({ action: "restore", reportsClosed: 3 }));
});

test("lists reported jobs with their reports and whether each is hidden", async () => {
  render(<AdminJobReports />);
  expect(await screen.findByText("Sales intern")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/admin/job-reports", { params: { status: "open" } });
  expect(screen.getByText("asks for money")).toBeInTheDocument();
  expect(screen.getByText(/wants a fee to apply/)).toBeInTheDocument();
  expect(screen.getByText("hidden")).toBeInTheDocument();
  expect(screen.getByText("visible")).toBeInTheDocument();
  expect(screen.getByText(/Beta · Karachi · imported/)).toBeInTheDocument();
});

test("restore needs a reason of at least 10 characters, then posts the decision", async () => {
  render(<AdminJobReports />);
  fireEvent.click(await screen.findByRole("button", { name: "restore Sales intern" }));
  const dialog = await screen.findByRole("dialog");
  const send = within(dialog).getByRole("button", { name: "restore" });
  const box = within(dialog).getByLabelText(/reason/);
  fireEvent.change(box, { target: { value: "too short" } });
  expect(send).toBeDisabled();
  fireEvent.change(box, { target: { value: "checked with the company, the job is real" } });
  expect(send).not.toBeDisabled();
  fireEvent.click(send);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/admin/job-reports/job1/decide", { action: "restore", reason: "checked with the company, the job is real" }));
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2)); // reloads after deciding
});

test("take down posts action take_down", async () => {
  api.post.mockResolvedValue(ok({ action: "take_down", reportsClosed: 1 }));
  render(<AdminJobReports />);
  fireEvent.click(await screen.findByRole("button", { name: "take down Designer" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/reason/), { target: { value: "salary and company are made up" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "take down" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/admin/job-reports/job2/decide", { action: "take_down", reason: "salary and company are made up" }));
});

test("the status filter reloads; decided reports have no actions", async () => {
  render(<AdminJobReports />);
  await screen.findByText("Sales intern");
  api.get.mockResolvedValue(ok({ status: "taken_down", jobs: [{ ...VISIBLE, job: { ...VISIBLE.job, removed: true }, reports: [{ ...VISIBLE.reports[0], status: "taken_down" }] }] }));
  fireEvent.click(screen.getByRole("button", { name: "taken down" }));
  await waitFor(() => expect(api.get).toHaveBeenLastCalledWith("/admin/job-reports", { params: { status: "taken_down" } }));
  expect(await screen.findByText("removed")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^(restore|take down) / })).toBeNull();
});

test("nothing reported: an empty state", async () => {
  api.get.mockResolvedValue(ok({ status: "open", jobs: [] }));
  render(<AdminJobReports />);
  expect(await screen.findByText("no reports here")).toBeInTheDocument();
});
