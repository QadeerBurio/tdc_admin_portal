// feat/store-connect: the brand's Store Connect page (src/screens/StoreConnect.js), the admin list
// (src/screens/AdminStoreConnections.js) and the developer docs (src/portal/storeConnectDocs.js).
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import StoreConnect from "./StoreConnect";
import AdminStoreConnections from "./AdminStoreConnections";
import storeConnectApi, { adminStoreApi } from "../services/storeConnectApi";
import { AdminAccessContext } from "../portal/adminAccess";
import { confirmDialog } from "../portal/kit";
import { BRAND_MENU } from "../portal/PortalNav";
import { nodeSample, phpSample, curlSample, postmanCollection } from "../portal/storeConnectDocs";

// react-router 7 doesn't load under CRA's jest: the page only reads the query string
let mockSearch = "";
jest.mock("react-router-dom", () => ({ useLocation: () => ({ pathname: "/store-connect", search: mockSearch }) }), { virtual: true });
jest.mock("../services/storeConnectApi", () => {
  const brand = { status: jest.fn(), startShopify: jest.fn(), startWoo: jest.fn(), startPlugin: jest.fn(), pluginZip: jest.fn(), startCustom: jest.fn(), rotate: jest.fn(), testEvent: jest.fn(), events: jest.fn(), codes: jest.fn(), retryCode: jest.fn(), analytics: jest.fn(), disconnect: jest.fn() };
  const admin = { list: jest.fn(), events: jest.fn(), disconnect: jest.fn(), available: jest.fn() };
  return { __esModule: true, default: brand, storeConnectApi: brand, adminStoreApi: admin };
});
jest.mock("../portal/kit", () => {
  const real = jest.requireActual("../portal/kit");
  return { ...real, toast: jest.fn(), confirmDialog: jest.fn(() => Promise.resolve(true)) };
});

const BASE = { success: true, enabled: true, storeConnect: true, wooPlugin: true, shopifyInstallUrl: "https://apps.shopify.com/tdc", failedCodes: 0, onlineOffers: 2, connection: null };
const CUSTOM = { id: "c1", platform: "custom", status: "connected", connectMethod: "api-key", apiKey: "tdc_pk_" + "a".repeat(32), storeUrl: "https://shop.example", shopDomain: "", lastEventAt: new Date().toISOString(), lastSyncAt: null, lastError: "", connectedAt: new Date().toISOString(), health: "ok" };
const renderPage = (search = "") => { mockSearch = search; return render(<StoreConnect />); };

beforeEach(() => {
  jest.clearAllMocks();
  storeConnectApi.events.mockResolvedValue({ events: [] });
  storeConnectApi.codes.mockResolvedValue({ codes: [] });
  storeConnectApi.analytics.mockResolvedValue({ orders: 3, revenue: 4500, aov: 1500, redemptions: 3 });
  window.open = jest.fn();
  confirmDialog.mockResolvedValue(true); // (CRA resets mocks before each test)
});

test("the brand menu has store connect (shown by Home.js only with storeConnectV1)", () => {
  expect(BRAND_MENU[0].items.find((i) => i[0] === "store")).toEqual(["store", "store connect", "store", "sky", "/store-connect"]);
});

test("flag off on the server: a plain message, nothing else is loaded", async () => {
  storeConnectApi.status.mockResolvedValue({ ...BASE, storeConnect: undefined });
  renderPage();
  expect(await screen.findByText(/isn't on for your account yet/)).toBeInTheDocument();
  expect(storeConnectApi.events).not.toHaveBeenCalled();
});

test("a platform dropdown; each option has its own steps and action", async () => {
  storeConnectApi.status.mockResolvedValue(BASE);
  renderPage();
  const select = await screen.findByLabelText("platform");
  expect([...select.options].map((o) => o.textContent)).toEqual(["Shopify", "WooCommerce", "Custom website"]);
  expect(screen.getByRole("button", { name: /install tdc app/i })).toBeEnabled();
  expect(screen.getAllByRole("listitem").length).toBe(3);
  fireEvent.change(select, { target: { value: "woocommerce" } });
  expect(screen.getByRole("button", { name: "connect WooCommerce" })).toBeDisabled(); // no address yet
  expect(screen.getByRole("button", { name: /use the tdc plugin instead/ })).toBeInTheDocument();
  fireEvent.change(select, { target: { value: "custom" } });
  expect(screen.getByRole("button", { name: "create keys" })).toBeInTheDocument();
});

test("WooCommerce plugin flag off (storeConnectWooPlugin): no plugin option, even after a 'can't reach' error", async () => {
  storeConnectApi.status.mockResolvedValue({ ...BASE, wooPlugin: false });
  storeConnectApi.startWoo.mockRejectedValue(Object.assign(new Error("WooCommerce wasn't found at this address."), { fallback: "" }));
  renderPage();
  fireEvent.change(await screen.findByLabelText("platform"), { target: { value: "woocommerce" } });
  expect(screen.queryByRole("button", { name: /use the tdc plugin instead/ })).toBeNull();
  fireEvent.change(screen.getByLabelText("store address"), { target: { value: "https://shop.example" } });
  fireEvent.click(screen.getByRole("button", { name: "connect WooCommerce" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/wasn't found/);
  expect(screen.queryByRole("button", { name: "get Connect Key" })).toBeNull();
  expect(screen.queryByRole("button", { name: /download plugin/ })).toBeNull();
});

test("Shopify: no install link yet → 'pending approval' and no install button", async () => {
  storeConnectApi.status.mockResolvedValue({ ...BASE, shopifyInstallUrl: "" });
  renderPage();
  expect(await screen.findByText(/Shopify app pending approval/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /install tdc app/i })).toBeNull();
});

test("Shopify: install opens the app link and the page waits for the install", async () => {
  storeConnectApi.status.mockResolvedValue(BASE);
  storeConnectApi.startShopify.mockResolvedValue({ ...BASE, installUrl: "https://apps.shopify.com/tdc", connection: { id: "s1", platform: "shopify", status: "pending", connectMethod: "shopify-app", health: "pending" } });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /install tdc app/i }));
  await waitFor(() => expect(window.open).toHaveBeenCalledWith("https://apps.shopify.com/tdc", "_blank", "noopener,noreferrer"));
  expect(await screen.findByText(/Waiting for install/)).toBeInTheDocument();
});

test("WooCommerce: the server says the store can't be reached → the error and the plugin option open", async () => {
  storeConnectApi.status.mockResolvedValue(BASE);
  storeConnectApi.startWoo.mockRejectedValue(Object.assign(new Error("WooCommerce wasn't found at this address. If your store can't be reached this way, use the tdc for WooCommerce plugin instead."), { fallback: "plugin" }));
  renderPage();
  fireEvent.change(await screen.findByLabelText("platform"), { target: { value: "woocommerce" } });
  fireEvent.change(screen.getByLabelText("store address"), { target: { value: "https://shop.example" } });
  fireEvent.click(screen.getByRole("button", { name: "connect WooCommerce" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/plugin instead/);
  expect(screen.getByRole("button", { name: "get Connect Key" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /download plugin/ })).toBeInTheDocument();
});

test("custom website: keys made → the secret is shown once with the developer docs", async () => {
  storeConnectApi.status.mockResolvedValue(BASE);
  storeConnectApi.startCustom.mockResolvedValue({ ...BASE, apiKey: CUSTOM.apiKey, secret: "tdc_sk_" + "b".repeat(64), connection: { ...CUSTOM, status: "pending" } });
  renderPage();
  fireEvent.change(await screen.findByLabelText("platform"), { target: { value: "custom" } });
  fireEvent.click(screen.getByRole("button", { name: "create keys" }));
  expect(await screen.findByDisplayValue("tdc_sk_" + "b".repeat(64))).toBeInTheDocument();
  expect(screen.getByText(/shown once: copy it now/)).toBeInTheDocument();
  expect(screen.getByLabelText("node sample").textContent).toContain(CUSTOM.apiKey);
  expect(screen.getByLabelText("node sample").textContent).not.toContain("tdc_sk_");
  expect(screen.getByRole("button", { name: /download Postman collection/ })).toBeInTheDocument();
});

test("connected: status card, numbers, code sync with retry, event log; another platform needs a disconnect first", async () => {
  storeConnectApi.status.mockResolvedValue({ ...BASE, connection: CUSTOM, failedCodes: 1 });
  storeConnectApi.codes.mockResolvedValue({ codes: [{ id: "p1", code: "CUS123", offerTitle: "20% off", status: "failed", canRetry: true, createdAt: new Date().toISOString() }, { id: "p2", code: "CUS124", offerTitle: "20% off", status: "used", canRetry: false }] });
  storeConnectApi.events.mockResolvedValue({ events: [{ id: "e1", kind: "order", at: new Date().toISOString(), orderId: "1001", test: false, outcome: "counted", status: "accepted", countedCodes: ["CUS124"] }, { id: "r1", kind: "refused", at: new Date().toISOString(), status: "rejected", reason: "signature does not match" }] });
  storeConnectApi.retryCode.mockResolvedValue({ success: true, message: "Code CUS123 is on your store now." });
  renderPage();
  expect(await screen.findByText("connected")).toBeInTheDocument();
  expect(screen.getByText("rs 4,500")).toBeInTheDocument();
  expect(screen.getByText(/1 code couldn't be created/)).toBeInTheDocument();
  const sync = screen.getByRole("region", { name: "code sync" });
  expect(within(sync).getByText("failed")).toBeInTheDocument();
  expect(within(sync).getByText("used")).toBeInTheDocument();
  fireEvent.click(within(sync).getByRole("button", { name: "retry CUS123" }));
  await waitFor(() => expect(storeConnectApi.retryCode).toHaveBeenCalledWith("p1"));
  const log = screen.getByRole("region", { name: "event log" });
  expect(within(log).getByText("signature does not match")).toBeInTheDocument();
  expect(within(log).getByText("rejected")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("platform"), { target: { value: "shopify" } });
  expect(screen.getByText(/To switch platform, disconnect it first/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /install tdc app/i })).toBeDisabled();
});

test("disconnect asks first, then clears the status", async () => {
  storeConnectApi.status.mockResolvedValue({ ...BASE, connection: CUSTOM });
  storeConnectApi.disconnect.mockResolvedValue({ ...BASE, connection: null, message: "Disconnected. Your key and secret stopped working." });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "disconnect" }));
  await waitFor(() => expect(storeConnectApi.disconnect).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(/No store connected/)).toBeInTheDocument();
});

test("developer docs: every sample signs timestamp.METHOD.path.body and never holds a secret", () => {
  const key = "tdc_pk_" + "c".repeat(32);
  for (const s of [nodeSample(key, "https://api.test/api/v1/store"), phpSample(key, "https://api.test/api/v1/store"), curlSample(key, "https://api.test/api/v1/store")]) {
    expect(s).toContain(key);
    expect(s).toContain("/api/v1/store");
    expect(s).toMatch(/TDC_SECRET/);
    expect(s).not.toMatch(/tdc_sk_/);
  }
  const pm = postmanCollection(key, "https://api.test/api/v1/store");
  expect(pm.variable).toEqual([{ key: "tdc_key", value: key }, { key: "tdc_secret", value: "" }]);
  expect(pm.item.map((i) => i.request.method)).toEqual(["POST", "GET"]);
  expect(pm.event[0].script.exec.join("\n")).toMatch(/HmacSHA256/);
});

test("admin: the list with health, filters go to the server, events in a drawer, force disconnect", async () => {
  const row = { ...CUSTOM, brand: { id: "b1", name: "Cafe C" }, health: "warning", rejections: 2 };
  adminStoreApi.list.mockResolvedValue({ connections: [row], counts: { total: 1, warning: 1, error: 0 } });
  adminStoreApi.events.mockResolvedValue({ connection: row, events: [{ id: "e1", at: new Date().toISOString(), orderId: "9", test: true, outcome: "test", codes: ["TDCTEST"], countedCodes: [] }], rejections: [{ at: new Date().toISOString(), reason: "unknown key" }] });
  adminStoreApi.disconnect.mockResolvedValue({ success: true, message: "Disconnected." });
  const access = { loaded: true, level: "member", permissions: ["brands.view", "brands.approve"], can: (p) => ["brands.view", "brands.approve"].includes(p) };
  render(<AdminAccessContext.Provider value={access}><AdminStoreConnections /></AdminAccessContext.Provider>);
  await screen.findByText("Cafe C");
  const table = screen.getByRole("region", { name: "store connections" });
  expect(within(table).getByText("Cafe C")).toBeInTheDocument();
  expect(within(table).getByText("no orders 7d")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("platform"), { target: { value: "shopify" } });
  await waitFor(() => expect(adminStoreApi.list).toHaveBeenLastCalledWith({ platform: "shopify" }));
  fireEvent.click(await screen.findByRole("button", { name: "events of Cafe C" })); // (the list reloads after the filter)
  expect(await screen.findByText("unknown key", { exact: false })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "force disconnect" }));
  await waitFor(() => expect(adminStoreApi.disconnect).toHaveBeenCalledWith("c1"));
});

test("admin without brands.approve: no force disconnect", async () => {
  const row = { ...CUSTOM, brand: { id: "b1", name: "Cafe C" } };
  adminStoreApi.list.mockResolvedValue({ connections: [row], counts: { total: 1 } });
  adminStoreApi.events.mockResolvedValue({ connection: row, events: [], rejections: [] });
  const access = { loaded: true, level: "member", permissions: ["brands.view"], can: (p) => p === "brands.view" };
  render(<AdminAccessContext.Provider value={access}><AdminStoreConnections /></AdminAccessContext.Provider>);
  fireEvent.click(await screen.findByRole("button", { name: "events of Cafe C" }));
  await screen.findByText("order events (last 50)");
  expect(screen.queryByRole("button", { name: "force disconnect" })).toBeNull();
});
