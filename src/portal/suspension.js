// src/portal/suspension.js (feat/account-suspension)
// The portal tells the server it has the suspended screen (header X-TDC-Suspension: 1 on every call to the API:
// axios, the api instance and fetch). A suspended brand / employer then gets 403 ACCOUNT_SUSPENDED (with until,
// untilText in Karachi time, permanent, reason) instead of being signed out; this file keeps that answer and the
// app shows the suspended screen (AppNavigator). Admin accounts are never suspended.
//   installSuspensionGuard()           once, in index.js
//   setSuspension(s) / getSuspension() / clearSuspension() / useSuspension()
//   accountApi                         the suspended account's own calls (its suspension, one appeal)
//   suspensionsApi                     admin: suspend / extend / lift, the list, one account, appeals
//   untilLine(s)                       "until 18 Dec 2026, 3:05 pm (Karachi time)" or "permanently"
import { useEffect, useState } from "react";
import axios from "axios";
import { API_ORIGIN } from "../config/api";

export const SUSPENSION_HEADER = "X-TDC-Suspension";
const KEY = "tdc.suspension";
const listeners = new Set();
let current = (() => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } })();

const pick = (s) => (s ? {
  suspended: true,
  until: s.until || null,
  untilText: s.untilText || null,
  permanent: !!s.permanent || (!s.until && !s.untilText),
  reason: s.reason || "",
  reasonCode: s.reasonCode || null,
} : null);

export function setSuspension(s) {
  current = pick(s);
  try { if (current) localStorage.setItem(KEY, JSON.stringify(current)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  listeners.forEach((fn) => fn(current));
}
export const getSuspension = () => current;
export const clearSuspension = () => setSuspension(null);

export function useSuspension() {
  const [s, set] = useState(current);
  useEffect(() => { listeners.add(set); set(current); return () => listeners.delete(set); }, []);
  return s;
}

const isSuspendedReply = (status, data) => status === 403 && data && data.code === "ACCOUNT_SUSPENDED";
const toApi = (url) => typeof url === "string" && url.startsWith(API_ORIGIN);

/** an axios instance (or axios itself): the header on every request, a 403 ACCOUNT_SUSPENDED kept */
export function guardAxios(instance) {
  if (!instance || instance.__tdcSuspensionGuard) return;
  instance.__tdcSuspensionGuard = true;
  instance.interceptors.request.use((config) => {
    config.headers = config.headers || {};
    if (typeof config.headers.set === "function") config.headers.set(SUSPENSION_HEADER, "1");
    else config.headers[SUSPENSION_HEADER] = "1";
    return config;
  });
  instance.interceptors.response.use((r) => r, (err) => {
    if (isSuspendedReply(err?.response?.status, err?.response?.data)) setSuspension(err.response.data);
    return Promise.reject(err);
  });
}

/** fetch() to the API: the header, and a 403 ACCOUNT_SUSPENDED kept (the reply itself is passed on untouched) */
function guardFetch() {
  if (typeof window === "undefined" || typeof window.fetch !== "function" || window.fetch.__tdcSuspensionGuard) return;
  const real = window.fetch.bind(window);
  const guarded = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (!toApi(url)) return real(input, init);
    const headers = new Headers(init.headers || (typeof input === "object" && input?.headers) || {});
    headers.set(SUSPENSION_HEADER, "1");
    const res = await real(input, { ...init, headers });
    if (res.status === 403) {
      try { const data = await res.clone().json(); if (isSuspendedReply(403, data)) setSuspension(data); } catch { /* not JSON */ }
    }
    return res;
  };
  guarded.__tdcSuspensionGuard = true;
  window.fetch = guarded;
}

export function installSuspensionGuard() {
  guardAxios(axios);
  guardFetch();
}

/** "until 18 Dec 2026, 3:05 pm (Karachi time)" · "permanently" */
export function untilLine(s) {
  if (!s || s.permanent || (!s.until && !s.untilText)) return "permanently";
  if (s.untilText) return `until ${String(s.untilText).replace(/\s*\(Karachi time\)$/, "")} (Karachi time)`;
  return `until ${karachiText(s.until)} (Karachi time)`;
}

const KARACHI = (() => {
  try { return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h12" }); } catch { return null; }
})();
/** a moment in Karachi time: "18 Dec 2026, 3:05 pm" */
export function karachiText(d) {
  if (!d) return "";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "";
  if (!KARACHI) return date.toISOString().slice(0, 16).replace("T", " ");
  return KARACHI.format(date).replace(" at ", ", ").replace(/\s?(AM|PM)$/i, (m) => m.toLowerCase());
}

const client = () => {
  const c = axios.create({ baseURL: `${API_ORIGIN}/api` });
  c.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    config.headers[SUSPENSION_HEADER] = "1";
    return config;
  });
  return c;
};
const data = (p) => p.then((r) => r.data);
/** the server's message for a failed call */
export const errorText = (e, fallback = "something went wrong. please try again.") => e?.response?.data?.message || fallback;

export const accountApi = {
  suspension: () => data(client().get("/account/suspension")),
  appeal: (text) => data(client().post("/account/appeal", { text })),
};

export const suspensionsApi = {
  meta: () => data(client().get("/admin/suspensions/meta")),
  list: (params) => data(client().get("/admin/suspensions", { params })),
  account: (id) => data(client().get(`/admin/suspensions/users/${id}`)),
  suspend: (id, body) => data(client().post(`/admin/suspensions/users/${id}/suspend`, body)),
  extend: (id, body) => data(client().post(`/admin/suspensions/users/${id}/extend`, body)),
  lift: (id, note) => data(client().post(`/admin/suspensions/users/${id}/lift`, { note })),
  appeals: (status = "open") => data(client().get("/admin/suspensions/appeals", { params: { status } })),
  decide: (appealId, decision, reply) => data(client().post(`/admin/suspensions/appeals/${appealId}/decide`, { decision, reply })),
};

// the reason codes (labels for admins; the account sees the server's plain words)
export const REASONS = [
  { value: "spam", label: "spam" },
  { value: "fake_account", label: "fake account" },
  { value: "code_misuse", label: "code misuse" },
  { value: "abuse", label: "abuse" },
  { value: "other", label: "other" },
];
export const DURATIONS = [
  { value: "1d", label: "1 day" },
  { value: "3d", label: "3 days" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "custom", label: "until a date" },
  { value: "permanent", label: "permanently" },
];
export const reasonLabel = (code) => (REASONS.find((r) => r.value === code) || {}).label || "";
