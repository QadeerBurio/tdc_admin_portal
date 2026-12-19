// feat/push-reach-admin: the Push Center's "reach" tab (server GET /admin/push/reach, counts only)
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import api, { pushCampaignsApi } from "../services/api";
import PushCenter from "./TestPush";

jest.mock("../services/api", () => {
  const fns = {};
  const engagementApi = new Proxy(fns, { get: (t, k) => (k in t ? t[k] : (t[k] = jest.fn(() => Promise.resolve({})))) });
  return { __esModule: true, default: { get: jest.fn(), post: jest.fn() }, engagementApi, pushCampaignsApi: { reach: jest.fn() } };
});

const REPORT = {
  at: "2026-12-19T10:00:00Z",
  all: { role: "all", total: 1451, reachable: 334, noToken: 1050, oldBuild: 32, pushOff: 35 },
  byRole: [
    { role: "student", total: 1300, reachable: 320, noToken: 920, oldBuild: 30, pushOff: 30 },
    { role: "brand", total: 120, reachable: 10, noToken: 105, oldBuild: 2, pushOff: 3 },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue({ data: [] });
  pushCampaignsApi.reach.mockResolvedValue(REPORT);
});

const openReach = async () => {
  render(<PushCenter />);
  fireEvent.click(await screen.findByRole("tab", { name: /reach/i }));
};

test("totals and per role: reachable, no phone, notifications off, old build", async () => {
  await openReach();
  expect(await screen.findByText("334")).toBeInTheDocument();
  expect(screen.getByText("23% of 1,451 accounts")).toBeInTheDocument();
  expect(screen.getByText("1,050")).toBeInTheDocument();
  expect(screen.getByText("student")).toBeInTheDocument();
  expect(screen.getByText("320 · 25%")).toBeInTheDocument();
  expect(screen.getByText("brand")).toBeInTheDocument();
  expect(screen.getByText(/pushReachV1 switch/)).toBeInTheDocument();
});

test("refresh loads it again; an error says so with try again", async () => {
  await openReach();
  await screen.findByText("334");
  fireEvent.click(screen.getAllByRole("button", { name: /refresh/ }).pop());
  expect(pushCampaignsApi.reach).toHaveBeenCalledTimes(2);
  // while it loads the button waits; once loaded it can be pressed again
  await waitFor(() => expect(screen.getAllByRole("button", { name: /refresh/ }).pop()).not.toBeDisabled());
  pushCampaignsApi.reach.mockRejectedValue(new Error("Network Error"));
  fireEvent.click(screen.getAllByRole("button", { name: /refresh/ }).pop());
  expect(await screen.findByText(/couldn't load the report/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /try again/ })).toBeInTheDocument();
});
