// The Organizer Agreement in the events portal (fix/organizer-agreement): shown in the editor's price card once a
// price is set. Not published → "Organizer agreement not published yet"; the owner reads the text, ticks the box and
// accepts "on behalf of <workspace>"; a manager is told the owner must accept; admins see the status per workspace.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import api from "../../services/api";
import EventEditor from "./EventEditor";
import { OrganizerApplications, agreementText } from "../AdminEventCreator";

jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn(), useParams: () => ({}), Link: ({ children }) => children }), { virtual: true });
jest.mock("../../services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn(), defaults: { headers: { common: {} } } } }));
jest.mock("../../portal/UniversitySelect", () => ({ __esModule: true, default: () => null }));

const TEXT = "# Organizer Agreement\n\n1. You collect the money, not tdc.";
const gets = (agreement) => (url) => {
  if (url === "/organizer/meta") return Promise.resolve({ data: { categories: [{ key: "General", name: "General", detailFields: [] }], questionTypes: ["text"], contentRules: [] } });
  if (url === "/organizer/workspaces/w1/paid") return Promise.resolve({ data: { caps: { capped: false }, agreement } });
  if (url === "/organizer/workspaces/w1/agreement") return Promise.resolve({ data: { ...agreement, text: TEXT, workspace: "IBA Debating Society" } });
  return Promise.resolve({ data: {} });
};
const setPrice = async () => fireEvent.change(await screen.findByLabelText(/ticket price/), { target: { value: "1000" } });
beforeEach(() => { jest.resetAllMocks(); });

test("no price: nothing about the agreement", async () => {
  api.get.mockImplementation(gets({ published: false, version: "v1", accepted: false }));
  render(<EventEditor wid="w1" owner workspaceName="IBA Debating Society" />);
  await screen.findByLabelText(/ticket price/);
  expect(screen.queryByText(/organizer agreement/i)).toBeNull();
});

test("not published: paid submission is blocked, with the server's wording", async () => {
  api.get.mockImplementation(gets({ published: false, version: "v1", accepted: false }));
  render(<EventEditor wid="w1" owner workspaceName="IBA Debating Society" />);
  await setPrice();
  expect(screen.getByText("Organizer agreement not published yet.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /read and accept/ })).toBeNull();
});

test("the owner reads the text, ticks the box and accepts on behalf of the workspace", async () => {
  api.get.mockImplementation(gets({ published: true, version: "v1", accepted: false }));
  api.post.mockResolvedValue({ data: { agreement: { published: true, version: "v1", accepted: true, acceptedAt: "2026-12-05T10:00:00Z" } } });
  render(<EventEditor wid="w1" owner workspaceName="IBA Debating Society" />);
  await setPrice();
  fireEvent.click(screen.getByRole("button", { name: "read and accept the organizer agreement" }));
  expect(await screen.findByLabelText("organizer agreement text")).toHaveTextContent("You collect the money, not tdc.");
  const accept = screen.getByRole("button", { name: "I accept on behalf of IBA Debating Society" });
  expect(accept).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I have read the organizer agreement/));
  expect(accept).not.toBeDisabled();
  fireEvent.click(accept);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/organizer/workspaces/w1/agreement/accept", { version: "v1", accept: true }));
  expect(await screen.findByText(/organizer agreement v1 accepted/)).toBeInTheDocument();
});

test("a manager can't accept: told the owner must", async () => {
  api.get.mockImplementation(gets({ published: true, version: "v1", accepted: false }));
  render(<EventEditor wid="w1" owner={false} workspaceName="IBA Debating Society" />);
  await setPrice();
  expect(screen.getByText(/the workspace owner must accept the organizer agreement/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /accept/ })).toBeNull();
});

test("already accepted: the version and date, no button", async () => {
  api.get.mockImplementation(gets({ published: true, version: "v1", accepted: true, acceptedAt: "2026-12-05T10:00:00Z" }));
  render(<EventEditor wid="w1" owner workspaceName="IBA Debating Society" />);
  await setPrice();
  expect(screen.getByText(/organizer agreement v1 accepted/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /read and accept/ })).toBeNull();
});

test("admins see the status per workspace", async () => {
  expect(agreementText({ version: "v1", published: false })).toBe("v1: not published yet");
  expect(agreementText({ version: "v1", published: true, accepted: false })).toBe("v1 not accepted");
  expect(agreementText({ version: "v2", published: true, accepted: true, acceptedAt: "2026-12-05T10:00:00Z" })).toMatch(/^v2 accepted on /);
  api.get.mockResolvedValue({ data: { items: [{ id: "w1", name: "IBA Debating Society", type: "university_society", status: "active", owner: null, documents: [], verification: { method: "document" }, createdAt: "2026-11-01T00:00:00Z", paidCap: { lifted: false }, agreement: { version: "v1", published: true, accepted: true, acceptedAt: "2026-12-05T10:00:00Z" } }] } });
  render(<OrganizerApplications />);
  fireEvent.click(await screen.findByText("IBA Debating Society"));
  expect(await screen.findByText(/v1 accepted on/)).toBeInTheDocument();
});
