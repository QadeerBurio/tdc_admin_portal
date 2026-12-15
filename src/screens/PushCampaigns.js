// src/screens/PushCampaigns.js — push targeting phase 2 (flag pushTargeting; permission push.send): push campaigns.
// List → editor → results. The editor: a saved audience or filters with a live count (debounced, the category's
// switch counted), the category, title and message with placeholder chips ({first_name} {university} {city}) and
// their limits (65 / 178), the screen it opens (the server's list), "also add to inbox", the Android / iOS preview,
// "send test to me", then submit → (another admin approves over 1,000) → send now or schedule (Karachi time) →
// pause / resume / cancel. Results: counts only, CSV download. The server checks everything again.
// Phase 3: a "brand requests" tab (BrandRequests.js): brands' "promote my offer" requests; an approved one is a campaign
// here marked "brand request".
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pushCampaignsApi } from "../services/api";
import { Button, Card, Checkbox, DateInput, EmptyState, Facts, Field, Input, PageHeader, Pill, Select, Table, Tabs, Textarea, toast } from "../portal/kit";
import BrandRequests from "./BrandRequests";

export const CATEGORY_LABELS = { dealsNearMe: "deals near you", myCampus: "your campus", events: "events", rewards: "rewards", tdcNews: "tdc news" };
export const STATUS = {
  draft: ["draft", "sand"], pending_approval: ["waiting for approval", "orange"], approved: ["approved", "green"],
  scheduled: ["scheduled", "blue"], sending: ["sending", "sky"], paused: ["paused", "yellow"],
  sent: ["sent", "green"], cancelled: ["cancelled", "red"], failed: ["failed", "red"],
};
const TITLE_MAX = 65;
const BODY_MAX = 178;
const FALLBACK = { first_name: "there", university: "your campus", city: "your city" };
const SAMPLE = { first_name: "Ayesha", university: "LUMS", city: "Lahore" };
const TOKEN = /\{([a-z_]+)(?:\|([^{}]{0,30}))?\}/g;
/** the same rendering as the server (services/push/campaigns.js): a value, else the {x|fallback}, else the default */
export const renderText = (text, values = {}) => String(text || "").replace(TOKEN, (m, k, fb) => (k in FALLBACK ? values[k] || (fb && fb.trim()) || FALLBACK[k] : m));
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const previewOf = (title, body) => {
  const t = renderText(title, SAMPLE); const b = renderText(body, SAMPLE);
  return { android: { title: cut(t, 40), body: cut(b, 48) }, ios: { title: cut(t, 45), body: cut(b, 110) } };
};
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const errText = (e) => e?.response?.data?.message || "something went wrong. try again.";
// now in Karachi as the datetime-local value (the earliest a schedule may be)
const karachiNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date()).replace(" ", "T");

const EMPTY = { name: "", category: "dealsNearMe", title: "", body: "", deepLink: { route: "Home", params: {} }, alsoInbox: false, audience: { savedAudienceId: null, filters: {} } };
const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

function StatusPill({ status }) {
  const [label, tone] = STATUS[status] || [status, "sand"];
  return <Pill tone={tone}>{label}</Pill>;
}

// ── the filters an admin can set here (the server checks them: services/push/audience.clean) ──
function Filters({ filters, onChange }) {
  const set = (k, v) => { const f = { ...filters }; if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete f[k]; else f[k] = v; onChange(f); };
  const tri = (k) => (filters[k] === true ? "yes" : filters[k] === false ? "no" : "");
  const triSet = (k) => (e) => set(k, e.target.value === "yes" ? true : e.target.value === "no" ? false : undefined);
  return (
    <div className="k-grid-2" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
      <Field label="cities" hint="comma-separated, e.g. Lahore, Karachi" htmlFor="pc-cities">
        <Input id="pc-cities" value={(filters.cities || []).join(", ")} onChange={(e) => set("cities", splitList(e.target.value))} />
      </Field>
      <Field label="gender" htmlFor="pc-gender">
        <Select id="pc-gender" value={(filters.genders || [])[0] || ""} onChange={(e) => set("genders", e.target.value ? [e.target.value] : undefined)}>
          <option value="">everyone</option><option value="Female">female</option><option value="Male">male</option>
        </Select>
      </Field>
      <Field label="active in the last (days)" htmlFor="pc-active">
        <Input id="pc-active" type="number" min={1} max={365} value={filters.activeWithinDays || ""} onChange={(e) => set("activeWithinDays", e.target.value ? Number(e.target.value) : undefined)} />
      </Field>
      <Field label="signed up in the last (days)" htmlFor="pc-new">
        <Input id="pc-new" type="number" min={1} max={365} value={filters.newWithinDays || ""} onChange={(e) => set("newWithinDays", e.target.value ? Number(e.target.value) : undefined)} />
      </Field>
      {[["verified", "verified"], ["claimed", "claimed a discount"], ["hasEventTicket", "has an event ticket"], ["appliedToJob", "applied to a job"]].map(([k, label]) => (
        <Field key={k} label={label} htmlFor={`pc-${k}`}>
          <Select id={`pc-${k}`} value={tri(k)} onChange={triSet(k)}><option value="">any</option><option value="yes">yes</option><option value="no">no</option></Select>
        </Field>
      ))}
      <Checkbox label="leave out anyone who already got a push today" checked={filters.excludePushedToday === true} onChange={(e) => set("excludePushedToday", e.target.checked || undefined)} />
    </div>
  );
}

function Preview({ title, body }) {
  const p = previewOf(title, body);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }} aria-label="preview">
      {[["android", "Android"], ["ios", "iOS"]].map(([k, label]) => (
        <div key={k} className="k-card pad" data-testid={`preview-${k}`} style={{ background: "#F7F3EE" }}>
          <div className="k-hint">{label}, collapsed (about what a phone shows)</div>
          <strong style={{ display: "block", marginTop: 6 }}>{p[k].title || "title"}</strong>
          <span>{p[k].body || "message"}</span>
        </div>
      ))}
    </div>
  );
}

function Editor({ campaign, links, audiences, onSaved, onBack, onResults }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, ...(campaign || {}), audience: { ...EMPTY.audience, ...(campaign?.audience || {}) }, deepLink: { ...EMPTY.deepLink, ...(campaign?.deepLink || {}) } }));
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState("");
  const [when, setWhen] = useState(campaign?.scheduleAtKarachi ? campaign.scheduleAtKarachi.replace(" ", "T") : "");
  const focused = useRef("body");
  const id = campaign?._id;
  const status = campaign?.status || "draft";
  const editable = ["draft", "pending_approval", "approved", "scheduled"].includes(status);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const link = (links?.items || []).find((d) => d.route === form.deepLink.route) || null;

  // the live count: ~600 ms after the audience or the category stops changing
  const savedFilters = form.audience.savedAudienceId ? (audiences.find((a) => a._id === form.audience.savedAudienceId)?.filters || {}) : form.audience.filters;
  const countKey = JSON.stringify([savedFilters, form.category]);
  useEffect(() => {
    let live = true;
    setCount((c) => (c ? { ...c, loading: true } : { loading: true }));
    const t = setTimeout(() => {
      pushCampaignsApi.count(savedFilters, form.category)
        .then((n) => { if (live) setCount(n); })
        .catch((e) => { if (live) setCount({ error: errText(e) }); });
    }, 600);
    return () => { live = false; clearTimeout(t); };
  }, [countKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const insert = (key) => {
    const field = focused.current === "title" ? "title" : "body";
    set({ [field]: `${form[field]}${form[field] && !/\s$/.test(form[field]) ? " " : ""}{${key}}` });
  };
  const body = () => ({
    name: form.name, category: form.category, title: form.title, body: form.body, alsoInbox: form.alsoInbox,
    deepLink: { route: form.deepLink.route, params: link?.param && form.deepLink.params?.[link.param] ? { [link.param]: form.deepLink.params[link.param] } : {} },
    audience: form.audience.savedAudienceId ? { savedAudienceId: form.audience.savedAudienceId } : { filters: form.audience.filters },
  });
  const run = async (what, fn, done) => {
    setBusy(what);
    try { const r = await fn(); if (done) toast(done); onSaved(r && r._id ? r : null); return r; } catch (e) { toast(errText(e), "bad"); return null; } finally { setBusy(""); }
  };
  const save = () => run("save", () => (id ? pushCampaignsApi.update(id, body()) : pushCampaignsApi.create(body())), "saved");
  const act = (action, extra, done) => run(action, () => pushCampaignsApi.action(id, action, extra), done);

  const over = count && count.reachable > (links?.approvalOver || 1000);
  return (
    <>
      <PageHeader title={id ? form.name || "campaign" : "new push campaign"} sub={id ? <StatusPill status={status} /> : "a push to the students you pick"}
        actions={<><Button variant="ghost" onClick={onBack}>back to campaigns</Button>{id && ["sending", "paused", "sent", "cancelled"].includes(status) && <Button variant="ghost" onClick={() => onResults(campaign)}>results</Button>}</>} />
      {status !== "draft" && editable && <div className="k-note">changing anything puts this campaign back to draft: it is counted and approved again.</div>}
      <Card title="who">
        <Field label="campaign name" htmlFor="pc-name"><Input id="pc-name" value={form.name} maxLength={80} disabled={!editable} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="audience" htmlFor="pc-aud">
          <Select id="pc-aud" value={form.audience.savedAudienceId || ""} disabled={!editable} onChange={(e) => set({ audience: { savedAudienceId: e.target.value || null, filters: form.audience.filters } })}>
            <option value="">build filters here</option>
            {audiences.map((a) => <option key={a._id} value={a._id}>saved: {a.name}</option>)}
          </Select>
        </Field>
        {!form.audience.savedAudienceId && editable && <Filters filters={form.audience.filters || {}} onChange={(f) => set({ audience: { savedAudienceId: null, filters: f } })} />}
        <Field label="category (students can turn each one off)" htmlFor="pc-cat">
          <Select id="pc-cat" value={form.category} disabled={!editable} onChange={(e) => set({ category: e.target.value })}>
            {Object.entries(CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <div role="status" aria-live="polite" data-testid="live-count">
          {!count || count.loading ? <span className="k-hint">counting…</span>
            : count.error ? <span className="k-error">{count.error}</span>
            : <><strong>{fmt(count.reachable)}</strong> reachable of {fmt(count.total)} students
              {count.notReachable && <span className="k-hint"> · no phone {fmt(count.notReachable.noToken)} · old app {fmt(count.notReachable.otherProject)} · notifications off {fmt(count.notReachable.pushOff)} · category off {fmt(count.notReachable.categoryOff)} · had enough today {fmt(count.notReachable.overCap)}</span>}
              {over && <div className="k-note">over {fmt(links?.approvalOver || 1000)} students: another admin has to approve it.</div>}</>}
        </div>
      </Card>

      <Card title="what">
        <Field label={`title (${form.title.length}/${TITLE_MAX})`} htmlFor="pc-title" error={form.title.length > TITLE_MAX ? `at most ${TITLE_MAX} characters` : null}>
          <Input id="pc-title" value={form.title} disabled={!editable} onFocus={() => { focused.current = "title"; }} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label={`message (${form.body.length}/${BODY_MAX})`} htmlFor="pc-body" error={form.body.length > BODY_MAX ? `at most ${BODY_MAX} characters` : null}>
          <Textarea id="pc-body" rows={3} value={form.body} disabled={!editable} onFocus={() => { focused.current = "body"; }} onChange={(e) => set({ body: e.target.value })} />
        </Field>
        {editable && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span className="k-hint">add:</span>
            {Object.keys(FALLBACK).map((k) => <Button key={k} size="sm" variant="ghost" onClick={() => insert(k)}>{`{${k}}`}</Button>)}
            <span className="k-hint">missing → "{FALLBACK.first_name}", "{FALLBACK.university}", "{FALLBACK.city}"; your own: {"{first_name|friend}"}</span>
          </div>
        )}
        <Field label="opens" htmlFor="pc-link">
          <Select id="pc-link" value={form.deepLink.route} disabled={!editable} onChange={(e) => set({ deepLink: { route: e.target.value, params: {} } })}>
            {(links?.items || [{ route: "Home", label: "home" }]).map((d) => <option key={d.route} value={d.route}>{d.label}</option>)}
          </Select>
        </Field>
        {link?.param && (
          <Field label={`${link.param}${link.optional ? " (optional)" : ""}`} htmlFor="pc-param">
            <Input id="pc-param" value={form.deepLink.params?.[link.param] || ""} disabled={!editable} onChange={(e) => set({ deepLink: { route: form.deepLink.route, params: { [link.param]: e.target.value.trim() } } })} />
          </Field>
        )}
        <Checkbox label="also add to their inbox" checked={form.alsoInbox} disabled={!editable} onChange={(e) => set({ alsoInbox: e.target.checked })} />
        <Preview title={form.title} body={form.body} />
      </Card>

      <Card title="send">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          {editable && <Button loading={busy === "save"} onClick={save}>{id ? "save changes" : "save draft"}</Button>}
          {id && <Button variant="ghost" loading={busy === "test"} onClick={() => run("test", () => pushCampaignsApi.test(id).then((r) => { toast(r.sent ? "test sent to your phone" : "the test didn't reach your phone: open the tdc app signed in as you and allow notifications", r.sent ? "ok" : "bad"); return null; }))}>send test to me</Button>}
          {id && status === "draft" && <Button loading={busy === "submit"} onClick={() => act("submit", {}, "submitted")}>submit</Button>}
          {id && status === "draft" && <Button variant="danger" loading={busy === "delete"} onClick={() => run("delete", async () => { await pushCampaignsApi.remove(id); onBack(); return null; }, "deleted")}>delete draft</Button>}
          {id && status === "pending_approval" && <Button loading={busy === "approve"} onClick={() => act("approve", {}, "approved")}>approve</Button>}
          {id && status === "approved" && <Button loading={busy === "send"} onClick={() => act("send", { scheduleAt: null }, "sending")}>send now</Button>}
          {id && ["approved", "scheduled"].includes(status) && (
            <>
              <Field label="schedule (Karachi time)" htmlFor="pc-when" style={{ marginBottom: 0 }}>
                <DateInput id="pc-when" withTime min={karachiNow()} value={when} onChange={(e) => setWhen(e.target.value)} />
              </Field>
              <Button variant="ghost" disabled={!when} loading={busy === "schedule"} onClick={() => run("schedule", () => pushCampaignsApi.action(id, status === "scheduled" ? "reschedule" : "send", { scheduleAt: when }), "scheduled")}>{status === "scheduled" ? "reschedule" : "schedule"}</Button>
            </>
          )}
          {id && status === "sending" && <Button variant="ghost" loading={busy === "pause"} onClick={() => act("pause", {}, "paused")}>pause</Button>}
          {id && status === "paused" && <Button loading={busy === "resume"} onClick={() => act("resume", {}, "sending again")}>resume</Button>}
          {id && ["pending_approval", "approved", "scheduled", "sending", "paused"].includes(status) && <Button variant="danger" loading={busy === "cancel"} onClick={() => act("cancel", {}, "cancelled")}>cancel campaign</Button>}
        </div>
        {campaign?.scheduleAtKarachi && <p className="k-hint">scheduled for {campaign.scheduleAtKarachi} Karachi time.</p>}
        {campaign?.waitUntil && status === "sending" && <p className="k-hint">quiet hours: goes on in the morning.</p>}
        {id && <Facts rows={[["reachable when submitted", campaign.reachableAtSubmit == null ? "" : fmt(campaign.reachableAtSubmit)], ["needs a second admin", campaign.approval?.required ? "yes" : "no"], ["sent so far", fmt(campaign.counts?.sent)]]} />}
      </Card>
    </>
  );
}

function Results({ campaign, onBack }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    pushCampaignsApi.results(campaign._id).then((x) => { if (live) setR(x); }).catch((e) => { if (live) setError(errText(e)); });
    return () => { live = false; };
  }, [campaign._id]);
  const download = async () => {
    try {
      const blob = await pushCampaignsApi.resultsCsv(campaign._id);
      const url = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob], { type: "text/csv" }));
      const a = document.createElement("a"); a.href = url; a.download = `push-campaign-results.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { toast(errText(e), "bad"); }
  };
  const groups = (rows) => <Table label="groups" minWidth={400} rows={rows || []} rowKey={(g) => g.name} columns={[{ key: "name", label: "name" }, { key: "students", label: "students", render: (g) => fmt(g.students) }, { key: "opened", label: "opened", render: (g) => fmt(g.opened) }]} empty={<EmptyState title="nothing sent yet" />} />;
  return (
    <>
      <PageHeader title={`${campaign.name}: results`} sub="counts only. groups under 5 students are in “other”." actions={<><Button variant="ghost" onClick={onBack}>back</Button><Button onClick={download}>download CSV</Button></>} />
      {error ? <div className="k-note bad">{error}</div> : !r ? <p className="k-hint">loading…</p> : (
        <>
          <Card title="delivery">
            <Facts rows={[["targeted", fmt(r.targeted)], ["sent", fmt(r.sent)], ["delivered", fmt(r.delivered)], ["opened", fmt(r.opened)], ["failed", fmt(r.failed)], ["added to inbox", fmt(r.inbox)],
              ...Object.entries(r.skipped || {}).map(([k, v]) => [`skipped: ${k.replace(/_/g, " ")}`, fmt(v)])]} />
          </Card>
          <Card title="within 48 hours">
            <Facts rows={[["opened the app", fmt(r.actions48h?.appOpen)], ["claimed a deal", fmt(r.actions48h?.dealClaim)], ["claimed a reward", fmt(r.actions48h?.rewardClaim)], ["registered for an event", fmt(r.actions48h?.eventRegistration)], ["applied to a job", fmt(r.actions48h?.jobApplication)], ["did any of these", fmt(r.actions48h?.any)]]} />
          </Card>
          <Card title="by university">{groups(r.byUniversity)}</Card>
          <Card title="by city">{groups(r.byCity)}</Card>
        </>
      )}
    </>
  );
}

export default function PushCampaigns() {
  const [view, setView] = useState({ kind: "list" });
  const [tab, setTab] = useState("campaigns");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [links, setLinks] = useState(null);
  const [audiences, setAudiences] = useState([]);
  const load = useCallback(() => {
    setError(null);
    return pushCampaignsApi.list().then((r) => setItems(r.items || [])).catch((e) => setError(errText(e)));
  }, []);
  useEffect(() => {
    load();
    pushCampaignsApi.deepLinks().then(setLinks).catch(() => setLinks(null));
    pushCampaignsApi.audiences().then((r) => setAudiences(r.items || [])).catch(() => setAudiences([]));
  }, [load]);
  const columns = useMemo(() => [
    { key: "name", label: "campaign", render: (c) => <>{c.name}{c.source === "brand_request" && <> <Pill tone="purple">brand request</Pill></>}</> },
    { key: "status", label: "status", render: (c) => <StatusPill status={c.status} /> },
    { key: "category", label: "category", render: (c) => CATEGORY_LABELS[c.category] || c.category },
    { key: "reach", label: "reachable", render: (c) => (c.reachableAtSubmit == null ? "–" : fmt(c.reachableAtSubmit)) },
    { key: "sent", label: "sent", render: (c) => fmt(c.counts?.sent) },
    { key: "when", label: "scheduled (Karachi)", render: (c) => c.scheduleAtKarachi || "–" },
  ], []);

  if (view.kind === "edit") {
    return <Editor key={view.campaign?._id || "new"} campaign={view.campaign} links={links} audiences={audiences}
      onSaved={(c) => { load(); if (c) setView({ kind: "edit", campaign: c }); }} onBack={() => { load(); setView({ kind: "list" }); }} onResults={(c) => setView({ kind: "results", campaign: c })} />;
  }
  if (view.kind === "results") return <Results campaign={view.campaign} onBack={() => setView({ kind: "edit", campaign: view.campaign })} />;
  return (
    <>
      <PageHeader title="push campaigns" sub="pick students, write the push, preview it, send now or later." actions={tab === "campaigns" && <Button onClick={() => setView({ kind: "edit", campaign: null })}>new campaign</Button>} />
      <Tabs label="push campaigns" value={tab} onChange={(t) => { setTab(t); if (t === "campaigns") load(); }} tabs={[{ id: "campaigns", label: "campaigns" }, { id: "brand_requests", label: "brand requests" }]} />
      {tab === "brand_requests" ? <BrandRequests /> : error ? <div className="k-note bad">{error}</div> : (
        <Table label="push campaigns" rows={items || []} loading={!items} columns={columns} onRowClick={(c) => setView({ kind: "edit", campaign: c })}
          empty={<EmptyState icon="bell" title="no campaigns yet" text="start one with “new campaign”." />} />
      )}
    </>
  );
}
