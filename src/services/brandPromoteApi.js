// src/services/brandPromoteApi.js — "promote my offer" (push targeting phase 3, flag brandPromoteV1 for the brand;
// the admin side with pushTargeting). Brand: routes/brandPromote.routes.js (/api/brand/promote). Admin: the
// brand-requests routes in routes/adminPush.routes.js. Calls return the server's JSON body and throw an Error with
// the server's message (and `status`). Counts only: no student is ever in a reply.
import api from "./api";

const call = (request) =>
  request
    .then((res) => res.data)
    .catch((e) => {
      const body = e.response?.data || {};
      const err = new Error(body.message || body.error || e.message || "request failed");
      err.status = e.response?.status;
      throw err;
    });

const B = "/brand/promote";
export const brandPromoteApi = {
  options: () => call(api.get(`${B}/options`)), // { cities, universities, approved, offers: [{ _id, title, discount, template }], nextAt, floor }
  count: (audience) => call(api.post(`${B}/count`, audience)), // { reachable | null, under: 50 | null }
  create: (body) => call(api.post(B, body)), // { offerId, cities, universityIds, date }
  list: () => call(api.get(B)), // { items: [{ status, date, title, body, declineReason, results }] }
  cancel: (id) => call(api.post(`${B}/${id}/cancel`, {})),
};

const A = "/admin/push/brand-requests";
export const brandRequestsApi = {
  list: () => call(api.get(A)),
  edit: (id, body) => call(api.put(`${A}/${id}`, body)), // { title, body, cities, universityIds, date }
  approve: (id) => call(api.post(`${A}/${id}/approve`, {})),
  decline: (id, reason) => call(api.post(`${A}/${id}/decline`, { reason })),
};

export default brandPromoteApi;
