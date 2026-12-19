// feat/app-version-admin: the features page's "app version" card
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import featuresApi from "../services/featuresApi";
import AppVersionCard, { compareVersions, problemsOf } from "./AppVersionCard";

jest.mock("../services/featuresApi", () => ({ __esModule: true, default: { appVersion: jest.fn(), setAppVersion: jest.fn() } }));
jest.mock("./kit", () => ({ ...jest.requireActual("./kit"), toast: jest.fn() }));

const saved = { minimum: "", recommended: "1.3.5", message: "", stores: {}, updatedAt: "2026-12-19T10:00:00Z" };
beforeEach(() => {
  jest.clearAllMocks();
  featuresApi.appVersion.mockResolvedValue(saved);
  featuresApi.setAppVersion.mockImplementation(async (b) => ({ ...saved, ...b, updatedAt: "2026-12-19T11:00:00Z" }));
});

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("rules: numbers not text, minimum not above recommended, a reason needed", () => {
  expect(compareVersions("1.3.10", "1.3.9")).toBe(1);
  const base = { minimum: "", recommended: "", message: "", reason: "why" };
  expect(problemsOf(base)).toEqual({});
  expect(problemsOf({ ...base, minimum: "1.3" }).minimum).toMatch(/like 1\.3\.6/);
  expect(problemsOf({ ...base, minimum: "1.4.0", recommended: "1.3.9" }).minimum).toMatch(/above recommended/);
  expect(problemsOf({ ...base, message: "x".repeat(201) }).message).toMatch(/200/);
  expect(problemsOf({ ...base, reason: " " }).reason).toMatch(/why/);
});

test("shows what's saved now", async () => {
  render(<AppVersionCard />);
  expect(await screen.findByText("nobody blocked")).toBeInTheDocument();
  expect(screen.getByText("recommended: 1.3.5+")).toBeInTheDocument();
  expect(screen.getByLabelText("recommended version")).toHaveValue("1.3.5");
  expect(screen.getByRole("button", { name: /save/ })).toBeDisabled(); // nothing changed yet
});

test("saves trimmed versions with the reason; warns before blocking anyone", async () => {
  render(<AppVersionCard />);
  await screen.findByText("nobody blocked");
  type("minimum version", " 1.3.6 ");
  type("recommended version", "1.3.6");
  type("message (optional)", "new push sounds");
  expect(screen.getByText(/Everyone below 1\.3\.6 will be blocked/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /save/ }));
  expect(await screen.findByText(/say why/)).toBeInTheDocument(); // no reason yet: not sent
  expect(featuresApi.setAppVersion).not.toHaveBeenCalled();
  type("why the change", "old builds miss pushes");
  fireEvent.click(screen.getByRole("button", { name: /save/ }));
  await waitFor(() => expect(featuresApi.setAppVersion).toHaveBeenCalledWith({ minimum: "1.3.6", recommended: "1.3.6", message: "new push sounds", reason: "old builds miss pushes" }));
  expect(await screen.findByText("required: 1.3.6+")).toBeInTheDocument();
  expect(screen.getByLabelText("why the change")).toHaveValue("");
});

test("a minimum above the recommended version isn't sent", async () => {
  render(<AppVersionCard />);
  await screen.findByText("nobody blocked");
  type("minimum version", "1.4.0");
  type("recommended version", "1.3.9");
  type("why the change", "test");
  fireEvent.click(screen.getByRole("button", { name: /save/ }));
  expect(await screen.findByText("can't be above recommended")).toBeInTheDocument();
  expect(featuresApi.setAppVersion).not.toHaveBeenCalled();
});

test("a load error says so", async () => {
  featuresApi.appVersion.mockRejectedValue(new Error("Admins only"));
  render(<AppVersionCard />);
  expect(await screen.findByText(/couldn't load: Admins only/)).toBeInTheDocument();
});
