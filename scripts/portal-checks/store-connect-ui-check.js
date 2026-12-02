// node store-connect-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Store Connect (feat/store-connect), against a mock API, at desktop and phone size:
// - brand (storeConnectV1 on): the menu item; the platform dropdown (Shopify / WooCommerce / Custom website), each with
//   its own steps; a connected custom website: status card, numbers, the code sync table (a failed code with retry),
//   the event log (a refused request with its reason); "disconnect it first" on another platform
// - admin: brands → store connections: the list (health), the events drawer
// - nothing is written by opening the page or switching platforms; no page scroll sideways; axe-core WCAG 2 A / AA;
//   no page or console errors
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep, viewport } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5231, API = Number(process.env.CHECK_API_PORT) || 5232;

const B = "6aefaaaaaaaaaaaaaaaaaaaa";
const now = new Date().toISOString();
const CONN = { id: "c1", platform: "custom", status: "connected", connectMethod: "api-key", apiKey: "tdc_pk_" + "a".repeat(32), storeUrl: "https://shop.alpha-cafe.example", shopDomain: "", webhookStatus: "none", lastEventAt: now, lastSyncAt: now, lastError: "", connectedAt: now, health: "ok", secretSetAt: now };
const STATUS = { success: true, enabled: true, storeConnect: true, shopifyInstallUrl: "https://apps.shopify.com/tdc-test", failedCodes: 1, onlineOffers: 2, connection: CONN };
const writes = [];

function handle(method, url) {
  const p = url.split("?")[0];
  if (method !== "GET") { writes.push({ method, p }); return { success: true }; }
  if (p === "/api/app/flags/me") return { storeConnectV1: true };
  if (p === "/api/brand/store") return STATUS;
  if (p === "/api/brand/store/events") return { success: true, events: [
    { id: "e1", kind: "order", at: now, orderId: "1001", test: false, outcome: "counted", status: "accepted", codes: ["ALP123"], countedCodes: ["ALP123"] },
    { id: "e2", kind: "order", at: now, orderId: "t-1", test: true, outcome: "test", status: "accepted", codes: ["TDCTEST"], countedCodes: [] },
    { id: "r1", kind: "refused", at: now, status: "rejected", reason: "signature does not match (sign the exact body, method and path with your secret)" },
  ] };
  if (p === "/api/brand/store/codes") return { success: true, codes: [
    { id: "p1", code: "ALP999", offerTitle: "20% off coffee", status: "failed", canRetry: true, createdAt: now, error: "store_status_500" },
    { id: "p2", code: "ALP123", offerTitle: "20% off coffee", status: "used", canRetry: false, createdAt: now },
    { id: "p3", code: "ALP124", offerTitle: "a much longer offer title that has to wrap on a phone screen", status: "created", canRetry: false, createdAt: now },
  ] };
  if (p === "/api/brand/store/analytics") return { success: true, orders: 12, revenue: 18000, aov: 1500, redemptions: 12, codes: [], byOffer: [] };
  if (p === "/api/admin/store-connections") return { success: true, connections: [
    { ...CONN, brand: { id: B, name: "Alpha Cafe" }, health: "warning", rejections: 1 },
    { ...CONN, id: "c2", platform: "shopify", connectMethod: "shopify-app", apiKey: "", shopDomain: "beta.myshopify.com", storeUrl: "https://beta.myshopify.com", brand: { id: "b2", name: "Beta Shop" }, rejections: 0 },
  ], counts: { total: 2, warning: 1, error: 0 } };
  if (/^\/api\/admin\/store-connections\/c1\/events$/.test(p)) return { success: true, connection: { ...CONN, health: "warning" }, events: [{ id: "e1", at: now, orderId: "1001", test: false, outcome: "counted", codes: ["ALP123"], countedCodes: ["ALP123"], updates: 2 }], rejections: [{ at: now, reason: "unknown key" }] };
  return undefined;
}
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  q.on("data", () => {});
  q.on("end", () => {
    const out = handle(q.method, q.url);
    s.writeHead(200, h);
    s.end(JSON.stringify(out !== undefined ? out : (q.method === "GET" ? [] : { success: true })));
  });
}).listen(API);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };
http.createServer((q, s) => {
  let f = path.join(BUILD, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(BUILD, "index.html");
  s.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  require("./serve").send(f, s, API);
}).listen(WEB);

(async () => {
  const b = await launch(9493);
  let bad = 0;
  const check = (label, okv, detail = "") => { if (!okv) bad = 1; console.log(`${okv ? "ok  " : "FAIL"} ${label}${!okv && detail ? `  (${detail})` : ""}`); };
  const pg = await b.page();
  const errs = [];
  pg.on((m) => {
    if (m.method === "Runtime.exceptionThrown") errs.push("exception: " + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "").split("\n")[0]);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errs.push("console.error: " + m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
  });
  const ev = (js) => pg.evaluate(js);
  const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js", { paths: [path.resolve(__dirname, "..", "..")] }), "utf8");
  let axeTotal = 0;
  const audit = async (label, scope) => {
    await ev(AXE + ";true");
    const v = await ev(`(async () => { const r = await axe.run(document.querySelector(${JSON.stringify(scope)}) || document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })); })()`);
    axeTotal += v.length;
    console.log(`axe ${label}: ${v.length ? v.map((x) => `${x.impact} ${x.id} (${x.nodes}) ${x.targets.join(" ; ")}`).join("\n    ") : "no WCAG 2 A/AA violations"}`);
  };
  const SCREEN = "[data-screen=store-connect]";
  const sideways = () => ev(`document.scrollingElement.scrollWidth - innerWidth`);
  const text = () => ev(`document.querySelector("${SCREEN}")?.innerText || ""`);
  const pick = (value) => ev(`(() => { const s = document.querySelector("#sc-platform"); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);

  const brand = { _id: B, id: B, role: "brand", name: "Alpha", brandName: "Alpha Cafe" };
  const admin = { _id: "6aecffffffffffffffffffff", id: "6aecffffffffffffffffffff", role: "admin", name: "Ayesha Admin" };
  for (const [label, w, h, mobile] of [["desktop", 1366, 760, false], ["phone", 390, 740, true]]) {
    console.log(`-- ${label} ${w}x${h}`);
    writes.length = 0;
    await viewport(pg, w, h, mobile);
    await go(pg, `http://127.0.0.1:${WEB}/`);
    await ev(`localStorage.setItem("token","mock-token"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(brand)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}/store-connect`);
    try {
      await pg.waitFor(`!!document.querySelector("${SCREEN} [role=region][aria-label='code sync'] tbody")`, { label: "the Store Connect page" });
    } catch (e) {
      console.log("page text: " + String(await ev(`location.pathname + " | " + document.body.innerText`)).slice(0, 600).split("\n").filter(Boolean).join(" / "));
      throw e;
    }
    const menu = await ev(`!!document.querySelector('a[href="/store-connect"], [data-page="store"]') || [...document.querySelectorAll("nav a, nav button")].some((x) => /store connect/i.test(x.innerText))`);
    check(`${label}: the brand menu has store connect`, menu);
    const opts = await ev(`[...document.querySelectorAll("#sc-platform option")].map((o) => o.textContent)`);
    check(`${label}: platform dropdown: Shopify, WooCommerce, Custom website`, JSON.stringify(opts) === JSON.stringify(["Shopify", "WooCommerce", "Custom website"]), JSON.stringify(opts));
    let t = await text();
    check(`${label}: connected custom website: status, store, public key, numbers`, /connected/.test(t) && /shop\.alpha-cafe\.example/.test(t) && /tdc_pk_a{32}/.test(t) && /rs 18,000/.test(t) && /rs 1,500/.test(t), t.slice(0, 400));
    check(`${label}: developer docs with samples and the Postman download`, /developer docs/.test(t) && /download Postman collection/.test(t) && !/tdc_sk_/.test(t));
    check(`${label}: code sync: failed with retry, used, on your store; the warning`, /failed/.test(t) && /used/.test(t) && /on your store/.test(t) && (await ev(`!!document.querySelector("${SCREEN} [aria-label='retry ALP999']")`)) && /1 code couldn't be created/.test(t));
    check(`${label}: event log: test marked, the refused request with its reason`, /signature does not match/.test(t) && /rejected/.test(t) && /test/.test(t));
    check(`${label}: no page scroll sideways (custom)`, (await sideways()) <= 0, String(await sideways()));
    await audit(`${label} custom`, SCREEN);
    for (const [value, expect] of [["shopify", /install tdc app/], ["woocommerce", /connect WooCommerce/]]) {
      await pick(value);
      await sleep(150);
      t = await text();
      check(`${label}: ${value}: its own steps and "disconnect it first"`, expect.test(t) && /To switch platform, disconnect it first/.test(t) && (await ev(`document.querySelectorAll("${SCREEN} .sc-steps li").length`)) === 3, t.slice(0, 300));
      check(`${label}: no page scroll sideways (${value})`, (await sideways()) <= 0);
      await audit(`${label} ${value}`, SCREEN);
    }
    check(`${label}: nothing written by opening the page and switching platforms`, writes.length === 0, JSON.stringify(writes));

    await go(pg, `http://127.0.0.1:${WEB}/`);
    await ev(`localStorage.setItem("token","mock-token"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(admin)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}/admin`);
    await pg.waitFor(`!!document.querySelector('.tdcp-nav [data-page="store_connections"]')`, { label: "the store connections menu item" });
    await ev(`document.querySelector('.tdcp-nav [data-page="store_connections"]').click(); true`);
    const AS = "[data-screen=admin-store-connections]";
    await pg.waitFor(`!!document.querySelector("${AS} [role=region][aria-label='store connections'] tbody")`, { label: "the admin list" });
    const at = await ev(`document.querySelector("${AS}").innerText`);
    check(`${label}: admin list: brands, platforms, the 7-day warning`, /Alpha Cafe/.test(at) && /Beta Shop/.test(at) && /no orders 7d/.test(at) && /beta\.myshopify\.com/.test(at), at.slice(0, 300));
    check(`${label}: no page scroll sideways (admin)`, (await sideways()) <= 0);
    await audit(`${label} admin list`, AS);
    await ev(`document.querySelector("${AS} [aria-label='events of Alpha Cafe']").click(); true`);
    await pg.waitFor(`/order events/.test(document.body.innerText) && /unknown key/.test(document.body.innerText)`, { label: "the events drawer" });
    check(`${label}: admin events drawer with force disconnect`, await ev(`[...document.querySelectorAll("button")].some((x) => x.innerText.trim() === "force disconnect")`));
    await audit(`${label} admin drawer`, "body");
    check(`${label}: still nothing written`, writes.length === 0, JSON.stringify(writes));
  }
  check("no page or console errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  check("axe: no WCAG 2 A/AA violations", axeTotal === 0);
  await b.close();
  process.exit(bad);
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
