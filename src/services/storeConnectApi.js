// src/services/storeConnectApi.js — Store Connect (feat/store-connect).
// Brand side: routes/brandStore.routes.js (/api/brand/store). Admin side: routes/adminStoreConnections.routes.js.
// Calls return the server's JSON body and throw an Error with the server's message (and `fallback`, `status`).
// A secret is in a reply only once (custom/start, custom/rotate, woocommerce/plugin); nothing here keeps it.
import api from "./api";

const call = (request) =>
  request
    .then((res) => res.data)
    .catch((e) => {
      const body = e.response?.data || {};
      const err = new Error(body.message || body.error?.message || e.message || "request failed");
      Object.assign(err, { status: e.response?.status, fallback: body.fallback || "", code: body.code || "" });
      throw err;
    });

const B = "/brand/store";
export const storeConnectApi = {
  status: () => call(api.get(B)),
  startShopify: () => call(api.post(`${B}/shopify/start`, {})),
  startWoo: (storeUrl) => call(api.post(`${B}/woocommerce/start`, { storeUrl })),
  startPlugin: (storeUrl) => call(api.post(`${B}/woocommerce/plugin`, { storeUrl })),
  pluginZip: () => api.get(`${B}/woocommerce/plugin.zip`, { responseType: "blob" }).then((r) => r.data),
  startCustom: (siteUrl) => call(api.post(`${B}/custom/start`, { siteUrl })),
  rotate: () => call(api.post(`${B}/custom/rotate`, {})),
  testEvent: () => call(api.post(`${B}/test-event`, {})),
  events: () => call(api.get(`${B}/events`)),
  codes: () => call(api.get(`${B}/codes`)),
  retryCode: (id) => call(api.post(`${B}/codes/${id}/retry`, {})),
  analytics: (days = 30) => call(api.get(`${B}/analytics`, { params: { days } })),
  disconnect: () => call(api.delete(B)),
};

const A = "/admin/store-connections";
export const adminStoreApi = {
  list: (params = {}) => call(api.get(A, { params })),
  events: (id) => call(api.get(`${A}/${id}/events`)),
  disconnect: (id) => call(api.post(`${A}/${id}/disconnect`, {})),
  available: () => api.get(A, { params: { platform: "custom" } }).then(() => true).catch(() => false),
};

export default storeConnectApi;
