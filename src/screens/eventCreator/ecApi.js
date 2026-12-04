// eventCreator/ecApi.js — the Event Creator Portal's calls (server: routes/organizer.routes.js, flag eventCreatorV1).
// Every call returns the server's JSON; errors keep the server's message (err.response.data.message).
import axios from "axios";
import api from "../../services/api";
import { API_BASE } from "../../config/api";

const data = (p) => Promise.resolve(p).then((r) => (r ? r.data : null));
const W = (wid, rest = "") => `/organizer/workspaces/${wid}${rest}`;

// is the Events portal open (sign-up / log-in, before anyone signs in)? The organizer meta answers 404 while the
// eventCreatorV1 flag is off (it isn't in the public /api/app/flags reply)
export const eventsPortalOpen = () => Promise.resolve().then(() => axios.get(`${API_BASE}/organizer/meta`)).then((r) => !!r?.data?.categories).catch(() => false);
export const meta = () => data(api.get("/organizer/meta"));
// a new Events account (no token yet: plain axios, no Authorization header)
export const applyNew = (body) => data(axios.post(`${API_BASE}/organizer/apply`, body, { headers: { "Content-Type": "application/json" } }));
// right after sign-up: the new token isn't in storage yet, so it's passed in
export const uploadDocumentWithToken = (wid, file, kind, token) => {
  const fd = new FormData();
  fd.append("kind", kind);
  fd.append("file", file);
  return data(axios.post(`${API_BASE}/organizer/applications/${wid}/documents`, fd, { headers: { Authorization: `Bearer ${token}` } }));
};
export const me = () => data(api.get("/organizer/me"));
export const requestAccess = (body) => data(api.post("/organizer/request-access", body));
export const uploadDocument = (wid, file, kind) => {
  const fd = new FormData();
  fd.append("kind", kind);
  fd.append("file", file);
  return data(api.post(`/organizer/applications/${wid}/documents`, fd, { headers: { "Content-Type": "multipart/form-data" } }));
};

export const workspace = (wid) => data(api.get(W(wid)));
export const saveWorkspace = (wid, body) => data(api.put(W(wid), body));
export const dashboard = (wid) => data(api.get(W(wid, "/dashboard")));
export const activity = (wid) => data(api.get(W(wid, "/activity")));
export const uploadCover = (wid, file) => {
  const fd = new FormData();
  fd.append("file", file);
  return data(api.post(W(wid, "/uploads/cover"), fd, { headers: { "Content-Type": "multipart/form-data" } }));
};
export const listEvents = (wid, params = {}) => data(api.get(W(wid, "/events"), { params }));
export const createEvent = (wid, body) => data(api.post(W(wid, "/events"), body));
export const getEvent = (wid, id) => data(api.get(W(wid, `/events/${id}`)));
export const saveEvent = (wid, id, body) => data(api.put(W(wid, `/events/${id}`), body));
export const submitEvent = (wid, id) => data(api.post(W(wid, `/events/${id}/submit`)));
export const duplicateEvent = (wid, id) => data(api.post(W(wid, `/events/${id}/duplicate`)));
export const requestCancel = (wid, id, reason) => data(api.post(W(wid, `/events/${id}/cancel-request`), { reason }));
export const confirmCancel = (wid, id, title) => data(api.post(W(wid, `/events/${id}/cancel-confirm`), { title }));
export const registrations = (wid, id, params = {}) => data(api.get(W(wid, `/events/${id}/registrations`), { params }));
export const stats = (wid, id) => data(api.get(W(wid, `/events/${id}/stats`)));

// Phase 3a (flag eventTeamV1): the team, invitations, check-in and the registrations CSV
export const team = (wid) => data(api.get(W(wid, "/team")));
export const invite = (wid, body) => data(api.post(W(wid, "/team/invites"), body));
export const revokeInvite = (wid, id) => data(api.delete(W(wid, `/team/invites/${id}`)));
export const changeMember = (wid, id, body) => data(api.patch(W(wid, `/team/members/${id}`), body));
export const removeMember = (wid, id) => data(api.delete(W(wid, `/team/members/${id}`)));
// the invitation link: public (plain axios, no token), sign-up from it (no token yet), accept (signed in)
export const invitePreview = (token) => data(axios.get(`${API_BASE}/organizer/invites/${encodeURIComponent(token)}`));
export const inviteSignup = (token, body) => data(axios.post(`${API_BASE}/organizer/invites/${encodeURIComponent(token)}/signup`, body, { headers: { "Content-Type": "application/json" } }));
export const acceptInvite = (token) => data(api.post(`/organizer/invites/${encodeURIComponent(token)}/accept`));
export const checkinEvents = (wid) => data(api.get(W(wid, "/checkin/events")));
export const checkinEvent = (wid, id) => data(api.get(W(wid, `/checkin/events/${id}`)));
export const scan = (wid, id, code, override = false) => data(api.post(W(wid, `/checkin/events/${id}/scan`), { code, ...(override ? { override: true } : {}) }));
export const undoCheckin = (wid, id, code) => data(api.post(W(wid, `/checkin/events/${id}/undo`), { code }));
export const exportCsv = (wid, id) => api.get(W(wid, `/events/${id}/registrations.csv`), { responseType: "blob" }).then((r) => r.data);
// a pending invitation link, kept across log-in / sign-up so the portal can come back to it
export const PENDING_INVITE_KEY = "tdc.eventCreator.invite";
export const ROLE_LABEL = { owner: "owner", manager: "manager", checkin: "check-in staff" };

// Phase 3b (flag eventPaidV1): paid events. The organizer reviews payments; proofs open only through a short-lived link
export const paidCaps = (wid) => data(api.get(W(wid, "/paid")));
// the Organizer Agreement: the owner accepts the current version before paid events can be submitted
export const agreement = (wid) => data(api.get(W(wid, "/agreement")));
export const acceptAgreement = (wid, version) => data(api.post(W(wid, "/agreement/accept"), { version, accept: true }));
export const payments = (wid, id, status) => data(api.get(W(wid, `/events/${id}/payments`), { params: status ? { status } : {} }));
export const decidePayment = (wid, id, regId, action, reason) => data(api.post(W(wid, `/events/${id}/payments/${regId}/decide`), { action, reason }));
export const proofLink = (wid, id, regId) => data(api.post(W(wid, `/events/${id}/payments/${regId}/proof-link`)));
export const markRefund = (wid, id, regId, status, note) => data(api.post(W(wid, `/events/${id}/payments/${regId}/refund`), { status, note }));
// the signed link is relative to the API's origin (/api/organizer/proofs/<token>)
export const proofUrl = (url) => `${API_BASE.replace(/\/api$/, "")}${url}`;
export const PAYMENT_LABEL = { pending: "to check", verified: "verified", rejected: "rejected", refund_pending: "refund owed", refunded: "refunded" };
export const PAYMENT_TONE = { pending: "orange", verified: "green", rejected: "red", refund_pending: "orange", refunded: "blue" };
export const METHOD_LABEL = { easypaisa: "Easypaisa", jazzcash: "JazzCash", bank: "bank transfer" };
export const adminRefunds = () => data(api.get("/organizer/admin/refunds"));
export const adminDisputes = (status) => data(api.get("/organizer/admin/disputes", { params: { status } }));
export const adminDispute = (id) => data(api.get(`/organizer/admin/disputes/${id}`));
export const adminDisputeProof = (id) => data(api.post(`/organizer/admin/disputes/${id}/proof-link`));
export const adminDecideDispute = (id, body) => data(api.post(`/organizer/admin/disputes/${id}/decide`, body));
export const adminPaidCap = (wid, lifted, reason) => data(api.post(`/organizer/admin/workspaces/${wid}/paid-cap`, { lifted, reason }));

// admin queues (organizers.review / events.review)
export const adminApplications = (status) => data(api.get("/organizer/admin/applications", { params: { status } }));
export const adminDecideApplication = (id, action, reason) => data(api.post(`/organizer/admin/applications/${id}/decide`, { action, reason }));
export const adminDocumentBlob = (id, documentId) => api.get(`/organizer/admin/applications/${id}/documents/${documentId}`, { responseType: "blob" }).then((r) => r.data);
export const adminReviews = (status) => data(api.get("/organizer/admin/reviews", { params: { status } }));
export const adminReview = (id) => data(api.get(`/organizer/admin/reviews/${id}`));
export const adminDecideReview = (id, body) => data(api.post(`/organizer/admin/reviews/${id}/decide`, body));
export const adminCancel = (id, reason) => data(api.post(`/organizer/admin/reviews/${id}/cancel`, { reason }));
// is the Event Creator on the server for this admin (the menu items show only then)
export const adminAvailable = () => data(api.get("/organizer/admin/reviews", { params: { status: "submitted" } })).then(() => true).catch((e) => e?.response?.status === 403);

export const errorText = (e, fallback = "something went wrong. try again.") => e?.response?.data?.message || e?.response?.data?.error || fallback;

// Asia/Karachi (UTC+5, no daylight saving) ↔ the <input type="datetime-local"> value
export const toKarachiInput = (iso) => {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 5 * 3600e3);
  return d.toISOString().slice(0, 16);
};
export const fromKarachiInput = (v) => (v ? new Date(`${v}:00+05:00`).toISOString() : null);
export const karachi = (iso, opts = {}) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, ...opts }).format(new Date(iso)) : "–");

export const STATUS_LABEL = { draft: "draft", submitted: "in review", changes_requested: "changes requested", approved: "published", cancelled: "cancelled" };
export const STATUS_TONE = { draft: "sand", submitted: "blue", changes_requested: "orange", approved: "green", cancelled: "red" };
export const statusOf = (d) => (d?.cancel?.status === "cancelled" ? "cancelled" : d?.status || "draft");
export const WORKSPACE_TYPES = [
  ["university_society", "university society"],
  ["company", "company"],
  ["independent", "independent organizer"],
];
