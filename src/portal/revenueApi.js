// Brand revenue (feat/brand-revenue): one server answer for the brand portal and the admin portal
// (GET /api/brand-revenue/..., services/brandRevenue.js on the server), so the two always show the same numbers.
import api from "../services/api";

// period: today | 7d | 30d | month | custom (+ from, to: YYYY-MM-DD, Karachi days) | all
export const revenueApi = {
  mine: (params) => api.get("/brand-revenue/me", { params }).then((r) => r.data),
  brands: (params) => api.get("/brand-revenue/admin/brands", { params }).then((r) => r.data),
  brand: (brandId, params) => api.get(`/brand-revenue/admin/brands/${brandId}`, { params }).then((r) => r.data),
};

// a CSV from the server, saved as a file (the request carries the login like every other call)
async function download(path, params, name) {
  const res = await api.get(path, { params, responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const revenueCsv = {
  mine: (params) => download("/brand-revenue/me/export.csv", params, "tdc-revenue.csv"),
  brands: (params) => download("/brand-revenue/admin/brands/export.csv", params, "tdc-brands-revenue.csv"),
  brand: (brandId, params) => download(`/brand-revenue/admin/brands/${brandId}/export.csv`, params, "tdc-brand-revenue.csv"),
};

export const SOURCE_LABELS = { offer: "Offers", loyalty: "Loyalty", surprise_box: "Surprise Box", reward: "Rewards" };
export const PERIODS = [["today", "today"], ["7d", "7 days"], ["30d", "30 days"], ["month", "this month"], ["custom", "custom"]];
export const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
