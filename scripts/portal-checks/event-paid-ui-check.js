// node --experimental-websocket event-paid-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Event Creator Phase 3b (flag eventPaidV1), against a mock API that records every call per account:
//   manager: "payments" in the menu; the pending payment; the screenshot opens through the signed link only (an <img>
//     from /api/organizer/proofs/<token>, fetched after the proof-link call); verify posts the decision
//   owner: the editor's price and payment card (price, accounts, refund policy and contact) and the preview's price
//   check-in staff of the same paid workspace: no payments in the menu, and no payments call at all
//   owner: the Organizer Agreement in the price card: read the text, tick, "I accept on behalf of <workspace>"
//   no page errors anywhere
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, go, sleep } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5251, API = Number(process.env.CHECK_API_PORT) || 5253;
const who = (auth) => (/tok-(owner|mgr|staff)/.exec(auth || "") || [])[1] || "-";

const WS = { id: "6ae9aaaaaaaaaaaaaaaa0002", name: "IBA Debating Society", type: "university_society", city: "Karachi", status: "active", verification: { method: "document", documents: 1 } };
const D = "6ae9dddddddddddddddd0002";
const ROW = { id: "6ae9cccccccccccccccc0001", name: "Sara Student", university: "IBA", seats: 1, amount: 1500, method: "easypaisa", transactionId: "TX9911", status: "pending", submittedAt: new Date().toISOString(), hasProof: true, refund: { status: "none" } };
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");
const calls = [];
let accepted = false;
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept,idempotency-key,x-device-id", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  const k = `${q.method} ${q.url.split("?")[0]}`;
  const w = who(q.headers.authorization);
  calls.push({ who: w, k });
  const json = (status, body) => { s.writeHead(status, h); s.end(JSON.stringify(body)); };
  const W = `/api/organizer/workspaces/${WS.id}`;
  if (k.startsWith("GET /api/organizer/proofs/")) {
    if (k !== "GET /api/organizer/proofs/signed.tok") return json(410, { message: "This link has expired" });
    s.writeHead(200, { "content-type": "image/png", "cache-control": "no-store, private", "access-control-allow-origin": "*" });
    return s.end(PNG);
  }
  if (k === "GET /api/app/flags/me") return json(200, {});
  if (k === "GET /api/organizer/me") return json(200, { memberships: [{ role: { owner: "owner", mgr: "manager", staff: "checkin" }[w] || "owner", paid: w !== "staff", draftIds: w === "staff" ? [D] : undefined, workspace: WS }], canApply: true, team: true });
  if (k === "GET /api/organizer/meta") return json(200, { categories: [{ key: "Workshops", name: "Workshops", detailFields: [] }], questionTypes: ["text"], contentRules: [] });
  if (k === `GET ${W}/checkin/events`) return json(200, { items: [], role: "checkin", canUndo: false, canOverride: false });
  if (w === "staff") return json(404, { message: "Not found" });
  const agreement = () => ({ published: true, version: "v1", accepted, acceptedAt: accepted ? new Date().toISOString() : null });
  if (k === `GET ${W}/paid`) return json(200, { caps: { capped: true, maxPrice: 3000, maxSeats: 100, eventsNeeded: 3, completedEvents: 0 }, cap: { maxPrice: 3000, maxSeats: 100, eventsNeeded: 3 }, agreement: agreement() });
  if (k === `GET ${W}/agreement`) return json(200, { ...agreement(), text: ["# Organizer Agreement", "", "1. You collect the money, not tdc."].join("\n"), workspace: WS.name });
  if (k === `POST ${W}/agreement/accept`) { if (w !== "owner") return json(403, { message: "Owner only" }); accepted = true; return json(201, { agreement: agreement() }); }
  if (k === `GET ${W}/events`) return json(200, { items: [{ id: D, title: "Debate Masterclass", price: 1500, status: "approved", published: { live: true, eventStatus: "approved" } }] });
  if (k === `GET ${W}/events/${D}/payments`) return json(200, { items: [ROW], counts: { pending: 1 } });
  if (k === `POST ${W}/events/${D}/payments/${ROW.id}/proof-link`) return json(200, { url: "/api/organizer/proofs/signed.tok", expiresAt: new Date(Date.now() + 300e3).toISOString() });
  if (k === `POST ${W}/events/${D}/payments/${ROW.id}/decide`) return json(200, { payment: { ...ROW, status: "verified" } });
  if (k === `GET ${W}/dashboard`) return json(200, { role: w === "mgr" ? "manager" : "owner", workspace: WS, upcoming: [], inReview: [], activity: [], changesRequested: 0, totals: { registrations: 0, seatsLeft: null } });
  json(200, q.method === "GET" ? {} : { success: true });
}).listen(API);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };
http.createServer((q, s) => {
  let f = path.join(BUILD, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(BUILD, "index.html");
  s.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  require("./serve").send(f, s, API);
}).listen(WEB);

(async () => {
  const b = await launch(9511);
  let bad = 0;
  const check = (name, cond, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? "  (" + String(detail).slice(0, 400) + ")" : ""}`); if (!cond) bad++; };
  const open = async (w, url) => {
    const pg = await b.page();
    pg.errs = [];
    pg.on((m) => { if (m.method === "Runtime.exceptionThrown") pg.errs.push((m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "").split("\n")[0]); });
    await go(pg, `http://127.0.0.1:${WEB}/`);
    const user = { _id: `6ae9ffffffffffffffff00${{ owner: "11", mgr: "12", staff: "13" }[w]}`, name: w, email: `${w}@x.pk`, role: "organizer" };
    await pg.evaluate(`localStorage.setItem("token","tok-${w}"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(user)})); true`);
    await go(pg, `http://127.0.0.1:${WEB}${url}`);
    return pg;
  };
  const hrefs = (pg) => pg.evaluate(`[...document.querySelectorAll("a")].map((a) => a.getAttribute("href")).join(" ")`);

  // manager: payments
  let pg = await open("mgr", "/event-creator/payments");
  let t = "";
  try { t = await pg.waitForText(["payments", "sara student", "tx9911"]); } catch (e) { t = String(e.message); }
  check("manager: the payments page with the pending payment (amount, method, transaction ID)", /PKR 1,500/.test(t) && /Easypaisa/.test(t), t.slice(0, 300));
  check("manager: payments in the menu", ((await hrefs(pg)) || "").includes("/event-creator/payments"));
  check("…no screenshot loaded before asking", (await pg.evaluate(`document.querySelectorAll("img[src*='/proofs/']").length`)) === 0);
  await pg.clickWhen(`[...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "screenshot")`);
  await sleep(1200);
  const img = await pg.evaluate(`(() => { const i = document.querySelector("img[src*='/proofs/']"); return i ? { src: i.getAttribute("src"), w: i.naturalWidth } : null; })()`);
  check("…the screenshot opens through the signed link (and loads)", !!img && /\/api\/organizer\/proofs\/signed\.tok$/.test(img.src) && img.w > 0 && calls.some((c) => c.who === "mgr" && /proof-link$/.test(c.k)), JSON.stringify(img));
  await pg.evaluate(`document.querySelector("[data-kit='modal'] button[aria-label='close']")?.click(); true`);
  await sleep(300);
  await pg.clickWhen(`[...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "verify")`);
  await sleep(800);
  check("manager: verify posts the decision", calls.some((c) => c.who === "mgr" && /payments\/[0-9a-f]+\/decide$/.test(c.k)));
  check("manager: no page error", !pg.errs.length, pg.errs.join(" | "));

  // owner: the editor's price card
  pg = await open("owner", "/event-creator/events/new");
  try { t = await pg.waitForText(["price and payment", "ticket price"]); } catch (e) { t = String(e.message); }
  check("owner: the editor has the price and payment card with the new-organizer cap", /up to PKR 3,000 a ticket and 100 paid seats/.test(t), t.slice(0, 300));
  await pg.evaluate(`(() => { const i = document.querySelector("#e-price"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "1200"); i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await sleep(400);
  t = await pg.evaluate(`document.querySelector("#root").innerText`);
  check("…a price opens the accounts, the required refund policy and contact; the preview shows the price", /add a payment account/.test(t) && /refund policy \(required/.test(t) && /refund contact \(required/.test(t) && /PKR 1,200/.test(t), t.slice(0, 400));
  await pg.clickWhen(`[...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "read and accept the organizer agreement")`);
  try { t = await pg.waitForText(["you collect the money, not tdc"], { scope: "body" }); } catch (e) { t = String(e.message); }
  const btn = `[...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "I accept on behalf of IBA Debating Society")`;
  check("owner: the agreement text, and the accept button is off until the box is ticked", (await pg.evaluate(`${btn}?.disabled === true`)) === true, t.slice(0, 200));
  await pg.evaluate(`(() => { const l = [...document.querySelectorAll("label")].find((x) => /I have read the organizer agreement/.test(x.textContent)); l.click(); return true; })()`);
  await pg.clickWhen(`(${btn}) && !(${btn}).disabled && (${btn})`);
  await sleep(800);
  t = await pg.evaluate(`document.querySelector("#root").innerText`);
  check("…accepted on behalf of the workspace (the card shows it)", calls.some((c) => c.who === "owner" && /agreement\/accept$/.test(c.k)) && /organizer agreement v1 accepted/.test(t), t.slice(0, 300));
  check("owner: no page error", !pg.errs.length, pg.errs.join(" | "));

  // check-in staff of the same (paid) workspace
  pg = await open("staff", "/event-creator/payments");
  await sleep(1500);
  check("staff: no payments in the menu", !(((await hrefs(pg)) || "").includes("/payments")));
  check("staff: no payments call at all", !calls.some((c) => c.who === "staff" && /payments|proof|\/paid$/.test(c.k)), calls.filter((c) => c.who === "staff").map((c) => c.k).join(", "));
  check("staff: no page error", !pg.errs.length, pg.errs.join(" | "));

  await b.close();
  console.log(bad ? `\n${bad} failed` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
