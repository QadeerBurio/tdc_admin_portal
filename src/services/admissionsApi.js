// src/services/admissionsApi.js — the admissions tracker's admin side (server: routes/adminAdmissions.routes.js,
// feat/admissions). Calls return `data` and throw an Error with the server's message, code and field errors.
//   scholarships.manage proposes (drafts, edits, imports, verify); admissions.review publishes, archives and decides
import api from "./api";

const unwrap = (request) =>
  request
    .then((res) => res.data?.data)
    .catch((e) => {
      const body = e.response?.data || {};
      const { code, message, errors } = body.error || {};
      const err = new Error(message || body.message || e.message || "request failed");
      Object.assign(err, { code: code || body.code, status: e.response?.status, errors: errors || [] });
      throw err;
    });

const A = "/admin/admissions";
export const admissionsApi = {
  list: (params = {}) => unwrap(api.get(A, { params })),
  stale: () => unwrap(api.get(`${A}/stale`)),
  review: () => unwrap(api.get(`${A}/review`)),
  get: (id) => unwrap(api.get(`${A}/${id}`)),
  create: (body) => unwrap(api.post(A, body)),
  update: (id, body) => unwrap(api.patch(`${A}/${id}`, body)),
  remove: (id) => unwrap(api.delete(`${A}/${id}`)),
  verify: (id) => unwrap(api.post(`${A}/${id}/verify`, {})),
  publish: (id) => unwrap(api.post(`${A}/${id}/publish`, {})),
  archive: (id) => unwrap(api.post(`${A}/${id}/archive`, {})),
  approve: (changeId) => unwrap(api.post(`${A}/changes/${changeId}/approve`, {})),
  reject: (changeId, note) => unwrap(api.post(`${A}/changes/${changeId}/reject`, { note })),
  importFile: (file, { dryRun = false } = {}) => {
    const form = new FormData();
    form.append("file", file);
    return unwrap(api.post(`${A}/bulk-import`, form, { params: dryRun ? { dryRun: 1 } : {}, headers: { "Content-Type": "multipart/form-data" } }));
  },
  template: () => api.get(`${A}/template`, { responseType: "text" }).then((r) => r.data),
  // the menu item shows once the server answers
  available: () => api.get(`${A}/stale`).then(() => true).catch(() => false),
};

export const CALLS = [["first", "first call"], ["second", "second call"], ["third", "third call"], ["limited", "limited call"], ["rolling", "rolling"]];
export const LEVELS = [["bachelor", "bachelor"], ["master", "master"], ["single_cycle", "single-cycle master"], ["phd", "phd"], ["foundation", "foundation"]];
export const TESTS = ["IELTS", "TOEFL_iBT", "PTE", "Duolingo", "Cambridge"];
export const STEPS = [["universitaly", "Universitaly pre-enrolment"], ["dsu", "DSU regional scholarship"], ["cimea", "CIMEA / comparability"], ["visa", "study visa"], ["other", "other"]];
export const STATUS_TONE = { open: "green", closing_soon: "orange", upcoming: "blue", expected: "sand", closed: "ink" };
export const STATE_TONE = { draft: "sand", published: "green", archived: "ink" };

// the editor's form ⇄ the server's fields
export const blankForm = () => ({
  universityId: "", intake: "", call: "first", level: "master", programme: "", city: "", opens: "", deadline: "", deadlineTime: "", timezone: "Europe/Rome",
  noFee: false, feeAmount: "", feeCurrency: "EUR", tests: "", moiAccepted: "unknown", cgpaMin: "", cgpaScale: "4", cgpaAppliesTo: "all",
  steps: [], documents: "", applyUrl: "", sourceUrl: "", notes: "", isEstimate: false,
});
export const formOf = (a) => ({
  universityId: a.university?.id || "", intake: a.intake || "", call: a.call, level: a.level, programme: a.programme || "", city: a.city || "",
  opens: a.opens || "", deadline: a.deadline || "", deadlineTime: a.deadlineTime || "", timezone: a.timezone || "Europe/Rome",
  noFee: !!a.fee?.none, feeAmount: a.fee?.none ? "" : String(a.fee?.amount ?? ""), feeCurrency: a.fee?.currency || "EUR",
  tests: (a.english?.tests || []).map((t) => `${t.test} ${t.min}`).join("; "), moiAccepted: a.english?.moiAccepted || "unknown",
  cgpaMin: a.cgpa?.[0] ? String(a.cgpa[0].min) : "", cgpaScale: a.cgpa?.[0] ? String(a.cgpa[0].scale) : "4", cgpaAppliesTo: a.cgpa?.[0]?.appliesTo || "all",
  steps: (a.extraSteps || []).map((s) => ({ kind: s.kind, url: s.url || "", deadline: s.deadline || "" })),
  documents: (a.documents || []).join("; "), applyUrl: a.applyUrl || "", sourceUrl: a.sourceUrl || "", notes: a.notes || "", isEstimate: !!a.isEstimate,
});
export function bodyOf(f) {
  const tests = String(f.tests || "").split(/;|\n/).map((s) => s.trim()).filter(Boolean).map((t) => {
    const m = /^(.*?)[\s:=]+([\d.,]+)$/.exec(t);
    return m ? { test: m[1].trim(), min: m[2] } : { test: t, min: "" };
  });
  return {
    universityId: f.universityId, intake: f.intake.trim(), call: f.call, level: f.level, programme: f.programme, city: f.city,
    opens: f.opens, deadline: f.deadline, deadlineTime: f.deadlineTime, timezone: f.timezone,
    fee: f.noFee ? { none: true } : { amount: f.feeAmount, currency: f.feeCurrency },
    english: { tests, moiAccepted: f.moiAccepted },
    cgpa: String(f.cgpaMin).trim() ? [{ min: f.cgpaMin, scale: f.cgpaScale, appliesTo: f.cgpaAppliesTo }] : [],
    extraSteps: (f.steps || []).filter((s) => s.kind).map((s) => ({ kind: s.kind, url: s.url, deadline: s.deadline })),
    documents: String(f.documents || "").split(/;|\n/).map((s) => s.trim()).filter(Boolean),
    applyUrl: f.applyUrl.trim(), sourceUrl: f.sourceUrl.trim(), notes: f.notes, isEstimate: !!f.isEstimate,
  };
}

/** "deadline: 2027-03-31 → 2027-03-25" lines for a queued change */
export function describeChange(changes = {}) {
  const show = (v) => (v == null || v === "" ? "–" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return Object.entries(changes).map(([field, { from, to }]) => `${field}: ${show(from)} → ${show(to)}`);
}

export default admissionsApi;
