// feat/account-suspension (portal): the suspended screen's plumbing.
//   - every API call carries X-TDC-Suspension: 1 (axios instances and fetch), other sites' calls don't
//   - a 403 ACCOUNT_SUSPENDED (axios or fetch) keeps the suspension; any other error doesn't
//   - "until <Karachi time>" or "permanently"; the store notifies and survives a reload (localStorage)
import { act, renderHook } from "@testing-library/react";
import { API_ORIGIN } from "../config/api";
import { SUSPENSION_HEADER, clearSuspension, getSuspension, guardAxios, installSuspensionGuard, karachiText, setSuspension, untilLine, useSuspension } from "./suspension";

const fakeInstance = () => {
  const req = []; const res = [];
  return { interceptors: { request: { use: (fn) => req.push(fn) }, response: { use: (ok, bad) => res.push([ok, bad]) } }, req, res };
};

beforeEach(() => { clearSuspension(); localStorage.clear(); });

test("Karachi time: 12-hour clock, the date, 'Karachi time' in the line", () => {
  expect(karachiText("2026-12-19T19:44:00Z")).toBe("20 Dec 2026, 12:44 am");
  expect(karachiText("2026-12-18T10:05:00Z")).toBe("18 Dec 2026, 3:05 pm");
  expect(untilLine({ until: "2026-12-18T10:05:00Z" })).toBe("until 18 Dec 2026, 3:05 pm (Karachi time)");
  expect(untilLine({ untilText: "18 Dec 2026, 3:05 pm (Karachi time)", until: "x" })).toBe("until 18 Dec 2026, 3:05 pm (Karachi time)");
  expect(untilLine({ permanent: true })).toBe("permanently");
  expect(untilLine({ until: null })).toBe("permanently");
});

test("the store: set, notify, kept in localStorage, cleared", () => {
  const { result } = renderHook(() => useSuspension());
  expect(result.current).toBeNull();
  act(() => setSuspension({ code: "ACCOUNT_SUSPENDED", until: "2026-12-20T00:00:00Z", untilText: "20 Dec 2026, 5:00 am (Karachi time)", reason: "sending spam", reasonCode: "spam", message: "m", appealEmail: "x@y.z" }));
  expect(result.current).toEqual({ suspended: true, until: "2026-12-20T00:00:00Z", untilText: "20 Dec 2026, 5:00 am (Karachi time)", permanent: false, reason: "sending spam", reasonCode: "spam" });
  expect(JSON.parse(localStorage.getItem("tdc.suspension")).reasonCode).toBe("spam");
  act(() => clearSuspension());
  expect(result.current).toBeNull();
  expect(localStorage.getItem("tdc.suspension")).toBeNull();
});

test("axios: the header on every request; a 403 ACCOUNT_SUSPENDED is kept, other errors aren't", async () => {
  const inst = fakeInstance();
  guardAxios(inst);
  guardAxios(inst); // twice: installed once
  expect(inst.req).toHaveLength(1);
  const cfg = inst.req[0]({ headers: {} });
  expect(cfg.headers[SUSPENSION_HEADER]).toBe("1");
  const [, onError] = inst.res[0];
  await expect(onError({ response: { status: 403, data: { code: "ADMIN_PERMISSION_REQUIRED" } } })).rejects.toBeTruthy();
  expect(getSuspension()).toBeNull();
  await expect(onError({ response: { status: 401, data: { code: "ACCOUNT_SUSPENDED" } } })).rejects.toBeTruthy();
  expect(getSuspension()).toBeNull();
  await expect(onError({ response: { status: 403, data: { code: "ACCOUNT_SUSPENDED", until: null, permanent: true, reason: "a fake or duplicate account" } } })).rejects.toBeTruthy();
  expect(getSuspension()).toMatchObject({ suspended: true, permanent: true, reason: "a fake or duplicate account" });
});

test("fetch: the header only on API calls; a 403 ACCOUNT_SUSPENDED is kept and the reply passed on", async () => {
  const seen = [];
  const reply = (status, body) => ({ status, clone: () => ({ json: async () => body }), json: async () => body });
  window.fetch = jest.fn(async (url, init) => { seen.push([url, init?.headers]); return url.endsWith("/locked") ? reply(403, { code: "ACCOUNT_SUSPENDED", until: "2026-12-20T00:00:00Z", reason: "sending spam" }) : reply(200, {}); });
  installSuspensionGuard();
  await window.fetch(`${API_ORIGIN}/api/anything`);
  await window.fetch("https://example.com/other");
  expect(seen[0][1].get(SUSPENSION_HEADER)).toBe("1");
  expect(seen[1][1]).toBeUndefined();
  expect(getSuspension()).toBeNull();
  const r = await window.fetch(`${API_ORIGIN}/api/locked`);
  expect(r.status).toBe(403);
  expect(getSuspension()).toMatchObject({ suspended: true, reason: "sending spam", permanent: false });
});
