// node breakdown-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Admin → overview: the university / city filter and "students by university and city" (feat/admin-breakdown), against a
// mock API, at desktop and phone size:
// - the filter bar (university, student's city); picking MUET asks /admin/metrics and /admin/breakdown with
//   university=…; the "filtered: MUET" chip; brand figures say "not filtered"; the chip clears it
// - data quality above the table; rows below 5 students show "–"; "since 30 Nov" on offers claimed and AI chat
// - by city (student's city) and by campus city; a CSV button per table
// - the page never scrolls sideways (the wide table scrolls in its card); axe-core WCAG 2 A / AA (filtered, city tab);
//   no page or console errors
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep, viewport } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5219, API = Number(process.env.CHECK_API_PORT) || 5220;

const m = (value, definition = "what this counts") => ({ value, previous: value, change: { delta: 0, pct: 0 }, definition });
const METRICS = (filter) => ({
  range: { preset: "30d", fromDay: "2026-11-01", toDay: "2026-11-30", days: 30 },
  previous: { fromDay: "2026-10-02", toDay: "2026-10-31" },
  exclusions: { deleted: "", test: { configured: true, how: "" } },
  groups: {
    students: { signups: m(filter ? 12 : 300), verified: m(filter ? 40 : 900), active7: m(10), active30: m(20) },
    brands: { approvedBrands: m(120), newlyApproved: m(3), activeOffers: m(400), redemptions: m(filter ? 30 : 640), revenue: { ...m(filter ? 42000 : 910000), unit: "PKR" } },
    loyalty: { members: m(5), visits: m(9), rewardsEarned: m(1), rewardsUsed: m(1) },
    surpriseBox: { boxesListed: m(20), orders: m(8), pickups: m(6), noShows: m(1) },
    careers: { jobs: m(30), applications: m(filter ? 9 : 210), interviews: m(4), hires: m(1) },
    engagement: { posts: m(50), confessions: m(70), pushOpens: m(900) },
  },
  series: { signups: [{ day: "2026-11-29", count: 3 }, { day: "2026-11-30", count: 4 }], redemptions: [{ day: "2026-11-29", count: 9 }, { day: "2026-11-30", count: 12 }] },
  topBrands: [], topUniversities: [], minCohort: 5,
  funnel: { applications: 20, shortlisted: 8, interviews: 4, offers: 1, hires: 1 },
  needsAction: { brandApprovals: 2, studentVerifications: 31, companyVerifications: 0, hireDisputes: null, ratingsReports: 0, failedPushes: 1 },
  users: { student: { active: filter ? 410 : 12850, suspended: 2, includingSuspended: 12852 }, brand: { active: 120 }, employee: { active: 30 }, traveler: { active: 4 }, definition: "" },
  filter,
  notFiltered: filter ? ["approvedBrands", "newlyApproved", "activeOffers", "boxesListed", "jobs", "needsAction"] : [],
});
const COLS = [["students", "students"], ["signups", "new sign-ups"], ["active30", "active (30 days)"], ["offers_claimed", "offers claimed", "30 Nov"], ["redemptions", "discounts redeemed"], ["loyalty_visits", "loyalty visits"], ["box_orders", "surprise box orders"], ["job_applications", "job applications"], ["resume_studio", "Resume Studio", null, "days"], ["confessions_posts", "confessions and posts"], ["ai_chat", "AI chat", "30 Nov", "days"], ["events", "events"]]
  .map(([key, label, since, times]) => ({ key, label, definition: `${label}: what it counts.`, source: "tdc", ...(since ? { since } : {}), times: times || "times" }));
const feats = (n) => Object.fromEntries(COLS.slice(3).map((c, i) => [c.key, { students: Math.max(0, n - i), times: (n - i) * 3 }]));
const nulls = Object.fromEntries(COLS.slice(3).map((c) => [c.key, null]));
const row = (key, label, name, students, bucket = false) => (students >= 5 ? { key, label, name, bucket, suppressed: false, students, signups: Math.round(students / 20), active30: Math.round(students / 3), features: feats(Math.min(40, Math.round(students / 4))) } : { key, label, name, bucket, suppressed: true, students: null, signups: null, active30: null, features: nulls });
const BD = (by, filter) => ({
  by, range: { preset: "30d", from: "2026-11-01", to: "2026-11-30", days: 30 }, filter, minCohort: 5, columns: COLS,
  groupLabel: by === "university" ? "university" : by === "city" ? "student's city" : "campus city",
  rows: by === "university"
    ? [row("u1", "IoBM", "Institute of Business Management", 1200), row("u2", "MUET", "Mehran University of Engineering & Technology", 410), row("u3", "NED", "NED University of Engineering & Technology", 380), row("u4", "KU", "University of Karachi", 3), row("unmatched", "unmatched names", "unmatched names", 140, true), row("none", "none", "none", 60, true)]
    : by === "city" ? [row("Karachi", "Karachi", "Karachi", 6100), row("Hyderabad", "Hyderabad", "Hyderabad", 900), row("Lahore", "Lahore", "Lahore", 700), row("Skardu", "Skardu", "Skardu", 2), row("karachi_old_default", "Karachi (old default, unconfirmed)", "Karachi (old default, unconfirmed)", 3100, true), row("not_set", "not set", "not set", 220, true), row("other", "other", "other", 80, true)]
      : [row("Karachi", "Karachi", "Karachi", 8100), row("Jamshoro", "Jamshoro", "Jamshoro", 410), row("not_set", "not set", "not set", 200, true)],
  unplaced: filter ? null : { label: "can't be placed (account deleted since, or not a student)", features: { ...Object.fromEntries(COLS.slice(3).map((c) => [c.key, 0])), redemptions: 3, confessions_posts: 2 } },
  totals: { students: 12850, signups: 300, active30: 4200, features: feats(300) },
  quality: { students: 12850, universityNone: 60, universityUnmatched: 140, cityNotSet: 220, cityOther: 80, cityOldDefault: 3100, otherCities: [{ raw: "Dubai", count: 12 }, { raw: "Riyadh", count: 6 }], definitions: { universityNone: "no university on the account.", universityUnmatched: "an old typed name not matched yet.", cityNotSet: "no city.", cityOther: "not on the app's list.", cityOldDefault: "the old automatic Karachi, never confirmed." } },
  cached: false,
});
const asked = [];
function handle(method, url) {
  const [p, qs] = url.split("?");
  if (method !== "GET") return { success: true };
  const q = Object.fromEntries(new URLSearchParams(qs || ""));
  if (p === "/api/analytics/admin/metrics") { asked.push(`metrics ${qs || ""}`); return { success: true, data: METRICS(q.university ? { university: q.university, city: q.city || null, label: "MUET", students: 410 } : null) }; }
  if (p === "/api/analytics/admin/breakdown") { asked.push(`breakdown ${qs || ""}`); return { success: true, data: BD(q.by || "university", q.university ? { university: q.university, label: "MUET", students: 410 } : null) }; }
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
  const b = await launch(9441);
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
    const v = await ev(`(async () => { const r = await axe.run(document.querySelector('[data-screen="admin-overview"]') || document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })); })()`);
    axeTotal += v.length;
    console.log(`axe ${label}: ${v.length ? v.map((x) => `${x.impact} ${x.id} (${x.nodes}) ${x.targets.join(" ; ")}`).join("\n    ") : "no WCAG 2 A/AA violations"}`);
  };
  const SCREEN = '[data-screen="admin-overview"]';
  const admin = { _id: "6aecffffffffffffffffffff", id: "6aecffffffffffffffffffff", role: "admin", name: "Ayesha Admin" };
  const pick = (label, value) => ev(`(() => { const s = document.querySelector('${SCREEN} select[aria-label="${label}"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  const click = (re) => ev(`(() => { const b = [...document.querySelectorAll('${SCREEN} button')].find((x) => ${re}.test((x.getAttribute("aria-label") || x.innerText).trim())); if (b) { b.click(); return true; } return false; })()`);

  for (const [label, w, h, mobile] of [["desktop", 1366, 860, false], ["phone", 390, 800, true]]) {
    console.log(`-- ${label} ${w}x${h}`);
    asked.length = 0;
    await viewport(pg, w, h, mobile);
    await go(pg, `http://127.0.0.1:${WEB}/`);
    await ev(`localStorage.setItem("token","mock-token"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(admin)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}/admin`);
    await pg.waitFor(`!!document.querySelector('.tdcp-nav [data-page="business_overview"]')`, { label: "the overview menu item" });
    await ev(`document.querySelector('.tdcp-nav [data-page="business_overview"]').click(); true`);
    await pg.waitFor(`!!document.querySelector('${SCREEN} table.am-breakdown') && document.querySelectorAll('${SCREEN} select[aria-label="filter by university"] option').length > 3`, { label: "the breakdown and the filter options" });
    await sleep(600);
    const base = await ev(`(() => {
      const root = document.querySelector('${SCREEN}');
      const sec = root.querySelector('[data-section="breakdown"]');
      const q = sec.querySelector('[data-section="quality"]'), t = sec.querySelector("table.am-breakdown");
      return { qualityFirst: !!(q && t && (q.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)), quality: [...q.querySelectorAll("[data-quality]")].map((li) => li.innerText.replace(/\\s+/g, " ").trim()),
        ku: t.querySelector('[data-row="u4"]')?.innerText.replace(/\\s+/g, " ").trim(), since: (t.querySelector("thead").innerText.match(/since 30 Nov/g) || []).length,
        sideways: document.scrollingElement.scrollWidth - innerWidth, csv: !!sec.querySelector('button[aria-label="export students by university as csv"]') };
    })()`);
    check(`${label}: data quality above the table (no university 60, unmatched 140, city not set 220, other 80, old default 3,100)`, base.qualityFirst && base.quality.length === 5 && /140/.test(base.quality[1]) && /3,100/.test(base.quality[4]), JSON.stringify(base.quality));
    check(`${label}: KU (3 students) shows – only`, base.ku && !/\d/.test(base.ku.replace(/^KU/, "")), base.ku);
    check(`${label}: "since 30 Nov" on offers claimed and AI chat; a CSV button`, base.since === 2 && base.csv);
    check(`${label}: no page scroll sideways (the table scrolls in its card)`, base.sideways <= 0, String(base.sideways));
    // filter by MUET
    await pick("filter by university", "u2");
    await pg.waitFor(`/filtered: MUET/.test(document.querySelector('${SCREEN}').innerText)`, { label: "the chip" });
    await sleep(500);
    check(`${label}: picking MUET asks the metrics and the breakdown with university=u2`, asked.some((a) => /^metrics .*university=u2/.test(a)) && asked.some((a) => /^breakdown .*university=u2/.test(a)), asked.slice(-4).join(" | "));
    const f = await ev(`(() => { const root = document.querySelector('${SCREEN}'); return { brands: root.querySelector('[data-kpi="approvedBrands"]').innerText, scope: root.querySelector(".am-scope").innerText, needs: !!root.querySelector("#am-needs") && /not filtered: everything waiting/.test(root.innerText) }; })()`);
    check(`${label}: brand figures and "needs your action" say not filtered; the scope line says only MUET (410 students)`, /not filtered \(about brands, not students\)/.test(f.brands) && f.needs && /only MUET \(410 students\)/.test(f.scope), JSON.stringify(f));
    await audit(`${label} overview filtered`);
    // by city, then campus city
    await click(/^by city$/);
    await pg.waitFor(`!!document.querySelector('${SCREEN} table[aria-label="students by student\\'s city"]')`, { label: "the city table" });
    const city = await ev(`[...document.querySelectorAll('${SCREEN} table.am-breakdown tbody tr')].map((r) => r.querySelector("th").innerText.trim())`);
    check(`${label}: by student's city: Karachi first, buckets last (old default, not set, other)`, city[0] === "Karachi" && city.slice(-3).join("|") === "Karachi (old default, unconfirmed)|not set|other", city.join("|"));
    await audit(`${label} by city`);
    await click(/^by campus city$/);
    await pg.waitFor(`!!document.querySelector('${SCREEN} table[aria-label="students by campus city"]')`, { label: "the campus city table" });
    check(`${label}: by campus city asks by=campus_city`, asked.some((a) => /^breakdown .*by=campus_city/.test(a)));
    // clear
    await click(/^clear the filter/);
    await pg.waitFor(`!/filtered: MUET/.test(document.querySelector('${SCREEN}').innerText)`, { label: "the chip cleared" });
    check(`${label}: the chip clears the filter`, /^metrics (?!.*university)/.test(asked[asked.length - 1] && asked.filter((a) => a.startsWith("metrics")).slice(-1)[0]), asked.filter((a) => a.startsWith("metrics")).slice(-1)[0]);
  }
  check("no page or console errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  check("axe: no WCAG 2 A/AA violations", axeTotal === 0);
  await b.close();
  process.exit(bad);
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
