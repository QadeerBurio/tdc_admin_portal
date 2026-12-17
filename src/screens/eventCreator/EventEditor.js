// eventCreator/EventEditor.js — create or edit an event (a private draft until tdc approves it). The content rules
// sit on the form; the preview shows the event as the tdc app shows it. Times are entered and shown in Asia/Karachi.
//   save draft   POST / PUT the draft (partial is fine)
//   submit       save, then send for review (the server says what's still missing)
// A published event being edited stays live as it was until tdc approves the edit.
import CampusExcluded from "../../portal/CampusExcluded"; // feat/university-rules
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Card, Checkbox, EmptyState, Facts, Field, Input, PageHeader, PageLoading, Select, Textarea, toast } from "../../portal/kit";
import * as ec from "./ecApi";
import AudienceFields, { audienceError } from "../../portal/AudienceFields";
import AgreementPanel from "./Agreement";
import "./EventEditor.css";

const EMPTY = { category: "General", title: "", description: "", image: "", venue: "", onlineLink: "", city: "", startAt: null, endAt: null, registrationCloses: null, capacity: null, questions: [], details: {}, audience: "public", audienceUniversity: null, audienceUniversityName: "", fee: { amount: 0, currency: "PKR" }, paymentAccounts: [], refundPolicy: "", refundContact: "" };
const NEW_ACCOUNT = { method: "easypaisa", accountTitle: "", accountNumber: "", bankName: "", iban: "" };
export const priceOf = (c) => Number(c?.fee?.amount || 0);
const QUESTION_LABEL = { text: "short answer", textarea: "long answer", number: "number", select: "one choice", multiselect: "several choices", date: "date", time: "time", url: "link" };
const keyFor = (label, taken) => {
  const base = (label || "question").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 4).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join("") || "question";
  let k = /^[a-z]/.test(base) ? base.slice(0, 36) : `q${base}`.slice(0, 36);
  let n = 2;
  while (taken.includes(k)) k = `${base.slice(0, 33)}${n++}`;
  return k;
};

// the student app's event card + details, from the draft's content
export function EventPreview({ content: c = EMPTY, organizer }) {
  const cover = c.image || "https://images.unsplash.com/photo-1523240715632-d984bb4b970e?w=800";
  return (
    <div aria-label="student app preview" className="ec-preview-card">
      <img src={cover} alt="" className="ec-preview-cover" />
      <div className="ec-preview-body">
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-soft)" }}>{c.category || "General"}</div>
        <div style={{ fontFamily: "var(--heading)", fontWeight: 800, fontSize: 20, margin: "4px 0" }}>{c.title || "your event title"}</div>
        {organizer && <div style={{ fontSize: 14 }}>by {organizer}</div>}
        <div style={{ fontSize: 13, marginTop: 4 }}>{c.audience === "university" ? `🎓 My Campus: only ${c.audienceUniversityName || "one university"}'s students` : "🌍 All Events: every student"}</div>
        <div style={{ fontSize: 14, marginTop: 8 }}>📅 {c.startAt ? `${ec.karachi(c.startAt)}${c.endAt ? ` – ${ec.karachi(c.endAt, { weekday: undefined, day: undefined, month: undefined, year: undefined })}` : ""}` : "date and time"}</div>
        <div style={{ fontSize: 14 }}>📍 {c.venue || (c.onlineLink ? "Online" : "venue")}{c.city ? `, ${c.city}` : ""}</div>
        <div style={{ fontSize: 14 }}>🎟 {priceOf(c) > 0 ? `PKR ${priceOf(c).toLocaleString("en-PK")}` : "free"}{c.capacity ? ` · ${c.capacity} seats` : ""}{c.registrationCloses ? ` · register by ${ec.karachi(c.registrationCloses, { hour: undefined, minute: undefined, weekday: undefined })}` : ""}</div>
        <p style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>{c.description || "your description"}</p>
        <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>students register with their tdc account: name and university{c.questions?.length ? `, and they answer: ${c.questions.map((q) => q.label).join("; ")}` : ""}. their phone and e-mail reach you only if they tick "share my contact details with the organizer".</div>
        {priceOf(c) > 0 && (
          <div style={{ fontSize: 13, marginTop: 8, padding: 10, borderRadius: 12, background: "var(--sand, #f6f1e7)" }}>
            <strong>refund policy</strong> (students read this before paying)
            <div style={{ whiteSpace: "pre-wrap" }}>{c.refundPolicy || "your refund policy"}</div>
            {c.refundContact && <div style={{ marginTop: 4 }}>refunds: {c.refundContact}</div>}
            <div style={{ marginTop: 4, color: "var(--ink-soft)" }}>students pay you directly and upload a screenshot; you check it in payments. tdc takes no fee.</div>
          </div>
        )}
        <div className="tdcp-btn tdcp-btn-primary" style={{ marginTop: 12, textAlign: "center" }} aria-hidden="true">{priceOf(c) > 0 ? "register and pay" : "register"}</div>
      </div>
    </div>
  );
}

function DetailField({ f, value, onChange, disabled }) {
  const id = `d-${f.key}`;
  const label = `${f.label}${f.required ? "" : " (optional)"}`;
  if (f.type === "select") return <Field label={label} htmlFor={id} hint={f.helpText}><Select id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || undefined)}><option value="">choose…</option>{(f.options || []).map((o) => <option key={o}>{o}</option>)}</Select></Field>;
  if (f.type === "textarea") return <Field label={label} htmlFor={id} hint={f.helpText}><Textarea id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} /></Field>;
  if (f.type === "list") return <Field label={label} htmlFor={id} hint={f.helpText || "one per line"}><Textarea id={id} value={(value || []).join("\n")} disabled={disabled} onChange={(e) => onChange(e.target.value.split("\n").map((x) => x.trim()).filter(Boolean))} /></Field>;
  if (f.type === "number") return <Field label={label} htmlFor={id} hint={f.helpText}><Input id={id} type="number" min={0} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></Field>;
  return <Field label={label} htmlFor={id} hint={f.helpText}><Input id={id} type={f.type === "url" ? "url" : f.type === "time" ? "time" : "text"} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} /></Field>;
}

// Phase 3b: a paid event. Students pay the organizer directly (no tdc fee); the accounts are reviewed by tdc with the
// event and shown to a student only after they start registering, never in public event replies
export function PaidCard({ c, set, setC, setAccount, caps, locked, priceLocked, agreement = null }) {
  const price = priceOf(c);
  const accounts = c.paymentAccounts || [];
  return (
    <Card title="price and payment" icon="wallet" tone="green">
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>leave the price at 0 for a free event. for a paid event, students pay your account and upload a screenshot; you (or a manager) verify it in payments, which issues their ticket. tdc takes no fee.</p>
      {caps?.capped && <p role="note" style={{ fontSize: 14 }}>new organizers: up to PKR {Number(caps.maxPrice).toLocaleString("en-PK")} a ticket and {caps.maxSeats} paid seats an event, until you've run {caps.eventsNeeded} events ({caps.completedEvents} so far) with no upheld dispute.</p>}
      <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
        <Field label="ticket price (PKR; 0 = free)" hint={priceLocked ? "students have registered: the price can't change" : ""} htmlFor="e-price">
          <Input id="e-price" type="number" min={0} max={caps?.maxPrice || undefined} disabled={priceLocked} value={price || 0} onChange={(e) => set("fee", { amount: e.target.value === "" ? 0 : Math.max(0, Math.round(Number(e.target.value))), currency: "PKR" })} />
        </Field>
        {price > 0 && (
          <>
            {accounts.map((a, i) => (
              <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 12, marginBottom: 8 }}>
                <Field label={`payment account ${i + 1}`} htmlFor={`pa-m-${i}`}>
                  <Select id={`pa-m-${i}`} value={a.method} onChange={(e) => setAccount(i, { method: e.target.value })}>
                    {Object.entries(ec.METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                </Field>
                <Field label="account title" htmlFor={`pa-t-${i}`}><Input id={`pa-t-${i}`} value={a.accountTitle || ""} maxLength={80} onChange={(e) => setAccount(i, { accountTitle: e.target.value })} /></Field>
                {a.method === "bank" && <Field label="bank name" htmlFor={`pa-b-${i}`}><Input id={`pa-b-${i}`} value={a.bankName || ""} maxLength={80} onChange={(e) => setAccount(i, { bankName: e.target.value })} /></Field>}
                <Field label={a.method === "bank" ? "account number (or IBAN below)" : "mobile number (03XXXXXXXXX)"} htmlFor={`pa-n-${i}`}><Input id={`pa-n-${i}`} value={a.accountNumber || ""} maxLength={40} onChange={(e) => setAccount(i, { accountNumber: e.target.value })} /></Field>
                {a.method === "bank" && <Field label="IBAN (optional)" htmlFor={`pa-i-${i}`}><Input id={`pa-i-${i}`} value={a.iban || ""} maxLength={34} onChange={(e) => setAccount(i, { iban: e.target.value })} /></Field>}
                <Button size="sm" variant="secondary" onClick={() => setC((x) => ({ ...x, paymentAccounts: (x.paymentAccounts || []).filter((_, j) => j !== i) }))}>remove account</Button>
              </div>
            ))}
            {accounts.length < 3 && <Button size="sm" variant="secondary" onClick={() => setC((x) => ({ ...x, paymentAccounts: [...(x.paymentAccounts || []), { ...NEW_ACCOUNT }] }))}>add a payment account</Button>}
            <Field label="refund policy (required; students read it before paying)" hint="at least 30 characters: when students get their money back, and how fast" htmlFor="e-refund">
              <Textarea id="e-refund" value={c.refundPolicy || ""} maxLength={2000} onChange={(e) => set("refundPolicy", e.target.value)} />
            </Field>
            <Field label="refund contact (required; a WhatsApp number or e-mail for refunds)" htmlFor="e-refund-contact">
              <Input id="e-refund-contact" value={c.refundContact || ""} maxLength={200} onChange={(e) => set("refundContact", e.target.value)} />
            </Field>
            {agreement}
          </>
        )}
      </fieldset>
    </Card>
  );
}

export default function EventEditor({ wid, owner = true, workspaceName = "" }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id;
  const [meta, setMeta] = useState(null);
  const [draft, setDraft] = useState(null);
  const [c, setC] = useState(EMPTY);
  const [busy, setBusy] = useState("");
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState("");

  useEffect(() => { ec.meta().then(setMeta).catch(() => setMeta({ categories: [], questionTypes: [], contentRules: [] })); }, []);
  // Phase 3b (flag eventPaidV1 for the owner): the price and payment card; the server answers 404 while it's off
  const [paid, setPaid] = useState(null);
  useEffect(() => { let on = true; ec.paidCaps(wid).then((r) => on && setPaid(r)).catch(() => on && setPaid(null)); return () => { on = false; }; }, [wid]);
  useEffect(() => {
    if (isNew) { setDraft(null); setC(EMPTY); setLoading(false); return; }
    setLoading(true);
    ec.getEvent(wid, id).then((r) => { setDraft(r.draft); setC({ ...EMPTY, ...r.draft.content, questions: (r.draft.content.questions || []).map((q) => ({ ...q, keyLocked: true })) }); setLoading(false); }).catch((e) => { setLoadError(ec.errorText(e)); setLoading(false); });
  }, [wid, id, isNew]);

  const template = useMemo(() => (meta?.categories || []).find((t) => t.name === c.category), [meta, c.category]);
  const status = draft ? ec.statusOf(draft) : "draft";
  const locked = !!draft && (draft.status === "submitted" || status === "cancelled");
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const setDetail = (k, v) => setC((x) => ({ ...x, details: { ...(x.details || {}), [k]: v } }));

  const body = () => ({
    category: c.category, title: c.title, description: c.description, image: c.image || "", venue: c.venue, onlineLink: c.onlineLink, city: c.city,
    startAt: c.startAt, endAt: c.endAt, registrationCloses: c.registrationCloses, capacity: c.capacity === "" ? null : c.capacity,
    questions: (c.questions || []).map((q) => ({ key: q.key, label: q.label, type: q.type, required: !!q.required, options: q.options || [], helpText: q.helpText || "" })),
    details: Object.fromEntries(Object.entries(c.details || {}).filter(([, v]) => v !== undefined && v !== "")),
    // Phase 2: the audience (not sent once students registered: it's locked)
    ...(draft?.audienceLocked ? {} : { audience: c.audience === "university" ? "university" : "public", universityId: c.audience === "university" ? c.audienceUniversity || "" : "" }),
    // Phase 3b: only with eventPaidV1 (the server refuses paid fields without it)
    ...(paid ? {
      fee: { amount: priceOf(c), currency: "PKR" },
      paymentAccounts: priceOf(c) > 0 ? (c.paymentAccounts || []).map((a) => ({ method: a.method, accountTitle: a.accountTitle || "", accountNumber: a.accountNumber || "", bankName: a.bankName || "", iban: a.iban || "" })) : [],
      refundPolicy: priceOf(c) > 0 ? c.refundPolicy || "" : "",
      refundContact: priceOf(c) > 0 ? c.refundContact || "" : "",
    } : {}),
  });
  const setAccount = (i, patch) => setC((x) => ({ ...x, paymentAccounts: (x.paymentAccounts || []).map((a, j) => (j === i ? { ...a, ...patch } : a)) }));
  const audience = { audience: c.audience || "public", universityId: c.audienceUniversity ? String(c.audienceUniversity) : "", universityName: c.audienceUniversityName || "" };
  const audErr = audienceError(audience);
  const save = async () => {
    setErrors([]);
    if (audErr && !draft?.audienceLocked) throw Object.assign(new Error(audErr), { response: { data: { errors: [audErr] } } });
    const r = isNew ? await ec.createEvent(wid, body()) : await ec.saveEvent(wid, id, body());
    setDraft(r.draft);
    return r.draft;
  };
  const onSave = async () => {
    setBusy("save");
    try { const d = await save(); toast("draft saved"); if (isNew) navigate(`/event-creator/events/${d.id}`, { replace: true }); } catch (e) { setErrors(e?.response?.data?.errors || [ec.errorText(e)]); } finally { setBusy(""); }
  };
  const onSubmit = async () => {
    setBusy("submit");
    try {
      const d = await save();
      const r = await ec.submitEvent(wid, d.id);
      setDraft(r.draft);
      toast("sent for review");
      navigate(`/event-creator/events/${d.id}`, { replace: true });
    } catch (e) { setErrors(e?.response?.data?.errors || [ec.errorText(e)]); } finally { setBusy(""); }
  };
  const onCover = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast("the image is over 5 MB", "error"); return; }
    setBusy("cover");
    try { const r = await ec.uploadCover(wid, file); set("image", r.url); toast("cover uploaded: save to keep it"); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };
  const addQuestion = () => setC((x) => ({ ...x, questions: [...(x.questions || []), { key: keyFor("question", (x.questions || []).map((q) => q.key)), label: "", type: "text", required: false, options: [] }] }));
  const setQuestion = (i, patch) => setC((x) => ({ ...x, questions: x.questions.map((q, j) => (j === i ? { ...q, ...patch, ...(patch.label !== undefined && !q.keyLocked ? { key: keyFor(patch.label, x.questions.filter((_, k) => k !== i).map((y) => y.key)) } : {}) } : q)) }));
  const removeQuestion = (i) => setC((x) => ({ ...x, questions: x.questions.filter((_, j) => j !== i) }));

  if (loading || !meta) return <PageLoading />;
  if (loadError) return <EmptyState icon="alert" tone="red" title="couldn't open this event" text={loadError} />;
  const types = meta.questionTypes || [];
  return (
    <>
      <div className="ec-editor-header">
        <PageHeader title={isNew ? "create event" : c.title || "edit event"} sub={`Preview your event as a student before submitting it for review. This workspace supports ${paid ? "free and paid events" : "free events only"}.`} />
      </div>
      {draft?.status === "changes_requested" && draft.reviewerNotes && <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}><b>tdc asked for changes:</b> {draft.reviewerNotes}</div>}
      {draft?.status === "submitted" && <div className="alert alert-info" role="status" style={{ marginBottom: 12 }}>in review: you can edit again after tdc's review.{draft.published ? " students still see the live version." : ""}</div>}
      {status === "cancelled" && <div className="alert alert-error" role="status" style={{ marginBottom: 12 }}>this event was cancelled. registered students were told; their registrations and tickets are kept.</div>}
      {draft?.cancel?.status === "requested" && status !== "cancelled" && <div className="alert" role="status" style={{ marginBottom: 12 }}>cancellation requested: confirm it from my events, or tdc confirms it.</div>}
      {errors.length > 0 && <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>{errors.map((e) => <div key={e}>{e}</div>)}</div>}
      <div className="ec-editor">
        <div className="ec-editor-main">
          <Card title="Event details" icon="calendar" tone="yellow">
            <fieldset disabled={locked} className="ec-fields">
              <Field label="category template" htmlFor="e-cat"><Select id="e-cat" value={c.category} onChange={(e) => setC((x) => ({ ...x, category: e.target.value, details: {} }))}>{(meta.categories || []).map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}</Select></Field>
              <AudienceFields idPrefix="e" value={audience} locked={!!draft?.audienceLocked} onChange={(v) => setC((x) => ({ ...x, audience: v.audience, audienceUniversity: v.universityId || null, audienceUniversityName: v.universityName || "" }))} />
              <CampusExcluded group="events" universityIds={audience.audience === "university" && audience.universityId ? [audience.universityId] : []} />
              <Field label="title" htmlFor="e-title"><Input id="e-title" value={c.title} maxLength={120} onChange={(e) => set("title", e.target.value)} /></Field>
              <Field label="description" hint="what students will do and get. no phone numbers, e-mails or payment details." htmlFor="e-desc"><Textarea id="e-desc" rows={6} value={c.description} maxLength={5000} onChange={(e) => set("description", e.target.value)} /></Field>
              <div className="ec-cover-field">
                <Field label="cover image (JPEG, PNG or WebP, up to 5 MB)" htmlFor="e-cover">
                  <input id="e-cover" type="file" accept="image/jpeg,image/png,image/webp" disabled={locked || busy === "cover"} onChange={(e) => onCover(e.target.files?.[0])} />
                </Field>
                {c.image && <Button size="sm" variant="secondary" onClick={() => set("image", "")}>remove cover</Button>}
              </div>
              {(template?.detailFields || []).map((f) => <DetailField key={f.key} f={f} value={c.details?.[f.key]} onChange={(v) => setDetail(f.key, v)} disabled={locked} />)}
            </fieldset>
          </Card>
          <Card title="Location and schedule" icon="pin" tone="purple">
            <fieldset disabled={locked} className="ec-fields">
              <Field label="venue" hint="building and room, as students should find it" htmlFor="e-venue"><Input id="e-venue" value={c.venue} maxLength={200} onChange={(e) => set("venue", e.target.value)} /></Field>
              <Field label="online link (for online events)" htmlFor="e-online"><Input id="e-online" type="url" value={c.onlineLink} placeholder="https://" onChange={(e) => set("onlineLink", e.target.value)} /></Field>
              <Field label="city" htmlFor="e-city"><Input id="e-city" value={c.city} maxLength={80} onChange={(e) => set("city", e.target.value)} /></Field>
              <div className="ec-field-pair">
                <Field label="starts (Asia/Karachi)" htmlFor="e-start"><Input id="e-start" type="datetime-local" value={ec.toKarachiInput(c.startAt)} onChange={(e) => set("startAt", ec.fromKarachiInput(e.target.value))} /></Field>
                <Field label="ends (Asia/Karachi)" htmlFor="e-end"><Input id="e-end" type="datetime-local" value={ec.toKarachiInput(c.endAt)} onChange={(e) => set("endAt", ec.fromKarachiInput(e.target.value))} /></Field>
              </div>
              <div className="ec-field-pair">
                <Field label="registration closes (Asia/Karachi, optional)" htmlFor="e-close"><Input id="e-close" type="datetime-local" value={ec.toKarachiInput(c.registrationCloses)} onChange={(e) => set("registrationCloses", ec.fromKarachiInput(e.target.value))} /></Field>
                <Field label="capacity (seats; empty = no limit)" hint={draft?.registrations ? `${draft.registrations.seatsTaken} already booked: capacity can't go lower` : ""} htmlFor="e-cap"><Input id="e-cap" type="number" min={1} value={c.capacity ?? ""} onChange={(e) => set("capacity", e.target.value === "" ? null : Number(e.target.value))} /></Field>
              </div>
            </fieldset>
          </Card>
          {paid && <PaidCard c={c} set={set} setC={setC} setAccount={setAccount} caps={paid.caps} locked={locked} priceLocked={!!draft?.registrations?.seatsTaken}
            agreement={<AgreementPanel wid={wid} status={paid.agreement} owner={owner} workspaceName={workspaceName} onAccepted={(a) => setPaid((p) => ({ ...p, agreement: a || { ...p.agreement, accepted: true } }))} />} />}
          <Card title="Registration questions" icon="file" tone="blue">
            <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>students register with their tdc account: tdc asks for their name and university (and an optional student ID only tdc sees). you see names and universities. a student's phone and e-mail (the ones on their tdc account) reach you only if they tick "share my contact details with the organizer". don't ask for phone numbers or e-mails in your questions.</p>
            <fieldset disabled={locked} className="ec-fields">
              {(c.questions || []).map((q, i) => (
                <div key={i} className="ec-question">
                  <Field label={`question ${i + 1}`} htmlFor={`q-${i}`}><Input id={`q-${i}`} value={q.label} maxLength={80} onChange={(e) => setQuestion(i, { label: e.target.value })} /></Field>
                  <Field label="answer type" htmlFor={`qt-${i}`}><Select id={`qt-${i}`} value={q.type} onChange={(e) => setQuestion(i, { type: e.target.value })}>{types.map((t) => <option key={t} value={t}>{QUESTION_LABEL[t] || t}</option>)}</Select></Field>
                  {["select", "multiselect"].includes(q.type) && <Field label="choices (one per line)" htmlFor={`qo-${i}`}><Textarea id={`qo-${i}`} value={(q.options || []).join("\n")} onChange={(e) => setQuestion(i, { options: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })} /></Field>}
                  <Checkbox label="required" checked={!!q.required} onChange={(e) => setQuestion(i, { required: e.target.checked })} />
                  <Button size="sm" variant="secondary" onClick={() => removeQuestion(i)}>remove question</Button>
                </div>
              ))}
              {(c.questions || []).length < 10 && <Button size="sm" variant="secondary" onClick={addQuestion}>add a question</Button>}
              {template?.suggestedQuestions?.length > 0 && (c.questions || []).length === 0 && (
                <Button size="sm" variant="secondary" style={{ marginLeft: 8 }} onClick={() => setC((x) => ({ ...x, questions: template.suggestedQuestions.slice(0, 10).map((q) => ({ key: q.key, label: q.label, type: q.type, required: !!q.required, options: q.options || [], keyLocked: true })) }))}>use the {template.name.toLowerCase()} questions</Button>
              )}
            </fieldset>
          </Card>
          {!locked && (
            <div className="ec-editor-actions">
              <Button variant="secondary" loading={busy === "save"} disabled={!!busy} onClick={onSave}>save draft</Button>
              <Button loading={busy === "submit"} disabled={!!busy} onClick={onSubmit}>{draft?.published ? "submit changes for review" : "submit for review"}</Button>
            </div>
          )}
          {draft?.revisions?.length > 0 && (
            <Card title="history" icon="clock" tone="sand">
              {draft.revisions.slice().reverse().map((r) => <div key={r.n} style={{ fontSize: 13, padding: "4px 0" }}>{ec.karachi(r.at)} · {r.byKind === "admin" ? "tdc" : "you"}: {r.action.replace(/_/g, " ")}{r.changed?.length ? ` (${r.changed.join(", ")})` : ""}{r.note ? `: ${r.note}` : ""}</div>)}
            </Card>
          )}
        </div>
        <aside className="ec-editor-sidebar" aria-label="Event preview and guidance">
          <Card title="Student preview" icon="eye" tone="sky"><EventPreview content={c} organizer={workspaceName} /></Card>
          {!!meta.contentRules?.length && (
            <Card title="Content rules" icon="shield" tone="orange">
              <ul className="ec-content-rules">{meta.contentRules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
            </Card>
          )}
          {draft?.published && draft.publishedContent && (draft.editUnderReview || draft.hasUnpublishedChanges) && (
            <Card title="live now" icon="check" tone="green">
              <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>students see this version until tdc approves your changes.</p>
              <EventPreview content={draft.publishedContent} />
            </Card>
          )}
          {draft?.published && <Card title="status" icon="chart" tone="green"><Facts rows={[["published", ec.karachi(draft.published.at)], ["seats booked", draft.registrations?.seatsTaken], ["seats left", draft.registrations?.seatsLeft == null ? "no limit" : draft.registrations.seatsLeft]]} /></Card>}
        </aside>
      </div>
    </>
  );
}
