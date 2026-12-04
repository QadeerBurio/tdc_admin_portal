// node --experimental-websocket event-team-ui-check.js <buildDir>    (or: node scripts/portal-checks/run.js)
// Event Creator Phase 3a (flag eventTeamV1), against a mock API that records every call per account:
//   check-in staff on a phone (390×844): /event-creator lands on check-in; the counter; a typed code → the big
//     green result; no registrations, export, team or settings in the menu, and none of those calls made
//   owner: the team page (invite form), the registrations page's export button, the check-in menu item
//   signed out: the invitation link's page (workspace, role, the sign-up form)
//   no page errors anywhere
const http = require("http");
const fs = require("fs");
const path = require("path");
const { launch, viewport, go, sleep } = require("./cdp");
const BUILD = path.resolve(process.argv[2]);
const WEB = Number(process.env.CHECK_WEB_PORT) || 5241, API = Number(process.env.CHECK_API_PORT) || 5243;
const who = (auth) => (/tok-(owner|staff)/.exec(auth || "") || [])[1] || "-";

const WS = { id: "6ae9aaaaaaaaaaaaaaaa0001", name: "IBA Debating Society", type: "university_society", city: "Karachi", status: "active", verification: { method: "document", documents: 1 } };
const EV = { draftId: "6ae9dddddddddddddddd0001", eventId: "6ae9eeeeeeeeeeeeeeee0001", title: "Debate Night", date: "Sat 6 Dec", startAt: new Date(Date.now() + 3600e3).toISOString(), endAt: new Date(Date.now() + 4 * 3600e3).toISOString(), status: "approved", open: true, window: { opensAt: new Date(Date.now() - 2 * 3600e3).toISOString(), closesAt: new Date(Date.now() + 10 * 3600e3).toISOString() }, checkedIn: 3, registered: 40 };
const calls = [];
http.createServer((q, s) => {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept,idempotency-key,x-device-id", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS", "content-type": "application/json" };
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  const k = `${q.method} ${q.url.split("?")[0]}`;
  const w = who(q.headers.authorization);
  calls.push({ who: w, k });
  const json = (status, body) => { s.writeHead(status, h); s.end(JSON.stringify(body)); };
  const W = `/api/organizer/workspaces/${WS.id}`;
  if (k === "GET /api/app/flags/me") return json(200, {});
  if (k === "GET /api/organizer/me") return json(200, { memberships: [w === "staff" ? { role: "checkin", draftIds: [EV.draftId], workspace: WS } : { role: "owner", workspace: { ...WS, contact: { email: "s@x.pk", phone: "" }, notificationPrefs: { reviewEmails: true, registrationDigest: true, dailySummary: false } } }], canApply: true, team: true });
  if (k === "GET /api/organizer/meta") return json(200, { categories: [{ name: "Workshops" }] });
  if (k === `GET ${W}/checkin/events`) return json(200, { items: [EV], role: w === "staff" ? "checkin" : "owner", canUndo: w !== "staff", canOverride: w === "owner" });
  if (k === `GET ${W}/checkin/events/${EV.draftId}`) return json(200, { event: EV, canUndo: w !== "staff", canOverride: w === "owner" });
  if (k === `POST ${W}/checkin/events/${EV.draftId}/scan`) return json(200, { result: "valid", ticket: { name: "Sara Student", university: "IBA", seat: 1, seats: 1, tier: null, code: "TDC-AAAA-2222" }, checkedInAt: new Date().toISOString(), checkedIn: 4, registered: 40 });
  if (w === "staff") return json(404, { message: "Not found" }); // staff: everything else is someone else's
  if (k === `GET ${W}/team`) return json(200, { members: [{ id: "m1", userId: "u1", name: "Manny Manager", email: "manny@x.pk", role: "manager", draftIds: [] }], invites: [], limit: 20 });
  if (k === `GET ${W}/events`) return json(200, { items: [{ id: EV.draftId, title: "Debate Night", status: "approved", published: { live: true, eventStatus: "approved" } }] });
  if (k === `GET ${W}/events/${EV.draftId}/registrations`) return json(200, { items: [], questions: [], page: 1, pages: 1, total: 0 });
  if (k === `GET ${W}/events/${EV.draftId}/stats`) return json(200, { views: 10, registrations: 0, seatsLeft: null });
  if (k === `GET ${W}/dashboard`) return json(200, { role: "owner", workspace: WS, upcoming: [], inReview: [], activity: [], changesRequested: 0, totals: { registrations: 0, seatsLeft: null } });
  if (k === "GET /api/organizer/invites/" + "t".repeat(43)) return json(200, { invite: { workspace: WS.name, role: "checkin", email: "newbie@x.pk", expiresAt: new Date(Date.now() + 6 * 86400e3).toISOString() }, hasAccount: false });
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
  const b = await launch(9501);
  let bad = 0;
  const check = (name, cond, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? "  (" + String(detail).slice(0, 400) + ")" : ""}`); if (!cond) bad++; };
  const text = (pg) => pg.evaluate(`document.querySelector("#root")?.innerText || ""`);
  const open = async (w, url, phone = false) => {
    const pg = await b.page();
    pg.errs = [];
    pg.on((m) => { if (m.method === "Runtime.exceptionThrown") pg.errs.push((m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "").split("\n")[0]); });
    if (phone) await viewport(pg, 390, 844);
    await go(pg, `http://127.0.0.1:${WEB}/`);
    if (w) {
      const user = { _id: w === "staff" ? "6ae9ffffffffffffffff0001" : "6ae9ffffffffffffffff0002", name: w, email: `${w}@x.pk`, role: "organizer" };
      await pg.evaluate(`localStorage.setItem("token","tok-${w}"); localStorage.setItem("user", JSON.stringify(${JSON.stringify(user)})); true`);
    } else await pg.evaluate(`localStorage.clear(); true`);
    await go(pg, `http://127.0.0.1:${WEB}${url}`);
    return pg;
  };

  // check-in staff, on a phone
  let pg = await open("staff", "/event-creator", true);
  let t = "";
  try { t = await pg.waitForText(["check-in", "debate night", "checked in"]); } catch (e) { t = String(e.message); }
  check("staff: /event-creator opens check-in with the event and the counter", /3\s*\/\s*40 checked in/i.test(t) && /check-in/.test(await pg.evaluate("location.pathname")), t.slice(0, 300));
  await pg.evaluate(`(() => { const i = document.querySelector('input[aria-label="ticket code"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "TDC-AAAA-2222"); i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await pg.clickWhen(`[...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "check in")`);
  try { t = await pg.waitForText(["valid: let them in", "sara student"]); } catch (e) { t = String(e.message); }
  check("staff: a typed code → the big green result and the counter moves", /4\s*\/\s*40 checked in/i.test(t), t.slice(0, 300));
  const bg = await pg.evaluate(`getComputedStyle(document.querySelector("[data-result='valid']")).backgroundColor`);
  check("…in green", /rgb\(31, 157, 85\)/.test(bg), bg);
  const wide = await pg.evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
  check("…fits a phone screen (no sideways scroll)", wide === true);
  const menu = (await pg.evaluate(`[...document.querySelectorAll("nav a, aside a")].map((a) => a.getAttribute("href")).join(" ")`)) || "";
  check("staff: the menu has only check-in (no registrations, team, settings)", !/registrations|\/team|settings|events\/new/.test(menu), menu);
  check("staff: only check-in calls (no registrations, export, team or dashboard)", !calls.some((c) => c.who === "staff" && !/\/checkin\/|\/organizer\/me$|flags\/me$/.test(c.k)), calls.filter((c) => c.who === "staff").map((c) => c.k).join(", "));
  await pg.evaluate(`history.pushState({}, "", "/event-creator/registrations"); dispatchEvent(new PopStateEvent("popstate")); true`);
  await sleep(800);
  check("staff: /event-creator/registrations goes back to check-in", /check-in/.test(await pg.evaluate("location.pathname")));
  check("staff: no page error", !pg.errs.length, pg.errs.join(" | "));

  // owner
  pg = await open("owner", "/event-creator/team");
  try { t = await pg.waitForText(["invite someone", "manny manager", "send invitation"]); } catch (e) { t = String(e.message); }
  check("owner: the team page with its members and the invite form", /manager/i.test(t), t.slice(0, 300));
  const ownerMenu = (await pg.evaluate(`[...document.querySelectorAll("a")].map((a) => a.getAttribute("href")).join(" ")`)) || "";
  check("owner: check-in and team in the menu", ownerMenu.includes("/event-creator/check-in") && ownerMenu.includes("/event-creator/team"), ownerMenu);
  await go(pg, `http://127.0.0.1:${WEB}/event-creator/registrations`);
  try { t = await pg.waitForText(["registrations", "export csv"]); } catch (e) { t = String(e.message); }
  check("owner: registrations has the export button", /export csv/i.test(t), t.slice(0, 300));
  check("owner: no page error", !pg.errs.length, pg.errs.join(" | "));

  // signed out: the invitation link
  pg = await open(null, `/event-creator/invite/${"t".repeat(43)}`, true);
  try { t = await pg.waitForText(["join ibA debating society", "check-in staff", "make an account and join"]); } catch (e) { t = String(e.message); }
  check("signed out: the invitation page (workspace, role, sign-up with the invited e-mail)", /newbie@x\.pk/.test(t), t.slice(0, 300));
  check("…no page error", !pg.errs.length, pg.errs.join(" | "));

  await b.close();
  console.log(bad ? `\n${bad} failed` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
