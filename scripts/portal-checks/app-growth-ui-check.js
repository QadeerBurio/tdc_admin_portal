// node app-growth-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Admin → overview → "app growth" tab (feat/app-growth; a tab of overview since owner 5861941), against a mock API,
// at desktop and phone size:
// - the overview tab opens the page; all 7 sections (downloads, uninstalls, funnel, accounts, active, features, signal)
// - store connections: Google Play connected (imported up to a day), App Store "not connected" with the variable names
// - every number has an "i": its definition and source show on keyboard focus; every "i" label is unique
// - a CSV button per section (7); the range picker asks the server again
// - nothing scrolls the page sideways (tables scroll inside their card); axe-core WCAG 2 A / AA with a tooltip open
// - both stores not connected: both say so; no page or console errors
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep, viewport } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5217, API = Number(process.env.CHECK_API_PORT) || 5218;

const m = (value, previous, definition, source, extra = {}) => ({ value, previous, change: previous == null ? null : { delta: value - previous, pct: previous ? Math.round(((value - previous) / previous) * 1000) / 10 : null }, definition, source, ...extra });
const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 31 + i)).toISOString().slice(0, 10));
const DATA = (connected) => ({
  range: { preset: "30d", from: days[0], to: days[29], days: 30, previous: { from: "2026-10-01", to: "2026-10-30" } },
  stores: {
    play: connected ? { connected: true, missing: [], lastRun: { at: "2026-11-29T21:00:00Z", status: "ok", message: "", rows: 62 }, lastImported: { at: "2026-11-29T21:00:00Z", firstDay: "2026-10-01", lastDay: "2026-11-26" } } : { connected: false, missing: ["GOOGLE_PLAY_REPORTS_BUCKET", "GOOGLE_PLAY_PACKAGE_NAME", "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"], lastRun: null, lastImported: null },
    appstore: { connected: false, missing: ["APPSTORE_CONNECT_ISSUER_ID", "APPSTORE_CONNECT_KEY_ID", "APPSTORE_CONNECT_PRIVATE_KEY", "APPSTORE_APP_ID"], lastRun: null, lastImported: null },
  },
  downloads: {
    total: m(1240, 980, "Google Play device installs plus App Store first-time downloads and redownloads in the range.", "Google Play + App Store"),
    android: m(1240, 980, "Google Play: Daily Device Installs (devices the app was installed on), summed over the range.", "Google Play"),
    ios: m(0, 0, "App Store: first-time downloads plus redownloads, summed over the range.", "App Store", { firstTime: 0, redownloads: 0 }),
    byDay: days.map((d, i) => ({ day: d, android: 30 + (i % 7) * 4, ios: 0, total: 30 + (i % 7) * 4 })),
    byCountry: [["PK", 1180], ["AE", 31], ["SA", 14], ["GB", 9], ["US", 6]].map(([country, total]) => ({ country, android: total, ios: 0, total, uninstalls: Math.round(total / 9) })),
    connected: { android: connected, ios: false },
  },
  uninstalls: {
    total: m(140, 120, "Google Play device uninstalls plus App Store deletions in the range.", "Google Play + App Store"),
    android: m(140, 120, "Google Play: Daily Device Uninstalls, summed over the range.", "Google Play"),
    ios: m(0, 0, "App Store: deletions. Apple counts only users who share analytics with developers (5 or more), so this is lower than the real number.", "App Store"),
    net: m(1100, 860, "downloads minus uninstalls / deletions in the range.", "Google Play + App Store"),
    rate: m(11.3, 12.2, "uninstalls / deletions as a % of downloads in the same range.", "Google Play + App Store", { unit: "%" }),
    byDay: days.map((d, i) => ({ day: d, uninstalls: 3 + (i % 5) })),
  },
  funnel: [
    ["downloads", "downloads", 1240, null, null, "Google Play + App Store", "store downloads in the range."],
    ["first_open", "app opened", 1010, 81.5, "ratio", "tdc", "installs that opened the app for the first time (anonymous)."],
    ["account", "account created", 720, 71.3, "ratio", "tdc", "student accounts created in the range."],
    ["verified", "verified", 410, 56.9, "people", "tdc", "of those students, verified now."],
    ["first_action", "first action", 300, 73.2, "people", "tdc", "of those students, claimed an offer, applied to a job or ordered a box."],
  ].map(([key, label, value, conversion, conversionKind, source, definition]) => ({ key, label, value, previous: Math.round(value * 0.8), change: { delta: value - Math.round(value * 0.8), pct: 25 }, conversion, conversionKind, source, kind: "count", definition })),
  accounts: {
    totalStudents: { value: 12850, previous: null, change: null, snapshot: true, source: "tdc", definition: "student accounts now (test, deleted, suspended accounts left out)." },
    signups: m(720, 600, "student accounts created in the range.", "tdc"),
    byDay: days.map((d, i) => ({ day: d, signups: 18 + (i % 6) * 3 })),
    byUniversity: [["Institute of Business Management", 120], ["NED University of Engineering & Technology", 96], ["University of Karachi", 88], ["not set", 70]].map(([name, count]) => ({ name, count })),
    byCity: [["Karachi", 520], ["Lahore", 130], ["Islamabad", 60], ["not set", 10]].map(([name, count]) => ({ name, count })),
  },
  active: {
    dau: m(410.5, 380.2, "average daily active students over the range.", "tdc"),
    wau: { value: 2100, previous: null, change: null, snapshot: true, source: "tdc", definition: "students active in the 7 days ending on the range's last day." },
    mau: { value: 5200, previous: null, change: null, snapshot: true, source: "tdc", definition: "students active in the 30 days ending on the range's last day." },
    byDay: days.map((d, i) => ({ day: d, students: 380 + (i % 7) * 10 })),
    retention: ["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"].map((week, i) => ({ week, students: 150 + i * 10, d1: { pct: 42.1 - i }, d7: i < 4 ? { pct: 24.5 - i } : { pct: null, note: "not yet" }, d30: i < 1 ? { pct: 12.3 } : { pct: null, note: "not yet" } })),
    retentionDefinition: "students who signed up in a week (Monday to Sunday, Karachi) and were active exactly 1, 7 or 30 days after their sign-up day.",
  },
  features: [["offers_claimed", "offers claimed", 820, 1900, "times"], ["redemptions", "discounts redeemed", 310, 520, "times"], ["loyalty_visits", "loyalty visits", 120, 260, "times"], ["box_orders", "surprise box orders", 64, 80, "times"], ["job_applications", "job applications", 210, 640, "times"], ["resume_studio", "Resume Studio", 330, 700, "days"], ["confessions_posts", "confessions and posts", 260, 900, "times"], ["ai_chat", "AI chat", 140, 300, "days"], ["travel", "travel", 40, 55, "days"], ["skillshare", "skillshare", 22, 30, "days"], ["events", "events", 90, 120, "times"]]
    .map(([key, label, students, times, timesKind]) => ({ key, label, students, times, timesKind, previousStudents: Math.round(students * 0.9), change: { delta: students - Math.round(students * 0.9), pct: 11.1 }, definition: `${label} in the range.`, source: "tdc" })),
  uninstallSignal: { students: 61, removals: 64, android: 50, ios: 14, byDay: [], trackingSince: connected ? "2026-11-20T00:00:00Z" : null, pushLogStudents: 12, previous: 40, change: { delta: 21, pct: 52.5 }, estimate: true, source: "tdc", definition: "an estimate from our side: students whose phone stopped accepting our pushes (Expo said DeviceNotRegistered) in the range." },
});
let connected = true;
const asked = [];
function handle(method, url) {
  const p = url.split("?")[0];
  if (method !== "GET") return { success: true };
  if (p === "/api/analytics/admin/app-growth") { asked.push(url.split("?")[1] || ""); return { success: true, data: DATA(connected) }; }
  return undefined;
}
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  q.on("data", () => {});
  q.on("end", () => { const out = handle(q.method, q.url); s.writeHead(200, h); s.end(JSON.stringify(out !== undefined ? out : (q.method === "GET" ? [] : { success: true }))); });
}).listen(API);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webp": "image/webp", ".jpg": "image/jpeg" };
http.createServer((q, s) => {
  let f = path.join(BUILD, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(BUILD, "index.html");
  s.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  require("./serve").send(f, s, API);
}).listen(WEB);

(async () => {
  const b = await launch(9439);
  let bad = 0;
  const check = (label, ok, detail = "") => { if (!ok) bad = 1; console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? `  (${detail})` : ""}`); };
  const pg = await b.page();
  const errs = [];
  pg.on((msg) => {
    if (msg.method === "Runtime.exceptionThrown") errs.push("exception: " + (msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || "").split("\n")[0]);
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errs.push("console.error: " + msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
  });
  const ev = (js) => pg.evaluate(js);
  const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js", { paths: [path.resolve(__dirname, "..", "..")] }), "utf8");
  let axeTotal = 0;
  const audit = async (label) => {
    await ev(AXE + ";true");
    const v = await ev(`(async () => { const r = await axe.run(document.querySelector('[data-screen="admin-app-growth"]') || document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })); })()`);
    axeTotal += v.length;
    console.log(`axe ${label}: ${v.length ? v.map((x) => `${x.impact} ${x.id} (${x.nodes}) ${x.targets.join(" ; ")}`).join("\n    ") : "no WCAG 2 A/AA violations"}`);
  };
  const SCREEN = '[data-screen="admin-app-growth"]';
  const admin = { _id: "6aecffffffffffffffffffff", id: "6aecffffffffffffffffffff", role: "admin", name: "Ayesha Admin" };

  for (const [label, w, h, mobile] of [["desktop", 1366, 860, false], ["phone", 390, 800, true]]) {
    console.log(`-- ${label} ${w}x${h}`);
    connected = true; asked.length = 0;
    await viewport(pg, w, h, mobile);
    await go(pg, `http://127.0.0.1:${WEB}/`);
    await ev(`localStorage.setItem("token","mock-token"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(admin)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}/admin`);
    await pg.waitFor(`!!document.querySelector('.tdcp-nav [data-page="business_overview"]')`, { label: "the overview menu item" });
    await ev(`document.querySelector('.tdcp-nav [data-page="business_overview"]').click(); true`);
    await pg.waitFor(`[...document.querySelectorAll('[data-screen="admin-metrics"] [role=tab]')].some((x) => x.innerText.trim() === "app growth")`, { label: "the app growth tab" });
    await ev(`[...document.querySelectorAll('[data-screen="admin-metrics"] [role=tab]')].find((x) => x.innerText.trim() === "app growth").click(); true`);
    await pg.waitFor(`document.querySelectorAll('${SCREEN} section[data-section]').length === 7`, { label: "seven sections" });
    await sleep(900);
    const page = await ev(`(() => {
      const root = document.querySelector('${SCREEN}');
      const sections = [...root.querySelectorAll("section[data-section]")].map((s) => s.getAttribute("data-section"));
      const stores = [...root.querySelectorAll('[aria-label="store connections"] li')].map((li) => li.innerText.replace(/\\s+/g, " ").trim());
      const tips = [...root.querySelectorAll(".am-tip-btn")].map((b) => b.getAttribute("aria-label"));
      const csv = [...root.querySelectorAll("button")].filter((b) => /^export .* as csv$/.test(b.getAttribute("aria-label") || "")).length;
      return { sections, stores, tips, csv, sideways: document.scrollingElement.scrollWidth - innerWidth, funnel: [...root.querySelectorAll('[data-step]')].map((x) => x.getAttribute("data-step")), features: root.querySelectorAll('[data-feature]').length, retention: root.querySelectorAll('.ag-retention tbody tr').length };
    })()`);
    check(`${label}: the 7 sections, in order`, page.sections.join(",") === "downloads,uninstalls,funnel,accounts,active,features,signal", page.sections.join(","));
    check(`${label}: Google Play connected (imported up to 2026-11-26); App Store not connected with its variable names`, /Google Play connected imported up to 2026-11-26/.test(page.stores[0]) && /App Store not connected set APPSTORE_CONNECT_ISSUER_ID, APPSTORE_CONNECT_KEY_ID, APPSTORE_CONNECT_PRIVATE_KEY, APPSTORE_APP_ID in Railway/.test(page.stores[1]), JSON.stringify(page.stores));
    check(`${label}: funnel steps, 11 features, 5 retention weeks`, page.funnel.join(",") === "downloads,first_open,account,verified,first_action" && page.features === 11 && page.retention === 5);
    check(`${label}: every number has an "i" (${page.tips.length}), each label unique`, page.tips.length >= 30 && new Set(page.tips).size === page.tips.length, JSON.stringify(page.tips.filter((t, i) => page.tips.indexOf(t) !== i)));
    check(`${label}: a CSV button per section (7)`, page.csv === 7);
    check(`${label}: no page scroll sideways`, page.sideways <= 0, String(page.sideways));
    // keyboard focus on an "i": the definition and the source show
    await ev(`document.querySelector('[aria-label="what “android” counts"]').focus(); true`);
    await sleep(200);
    const tip = await ev(`(() => { const b = document.querySelector('[aria-label="what “android” counts"]'); const t = document.getElementById(b.getAttribute("aria-describedby")); return { shown: !t.hidden, text: t.innerText }; })()`);
    check(`${label}: an "i" on keyboard focus shows the definition and the source`, tip.shown && /Daily Device Installs/.test(tip.text) && /source: Google Play\./.test(tip.text), JSON.stringify(tip));
    await audit(`${label} app growth (a tooltip open)`);
    await ev(`document.activeElement && document.activeElement.blur(); true`);
    // the range picker asks again
    await ev(`[...document.querySelectorAll('${SCREEN} button')].find((x) => x.innerText.trim() === "7 days").click(); true`);
    await pg.waitFor(`true`, { label: "tick" });
    await sleep(800);
    check(`${label}: "7 days" asks the server for preset=7d`, asked.some((q) => /preset=7d/.test(q)), asked.join(" | "));
    // both stores not connected
    connected = false;
    await ev(`[...document.querySelectorAll('${SCREEN} button')].find((x) => x.innerText.trim() === "30 days").click(); true`);
    await pg.waitFor(`[...document.querySelectorAll('[aria-label="store connections"] li')].filter((li) => /not connected/.test(li.innerText)).length === 2`, { label: "both not connected" });
    const nc = await ev(`document.querySelector('${SCREEN}').innerText`);
    check(`${label}: both stores not connected: both say so; the signal says it isn't counted yet`, /not counted yet \(starts with this release\)/.test(nc));
    await audit(`${label} app growth (not connected)`);
  }
  check("no page or console errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  check("axe: no WCAG 2 A/AA violations", axeTotal === 0);
  await b.close();
  process.exit(bad);
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
