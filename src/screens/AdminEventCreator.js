// AdminEventCreator.js — the Event Creator's two admin queues (Phase 1, flag eventCreatorV1):
//   OrganizerApplications   approve / reject (with a reason) / pause organizers; opens their documents (organizers.review)
//   EventReviews            organizers' events and edits: the content checklist, approve (= publish) or request changes
//                           with notes; cancellation requests (confirm). (events.review)
// The server checks every permission again; menu items show only once the Event Creator is on (AdminDashboard.js).
import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Drawer, EmptyState, Facts, Field, Modal, PageHeader, Pill, Segmented, Table, Textarea, Checkbox, toast } from "../portal/kit";
import * as ec from "./eventCreator/ecApi";
import { EventPreview } from "./eventCreator/EventEditor";

const TYPE = Object.fromEntries(ec.WORKSPACE_TYPES);
const useList = (fn, deps) => {
  const [s, setS] = useState({ loading: true, items: [] });
  const run = useCallback(() => { setS((x) => ({ ...x, loading: true })); fn().then((r) => setS({ loading: false, items: r?.items || [] })).catch((e) => setS({ loading: false, items: [], error: ec.errorText(e) })); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [run]);
  return [s, run];
};

export function OrganizerApplications() {
  const [status, setStatus] = useState("pending");
  const [{ loading, items, error }, reload] = useList(() => ec.adminApplications(status), [status]);
  const [open, setOpen] = useState(null);
  const [decide, setDecide] = useState(null); // { app, action }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const viewDoc = async (app, doc) => {
    try { const blob = await ec.adminDocumentBlob(app.id, doc.id); const url = URL.createObjectURL(blob); window.open(url, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { toast(ec.errorText(e), "error"); }
  };
  const send = async () => {
    setBusy(true);
    try { await ec.adminDecideApplication(decide.app.id, decide.action, reason.trim()); toast(decide.action === "approve" ? "organizer approved" : decide.action === "reject" ? "application rejected" : "organizer paused"); setDecide(null); setOpen(null); setReason(""); reload(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(false); }
  };
  const columns = [
    { key: "name", label: "organizer", render: (a) => <b>{a.name}</b> },
    { key: "type", label: "type", render: (a) => TYPE[a.type] || a.type },
    { key: "universityName", label: "university" },
    { key: "verification", label: "verification", render: (a) => (a.verification?.method === "document" ? `${a.documents.length} document${a.documents.length === 1 ? "" : "s"}` : <span>{a.verification?.universityEmail} {a.verification?.domainMatches ? <Pill tone="green">matches the university</Pill> : <Pill tone="orange">domain not on file</Pill>}</span>) },
    { key: "owner", label: "account", render: (a) => (a.owner ? `${a.owner.accountType === "organizer" ? "new events account" : `existing ${a.owner.accountType}`}` : "–") },
    { key: "createdAt", label: "applied", render: (a) => new Date(a.createdAt).toLocaleDateString() },
  ];
  return (
    <>
      <PageHeader title="event organizers" sub="applications to run events on tdc. approve only organizers you could verify." />
      <Segmented label="status" value={status} onChange={setStatus} options={[{ value: "pending", label: "pending" }, { value: "active", label: "approved" }, { value: "rejected", label: "rejected" }, { value: "suspended", label: "paused" }]} />
      {error ? <EmptyState icon="alert" tone="red" title="couldn't load applications" text={error} /> : <Table label="organizer applications" columns={columns} rows={items} rowKey={(a) => a.id} loading={loading} onRowClick={setOpen} empty={<EmptyState icon="shield" tone="purple" title="no applications here" />} />}
      {open && (
        <Drawer title={open.name} sub={TYPE[open.type]} onClose={() => setOpen(null)} footer={
          <>
            {open.status !== "active" && <Button onClick={() => setDecide({ app: open, action: "approve" })}>approve</Button>}
            {open.status === "pending" && <Button variant="danger" onClick={() => setDecide({ app: open, action: "reject" })}>reject</Button>}
            {open.status === "active" && <Button variant="danger" onClick={() => setDecide({ app: open, action: "suspend" })}>pause</Button>}
          </>
        }>
          <Facts rows={[["status", open.status], ["university", open.universityName], ["city", open.city], ["phone", open.contact?.phone], ["account e-mail", open.owner?.email], ["account", open.owner ? `${open.owner.name} (${open.owner.accountType})` : ""], ["university e-mail", open.verification?.universityEmail], ["domain check", open.verification?.method === "university_email" ? (open.verification.domainMatches ? "matches the university's domain" : "not one of the university's domains on file") : "–"], ["reason", open.reason]]} />
          <h4>documents</h4>
          {open.documents.length ? open.documents.map((d) => <div key={d.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0" }}><span>{d.kind.replace(/_/g, " ")} · {d.fileName} · {Math.round(d.size / 1024)} KB</span><Button size="sm" variant="secondary" onClick={() => viewDoc(open, d)}>open</Button></div>) : <p className="muted">no documents uploaded.</p>}
        </Drawer>
      )}
      {decide && (
        <Modal title={`${decide.action === "approve" ? "approve" : decide.action === "reject" ? "reject" : "pause"} ${decide.app.name}`} sub={decide.action === "approve" ? "they can create events (each event is still reviewed)." : "the organizer sees your reason."} onClose={() => setDecide(null)}
          footer={<><Button variant="secondary" onClick={() => setDecide(null)}>back</Button><Button variant={decide.action === "approve" ? "primary" : "danger"} loading={busy} disabled={decide.action !== "approve" && reason.trim().length < 5} onClick={send}>{decide.action}</Button></>}>
          <Field label={decide.action === "approve" ? "note (optional)" : "reason"} htmlFor="app-reason"><Textarea id="app-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
        </Modal>
      )}
    </>
  );
}

const CHANGE_LABEL = { time: "time", venue: "venue", capacity: "capacity", questions: "questions", registration_close: "registration close" };
export function EventReviews() {
  const [status, setStatus] = useState("submitted");
  const [{ loading, items, error }, reload] = useList(() => ec.adminReviews(status), [status]);
  const [openId, setOpenId] = useState(null);
  const columns = [
    { key: "title", label: "event", render: (d) => <b>{d.title || "untitled"}</b> },
    { key: "workspace", label: "organizer", render: (d) => d.workspace?.name },
    { key: "kind", label: "kind", render: (d) => (d.published ? "edit of a live event" : "new event") },
    { key: "changes", label: "changes after registrations", render: (d) => (d.sensitiveChanges?.length ? d.sensitiveChanges.map((k) => <Pill key={k} tone="orange">{CHANGE_LABEL[k] || k}</Pill>) : "–") },
    { key: "registered", label: "registered", render: (d) => d.registeredStudents || 0 },
    { key: "submittedAt", label: "sent", render: (d) => (d.submittedAt ? ec.karachi(d.submittedAt) : "–") },
  ];
  return (
    <>
      <PageHeader title="event reviews" sub="organizers' events and edits. nothing reaches students until you approve it." />
      <Segmented label="queue" value={status} onChange={setStatus} options={[{ value: "submitted", label: "to review" }, { value: "cancel_requested", label: "cancel requests" }, { value: "changes_requested", label: "changes requested" }, { value: "approved", label: "published" }]} />
      {error ? <EmptyState icon="alert" tone="red" title="couldn't load the queue" text={error} /> : <Table label="event reviews" columns={columns} rows={items} rowKey={(d) => d.id} loading={loading} onRowClick={(d) => setOpenId(d.id)} empty={<EmptyState icon="calendar" tone="purple" title="nothing to review" />} />}
      {openId && <ReviewDrawer id={openId} onClose={() => setOpenId(null)} onDone={() => { setOpenId(null); reload(); }} />}
    </>
  );
}

function ReviewDrawer({ id, onClose, onDone }) {
  const [d, setD] = useState(null);
  const [checks, setChecks] = useState({});
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => { ec.adminReview(id).then((r) => { setD(r.draft); setReason(r.draft?.cancel?.reason || ""); }).catch((e) => toast(ec.errorText(e), "error")); }, [id]);
  if (!d) return <Drawer title="loading…" onClose={onClose}><p className="muted">loading…</p></Drawer>;
  const allChecked = (d.checklist || []).every((c) => checks[c.key]);
  const run = async (kind, fn, ok) => { setBusy(kind); try { const r = await fn(); toast(typeof ok === "function" ? ok(r) : ok); onDone(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); } };
  const inReview = d.status === "submitted";
  return (
    <Drawer title={d.title || "untitled"} sub={`${d.workspace?.name || ""}${d.published ? " · edit of a live event" : " · new event"}`} onClose={onClose} footer={
      <>
        {inReview && <Button variant="secondary" loading={busy === "changes"} disabled={notes.trim().length < 5} onClick={() => run("changes", () => ec.adminDecideReview(id, { action: "request_changes", notes: notes.trim() }), "changes requested")}>request changes</Button>}
        {inReview && <Button loading={busy === "approve"} disabled={!allChecked} onClick={() => run("approve", () => ec.adminDecideReview(id, { action: "approve", checklist: checks, notes: notes.trim() }), (r) => (r?.studentsNotified ? `published; ${r.studentsNotified} registered students told about the change` : "published"))}>approve and publish</Button>}
        {d.cancel?.status !== "cancelled" && <Button variant="danger" onClick={() => setCancelOpen(true)}>{d.cancel?.status === "requested" ? "confirm cancellation" : "cancel event"}</Button>}
      </>
    }>
      {d.cancel?.status === "requested" && <div className="alert alert-error" role="status">the organizer asked to cancel: {d.cancel.reason}</div>}
      {d.sensitiveChanges?.length > 0 && <div className="alert" role="status">{d.registeredStudents} students registered. changed: {d.sensitiveChanges.map((k) => CHANGE_LABEL[k] || k).join(", ")}. time and venue changes are sent to them when you publish.</div>}
      {d.changedFromLive?.length > 0 && <p className="muted" style={{ fontSize: 13 }}>changed from the live version: {d.changedFromLive.join(", ")}</p>}
      <Card title="content checklist" icon="shield" tone="orange">
        {(d.checklist || []).map((c) => <Checkbox key={c.key} label={c.label} checked={!!checks[c.key]} disabled={!inReview} onChange={(e) => setChecks((x) => ({ ...x, [c.key]: e.target.checked }))} />)}
        <Field label="notes to the organizer (required to request changes)" htmlFor="rv-notes"><Textarea id="rv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} disabled={!inReview} /></Field>
      </Card>
      <Card title={d.published ? "the edit" : "the event"} icon="eye" tone="sky"><EventPreview content={d.content} organizer={d.workspace?.name} /></Card>
      {d.publishedContent && d.changedFromLive?.length > 0 && <Card title="live now" icon="check" tone="green"><EventPreview content={d.publishedContent} organizer={d.workspace?.name} /></Card>}
      <Card title="details" icon="file" tone="sand">
        <Facts rows={[["category", d.content?.category], ["venue", d.content?.venue], ["online link", d.content?.onlineLink], ["city", d.content?.city], ["starts", ec.karachi(d.content?.startAt)], ["ends", ec.karachi(d.content?.endAt)], ["registration closes", d.content?.registrationCloses ? ec.karachi(d.content.registrationCloses) : "when it starts"], ["capacity", d.content?.capacity ?? "no limit"], ["questions", (d.content?.questions || []).map((q) => `${q.label} (${q.type}${q.required ? ", required" : ""})`).join("; ")]]} />
      </Card>
      {cancelOpen && (
        <Modal title="cancel this event" sub="registered students get a push and an in-app notice. registrations and tickets are kept." onClose={() => setCancelOpen(false)}
          footer={<><Button variant="secondary" onClick={() => setCancelOpen(false)}>back</Button><Button variant="danger" loading={busy === "cancel"} disabled={reason.trim().length < 5} onClick={() => run("cancel", () => ec.adminCancel(id, reason.trim()), (r) => `cancelled; ${r?.studentsNotified || 0} students told`)}>cancel event</Button></>}>
          <Field label="reason" htmlFor="rv-cancel"><Textarea id="rv-cancel" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
        </Modal>
      )}
    </Drawer>
  );
}
