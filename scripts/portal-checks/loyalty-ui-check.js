// node --experimental-websocket loyalty-ui-check.js <buildDir>
// Serves the portal build (built with REACT_APP_API_URL=http://127.0.0.1:5197) and a mock API on 5197,
// signs in by seeding localStorage, and loads the loyalty screens in headless Chrome: rendered text,
// page errors, console errors, and which API calls were made.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5196, API = Number(process.env.CHECK_API_PORT) || 5197; // run.js gives each check its own ports when they run side by side

const B = "6ae9aaaaaaaaaaaaaaaaaaaa", S = "6ae9bbbbbbbbbbbbbbbbbbbb", O = "6ae9cccccccccccccccccccc";
const program = { id: "6ae9dddddddddddddddddddd", brand: B, status: "active", version: 3, tiers: [{ name: "Member", minVisit: 1, maxVisit: 5, discountPct: 15 }, { name: "Regular", minVisit: 6, maxVisit: null, discountPct: 25 }], maxDiscountPct: 25, brandMaxDiscountPct: 25, adminMaxDiscountPct: null, eligibleOfferIds: [], branchIds: [], maxVisitsPerDay: 1, resetMonths: 12, terms: "one visit a day counts", startsAt: null, endsAt: null };
const loyaltyQuote = { applies: true, tierName: "Member", discountPct: 15, visits: 2, nextVisitNumber: 3, nextTier: { name: "Regular", minVisit: 6, discountPct: 25 }, visitsBeforeNextTier: 3, countsAsVisit: true };
const ok = (data) => ({ success: true, data, requestId: "mock" });
const routes = {
  "GET /api/app/flags/me": { metaEvents: false, loyaltyV2: true },
  "GET /api/loyalty/programs/mine": ok(program),
  "GET /api/loyalty/brands/me/analytics": ok({ program, verifiedVisits: 42, members: 17, repeatCustomers: 9, reversals: 1, creditsNotCounted: 3, uniqueStudents: 17, tierCounts: { Member: 14, Regular: 3 } }),
  "GET /api/branches/my-branches": { success: true, branches: [{ _id: "6ae9eeeeeeeeeeeeeeeeeeee", name: "Clifton", city: "Karachi" }] },
  "GET /api/offers/my-offers": [{ _id: O, title: "Alpha 20%", discountPercentage: 20, createdAt: new Date().toISOString(), isInStore: true }],
  "GET /api/offers/pending-scans": [{ studentId: S, name: "Sana", rollNo: "21K-1", universityName: "SZABIST", offerId: O, offerTitle: "Alpha 20%", discountPercentage: 15, offerDiscountPercentage: 20, scannedAt: new Date().toISOString(), status: "pending", loyalty: loyaltyQuote }],
  "GET /api/offers/claimed-users": [{ _id: S, name: "Sana", rollNo: "21K-1", universityName: "SZABIST", offerId: O, offerTitle: "Alpha 20%", discountPercentage: 20 }],
  "POST /api/loyalty/quotes": ok({ ...loyaltyQuote, discountPercentage: 15 }),
  // members tab (fix/loyalty-visits): no name, phone or e-mail
  "GET /api/loyalty/brands/me/members": ok({ filter: "all", mode: "reward", totals: { members: 2, visitsThisMonth: 5, rewardsEarned: 3, rewardsUsed: 1 }, members: [
    { studentId: S, label: "tdc verified user", university: "NED University", visits: 1, visitsNeeded: 2, rewardsEarned: 2, rewardsUsed: 1, rewardReady: false, lastVisitAt: "2026-11-10T10:00:00Z" },
    { studentId: "6ae9bbbbbbbbbbbbbbbbbbbc", label: "tdc verified user", university: "SZABIST", visits: 2, visitsNeeded: 2, rewardsEarned: 1, rewardsUsed: 0, rewardReady: true, lastVisitAt: "2026-11-12T10:00:00Z" },
  ] }),
  "GET /api/loyalty/admin/ledger": ok({ rows: [
    { id: "r1", type: "CREDIT", visitsDelta: 1, redemptionId: "x1", brand: B, brandName: "Alpha Cafe", student: S, studentName: "Sana", source: "redeem-payment", reason: "", visitNumber: 3, tierName: "Member", discountPct: 15, billAmount: 1000, savedAmount: 150, reversed: false, at: new Date().toISOString() },
    { id: "r2", type: "CREDIT", visitsDelta: 0, redemptionId: "x2", brand: B, brandName: "Alpha Cafe", student: S, studentName: "Sana", source: "redeem-payment", reason: "daily-limit", visitNumber: null, tierName: "Member", discountPct: 15, reversed: false, at: new Date().toISOString() },
    { id: "r3", type: "REVERSAL", visitsDelta: -1, redemptionId: "x0", brand: B, brandName: "Alpha Cafe", student: S, studentName: "Sana", source: "admin", reason: "refund: order returned", actorName: "admin", reversed: false, at: new Date().toISOString() },
  ] }),
};
const calls = []; const urls = [];
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  const key = `${q.method} ${q.url.split("?")[0]}`;
  calls.push(key); urls.push(q.url);
  const body = routes[key];
  s.writeHead(200, h);
  s.end(JSON.stringify(body !== undefined ? body : (q.method === "GET" ? [] : { success: true })));
}).listen(API);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };
http.createServer((q, s) => {
  let f = path.join(BUILD, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(BUILD, "index.html");
  s.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  require("./serve").send(f, s, API); // the build, with this check's mock API port
}).listen(WEB);

(async () => {
  const b = await launch(9342);
  let bad = 0;
  const visit = async (who, p, expect) => {
    const pg = await b.page();
    const errs = [];
    await pg.s("Log.enable");
    pg.on((m) => {
      if (m.method === "Runtime.exceptionThrown") errs.push("exception: " + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "").split("\n")[0]);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errs.push("console.error: " + m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
      if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errs.push("log: " + m.params.entry.text.slice(0, 160));
    });
    await go(pg, `http://127.0.0.1:${WEB}/`);
    await pg.evaluate(`localStorage.setItem("token","mock-token"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(who)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}${p}`);
    // the page is ready when it shows what this visit expects (or, with nothing listed, any content) and its
    // requests have settled: no fixed wait (a busy machine is slower, a quiet one faster)
    try {
      if (expect.length) await pg.waitForText(expect, { timeout: 25000 });
      else await pg.waitFor(`(document.getElementById("root")?.innerText || "").trim().length >= 20`, { timeout: 25000, label: `${p} to render` });
    } catch (e) { errs.push(String(e.message)); }
    await pg.idle();
    const text = await pg.evaluate(`document.getElementById("root")?.innerText || ""`);
    const missing = expect.filter((t) => !text.toLowerCase().includes(t.toLowerCase()));
    if (missing.length || errs.length || text.trim().length < 20) bad = 1;
    console.log(`${who.role} ${p}: ${text.trim().length} chars; ${missing.length ? "MISSING " + missing.join(" | ") : "all expected text present"}`);
    errs.forEach((e) => console.log("    " + e));
    if (!errs.length) console.log("    no page errors, no console errors");
    return pg;
  };
  const brand = { _id: B, id: B, role: "brand", name: "Alpha", brandName: "Alpha Cafe" };
  const admin = { _id: "6ae9ffffffffffffffffffff", id: "6ae9ffffffffffffffffffff", role: "admin", name: "admin" };
  await visit(brand, "/loyalty", ["loyalty", "verified visits", "42", "repeat customers", "Member", "Regular", "visits 1–5: 15%", "visit 6 onward: 25%", "members by tier", "on"]);
  // the members tab: totals, one row per student ("tdc verified user · university"), visits / needed, filters
  {
    const mp = await visit(brand, "/loyalty", ["members", "program", "max visits counted per day"]);
    await mp.clickWhen(`[...document.querySelectorAll("[role=tab]")].find((e) => e.innerText.trim().toLowerCase() === "members")`, { label: "the members tab" });
    const mt = await mp.waitForText(["visits this month", "export csv"], { scope: '[data-testid="loyalty-members"]', timeout: 20000 }).catch(() => "");
    await mp.idle();
    const wantM = ["visits this month", "rewards earned", "rewards used", "tdc verified user · NED University", "1 / 2", "reward ready", "export csv"];
    const missM = wantM.filter((w) => !mt.toLowerCase().includes(w.toLowerCase()));
    const leak = /sana|@|0300/i.test(mt);
    if (missM.length || leak) bad = 1;
    console.log(`brand members tab: ${missM.length ? "MISSING " + missM.join(" | ") : "totals, rows and export shown"}${leak ? "; LEAK: a name or contact detail" : "; no name or contact detail"}`);
    await mp.clickWhen(`[...document.querySelectorAll('[data-testid="loyalty-members"] button')].find((e) => e.innerText.trim().toLowerCase() === "reward ready")`, { label: "the 'reward ready' filter" });
    // the filtered request reaches the mock server (waited for, up to 15 s)
    const askedNow = () => urls.some((u) => u.startsWith("/api/loyalty/brands/me/members") && u.includes("filter=reward-ready"));
    for (let i = 0; i < 150 && !askedNow(); i++) await sleep(100);
    const asked = askedNow();
    if (!asked) bad = 1;
    console.log(`members filter "reward ready": ${asked ? "asked the server with filter=reward-ready" : "MISSING the filtered request"}`);
  }
  await visit(brand, "/home", ["loyalty"]); // the menu item for a pilot brand
  await visit(brand, "/verifyclaim", ["15%", "loyalty: Member · visit 3", "3 more visits to 25%"]);
  const pg = await visit(admin, "/admin", ["loyalty exceptions"]);
  // open the admin page from the menu (the item appears once the admin menu's availability calls answer)
  await pg.clickWhen(`document.querySelector('.tdcp-nav [data-page="loyalty_exceptions"]')`, { timeout: 25000, label: "'loyalty exceptions' in the admin menu" });
  const want = ["credited", "didn't count", "reversal", "refund: order returned", "reverse", "cap a brand's maximum discount"];
  const t = await pg.waitForText(want, { timeout: 25000 }).catch(() => pg.evaluate(`document.getElementById("root")?.innerText || ""`));
  await pg.idle();
  const miss = want.filter((w) => !t.toLowerCase().includes(w.toLowerCase()));
  if (miss.length) bad = 1;
  console.log(`admin loyalty exceptions page: ${miss.length ? "MISSING " + miss.join(" | ") : "all expected text present"}`);
  // the reverse dialog: the button stays disabled without a reason
  await pg.clickWhen(`[...document.querySelectorAll("button")].find((e) => e.innerText.trim().toLowerCase() === "reverse")`, { label: "a 'reverse' button" });
  await pg.waitFor(`[...document.querySelectorAll("button")].some((e) => e.innerText.trim().toLowerCase() === "reverse visit")`, { timeout: 15000, label: "the reverse dialog" }).catch(() => {});
  const dlg = await pg.evaluate(`(() => { const btn = [...document.querySelectorAll("button")].find((e) => e.innerText.trim().toLowerCase() === "reverse visit"); return { open: !!btn, disabled: btn ? btn.disabled : null }; })()`);
  if (!dlg.open || dlg.disabled !== true) bad = 1;
  console.log(`reverse dialog: open ${dlg.open}, "reverse visit" disabled without a reason: ${dlg.disabled}`);
  console.log("API calls: " + [...new Set(calls)].filter((c) => /loyalty|flags/.test(c)).join(", "));
  b.close();
  process.exit(bad);
})().catch((e) => { console.error("FATAL", e.message); process.exit(2); });
