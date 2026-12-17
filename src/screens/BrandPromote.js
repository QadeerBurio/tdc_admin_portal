// BrandPromote.js — "promote my offer" (push targeting phase 3, flag brandPromoteV1 for the brand; the menu item and
// this page show only when it's on: GET /api/app/flags/me). An approved brand with an active offer asks tdc for one
// push about that offer: cities and / or universities (the server's lists), a date (tomorrow to 30 days), a live count
// ("under 50" below the floor), the fixed text as a preview (no free text: tdc may adjust it), submit. One request
// every 14 days. Below: its requests with their status, the reason when declined, cancel while waiting, and the
// results once sent (counts only: sent, opened, claims within 72 h; hidden under 50). The server checks everything.
// Layout (push campaigns redesign): the form left, the phone preview (Android + iPhone, the fixed text) sticky right;
// one column under 960px. Each request: a status pill, a plain status line, a small timeline (asked → tdc review →
// sent) and big numbers once sent.
import CampusExcluded from "../portal/CampusExcluded"; // feat/university-rules
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, DateInput, EmptyState, Facts, Field, MultiSelect, PageHeader, Pill, Select, toast, confirmDialog } from "../portal/kit";
import { BigNumbers, PhonePreview, SkeletonRows, cutText, pct } from "./pushUi";
import brandPromoteApi from "../services/brandPromoteApi";
import useFlagsMe from "../portal/useFlagsMe";

export const STATUS = { pending: ["waiting for review", "orange"], approved: ["approved", "green"], declined: ["declined", "red"], cancelled: ["cancelled", "sand"] };
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const DAYS_AHEAD = 30;
// today in Karachi (YYYY-MM-DD) and a date n days on
export const karachiToday = (now = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
export const addDays = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dateText = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" }) : "");
/** "about 1,200 students" / "under 50 students" / "" */
export const countText = (c) => (!c ? "" : c.reachable != null ? `about ${fmt(c.reachable)} students` : `under ${c.under || 50} students`);

function PushPreview({ template }) {
  const t = template?.title || ""; const b = template?.body || "";
  return (
    <div data-testid="promote-preview">
      <PhonePreview android={{ title: cutText(t, 40), body: cutText(b, 48) }} ios={{ title: cutText(t, 45), body: cutText(b, 110) }} testIds={{ android: "promote-android", ios: "promote-ios" }}
        note={template ? "how the push reads (tdc may adjust the text before sending)" : "pick an offer to see the push."} />
    </div>
  );
}

function Results({ results }) {
  if (!results) return null;
  if (results.sent == null) return <p className="k-hint">results show once at least {results.under || 50} students got the push.</p>;
  return <BigNumbers items={[["sent", fmt(results.sent)], ["opened", fmt(results.opened)], ["open rate", pct(results.opened, results.sent)], ["claimed the offer within 72 hours", fmt(results.claims)]]} />;
}

// asked → tdc review → sent (declined / cancelled: stops at the review)
function RequestTimeline({ r }) {
  const sent = r.status === "approved" && r.results?.status === "sent";
  const stopped = r.status === "declined" || r.status === "cancelled";
  const at = r.status === "pending" ? 1 : r.status === "approved" ? (sent ? 3 : 2) : 1;
  return (
    <ol className="pc-timeline" aria-label="request status">
      {["asked", "tdc review", "sent"].map((s, i) => {
        const cls = stopped ? (i < at ? "done" : i === at ? "stop" : "") : i < at ? "done" : i === at ? "now" : "";
        return <li key={s} className={cls} aria-current={!stopped && i === at ? "step" : undefined}><span className="pc-dot" aria-hidden="true" /><span>{stopped && i === at ? "not sent" : s}</span></li>;
      })}
    </ol>
  );
}
const statusLine = (r) => (r.status === "pending" ? `tdc is checking it. the decision shows here before ${r.date}.`
  : r.status === "approved" ? (r.results?.status === "sent" ? "sent. the numbers below are counts only." : `approved: it goes out on ${r.date}, around noon (Karachi).`)
    : r.status === "declined" ? "tdc said no this time. the reason is below." : r.status === "cancelled" ? "you cancelled this request." : "");

function Request({ r, onCancel, busy }) {
  const [label, tone] = STATUS[r.status] || [r.status, "sand"];
  const where = [...(r.cities || []), ...(r.universities || [])].join(", ");
  return (
    <Card title={r.offerTitle || "your offer"} action={<Pill tone={tone}>{label}</Pill>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <RequestTimeline r={r} />
        <p className="pc-status-line" style={{ margin: 0 }}>{statusLine(r)}</p>
        {r.status === "declined" && r.declineReason && <div className="k-note bad" role="note">declined: {r.declineReason}</div>}
        {r.status === "approved" && <Results results={r.results} />}
        <Facts rows={[["date", r.date], ["where", where], ["push", `${r.title} — ${r.body}`], ["students when asked", countText(r.reachable)]]} />
        {r.status === "pending" && <div><Button variant="secondary" loading={busy} onClick={() => onCancel(r)}>cancel request</Button></div>}
      </div>
    </Card>
  );
}

export default function BrandPromote() {
  const liveFlags = useFlagsMe(); // refreshed on focus: no reload after a flag change
  const enabled = liveFlags ? !!liveFlags.brandPromoteV1 : null;
  const [opts, setOpts] = useState(null);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ offerId: "", cities: [], universityIds: [], date: "" });
  const [count, setCount] = useState(null);
  const [counting, setCounting] = useState(false);
  const [busy, setBusy] = useState("");
  const seq = useRef(0);

  const load = useCallback(() => Promise.all([brandPromoteApi.options(), brandPromoteApi.list()])
    .then(([o, l]) => { setOpts(o); setItems(l.items || []); setError(null); setForm((f) => (f.offerId || !o.offers?.length ? f : { ...f, offerId: o.offers[0]._id })); })
    .catch((e) => setError(e.message)), []);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  // the live count (debounced; the newest answer wins)
  useEffect(() => {
    if (!enabled || (!form.cities.length && !form.universityIds.length)) { setCount(null); return undefined; }
    const n = ++seq.current;
    setCounting(true);
    const t = setTimeout(() => {
      brandPromoteApi.count({ cities: form.cities, universityIds: form.universityIds })
        .then((c) => { if (n === seq.current) setCount(c); })
        .catch(() => { if (n === seq.current) setCount(null); })
        .finally(() => { if (n === seq.current) setCounting(false); });
    }, 400);
    return () => clearTimeout(t);
  }, [enabled, form.cities, form.universityIds]);

  const today = karachiToday();
  const min = addDays(today, 1);
  const max = addDays(today, DAYS_AHEAD);
  const offer = useMemo(() => (opts?.offers || []).find((o) => o._id === form.offerId) || null, [opts, form.offerId]);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  if (enabled === null) return <SkeletonRows rows={4} label="loading" />;
  if (!enabled) return <div className="tdcp-card tdcp-empty">promote my offer isn't on for your account yet.</div>;
  if (error && !opts) return <div className="k-note bad">{error}</div>;
  if (!opts || !items) return <SkeletonRows rows={4} label="loading your offers" />;

  const blocked = !opts.approved ? "only an approved brand can ask for a promotion."
    : !opts.offers?.length ? "add an active offer first: the push is about one of your offers."
      : opts.nextAt ? `one request every 14 days. you can ask again from ${dateText(opts.nextAt)}.` : "";
  const why = blocked || (!offer ? "pick an offer." : !form.cities.length && !form.universityIds.length ? "pick at least one city or university."
    : !form.date || form.date < min || form.date > max ? "pick a date from tomorrow to 30 days on." : "");

  const submit = async () => {
    setBusy("submit");
    try {
      await brandPromoteApi.create({ offerId: form.offerId, cities: form.cities, universityIds: form.universityIds, date: form.date });
      toast("request sent. tdc reviews it before the date.", "ok");
      setForm((f) => ({ ...f, cities: [], universityIds: [], date: "" }));
      await load();
    } catch (e) { toast(e.message, "bad"); } finally { setBusy(""); }
  };
  const cancel = async (r) => {
    if (!(await confirmDialog("cancel this request? it still counts as your request for these 14 days."))) return;
    setBusy(`cancel:${r._id}`);
    try { await brandPromoteApi.cancel(r._id); toast("request cancelled.", "ok"); await load(); } catch (e) { toast(e.message, "bad"); } finally { setBusy(""); }
  };

  return (
    <>
      <PageHeader title="promote my offer" sub="ask tdc to send one push about your offer to students in the cities or universities you pick. one request every 14 days." />
      <div className={blocked ? "pc-layout solo" : "pc-layout"}>
      <div className="pc-main">
      <Card title="new request" icon="megaphone" tone="purple">
        {blocked ? <div className="k-note" role="note">{blocked}</div> : (
          <div style={{ display: "grid", gap: 12 }}>
            <Field label="offer" htmlFor="bp-offer">
              <Select id="bp-offer" value={form.offerId} onChange={(e) => set("offerId")(e.target.value)}>
                {opts.offers.map((o) => <option key={o._id} value={o._id}>{o.title}{o.discount ? ` (${o.discount}% off)` : ""}</option>)}
              </Select>
            </Field>
            <Field label="cities" htmlFor="bp-cities">
              <MultiSelect id="bp-cities" options={(opts.cities || []).map((c) => ({ value: c, label: c }))} value={form.cities} onChange={set("cities")} placeholder="pick cities…" />
            </Field>
            <Field label="universities" htmlFor="bp-unis">
              <MultiSelect id="bp-unis" options={(opts.universities || []).map((u) => ({ value: u._id, label: u.name }))} value={form.universityIds} onChange={set("universityIds")} placeholder="pick universities…" />
            </Field>
            <Field label="date" hint="from tomorrow to 30 days on; sent around noon (Karachi)" htmlFor="bp-date">
              <DateInput id="bp-date" min={min} max={max} value={form.date} onChange={(e) => set("date")(e.target.value)} />
            </Field>
            <div className="pc-countbox">
              <p className="pc-status-line" style={{ margin: 0, fontWeight: 700 }} aria-live="polite" data-testid="promote-count">
                {counting ? "counting…" : count ? `${countText(count)} can get this push.` : "pick cities or universities to see how many students it reaches."}
              </p>
              <CampusExcluded group="discounts" universityIds={form.universityIds} />
            </div>
            {why && <p className="k-hint" style={{ margin: 0 }}>{why}</p>}
            <div><Button icon="send" disabled={!!why} loading={busy === "submit"} onClick={submit}>send request</Button></div>
          </div>
        )}
      </Card>
      </div>
      {!blocked && <aside className="pc-side" aria-label="phone preview"><PushPreview template={offer?.template} /></aside>}
      </div>
      <h3 style={{ margin: "20px 0 8px" }}>your requests</h3>
      {items.length === 0 ? <EmptyState icon="megaphone" title="no requests yet" text="your requests and their results show here." /> : (
        <div style={{ display: "grid", gap: 12 }}>
          {items.map((r) => <Request key={r._id} r={r} busy={busy === `cancel:${r._id}`} onCancel={cancel} />)}
        </div>
      )}
    </>
  );
}
