// src/services/featuresApi.js
// Features per account (server: routes/adminFeatures.routes.js), admins only. Every change needs a reason and is
// written to the admin action log. The server replies { success, data, requestId }; these return `data` and throw
// an Error with the message and code.
import api from "./api";

const unwrap = (request) =>
  request
    .then((res) => res.data?.data)
    .catch((e) => {
      const body = e.response?.data || {};
      const err = new Error(body.error?.message || body.message || e.message || "request failed");
      err.code = body.error?.code;
      err.status = e.response?.status;
      throw err;
    });

export const featuresApi = {
  // [{ flag, label, roles, killed, railway, railwayIdCount, adminAccessCount (forced on), forcedOffCount,
  //    studentDefaultable, studentDefault: { enabled: true | false | null, reason, setAt, setBy } | null }]
  flags: () => unwrap(api.get("/admin/features/flags")),
  // { account: { id, role, name }, flags: [{ flag, label, killed, forced: "on" | "off" | null, defaultForRole, fromRailway,
  //   source, effective, lastChange, students? }] }
  account: (id) => unwrap(api.get(`/admin/features/account/${id}`)),
  // { changed, before, after, state }; enabled true / false = forced on / off
  set: (id, flag, enabled, reason) => unwrap(api.put(`/admin/features/account/${id}/${flag}`, { enabled, reason })),
  // state "on" (forced on), "off" (forced off) or "default" (reset to default: the account's row removed)
  setState: (id, flag, state, reason) => unwrap(api.put(`/admin/features/account/${id}/${flag}`, { state, reason })),
  // the default for every student: { flag, role, changed, before, after }
  // the default for every account of a role ("student" | "brand" | "employee"); on unless turned off
  setDefault: (flag, enabled, reason, role = "student") => unwrap(api.put(`/admin/features/defaults/${flag}`, { role, enabled, reason })),
  // { changed: [ids], unchanged: [ids], skipped: [{ id, why }] }; at most 500 ids per call
  bulk: ({ flag, enabled, accountIds, reason }) => unwrap(api.post("/admin/features/bulk", { flag, enabled, accountIds, reason })),
  // { flag, label, killed, railwayIdCount, total, offset, limit, accounts: [...] }
  list: (flag, { offset = 0, limit = 50 } = {}) => unwrap(api.get(`/admin/features/flag/${flag}`, { params: { offset, limit } })),
  // feat/university-rules: features switched off for some universities (counts only, never a student)
  uniRules: () => unwrap(api.get("/admin/features/university-rules")),
  uniTargets: () => unwrap(api.get("/admin/features/university-rules/targets")),
  uniSearch: (q) => unwrap(api.get("/admin/features/university-rules/universities", { params: { q } })),
  uniPreview: ({ target, universityIds, hideExisting, effect = "restrict" }) => unwrap(api.post("/admin/features/university-rules/preview", { target, universityIds, hideExisting, effect })),
  uniCreate: ({ target, universityIds, hideExisting, reason, effect = "restrict", confirm }) => unwrap(api.post("/admin/features/university-rules", { target, universityIds, hideExisting, reason, effect, ...(confirm ? { confirm } : {}) })),
  uniRemove: (id, reason) => unwrap(api.delete(`/admin/features/university-rules/${id}`, { data: { reason } })),
  uniChanges: () => unwrap(api.get("/admin/features/university-changes")),
  uniDecide: (id, approve, reason) => unwrap(api.post(`/admin/features/university-changes/${id}`, { approve, reason })),
  // feat/app-version-admin: { minimum, recommended, message, stores, updatedAt } (empty = nothing shown in the app)
  appVersion: () => unwrap(api.get("/admin/features/app-version")),
  setAppVersion: ({ minimum, recommended, message, reason }) => unwrap(api.put("/admin/features/app-version", { minimum, recommended, message, reason })),
  // is it on the server yet? (admin menu item)
  available: () => api.get("/admin/features/flags").then(() => true).catch(() => false),
};

export default featuresApi;
