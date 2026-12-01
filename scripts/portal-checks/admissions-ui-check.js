// node admissions-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Admin → admissions (feat/admissions), against a mock API, at desktop and phone size:
// - the menu item opens the page; the list shows status (an estimate marked "expected (estimate)"), state, fee, last
//   verified; publish only on drafts, archive only on published rows
// - review queue: drafts and a queued edit ("deadline: a → b") with approve / reject; approving makes one call
// - not verified in 30+ days: the official source link opens in a new tab (noopener)
// - the editor (a published row): "send for review"; the import tab: template / dry run / import, import disabled
//   before a dry run
// - nothing is written by opening tabs or the editor; no page scroll sideways; axe-core WCAG 2 A / AA on each tab and
//   the editor; no page or console errors
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep, viewport } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5221, API = Number(process.env.CHECK_API_PORT) || 5222;
const ok = (data) => ({ success: true, data, requestId: "mock" });

const ROW = {
  id: "a1", university: { id: "u1", name: "Universita di Esempio" }, country: "IT", countryName: "Italy", city: "Bologna", intake: "2027/28", call: "first", level: "master", programme: "",
  opens: "2027-01-15", deadline: "2027-03-31", deadlineTime: "13:00", timezone: "Europe/Rome", status: { code: "open", label: "open", daysLeft: 40 }, isEstimate: false,
  fee: { none: false, amount: 30, currency: "EUR" }, english: { tests: [{ test: "IELTS", min: 6 }], moiAccepted: "yes" }, cgpa: [{ min: 2.8, scale: 4, appliesTo: "PK" }],
  extraSteps: [{ kind: "universitaly", url: "https://www.universitaly.it/", deadline: "2027-04-30" }], documents: ["Transcript", "Passport"],
  applyUrl: "https://apply.uni-esempio.it/", sourceUrl: "https://www.uni-esempio.it/admissions", state: "published", lastVerifiedAt: null, isStale: true, pendingChanges: 1, notes: "",
};
const DRAFT = { ...ROW, id: "d1", state: "draft", status: { code: "expected", label: "expected" }, isEstimate: true, intake: "2028/29", pendingChanges: 0 };
const NOFEE = { ...ROW, id: "a2", programme: "A programme with a rather long name that has to wrap on a phone", level: "bachelor", fee: { none: true }, status: { code: "closing_soon", label: "closing soon", daysLeft: 3 }, lastVerifiedAt: new Date().toISOString(), isStale: false, pendingChanges: 0 };
const writes = [];

function handle(method, url, body) {
  const p = url.split("?")[0];
  if (method !== "GET") {
    writes.push({ method, p, body });
    if (/\/changes\/c1\/approve$/.test(p)) return ok({ admission: ROW });
    return ok({});
  }
  if (p === "/api/admin/admissions") return ok({ items: [NOFEE, ROW, DRAFT], total: 3 });
  if (p === "/api/admin/admissions/stale") return ok({ items: [ROW], total: 1, days: 30 });
  if (p === "/api/admin/admissions/review") return ok({ drafts: [DRAFT], changes: [{ id: "c1", admission: ROW, changes: { deadline: { from: "2027-03-31", to: "2027-03-25" } }, source: "editor", note: "" }] });
  if (p === "/api/admin/universities") return ok([{ id: "u1", name: "Universita di Esempio", country: "IT", officialDomains: ["uni-esempio.it"], status: "approved", aliases: [], students: 0 }]);
  if (p === "/api/admin/universities/cities") return ok(["Bologna"]);
  if (p === "/api/admin/universities/countries") return ok([{ code: "PK", count: 200 }, { code: "IT", count: 1 }]);
  return undefined;
}
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  let raw = "";
  q.on("data", (c) => { raw += c; });
  q.on("end", () => {
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
    const out = handle(q.method, q.url, body);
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
  const b = await launch(9491);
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
  const SCREEN = `[data-screen=admin-admissions]`;
  const tab = (re) => ev(`(() => { const t = [...document.querySelectorAll("${SCREEN} [role=tab]")].find((x) => ${re}.test(x.innerText)); if (t) { t.click(); return true; } return false; })()`);
  const buttons = () => ev(`[...document.querySelectorAll("${SCREEN} button")].map((x) => x.getAttribute("aria-label") || x.innerText.trim())`);
  const sideways = () => ev(`document.scrollingElement.scrollWidth - innerWidth`);

  const admin = { _id: "6aecffffffffffffffffffff", id: "6aecffffffffffffffffffff", role: "admin", name: "Ayesha Admin" };
  for (const [label, w, h, mobile] of [["desktop", 1366, 760, false], ["phone", 390, 740, true]]) {
    console.log(`-- ${label} ${w}x${h}`);
    writes.length = 0;
    await viewport(pg, w, h, mobile);
    await go(pg, `http://127.0.0.1:${WEB}/`);
    await ev(`localStorage.setItem("token","mock-token"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(admin)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}/admin`);
    await pg.waitFor(`!!document.querySelector('.tdcp-nav [data-page="admissions"]')`, { label: "the admissions menu item" });
    await ev(`document.querySelector('.tdcp-nav [data-page="admissions"]').click(); true`);
    await pg.waitFor(`!!document.querySelector('${SCREEN} [role=region][aria-label="admissions"] tbody')`, { label: "the list" });
    const list = await ev(`(() => { const t = document.querySelector('${SCREEN} [role=region][aria-label="admissions"]'); return { rows: t.querySelectorAll("tbody tr").length, text: t.innerText }; })()`);
    check(`${label}: three rows with status, state, fee, last verified`, list.rows === 3 && /expected \(estimate\)/.test(list.text) && /closing soon/.test(list.text) && /no fee/.test(list.text) && /30 EUR/.test(list.text) && /never/.test(list.text) && /today/.test(list.text), list.text.slice(0, 300));
    const bs = await buttons();
    check(`${label}: publish only on the draft, archive only on published rows`, bs.filter((x) => /^publish /.test(x)).length === 1 && bs.includes("publish Universita di Esempio 2028/29 first") && bs.filter((x) => /^archive /.test(x)).length === 2, JSON.stringify(bs));
    check(`${label}: an edit waiting for review is shown`, /1 edit waiting for review/.test(list.text));
    check(`${label}: no page scroll sideways (list)`, (await sideways()) <= 0);
    await audit(`${label} list`, SCREEN);

    check(`${label}: review queue tab`, await tab(/review queue/));
    await pg.waitFor(`/deadline: 2027-03-31 → 2027-03-25/.test(document.querySelector('${SCREEN}').innerText)`, { label: "the queued edit" });
    check(`${label}: no page scroll sideways (review)`, (await sideways()) <= 0);
    await audit(`${label} review queue`, SCREEN);
    check(`${label}: nothing written by opening tabs`, writes.length === 0, JSON.stringify(writes));
    await ev(`[...document.querySelectorAll("${SCREEN} button")].find((x) => x.getAttribute("aria-label") === "approve change to Universita di Esempio").click(); true`);
    await pg.waitFor(`${JSON.stringify(writes.length)} >= 0`, { label: "approve" });
    await sleep(500);
    check(`${label}: approve: one call`, writes.length === 1 && writes[0].p === "/api/admin/admissions/changes/c1/approve" && writes[0].method === "POST", JSON.stringify(writes));

    check(`${label}: stale tab`, await tab(/not verified/));
    await pg.waitFor(`!!document.querySelector('${SCREEN} a[href="https://www.uni-esempio.it/admissions"]')`, { label: "the source link" });
    const link = await ev(`(() => { const a = document.querySelector('${SCREEN} a[href="https://www.uni-esempio.it/admissions"]'); return { target: a.target, rel: a.rel }; })()`);
    check(`${label}: the official page opens in a new tab, noopener`, link.target === "_blank" && /noopener/.test(link.rel));
    await audit(`${label} not verified`, SCREEN);

    check(`${label}: import tab`, await tab(/^import/));
    await pg.waitFor(`[...document.querySelectorAll("${SCREEN} button")].some((x) => /check \\(dry run\\)/.test(x.innerText))`, { label: "the import tab" });
    const imp = await ev(`(() => { const bs = [...document.querySelectorAll("${SCREEN} button")].filter((x) => x.getAttribute("role") !== "tab"); const f = (re) => bs.find((x) => re.test(x.innerText.trim())); return { template: !!f(/download template/), dry: f(/check \\(dry run\\)/)?.disabled, imp: f(/^import/)?.disabled }; })()`);
    check(`${label}: template, dry run and import (both disabled without a file)`, imp.template && imp.dry === true && imp.imp === true, JSON.stringify(imp));
    await audit(`${label} import`, SCREEN);

    check(`${label}: back to the list`, await tab(/all admissions/));
    await pg.waitFor(`!!document.querySelector('${SCREEN} [role=region][aria-label="admissions"] tbody')`, { label: "the list again" });
    await ev(`[...document.querySelectorAll("${SCREEN} button")].find((x) => x.getAttribute("aria-label") === "edit Universita di Esempio 2027/28 first").click(); true`);
    await pg.waitFor(`!!document.querySelector(".k-modal")`, { label: "the editor" });
    const ed = await ev(`(() => { const m = document.querySelector(".k-modal"); return { text: m.innerText, uni: m.querySelector("#adm-uni")?.disabled, src: m.querySelector("#adm-src")?.value, send: [...m.querySelectorAll("button")].some((x) => x.innerText.trim() === "send for review") }; })()`);
    check(`${label}: the editor: published → "send for review", university fixed, fields filled`, ed.send && ed.uni === true && ed.src === "https://www.uni-esempio.it/admissions" && /official domains: uni-esempio.it/.test(ed.text), ed.text.slice(0, 200));
    check(`${label}: no page scroll sideways (editor)`, (await sideways()) <= 0);
    await audit(`${label} editor`, ".k-modal");
    check(`${label}: still only the approve call`, writes.length === 1, JSON.stringify(writes));
    await ev(`document.querySelector('.k-modal [aria-label="close"]').click(); true`);
    await sleep(200);
  }
  check("no page or console errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  check("axe: no WCAG 2 A/AA violations", axeTotal === 0);
  await b.close();
  process.exit(bad);
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
