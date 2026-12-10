// DeleteAccountDialog: employer and organizer accounts need a reason (10+ characters) before the name can be typed;
// brand and student accounts don't. The reason goes to the server with the name.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DeleteAccountDialog from "./DeleteAccountDialog";
import { usersApi } from "../services/api";

jest.mock("../services/api", () => ({ __esModule: true, usersApi: { deletePreview: jest.fn(), deleteAccount: jest.fn() }, default: {} }));

const preview = (over) => ({ id: "u1", name: "Gone Co", role: "employee", supported: true, enabled: true, counts: { jobsTakenDown: 2, openOffersWithdrawn: 1 }, reasonRequired: true, reasonMin: 10, ...over });

beforeEach(() => jest.clearAllMocks());

test("an employer: says what goes, asks for a reason first, then the name; sends both", async () => {
  usersApi.deletePreview.mockResolvedValue(preview());
  usersApi.deleteAccount.mockResolvedValue({ counts: {} });
  const onDeleted = jest.fn();
  render(<DeleteAccountDialog userId="u1" onClose={() => {}} onDeleted={onDeleted} />);
  expect(await screen.findByText(/the employer account, 2 jobs taken down, 1 open offer withdrawn, will be removed for good/)).toBeTruthy();
  expect(screen.getByText(/students with an open application, interview or offer are told/)).toBeTruthy();
  expect(screen.getByText(/give a reason \(at least 10 characters\)/)).toBeTruthy();
  expect(screen.queryByLabelText(/to confirm/)).toBeNull();

  const box = document.querySelector('[data-field="delete-reason"]');
  fireEvent.change(box, { target: { value: "  too short " } }); // 9 characters once trimmed
  expect(screen.getByText(/give a reason/)).toBeTruthy();
  fireEvent.change(box, { target: { value: "  fake company reported by students " } });
  expect(screen.queryByText(/give a reason/)).toBeNull();

  fireEvent.change(screen.getByLabelText(/to confirm/), { target: { value: "Gone Co" } });
  fireEvent.click(screen.getByRole("button", { name: /delete employer/ }));
  await waitFor(() => expect(usersApi.deleteAccount).toHaveBeenCalledWith("u1", "Gone Co", "fake company reported by students"));
  await waitFor(() => expect(onDeleted).toHaveBeenCalled());
});

test("an organizer: upcoming events cancelled first; the reason is required too", async () => {
  usersApi.deletePreview.mockResolvedValue(preview({ name: "Code Club", role: "organizer", counts: { workspaces: 1, eventDrafts: 3 } }));
  render(<DeleteAccountDialog userId="u2" onClose={() => {}} />);
  expect(await screen.findByText(/the event organizer account, 1 event workspace, 3 event drafts, will be removed/)).toBeTruthy();
  expect(screen.getByText(/upcoming events are cancelled first/)).toBeTruthy();
  expect(document.querySelector('[data-field="delete-reason"]')).toBeTruthy();
  expect(screen.getByRole("button", { name: /delete event organizer/ }).disabled).toBe(true);
});

test("a student: no reason box; the name alone; no reason sent", async () => {
  usersApi.deletePreview.mockResolvedValue(preview({ name: "Sana", role: "student", counts: {}, reasonRequired: false }));
  usersApi.deleteAccount.mockResolvedValue({ counts: {} });
  render(<DeleteAccountDialog userId="u3" onClose={() => {}} />);
  await screen.findByText(/the student account will be removed for good/);
  expect(document.querySelector('[data-field="delete-reason"]')).toBeNull();
  fireEvent.change(screen.getByLabelText(/to confirm/), { target: { value: "Sana" } });
  fireEvent.click(screen.getByRole("button", { name: /delete student/ }));
  await waitFor(() => expect(usersApi.deleteAccount).toHaveBeenCalledWith("u3", "Sana", undefined));
});
