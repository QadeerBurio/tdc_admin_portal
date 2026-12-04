// Event Creator (Phase 1): the "portal type" dropdown on /signup and /login. Switching changes the heading, the side
// panel and the fields at once; only the chosen portal's fields are sent; brand / employer sign-up and every log-in
// redirect stay as they were.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import axios from "axios";
import { AuthContext } from "../context/AuthContext";
import SignUp from "./SignUp";
import SignIn from "./SignIn";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate, useLocation: () => ({ search: "" }), Link: ({ to, children, ...p }) => require("react").createElement("a", { href: to, ...p }, children) }), { virtual: true });
jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn(), defaults: { headers: { common: {} } } } }));
jest.mock("../services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("../web/site", () => ({ Logo: () => null, LINKS: { getApp: "#", hello: "x@y" }, pageTitle: (t) => t, IconTile: () => null, ICONS: new Proxy({}, { get: () => "M0 0" }) }));
jest.mock("../portal/UniversitySelect", () => ({ __esModule: true, default: ({ id, onChange }) => require("react").createElement("button", { type: "button", id, onClick: () => onChange("Institute of Business Administration", { id: "64b000000000000000000001" }) }, "pick university") }));

const setToken = jest.fn(); const setUser = jest.fn();
const wrap = (ui) => render(<AuthContext.Provider value={{ setToken, setUser }}>{ui}</AuthContext.Provider>);
const eventsOpen = (on) => axios.get.mockImplementation((url) => (on && /organizer\/meta/.test(url) ? Promise.resolve({ data: { categories: [{ name: "General" }] } }) : Promise.reject({ response: { status: 404 } })));
const options = () => within(screen.getByLabelText("portal type")).getAllByRole("option").map((o) => o.textContent);
const pick = (v) => fireEvent.change(screen.getByLabelText("portal type"), { target: { value: v } });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
beforeEach(() => { jest.resetAllMocks(); window.history.pushState({}, "", "/signup"); });

test("sign-up: Brand and Employer only while the Events portal is closed", async () => {
  eventsOpen(false);
  wrap(<SignUp />);
  await waitFor(() => expect(axios.get).toHaveBeenCalled());
  expect(options()).toEqual(["choose a portal…", "Brand", "Employer"]);
});

test("sign-up: the dropdown is a labelled select in the order Brand, Employer, Events", async () => {
  eventsOpen(true);
  wrap(<SignUp />);
  await waitFor(() => expect(options()).toEqual(["choose a portal…", "Brand", "Employer", "Events"]));
  expect(screen.getByLabelText("portal type").tagName).toBe("SELECT"); // native select: keyboard operable
});

test("switching updates the heading, the side panel and the fields immediately", async () => {
  eventsOpen(true);
  wrap(<SignUp />);
  await waitFor(() => expect(options()).toContain("Events"));
  pick("events");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("run events with tdc");
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Organize events for students");
  for (const step of ["Set up your organizer profile", "Submit your event for review", "Track registrations"]) expect(screen.getByText(step)).toBeInTheDocument();
  expect(screen.getByLabelText("organizer / organization name")).toBeInTheDocument();
  expect(screen.getByLabelText("type")).toBeInTheDocument();
  expect(screen.queryByLabelText("brand name")).toBeNull();
  pick("brand");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("partner with tdc");
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("bring students to your brand");
  expect(screen.getByLabelText("brand name")).toBeInTheDocument();
  expect(screen.queryByLabelText("organizer / organization name")).toBeNull();
  pick("employee");
  expect(screen.getByLabelText("company name")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("find your next student hire");
});

test("a society shows the university picker; the university e-mail field follows the verification choice", async () => {
  eventsOpen(true);
  wrap(<SignUp />);
  await waitFor(() => expect(options()).toContain("Events"));
  pick("events");
  expect(screen.queryByText("pick university")).toBeNull();
  type("type", "university_society");
  expect(screen.getByText("pick university")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("my official university e-mail"));
  expect(screen.getByLabelText("official university e-mail")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("upload a letter or ID card"));
  expect(screen.queryByLabelText("official university e-mail")).toBeNull();
});

test("Events submits only the Events fields to /organizer/apply, then opens the Events portal", async () => {
  eventsOpen(true);
  axios.post.mockImplementation((url) => (/organizer\/apply/.test(url) ? Promise.resolve({ data: { workspace: { id: "w1" } } }) : Promise.resolve({ data: { token: "t", user: { role: "organizer" } } })));
  wrap(<SignUp />);
  await waitFor(() => expect(options()).toContain("Events"));
  pick("brand");
  type("brand name", "Should Not Be Sent");
  pick("events");
  type("organizer / organization name", "IBA Debating Society");
  type("type", "university_society");
  fireEvent.click(screen.getByText("pick university"));
  type("phone", "03001112222");
  type("city", "Karachi");
  fireEvent.click(screen.getByLabelText("my official university e-mail"));
  type("official university e-mail", "president@iba.edu.pk");
  type("email", "debate@example.com");
  type("password", "Secret1x");
  type("confirm password", "Secret1x");
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
  fireEvent.click(screen.getByRole("button", { name: "apply for events" }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/event-creator"));
  const [url, body] = axios.post.mock.calls[0];
  expect(url).toMatch(/\/organizer\/apply$/);
  expect(Object.keys(body).sort()).toEqual(["city", "email", "organizationName", "password", "phone", "type", "universityEmail", "universityId", "verificationMethod"]);
  expect(body.universityId).toBe("64b000000000000000000001");
  expect(JSON.stringify(body)).not.toMatch(/Should Not Be Sent|brandName|role/);
});

test("Brand sign-up is unchanged: /auth/signup with role brand and the brand name, then the brand portal", async () => {
  eventsOpen(true);
  axios.post.mockImplementation((url) => (/auth\/signup/.test(url) ? Promise.resolve({ data: {} }) : Promise.resolve({ data: { token: "t", user: { role: "brand" } } })));
  wrap(<SignUp />);
  pick("brand");
  type("brand name", "Dear Croissant");
  type("email", "hello@dearcroissant.pk");
  type("phone", "03001234567");
  type("password", "Secret1x");
  type("confirm password", "Secret1x");
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
  fireEvent.click(screen.getByRole("button", { name: "create account" }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/discount"));
  const [url, body] = axios.post.mock.calls[0];
  expect(url).toMatch(/\/auth\/signup$/);
  expect(body).toEqual({ role: "brand", email: "hello@dearcroissant.pk", password: "Secret1x", phone: "03001234567", city: "Karachi", brandName: "Dear Croissant" });
});

describe("log in", () => {
  const login = async (role, portal) => {
    eventsOpen(true);
    axios.post.mockResolvedValue({ data: { token: "t", user: { role } } });
    wrap(<SignIn />);
    if (portal) { await waitFor(() => expect(options()).toContain("Events")); pick(portal); }
    type("email", "a@b.pk");
    type("password", "Secret1x");
    fireEvent.click(screen.getByRole("button", { name: "log in" }));
  };
  test("/login?portal=events preselects Events and changes the heading", async () => {
    window.history.pushState({}, "", "/login?portal=events");
    eventsOpen(true);
    wrap(<SignIn />);
    expect(screen.getByLabelText("portal type").value).toBe("events");
    expect(screen.getByText("log in to your events portal.")).toBeInTheDocument();
  });
  test("an Events account opens /event-creator", async () => { await login("organizer"); await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/event-creator")); });
  test("a brand choosing Events opens /event-creator (its membership decides the screen)", async () => { await login("brand", "events"); await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/event-creator")); });
  test("redirects unchanged: brand → /discount, employer → /employee-dashboard, admin → /admin, travel → /traveler-dashboard", async () => {
    for (const [role, to] of [["brand", "/discount"], ["employee", "/employee-dashboard"], ["admin", "/admin"], ["traveler", "/traveler-dashboard"]]) {
      jest.resetAllMocks();
      document.body.innerHTML = "";
      await login(role);
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(to));
    }
  });
  test("an admin choosing Events still goes to /admin", async () => { await login("admin", "events"); await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/admin")); });
  test("a student is still turned away", async () => { await login("student"); expect(await screen.findByRole("alert")).toHaveTextContent("students, please use the tdc app"); });
});
