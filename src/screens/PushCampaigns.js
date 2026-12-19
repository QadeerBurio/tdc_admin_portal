// src/screens/PushCampaigns.js — push targeting phase 2 (flag pushTargeting; permission push.send): push campaigns.
// List → editor → results. The server checks everything again; this page only shows and asks.
//   list     4 numbers (sent this week, opened this week, scheduled, to approve), tabs (campaigns = all / drafts /
//            scheduled / sent / brand requests), search by name, a table (status, audience size, category, the screen
//            it opens, the Karachi time, opened %), skeleton rows while loading, an empty state with "new campaign".
//            Opened % comes from the results endpoint, read only for campaigns started in the last 7 days.
//   editor   2 columns (steps left, sticky phone preview right; 1 column under 960px): 1 audience (a saved audience
//            or filters: city chips, university picker, more filters folded; the live count, debounced, with a
//            warning at 0 and over 1,000 = another admin approves) → 2 message (title / message with counters that turn
//            orange near the limit and red over it; placeholder chips {first_name} {university} {city}) → 3 where it
//            opens (the server's list) → 4 review & send (a summary, then submit / approve / send now / schedule in
//            Karachi time / pause / resume / cancel; submit, send now and cancel ask first). A status timeline on top.
//   results  sent / opened / open %, delivery and 48-hour actions, bar charts by city and university (counts only,
//            groups under 5 students in "other"), CSV download.
// Phase 3: a "brand requests" tab (BrandRequests.js): brands' "promote my offer" requests; an approved one is a campaign
// here marked "brand request".
import CampusExcluded from "../portal/CampusExcluded"; // feat/university-rules
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pushCampaignsApi } from "../services/api";
import { Button, Card, Checkbox, DateInput, EmptyState, Facts, Field, Input, PageHeader, Pill, SearchInput, Select, StatCard, Table, Tabs, Textarea, toast, confirmDialog } from "../portal/kit";
import BrandRequests from "./BrandRequests";
import UniversitySearch from "./UniversitySearch";
import { BarChart, CountLabel, PhonePreview, SkeletonRows, StatusTimeline, StepCard, charCount, cutText, fmt, pct } from "./pushUi";

// feat/university-rules: a campaign's category → the feature group a university rule can switch off (server: utils/featureGroups.js CAMPAIGN_GROUP)
const CAMPAIGN_GROUP = { dealsNearMe: "discounts", events: "events", rewards: "rewards" };
export const CATEGORY_LABELS = { dealsNearMe: "deals near you", myCampus: "your campus", events: "events", rewards: "rewards", tdcNews: "tdc news" };
export const STATUS = {
  draft: ["draft", "sand"], pending_approval: ["waiting for approval", "orange"], approved: ["approved", "green"],
  scheduled: ["scheduled", "blue"], sending: ["sending", "sky"], paused: ["paused", "yellow"],
  sent: ["sent", "green"], cancelled: ["cancelled", "red"], failed: ["failed", "red"],
};
const TITLE_MAX = 65;
const BODY_MAX = 178;
const APPROVAL_OVER = 1000;
const FALLBACK = { first_name: "there", university: "your campus", city: "your city" };
const SAMPLE = { first_name: "Ayesha", university: "LUMS", city: "Lahore" };
const TOKEN = /\{([a-z_]+)(?:\|([^{}]{0,30}))?\}/g;
const QUICK_CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad"];
/** the same rendering as the server (services/push/campaigns.js): a value, else the {x|fallback}, else the default */
export const renderText = (text, values = {}) => String(text || "").replace(TOKEN, (m, k, fb) => (k in FALLBACK ? values[k] || (fb && fb.trim()) || FALLBACK[k] : m));
export const previewOf = (title, body) => {
  const t = renderText(title, SAMPLE); const b = renderText(body, SAMPLE);
  return { android: { title: cutText(t, 40), body: cutText(b, 48) }, ios: { title: cutText(t, 45), body: cutText(b, 110) } };
};
// the server's words when it has them, else plain ones
const errText = (e) => e?.response?.data?.message || (e?.response ? "the server said no. try again in a moment." : "couldn't reach the server. check your connection and try again.");
const KARACHI = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
// now in Karachi as the datetime-local value (the earliest a schedule may be)
const karachiNow = () => KARACHI.format(new Date()).replace(" ", "T");
const karachiText = (iso) => (iso ? KARACHI.format(new Date(iso)) : "");
const WEEK = 7 * 24 * 3600e3;
const startedThisWeek = (c, now = Date.now()) => !!c.startedAt && now - new Date(c.startedAt).getTime() < WEEK;

const EMPTY = { name: "", category: "dealsNearMe", title: "", body: "", deepLink: { route: "Home", params: {} }, alsoInbox: false, important: false, audience: { savedAudienceId: null, filters: {} } };
const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

function StatusPill({ status }) {
  const [label, tone] = STATUS[status] || [status, "sand"];
  return <Pill tone={tone}>{label}</Pill>;
}

// feat/push-university-type: the university's type (server: filters.universityTypes)
const UNI_TYPES = [["university", "universities"], ["college", "colleges"], ["school", "schools"]];
const UNI_TYPE_WORD = Object.fromEntries(UNI_TYPES);

// ── step 1: the filters an admin can set here (the server checks them: services/push/audience.clean) ──
function Filters({ filters, onChange }) {
  const [picking, setPicking] = useState(false);
  const [names, setNames] = useState({}); // university id → name (picked here)
  const set = (k, v) => { const f = { ...filters }; if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete f[k]; else f[k] = v; onChange(f); };
  const tri = (k) => (filters[k] === true ? "yes" : filters[k] === false ? "no" : "");
  const triSet = (k) => (e) => set(k, e.target.value === "yes" ? true : e.target.value === "no" ? false : undefined);
  const cities = filters.cities || [];
  const unis = filters.universityIds || [];
  const types = filters.universityTypes || [];
  const moreCount = ["genders", "activeWithinDays", "newWithinDays", "verified", "claimed", "hasEventTicket", "appliedToJob", "excludePushedToday"].filter((k) => filters[k] !== undefined).length;
  return (
    <>
      <Field label="cities" hint="comma-separated, e.g. Lahore, Karachi. empty = every city" htmlFor="pc-cities">
        <Input id="pc-cities" value={cities.join(", ")} onChange={(e) => set("cities", splitList(e.target.value))} />
      </Field>
      <div className="pc-chips" role="group" aria-label="cities picked">
        {cities.map((c) => <span key={c} className="pc-chip">{c}<button type="button" aria-label={`remove ${c}`} onClick={() => set("cities", cities.filter((x) => x !== c))}>×</button></span>)}
        {QUICK_CITIES.filter((c) => !cities.some((x) => x.toLowerCase() === c.toLowerCase())).map((c) => (
          <Button key={c} size="sm" variant="secondary" aria-label={`add ${c}`} onClick={() => set("cities", [...cities, c])}>+ {c}</Button>
        ))}
      </div>
      <div>
        <div className="k-label" style={{ marginBottom: 6 }}>universities</div>
        <div className="pc-chips" role="group" aria-label="universities picked">
          {unis.map((id) => <span key={id} className="pc-chip">{names[id] || "a saved university"}<button type="button" aria-label={`remove ${names[id] || "university"}`} onClick={() => set("universityIds", unis.filter((x) => x !== id))}>×</button></span>)}
          {!unis.length && <span className="k-hint">every university</span>}
          <Button size="sm" variant="secondary" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>{picking ? "done" : "add a university"}</Button>
        </div>
        {picking && (
          <div style={{ marginTop: 8 }}>
            <UniversitySearch id="pc-add-uni" label="find a university" value={null} onChange={(u) => {
              if (!u?.id || unis.includes(u.id)) return;
              setNames((n) => ({ ...n, [u.id]: u.name }));
              set("universityIds", [...unis, u.id]);
            }} />
          </div>
        )}
      </div>
      <div>
        <div className="k-label" id="pc-types-label" style={{ marginBottom: 6 }}>type of place</div>
        <div className="pc-chips" role="group" aria-labelledby="pc-types-label">
          {UNI_TYPES.map(([t, label]) => (
            <Button key={t} size="sm" variant={types.includes(t) ? "primary" : "secondary"} aria-pressed={types.includes(t)}
              onClick={() => set("universityTypes", types.includes(t) ? types.filter((x) => x !== t) : [...types, t])}>{label}</Button>
          ))}
          {!types.length && <span className="k-hint">every type</span>}
        </div>
      </div>
      <details className="pc-more">
        <summary>more filters{moreCount ? ` (${moreCount} on)` : ""}</summary>
        <div className="pc-two">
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
        </div>
        <Checkbox label="leave out anyone who already got a push today" checked={filters.excludePushedToday === true} onChange={(e) => set("excludePushedToday", e.target.checked || undefined)} />
      </details>
    </>
  );
}

/** the live count: big "about N students", the breakdown, a warning at 0 and over the approval line */
function LiveCount({ count, over }) {
  return (
    <div className="pc-countbox" role="status" aria-live="polite" data-testid="live-count">
      {!count || count.loading ? <span className="k-hint">counting…</span>
        : count.error ? <span className="k-error">{count.error}</span>
        : <>
          <div className="pc-bigcount">about {fmt(count.reachable)} students<span className="pc-bigcount-sub">can get this push right now</span></div>
          <span className="k-hint">{fmt(count.reachable)} reachable of {fmt(count.total)} students{count.notReachable ? ` · no phone ${fmt(count.notReachable.noToken)} · old app ${fmt(count.notReachable.otherProject)} · notifications off ${fmt(count.notReachable.pushOff)} · category off ${fmt(count.notReachable.categoryOff)} · had enough today ${fmt(count.notReachable.overCap)}` : ""}</span>
          {count.reachable === 0 && <div className="k-note bad" role="note">nobody can get this push with these filters. widen the audience.</div>}
          {count.untyped?.students > 0 && (
            <div className="k-note warn" role="note" data-testid="untyped-warning">
              {fmt(count.untyped.students)} student{count.untyped.students === 1 ? " is" : "s are"} left out: {count.untyped.universities === 1 ? "their university has" : `their ${fmt(count.untyped.universities)} universities have`} no type yet. set the types on the universities page to include them.
            </div>
          )}
          {over > 0 && <div className="k-note warn" role="note">over {fmt(over)} students: another admin has to approve it.</div>}
        </>}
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
  const approvalOver = links?.approvalOver || APPROVAL_OVER;

  // the live count: ~600 ms after the audience or the category stops changing
  const saved = form.audience.savedAudienceId ? audiences.find((a) => a._id === form.audience.savedAudienceId) || null : null;
  const savedFilters = form.audience.savedAudienceId ? (saved?.filters || {}) : form.audience.filters;
  const countKey = JSON.stringify([savedFilters, form.category, !!form.important]);
  useEffect(() => {
    let live = true;
    setCount((c) => (c ? { ...c, loading: true } : { loading: true }));
    const t = setTimeout(() => {
      (form.important ? pushCampaignsApi.count(savedFilters, form.category, true) : pushCampaignsApi.count(savedFilters, form.category))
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
    // important only when set (or when it's being taken off a campaign that had it)
    ...(form.important || campaign?.important ? { important: !!form.important } : {}),
    deepLink: { route: form.deepLink.route, params: link?.param && form.deepLink.params?.[link.param] ? { [link.param]: form.deepLink.params[link.param] } : {} },
    audience: form.audience.savedAudienceId ? { savedAudienceId: form.audience.savedAudienceId } : { filters: form.audience.filters },
  });
  const run = async (what, fn, done) => {
    setBusy(what);
    try { const r = await fn(); if (done) toast(done); onSaved(r && r._id ? r : null); return r; } catch (e) { toast(errText(e), "bad"); return null; } finally { setBusy(""); }
  };
  const save = () => run("save", () => (id ? pushCampaignsApi.update(id, body()) : pushCampaignsApi.create(body())), "saved");
  const act = (action, extra, done) => run(action, () => pushCampaignsApi.action(id, action, extra), done);
  const reach = count && !count.loading && !count.error ? count.reachable : null;
  const over = reach != null && reach > approvalOver ? approvalOver : 0;
  const ask = async (message, opts, then) => { if (await confirmDialog(message, opts)) then(); };
  const submit = () => ask(
    `"${form.name || "this campaign"}" goes to about ${fmt(reach ?? campaign?.reachableAtSubmit)} students.${form.important ? " it's marked important: another admin has to approve it first." : over ? ` over ${fmt(approvalOver)} students: another admin has to approve it first.` : ""}`,
    { title: "submit this campaign?", confirmLabel: "yes, submit", danger: false }, () => act("submit", {}, "submitted"));
  const sendNow = () => ask(`it starts now and reaches about ${fmt(campaign?.reachableAtSubmit ?? reach)} students. quiet hours (23:00–09:00 Karachi) wait for the morning.`,
    { title: "send this push now?", confirmLabel: "yes, send now", danger: false }, () => act("send", { scheduleAt: null }, "sending"));
  const cancel = () => ask("it stops here and can't be started again. students who already got it keep it.",
    { title: "cancel this campaign?", confirmLabel: "yes, cancel it", cancelLabel: "keep it" }, () => act("cancel", {}, "cancelled"));

  const titleLen = charCount(form.title); const bodyLen = charCount(form.body);
  const done1 = !!form.name.trim() && reach != null && reach > 0;
  const done2 = !!form.title.trim() && !!form.body.trim() && titleLen <= TITLE_MAX && bodyLen <= BODY_MAX;
  const done3 = !!form.deepLink.route && (!link?.param || link.optional || !!form.deepLink.params?.[link.param]);
  const done4 = !!id && status !== "draft";
  const p = previewOf(form.title, form.body);
  const filterWords = (f) => {
    const parts = [];
    if (f.cities?.length) parts.push(f.cities.join(", "));
    if (f.universityIds?.length) parts.push(`${f.universityIds.length} universit${f.universityIds.length === 1 ? "y" : "ies"}`);
    if (f.universityTypes?.length) parts.push(f.universityTypes.map((t) => UNI_TYPE_WORD[t] || t).join(" + "));
    const more = Object.keys(f).filter((k) => !["cities", "universityIds", "universityTypes"].includes(k)).length;
    if (more) parts.push(`${more} more filter${more === 1 ? "" : "s"}`);
    return parts.join(" · ") || "every student";
  };
  const stoppedAt = campaign?.startedAt ? 3 : campaign?.approval?.approvedAt || campaign?.scheduleAt ? 2 : campaign?.reachableAtSubmit != null ? 1 : 0;

  return (
    <>
      <PageHeader title={id ? form.name || "campaign" : "new push campaign"} sub={id ? <StatusPill status={status} /> : "a push to the students you pick, in four steps"}
        actions={<><Button variant="ghost" icon="back" onClick={onBack}>back to campaigns</Button>{id && ["sending", "paused", "sent", "cancelled"].includes(status) && <Button variant="secondary" icon="chart" onClick={() => onResults(campaign)}>results</Button>}</>} />
      {id && <Card><StatusTimeline status={status} stoppedAt={stoppedAt} /></Card>}
      {status !== "draft" && editable && <div className="k-note warn">changing anything puts this campaign back to draft: it is counted and approved again.</div>}
      <div className="pc-layout">
        <div className="pc-main">
          <StepCard n={1} title="audience" done={done1} id="step-audience">
            <Field label="campaign name" hint="only admins see it" htmlFor="pc-name"><Input id="pc-name" value={form.name} maxLength={80} disabled={!editable} onChange={(e) => set({ name: e.target.value })} /></Field>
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
            <LiveCount count={count} over={over} />
            {CAMPAIGN_GROUP[form.category] && <CampusExcluded group={CAMPAIGN_GROUP[form.category]} universityIds={savedFilters?.universityIds || form.audience?.filters?.universityIds || []} />}
          </StepCard>

          <StepCard n={2} title="message" done={done2} id="step-message">
            <Field label={<CountLabel label="title" value={form.title} max={TITLE_MAX} />} htmlFor="pc-title" error={titleLen > TITLE_MAX ? `at most ${TITLE_MAX} characters` : null}>
              <Input id="pc-title" value={form.title} disabled={!editable} invalid={titleLen > TITLE_MAX} onFocus={() => { focused.current = "title"; }} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label={<CountLabel label="message" value={form.body} max={BODY_MAX} />} htmlFor="pc-body" error={bodyLen > BODY_MAX ? `at most ${BODY_MAX} characters` : null} hint="an emoji counts as 2 characters, as the server counts them">
              <Textarea id="pc-body" rows={3} value={form.body} disabled={!editable} invalid={bodyLen > BODY_MAX} onFocus={() => { focused.current = "body"; }} onChange={(e) => set({ body: e.target.value })} />
            </Field>
            {editable && (
              <div className="pc-chips" role="group" aria-label="add a placeholder">
                <span className="k-hint" style={{ alignSelf: "center" }}>add:</span>
                {Object.keys(FALLBACK).map((k) => <Button key={k} size="sm" variant="secondary" onClick={() => insert(k)}>{`{${k}}`}</Button>)}
                <span className="k-hint" style={{ alignSelf: "center" }}>missing → "{FALLBACK.first_name}", "{FALLBACK.university}", "{FALLBACK.city}"; your own: {"{first_name|friend}"}</span>
              </div>
            )}
          </StepCard>

          <StepCard n={3} title="where it opens" done={done3} id="step-opens">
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
            <Checkbox label="important: skip the daily and weekly limits" checked={!!form.important} disabled={!editable} onChange={(e) => set({ important: e.target.checked })} />
            <p className="k-hint" style={{ margin: "4px 0 0 28px" }}>for real announcements only (exam dates, an outage). students who turned this kind of push off, chose quiet mode or are in quiet hours still don't get it. always needs a second admin.</p>
          </StepCard>

          <StepCard n={4} title="review & send" done={done4} id="step-review">
            <dl className="pc-summary" aria-label="summary">
              <div><dt>who</dt><dd>{saved ? `saved: ${saved.name}` : filterWords(form.audience.filters || {})}{reach != null ? ` · about ${fmt(reach)} students` : ""}</dd></div>
              <div><dt>what</dt><dd>{renderText(form.title, SAMPLE) || "no title yet"}{form.body ? ` — ${renderText(form.body, SAMPLE)}` : ""}</dd></div>
              <div><dt>opens</dt><dd>{link?.label || form.deepLink.route}{link?.param && form.deepLink.params?.[link.param] ? ` (${form.deepLink.params[link.param]})` : ""}</dd></div>
              <div><dt>when</dt><dd>{campaign?.scheduleAtKarachi ? `${campaign.scheduleAtKarachi} Karachi` : ["sending", "paused", "sent"].includes(status) ? `started ${karachiText(campaign?.startedAt) || "now"}` : "after approval: now or a time you pick"}</dd></div>
            </dl>
            <div className="pc-actions">
              {editable && <Button loading={busy === "save"} onClick={save}>{id ? "save changes" : "save draft"}</Button>}
              {id && <Button variant="secondary" icon="phone" loading={busy === "test"} onClick={() => run("test", () => pushCampaignsApi.test(id).then((r) => { toast(r.sent ? "test sent to your phone" : "the test didn't reach your phone: open the tdc app signed in as you and allow notifications", r.sent ? "ok" : "bad"); return null; }))}>send test to me</Button>}
              {id && status === "draft" && <Button loading={busy === "submit"} onClick={submit}>submit</Button>}
              {id && status === "draft" && <Button variant="danger" loading={busy === "delete"} onClick={() => run("delete", async () => { await pushCampaignsApi.remove(id); onBack(); return null; }, "deleted")}>delete draft</Button>}
              {id && status === "pending_approval" && <Button loading={busy === "approve"} onClick={() => act("approve", {}, "approved")}>approve</Button>}
              {id && status === "approved" && <Button loading={busy === "send"} onClick={sendNow}>send now</Button>}
              {id && ["approved", "scheduled"].includes(status) && (
                <>
                  <Field label="schedule (Karachi time)" htmlFor="pc-when" style={{ marginBottom: 0 }}>
                    <DateInput id="pc-when" withTime min={karachiNow()} value={when} onChange={(e) => setWhen(e.target.value)} />
                  </Field>
                  <Button variant="secondary" disabled={!when} loading={busy === "schedule"} onClick={() => run("schedule", () => pushCampaignsApi.action(id, status === "scheduled" ? "reschedule" : "send", { scheduleAt: when }), "scheduled")}>{status === "scheduled" ? "reschedule" : "schedule"}</Button>
                </>
              )}
              {id && status === "sending" && <Button variant="secondary" icon="pause" loading={busy === "pause"} onClick={() => act("pause", {}, "paused")}>pause</Button>}
              {id && status === "paused" && <Button icon="play" loading={busy === "resume"} onClick={() => act("resume", {}, "sending again")}>resume</Button>}
              {id && ["pending_approval", "approved", "scheduled", "sending", "paused"].includes(status) && <Button variant="danger" loading={busy === "cancel"} onClick={cancel}>cancel campaign</Button>}
            </div>
            {!id && <p className="k-hint" style={{ margin: 0 }}>save the draft first: then send a test to your phone and submit it.</p>}
            {campaign?.scheduleAtKarachi && <p className="k-hint" style={{ margin: 0 }}>scheduled for {campaign.scheduleAtKarachi} Karachi time.</p>}
            {campaign?.waitUntil && status === "sending" && <p className="k-hint" style={{ margin: 0 }}>quiet hours: goes on in the morning.</p>}
            {id && <Facts rows={[["reachable when submitted", campaign.reachableAtSubmit == null ? "" : fmt(campaign.reachableAtSubmit)], ["needs a second admin", campaign.approval?.required ? "yes" : "no"], ["sent so far", fmt(campaign.counts?.sent)]]} />}
          </StepCard>
        </div>
        <aside className="pc-side" aria-label="phone preview">
          <PhonePreview android={p.android} ios={p.ios} note={`placeholders filled for a sample student (${SAMPLE.first_name}, ${SAMPLE.university}, ${SAMPLE.city}). phones cut long text like this.`} />
        </aside>
      </div>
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
  return (
    <>
      <PageHeader title={`${campaign.name}: results`} sub="counts only. groups under 5 students are in “other”." actions={<><Button variant="ghost" icon="back" onClick={onBack}>back</Button><Button icon="download" onClick={download}>download CSV</Button></>} />
      {error ? <div className="k-note bad">{error}</div> : !r ? <SkeletonRows rows={5} label="loading results" /> : (
        <>
          <div className="k-stats" data-testid="results-numbers">
            <StatCard label="sent" value={fmt(r.sent)} icon="send" tone="blue" />
            <StatCard label="opened" value={fmt(r.opened)} icon="eye" tone="green" />
            <StatCard label="open rate" value={pct(r.opened, r.sent)} icon="chart" tone="orange" sub="opened of sent" />
          </div>
          <div className="k-grid">
            <Card title="delivery">
              <Facts rows={[["targeted", fmt(r.targeted)], ["sent", fmt(r.sent)], ["delivered", fmt(r.delivered)], ["opened", fmt(r.opened)], ["failed", fmt(r.failed)], ["added to inbox", fmt(r.inbox)],
                ...Object.entries(r.skipped || {}).map(([k, v]) => [`skipped: ${k.replace(/_/g, " ")}`, fmt(v)])]} />
            </Card>
            <Card title="within 48 hours">
              <Facts rows={[["opened the app", fmt(r.actions48h?.appOpen)], ["claimed a deal", fmt(r.actions48h?.dealClaim)], ["claimed a reward", fmt(r.actions48h?.rewardClaim)], ["registered for an event", fmt(r.actions48h?.eventRegistration)], ["applied to a job", fmt(r.actions48h?.jobApplication)], ["did any of these", fmt(r.actions48h?.any)]]} />
            </Card>
          </div>
          <div className="k-grid">
            <Card title="by city"><BarChart rows={r.byCity} label="by city" /></Card>
            <Card title="by university"><BarChart rows={r.byUniversity} label="by university" /></Card>
          </div>
        </>
      )}
    </>
  );
}

const TAB_FILTER = { campaigns: () => true, drafts: (c) => c.status === "draft", scheduled: (c) => c.status === "scheduled", sent: (c) => ["sending", "paused", "sent"].includes(c.status) };
const TAB_EMPTY = { drafts: "no drafts", scheduled: "nothing scheduled", sent: "nothing sent yet" };

export default function PushCampaigns() {
  const [view, setView] = useState({ kind: "list" });
  const [tab, setTab] = useState("campaigns");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [links, setLinks] = useState(null);
  const [audiences, setAudiences] = useState([]);
  const [opens, setOpens] = useState({}); // campaign id → { sent, opened } (started in the last 7 days only)
  const load = useCallback(() => {
    setError(null);
    return pushCampaignsApi.list().then((r) => setItems(r.items || [])).catch((e) => setError(errText(e)));
  }, []);
  useEffect(() => {
    load();
    pushCampaignsApi.deepLinks().then(setLinks).catch(() => setLinks(null));
    pushCampaignsApi.audiences().then((r) => setAudiences(r.items || [])).catch(() => setAudiences([]));
  }, [load]);
  // opened % for the campaigns started this week (the list has no opens: the results endpoint, counts only)
  useEffect(() => {
    if (!items) return;
    const now = Date.now();
    items.filter((c) => ["sending", "paused", "sent"].includes(c.status) && startedThisWeek(c, now) && !(c._id in opens)).slice(0, 20).forEach((c) => {
      Promise.resolve().then(() => pushCampaignsApi.results(c._id))
        .then((r) => setOpens((o) => ({ ...o, [c._id]: { sent: r?.sent || 0, opened: r?.opened || 0 } })))
        .catch(() => setOpens((o) => ({ ...o, [c._id]: null })));
    });
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const linkLabel = useMemo(() => Object.fromEntries((links?.items || []).map((d) => [d.route, d.label])), [links]);
  const open = (c) => setView({ kind: "edit", campaign: c });
  const columns = useMemo(() => [
    { key: "name", label: "campaign", render: (c) => <><button type="button" className="k-linkbtn" style={{ background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 600, color: "inherit", cursor: "pointer", textAlign: "left" }} onClick={(e) => { e.stopPropagation(); open(c); }}>{c.name}</button>{c.source === "brand_request" && <> <Pill tone="purple">brand request</Pill></>}{c.important && <> <Pill tone="red">important</Pill></>}</> },
    { key: "status", label: "status", render: (c) => <StatusPill status={c.status} /> },
    { key: "reach", label: "audience", render: (c) => (c.reachableAtSubmit == null ? "–" : fmt(c.reachableAtSubmit)) },
    { key: "category", label: "category", render: (c) => CATEGORY_LABELS[c.category] || c.category },
    { key: "opens", label: "opens", render: (c) => linkLabel[c.deepLink?.route] || c.deepLink?.route || "–" },
    { key: "when", label: "scheduled / sent (Karachi)", render: (c) => c.scheduleAtKarachi || karachiText(c.startedAt) || "–" },
    { key: "opened", label: "opened", render: (c) => (opens[c._id] ? pct(opens[c._id].opened, opens[c._id].sent) : "–") },
  ], [linkLabel, opens]);

  if (view.kind === "edit") {
    return <Editor key={view.campaign?._id || "new"} campaign={view.campaign} links={links} audiences={audiences}
      onSaved={(c) => { load(); if (c) setView({ kind: "edit", campaign: c }); }} onBack={() => { load(); setView({ kind: "list" }); }} onResults={(c) => setView({ kind: "results", campaign: c })} />;
  }
  if (view.kind === "results") return <Results campaign={view.campaign} onBack={() => setView({ kind: "edit", campaign: view.campaign })} />;

  const list = items || [];
  const week = list.filter((c) => startedThisWeek(c));
  const sentWeek = week.reduce((a, c) => a + (c.counts?.sent || 0), 0);
  const known = week.filter((c) => opens[c._id]);
  const openedWeek = known.reduce((a, c) => a + opens[c._id].opened, 0);
  const sentKnown = known.reduce((a, c) => a + opens[c._id].sent, 0);
  const isCampaigns = tab !== "brand_requests";
  const rows = list.filter(TAB_FILTER[tab] || (() => true)).filter((c) => !query.trim() || String(c.name || "").toLowerCase().includes(query.trim().toLowerCase()));
  const none = items && items.length === 0;
  const newButton = <Button icon="plus" onClick={() => setView({ kind: "edit", campaign: null })}>new campaign</Button>;
  const count = (k) => list.filter(TAB_FILTER[k]).length;
  return (
    <>
      <PageHeader title="push campaigns" sub="pick students, write the push, preview it, send now or later." actions={isCampaigns && ((items && items.length > 0) || error) ? newButton : null} />
      <div className="k-stats" role="group" aria-label="this week">
        <StatCard label="sent this week" value={fmt(sentWeek)} icon="send" tone="blue" sub="pushes sent by campaigns" />
        <StatCard label="opened this week" value={sentKnown ? pct(openedWeek, sentKnown) : "–"} icon="eye" tone="green" sub="of the pushes sent this week" />
        <StatCard label="scheduled to send" value={fmt(list.filter((c) => c.status === "scheduled").length)} icon="clock" tone="sky" />
        <StatCard label="to approve" value={fmt(list.filter((c) => c.status === "pending_approval").length)} icon="checkCircle" tone="orange" sub="waiting for a second admin" />
      </div>
      <Tabs label="push campaigns" value={tab} onChange={(t) => { setTab(t); if (t !== "brand_requests") load(); }}
        tabs={[{ id: "campaigns", label: "campaigns" }, { id: "drafts", label: `drafts (${count("drafts")})` }, { id: "scheduled", label: `scheduled (${count("scheduled")})` }, { id: "sent", label: `sent (${count("sent")})` }, { id: "brand_requests", label: "brand requests" }]} />
      {!isCampaigns ? <BrandRequests /> : error ? <div className="k-note bad" role="alert">{error} <Button size="sm" variant="secondary" onClick={load}>try again</Button></div> : (
        <>
          {!none && (
            <div className="pc-toolbar">
              <div className="pc-search"><SearchInput aria-label="search campaigns by name" placeholder="search by name" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
              {items && <span className="k-hint">{rows.length} of {list.length}</span>}
            </div>
          )}
          {!items ? <SkeletonRows rows={5} label="loading campaigns" /> : (
            <Table label="push campaigns" rows={rows} columns={columns} onRowClick={open} minWidth={900}
              empty={none ? <EmptyState icon="bell" title="no campaigns yet" text="start one with “new campaign”." action={newButton} />
                : <EmptyState icon="search" title={query.trim() ? "no campaign matches" : TAB_EMPTY[tab] || "nothing here"} text={query.trim() ? "try another name, or clear the search." : "they show here once there are some."} />} />
          )}
        </>
      )}
    </>
  );
}
