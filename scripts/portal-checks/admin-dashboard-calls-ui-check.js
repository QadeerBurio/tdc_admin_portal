// node --experimental-websocket admin-dashboard-calls-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Phase A: the admin dashboard's background calls (count tiles, menu probes) follow the admin's permissions, so turning
// on adminRbacEnforce doesn't fill the logs with 403s. Against a mock API that records every call per admin:
//   member (analytics.view + revenue.view): asks the metrics and revenue only: no jobs, students, travel, cards,
//     features, admissions, universities or organizer-review calls; nothing asked before /admin/me/access answered
//   legacy (no /me/access: an older server): every call, as before
//   super: every call
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5224, API = Number(process.env.CHECK_API_PORT) || 5227;
const who = (auth) => (/tok-(member|legacy|super)/.exec(auth || "") || [])[1] || "-";

const calls = []; // { who, k, at }
const accessAt = {}; // when /admin/me/access was answered, per admin
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept,idempotency-key,x-device-id", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  const k = `${q.method} ${q.url.split("?")[0]}`;
  const w = who(q.headers.authorization);
  calls.push({ who: w, k, at: Date.now() });
  if (k === "GET /api/app/flags/me") { s.writeHead(200, h); return s.end(JSON.stringify({ metaEvents: false })); }
  if (k === "GET /api/admin/me/access") {
    if (w === "legacy") { s.writeHead(404, h); return s.end(JSON.stringify({ message: "not found" })); }
    accessAt[w] = Date.now();
    const data = w === "super" ? { level: "super", permissions: [] } : { level: "member", permissions: ["analytics.view", "revenue.view", "dashboard.view"] };
    // a little late, so a call made before the access is known would show up first
    return setTimeout(() => { s.writeHead(200, h); s.end(JSON.stringify({ success: true, data })); }, 400);
  }
  s.writeHead(200, h);
  s.end(JSON.stringify(q.method === "GET" ? [] : { success: true }));
}).listen(API);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };
http.createServer((q, s) => {
  let f = path.join(BUILD, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(BUILD, "index.html");
  s.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  require("./serve").send(f, s, API);
}).listen(WEB);

// the dashboard's background calls that need a permission the member doesn't have
const GATED = [
  ["GET /api/admin/jobs/all", "jobs.manage"], ["GET /api/admin/users/student", "students.view"], ["GET /api/admin/users/brand", "students.view"],
  ["GET /api/admin/packages/all", "travel.manage"], ["GET /api/admin/card-stats", "cards.manage"], ["GET /api/admin/bookings/stats", "travel.manage"],
  ["GET /api/admin/features/flags", "features.manage"], ["GET /api/admin/admissions/stale", "scholarships.manage"],
  ["GET /api/admin/universities/cities", "universities.manage"], ["GET /api/organizer/admin/reviews", "events.review"],
  ["GET /api/events/my-events", "events.manage"],
];

(async () => {
  const b = await launch(9395);
  let bad = 0;
  const check = (name, cond, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? "  (" + String(detail).slice(0, 400) + ")" : ""}`); if (!cond) bad++; };
  const open = async (w) => {
    const pg = await b.page();
    pg.errs = [];
    pg.on((m) => { if (m.method === "Runtime.exceptionThrown") pg.errs.push((m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "").split("\n")[0]); });
    await go(pg, `http://127.0.0.1:${WEB}/`);
    const user = { _id: "6ae9ffffffffffffffff000" + { member: 1, legacy: 2, super: 3 }[w], name: w, role: "admin" };
    await pg.evaluate(`localStorage.setItem("token","tok-${w}"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(user)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}/admin`);
    await sleep(4500);
    return pg;
  };
  const asked = (w, k) => calls.some((c) => c.who === w && c.k === k);

  let pg = await open("member");
  const memberAsked = GATED.filter(([k]) => asked("member", k)).map(([k, p]) => `${k} (${p})`);
  check("member: no background call without its permission", memberAsked.length === 0, memberAsked.join(", "));
  check("member: the metrics and revenue tiles are still asked (they have analytics.view and revenue.view)", asked("member", "GET /api/analytics/admin/metrics") && asked("member", "GET /api/brand-revenue/admin/brands")); // feat/brand-revenue: the shared revenue total
  const early = calls.filter((c) => c.who === "member" && !/me\/access|flags\/me|auth\/me/.test(c.k) && /\/api\/admin\/|\/api\/analytics\/admin|\/api\/offers\/admin|\/api\/organizer\/admin|\/api\/events\/my-events/.test(c.k) && (!accessAt.member || c.at < accessAt.member));
  check("member: nothing asked before their access was known", early.length === 0, early.map((c) => c.k).join(", "));
  check("member: the dashboard opens, no page error", !pg.errs.length && /dashboard|overview/i.test(await pg.evaluate(`document.body.innerText || ""`)), pg.errs.join(" | "));

  pg = await open("legacy");
  const legacyMissing = GATED.filter(([k]) => !asked("legacy", k)).map(([k]) => k);
  check("legacy admin (older server, no /me/access): every background call, as before", legacyMissing.length === 0, legacyMissing.join(", "));
  check("…no page error", !pg.errs.length, pg.errs.join(" | "));

  pg = await open("super");
  const superMissing = GATED.filter(([k]) => !asked("super", k)).map(([k]) => k);
  check("super admin: every background call", superMissing.length === 0, superMissing.join(", "));
  check("…no page error", !pg.errs.length, pg.errs.join(" | "));

  await b.close();
  console.log(bad ? `\n${bad} failed` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
