// BrandRequests.js — the "brand requests" tab of Push campaigns (push targeting phase 3; the page shows only with
// pushTargeting, the list needs push.send). A brand's "promote my offer" request: brand, offer, cities / universities,
// date, the template text, students reachable now. Admins with push.approve edit it (text, audience, date), approve it
// (it becomes a normal push campaign, source "brand request", scheduled at noon Karachi on the date) or decline it with
// a reason the brand sees. Without push.approve: read only. The server checks everything again.
// Universities are added with the admin's university picker (UniversitySearch: approved ones, the public search the
// merge / match screens use); unticking removes one. Up to 20 (the server's limit).
// Layout (push campaigns redesign): the request, the edit and the decline cards left; while editing, the phone preview
// of the text (Android + iPhone) sticky right; one column under 960px. Skeleton rows while the list loads.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, DateInput, EmptyState, Facts, Field, Input, PageHeader, Pill, Table, Textarea, toast, confirmDialog } from "../portal/kit";
import { CountLabel, PhonePreview, SkeletonRows, cutText } from "./pushUi";
import { brandRequestsApi } from "../services/brandPromoteApi";
import { useAdminCan } from "../portal/adminAccess";
import { STATUS, countText } from "./BrandPromote";
import UniversitySearch from "./UniversitySearch";

const TITLE_MAX = 65;
const BODY_MAX = 178;
const UNIS_MAX = 20;
const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const formOf = (r) => ({ title: r.title || "", body: r.body || "", cities: (r.cities || []).join(", "), universityIds: (r.universities || []).map((u) => u._id), date: r.date || "" });
// the universities shown in the edit: the request's, then the ones the admin added
const unisOf = (r) => (r.universities || []).map((u) => ({ _id: u._id, name: u.name || "" }));

function StatusPill({ status }) {
  const [label, tone] = STATUS[status] || [status, "sand"];
  return <Pill tone={tone}>{label}</Pill>;
}

function Detail({ request, canApprove, onBack, onChanged }) {
  const [r, setR] = useState(request);
  const [form, setForm] = useState(formOf(request));
  const [unis, setUnis] = useState(unisOf(request));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const pending = r.status === "pending";
  const editable = pending && canApprove;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const run = async (what, fn, done) => {
    setBusy(what);
    try { const out = await fn(); toast(done, "ok"); onChanged(); return out; } catch (e) { toast(e.message, "bad"); return null; } finally { setBusy(""); }
  };
  const save = async () => {
    const out = await run("save", () => brandRequestsApi.edit(r._id, { title: form.title, body: form.body, cities: splitList(form.cities), universityIds: form.universityIds, date: form.date }), "saved");
    if (out) { setR(out); setForm(formOf(out)); setUnis(unisOf(out)); }
  };
  const approve = async () => {
    if (!(await confirmDialog(`approve and schedule this push for ${r.date} (around noon Karachi)?`))) return;
    const out = await run("approve", () => brandRequestsApi.approve(r._id), "approved: it's in push campaigns as a brand request");
    if (out) setR(out.request);
  };
  const decline = async () => {
    const out = await run("decline", () => brandRequestsApi.decline(r._id, reason.trim()), "declined");
    if (out) setR(out);
  };
  return (
    <>
      <PageHeader title={`${r.brand?.name || "brand"}: ${r.offer?.title || "offer"}`} sub="a brand's request to promote its offer." actions={<Button variant="ghost" icon="back" onClick={onBack}>back</Button>} />
      <div className={editable ? "pc-layout" : undefined}>
      <div className="pc-main">
      <Card title="request" icon="megaphone" tone="purple" action={<StatusPill status={r.status} />}>
        <Facts rows={[["date", r.date], ["cities", (r.cities || []).join(", ") || "–"], ["universities", (r.universities || []).map((u) => u.name).join(", ") || "–"],
          ["students when asked", countText({ reachable: r.reachableAtRequest >= 50 ? r.reachableAtRequest : null, under: 50 })], ["students reachable now", countText(r.reachableNow) || "–"],
          ["offer still active", r.offer?.active ? "yes" : "no"]]} />
        {r.status === "declined" && <div className="k-note bad" role="note">declined: {r.declineReason}</div>}
        {r.campaign && <p className="k-hint">campaign created: open it in the campaigns tab.</p>}
      </Card>
      {editable ? (
        <Card title="edit before approving">
          <div style={{ display: "grid", gap: 12 }}>
            <Field label={<CountLabel label="title" value={form.title} max={TITLE_MAX} />} htmlFor="br-title"><Input id="br-title" maxLength={TITLE_MAX} value={form.title} onChange={set("title")} /></Field>
            <Field label={<CountLabel label="message" value={form.body} max={BODY_MAX} />} htmlFor="br-body"><Textarea id="br-body" maxLength={BODY_MAX} rows={3} value={form.body} onChange={set("body")} /></Field>
            <Field label="cities" hint="comma-separated" htmlFor="br-cities"><Input id="br-cities" value={form.cities} onChange={set("cities")} /></Field>
            {unis.length > 0 && (
              <Field label="universities (untick to remove)">
                {unis.map((u) => (
                  <label key={u._id} style={{ display: "block" }}>
                    <input type="checkbox" checked={form.universityIds.includes(u._id)} onChange={(e) => setForm((f) => ({ ...f, universityIds: e.target.checked ? [...f.universityIds, u._id] : f.universityIds.filter((x) => x !== u._id) }))} /> {u.name || "a university"}
                  </label>
                ))}
              </Field>
            )}
            {form.universityIds.length < UNIS_MAX ? (
              <UniversitySearch id="br-add-uni" label="add a university" value={null} onChange={(u) => {
                if (!u?.id) return;
                setUnis((l) => (l.some((x) => x._id === u.id) ? l : [...l, { _id: u.id, name: u.name }]));
                setForm((f) => (f.universityIds.includes(u.id) ? f : { ...f, universityIds: [...f.universityIds, u.id] }));
              }} />
            ) : <p className="k-hint">up to {UNIS_MAX} universities.</p>}
            <Field label="date" htmlFor="br-date"><DateInput id="br-date" value={form.date} onChange={set("date")} /></Field>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button variant="secondary" loading={busy === "save"} onClick={save}>save changes</Button>
              <Button loading={busy === "approve"} disabled={!r.offer?.active} onClick={approve}>approve</Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card title="push"><Facts rows={[["title", r.title], ["message", r.body]]} /></Card>
      )}
      {editable && (
        <Card title="decline">
          <Field label="reason (the brand sees it)" htmlFor="br-reason"><Textarea id="br-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Button variant="danger" disabled={reason.trim().length < 5} loading={busy === "decline"} onClick={decline}>decline</Button>
        </Card>
      )}
      {pending && !canApprove && <p className="k-hint">approving, editing or declining needs the “approve push campaigns” permission.</p>}
      </div>
      {editable && (
        <aside className="pc-side" aria-label="phone preview">
          <PhonePreview android={{ title: cutText(form.title, 40), body: cutText(form.body, 48) }} ios={{ title: cutText(form.title, 45), body: cutText(form.body, 110) }}
            testIds={{ android: "request-android", ios: "request-ios" }} note="the text as students will see it once approved." />
        </aside>
      )}
      </div>
    </>
  );
}

export default function BrandRequests() {
  const can = useAdminCan();
  const canApprove = can("push.approve");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => brandRequestsApi.list().then((r) => { setItems(r.items || []); setError(null); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const columns = useMemo(() => [
    { key: "brand", label: "brand", render: (r) => <button type="button" style={{ background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 600, color: "inherit", cursor: "pointer", textAlign: "left" }} onClick={(e) => { e.stopPropagation(); setOpen(r); }}>{r.brand?.name || "–"}</button> },
    { key: "offer", label: "offer", render: (r) => r.offer?.title || "–" },
    { key: "date", label: "date" },
    { key: "status", label: "status", render: (r) => <StatusPill status={r.status} /> },
    { key: "reach", label: "reachable now", render: (r) => countText(r.reachableNow) || "–" },
  ], []);
  if (open) return <Detail key={open._id} request={open} canApprove={canApprove} onBack={() => { setOpen(null); load(); }} onChanged={load} />;
  if (error) return <div className="k-note bad" role="alert">{error} <Button size="sm" variant="secondary" onClick={load}>try again</Button></div>;
  if (!items) return <SkeletonRows rows={4} label="loading brand requests" />;
  return (
    <Table label="brand requests" rows={items || []} loading={!items} columns={columns} onRowClick={(r) => setOpen(r)}
      empty={<EmptyState icon="megaphone" title="no brand requests" text="brands with “promote my offer” ask here." />} />
  );
}
