// AdminEventCreator.js — the Event Creator's two admin queues (Phase 1, flag eventCreatorV1):
//   OrganizerApplications   approve / reject (with a reason) / pause organizers; opens their documents (organizers.review)
//   EventReviews            organizers' events and edits: the content checklist, approve (= publish) or request changes
//                           with notes; cancellation requests (confirm). (events.review)
// Phase 3b (paid organizer events, eventPaidV1):
//   EventDisputes           students' reports on paid events: upheld / rejected with a note (the student sees it); an
//                           upheld dispute counts against the organizer and can pause the workspace. The payment
//                           screenshot opens only from here, through a 5-minute link (logged). (events.review)
//   OpenRefunds             cancelled paid events with refunds still owed, oldest first (events.review)
//   the organizer drawer    lifts or restores the new-organizer cap (organizers.review, a reason is logged)
// The server checks every permission again; menu items show only once the Event Creator is on (AdminDashboard.js).
import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Drawer, EmptyState, Facts, Field, Modal, PageHeader, Pill, SearchInput, Segmented, Table, Textarea, Checkbox, toast } from "../portal/kit";
import "./styles/AdminUserList.css";
import PartnerPortalAccess from "../portal/PartnerPortalAccess";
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
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [{ loading, items, error }, reload] = useList(() => ec.adminApplications(status), [status]);
  const term = search.trim().toLowerCase();
  const shown = items.filter((app) => !term || [app.name, app.owner?.name, app.owner?.email, app.universityName, app.city]
    .some((value) => value?.toLowerCase().includes(term)));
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
    { key: "status", label: "status", render: (a) => <Pill tone={{ active: "green", pending: "orange", rejected: "red", suspended: "sand" }[a.status]}>{a.status === "active" ? "Approved" : a.status === "suspended" ? "Paused" : a.status}</Pill> },
    { key: "universityName", label: "university" },
    { key: "verification", label: "verification", render: (a) => (a.verification?.method === "document" ? `${a.documents.length} document${a.documents.length === 1 ? "" : "s"}` : <span>{a.verification?.universityEmail} {a.verification?.domainMatches ? <Pill tone="green">matches the university</Pill> : <Pill tone="orange">domain not on file</Pill>}</span>) },
    { key: "owner", label: "account", render: (a) => (a.owner ? `${a.owner.accountType === "organizer" ? "new events account" : `existing ${a.owner.accountType}`}` : "–") },
    { key: "createdAt", label: "applied", render: (a) => new Date(a.createdAt).toLocaleDateString() },
  ];
  return (
    <>
      <div className="k-page aul aul-creators">
        <PageHeader title="all event creators" sub="Browse organizer accounts and review applications." />
        <div className="k-card aul-directory-filters">
          <div className="aul-filter-heading">
            <div>
              <h2>Filter event creators</h2>
              {!loading && !error && <p aria-live="polite">{shown.length} of {items.length} loaded organizers</p>}
            </div>
            <Button size="sm" variant="secondary" disabled={status === "all" && !search} onClick={() => { setStatus("all"); setSearch(""); }}>Clear filters</Button>
          </div>
          <SearchInput aria-label="Search event creators" placeholder="Search by organizer, account, university, or city" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Segmented label="status" value={status} onChange={setStatus} options={[{ value: "all", label: "All" }, { value: "pending", label: "Pending" }, { value: "active", label: "Approved" }, { value: "rejected", label: "Rejected" }, { value: "suspended", label: "Paused" }]} />
        </div>
        {error ? <EmptyState icon="alert" tone="red" title="couldn't load applications" text={error} /> : <Table label="organizer applications" columns={columns} rows={shown} rowKey={(a) => a.id} loading={loading} onRowClick={setOpen} empty={<EmptyState icon="shield" tone="purple" title={term ? "No matching event creators" : "No applications here"} />} />}
      </div>
      {open && (
        <Drawer title={open.name} sub={TYPE[open.type]} onClose={() => setOpen(null)} footer={
          <>
            {open.status === "active" && open.owner && <PartnerPortalAccess portal="organizer" targetId={open.id} name={open.owner.name || open.name} />}
            {open.status !== "active" && <Button onClick={() => setDecide({ app: open, action: "approve" })}>approve</Button>}
            {open.status === "pending" && <Button variant="danger" onClick={() => setDecide({ app: open, action: "reject" })}>reject</Button>}
            {open.status === "active" && <Button variant="danger" onClick={() => setDecide({ app: open, action: "suspend" })}>pause</Button>}
          </>
        }>
          <div className="aul-modal">
            <div className="aul-grid">
              <Card title="Organizer workspace" icon="calendar" tone="purple">
                <Facts rows={[["Status", open.status], ["University", open.universityName], ["City", open.city], ["Phone", open.contact?.phone]]} />
              </Card>
              <Card title="Account and verification" icon="shield" tone="sky">
                <Facts rows={[["Account", open.owner ? `${open.owner.name} (${open.owner.accountType})` : ""], ["Account e-mail", open.owner?.email], ["University e-mail", open.verification?.universityEmail], ["Domain check", open.verification?.method === "university_email" ? (open.verification.domainMatches ? "Matches the university domain" : "Domain not on file") : ""], ["Review reason", open.reason]]} />
              </Card>
            </div>
          </div>
          {open.status === "active" && <PaidCap app={open} onDone={() => { setOpen(null); reload(); }} />}
          {open.agreement && <Facts rows={[["organizer agreement", agreementText(open.agreement)]]} />}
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

// Phase 3b: a paid event's payment section, reviewed with the event (never in public event replies)
const accountText = (a) => [ec.METHOD_LABEL[a.method] || a.method, a.accountTitle, a.bankName, a.accountNumber, a.iban].filter(Boolean).join(" · ");
export const paidFacts = (c) => [
  ["ticket price", `PKR ${Number(c?.fee?.amount || 0).toLocaleString("en-PK")} (paid to the organizer; no tdc fee)`],
  ["payment accounts", (c?.paymentAccounts || []).map(accountText).join("; ") || "none"],
  ["refund policy", c?.refundPolicy || "missing"],
  ["refund contact", c?.refundContact || "missing"],
];

// the Organizer Agreement for paid events: the current version, accepted or not, and when
export const agreementText = (a) => (!a ? "–" : !a.published ? `${a.version}: not published yet` : a.accepted ? `${a.version} accepted${a.acceptedAt ? ` on ${ec.karachi(a.acceptedAt)}` : ""}` : `${a.version} not accepted`);

// Phase 3b: the new-organizer cap (PKR 3,000 a ticket, 100 paid seats an event until 3 completed events with no
// upheld dispute); lifting or restoring it is logged with the reason
function PaidCap({ app, onDone }) {
  const lifted = !!app.paidCap?.lifted;
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await ec.adminPaidCap(app.id, !lifted, reason.trim()); toast(lifted ? "cap restored" : "cap lifted"); onDone(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Card title="paid events cap" icon="wallet" tone="green">
      <p style={{ fontSize: 14, marginTop: 0 }}>{lifted ? `lifted${app.paidCap?.reason ? `: ${app.paidCap.reason}` : ""}. this organizer can set any price and seat count.` : "new-organizer cap: up to PKR 3,000 a ticket and 100 paid seats an event, until 3 completed events with no upheld dispute."}</p>
      <Field label={`reason to ${lifted ? "restore" : "lift"} the cap (logged)`} htmlFor="cap-reason"><Textarea id="cap-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      <Button size="sm" variant={lifted ? "secondary" : "primary"} loading={busy} disabled={reason.trim().length < 5} onClick={send}>{lifted ? "restore the cap" : "lift the cap"}</Button>
    </Card>
  );
}

const DISPUTE_TONE = { open: "orange", upheld: "red", rejected: "sand" };
export function EventDisputes() {
  const [status, setStatus] = useState("open");
  const [{ loading, items, error }, reload] = useList(() => ec.adminDisputes(status), [status]);
  const [openId, setOpenId] = useState(null);
  const columns = [
    { key: "event", label: "event", render: (d) => <b>{d.event?.title || "–"}</b> },
    { key: "workspace", label: "organizer", render: (d) => d.workspace?.name },
    { key: "reason", label: "reason", render: (d) => d.reasonLabel || d.reason },
    { key: "amount", label: "paid", render: (d) => (d.payment ? `PKR ${Number(d.payment.amount || 0).toLocaleString("en-PK")} (${d.payment.status})` : "–") },
    { key: "status", label: "status", render: (d) => <Pill tone={DISPUTE_TONE[d.status]}>{d.status}</Pill> },
    { key: "createdAt", label: "reported", render: (d) => ec.karachi(d.createdAt) },
  ];
  return (
    <>
      <PageHeader title="event disputes" sub="students' reports on paid organizer events. upheld disputes count against the organizer." />
      <Segmented label="status" value={status} onChange={setStatus} options={[{ value: "open", label: "open" }, { value: "upheld", label: "upheld" }, { value: "rejected", label: "rejected" }]} />
      {error ? <EmptyState icon="alert" tone="red" title="couldn't load disputes" text={error} /> : <Table label="event disputes" columns={columns} rows={items} rowKey={(d) => d.id} loading={loading} onRowClick={(d) => setOpenId(d.id)} empty={<EmptyState icon="shield" tone="green" title="no disputes here" />} />}
      {openId && <DisputeDrawer id={openId} onClose={() => setOpenId(null)} onDone={() => { setOpenId(null); reload(); }} />}
    </>
  );
}

function DisputeDrawer({ id, onClose, onDone }) {
  const [d, setD] = useState(null);
  const [note, setNote] = useState("");
  const [pause, setPause] = useState(false);
  const [busy, setBusy] = useState("");
  const [proof, setProof] = useState(null);
  useEffect(() => { ec.adminDispute(id).then((r) => setD(r.dispute)).catch((e) => toast(ec.errorText(e), "error")); }, [id]);
  if (!d) return <Drawer title="loading…" onClose={onClose}><p className="muted">loading…</p></Drawer>;
  const open = d.status === "open";
  const decide = async (outcome) => {
    setBusy(outcome);
    try { await ec.adminDecideDispute(id, { outcome, note: note.trim(), pause: outcome === "upheld" && pause }); toast(outcome === "upheld" ? (pause ? "upheld; the organizer is paused" : "upheld") : "rejected"); onDone(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };
  const viewProof = async () => {
    setBusy("proof");
    try { const l = await ec.adminDisputeProof(id); setProof(ec.proofUrl(l.url)); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };
  return (
    <Drawer title={d.event?.title || "dispute"} sub={`${d.workspace?.name || ""} · ${d.reasonLabel || d.reason}`} onClose={onClose} footer={open ? (
      <>
        <Button variant="secondary" loading={busy === "rejected"} disabled={note.trim().length < 5} onClick={() => decide("rejected")}>reject</Button>
        <Button variant="danger" loading={busy === "upheld"} disabled={note.trim().length < 5} onClick={() => decide("upheld")}>uphold</Button>
      </>
    ) : null}>
      <Facts rows={[
        ["status", d.status], ["reason", d.reasonLabel || d.reason], ["student's words", d.details], ["reported", ec.karachi(d.createdAt)],
        ["student", `${d.student?.name || ""}${d.student?.university ? ` · ${d.student.university}` : ""}`], ["student e-mail", d.student?.email],
        ["paid", d.payment ? `PKR ${Number(d.payment.amount || 0).toLocaleString("en-PK")} by ${ec.METHOD_LABEL[d.payment.method] || d.payment.method || "–"} · ${d.payment.status}` : "–"],
        ["transaction ID", d.payment?.transactionId], ["refund", d.payment?.refund && d.payment.refund !== "none" ? ec.PAYMENT_LABEL[d.payment.refund] : "–"],
        ["event", d.event ? `${d.event.status}${d.event.date ? ` · ${d.event.date}` : ""}` : "–"], ["organizer's refund contact", d.event?.refundContact],
        ["organizer", `${d.workspace?.name || ""} (${d.workspace?.status || ""}) · ${d.upheldForWorkspace || 0} upheld dispute${d.upheldForWorkspace === 1 ? "" : "s"}`],
        ...(open ? [] : [["decision", d.decisionNote], ["workspace paused", d.paused ? "yes" : "no"]]),
      ]} />
      {d.payment?.hasProof && (
        <div style={{ margin: "12px 0" }}>
          <Button size="sm" variant="secondary" loading={busy === "proof"} onClick={viewProof}>view the payment screenshot (logged)</Button>
          {proof && (
            <div style={{ marginTop: 8 }}>
              <img src={proof} alt="the student's payment screenshot" referrerPolicy="no-referrer" style={{ maxWidth: "100%", borderRadius: 12, display: "block" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
              <a href={proof} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>open in a new tab (link works for 5 minutes)</a>
            </div>
          )}
        </div>
      )}
      {open && (
        <Card title="decision" icon="shield" tone="orange">
          <Field label="note (required; the student sees it)" htmlFor="dp-note"><Textarea id="dp-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
          <Checkbox label="if upheld, also pause the organizer's workspace" checked={pause} onChange={(e) => setPause(e.target.checked)} />
        </Card>
      )}
    </Drawer>
  );
}

export function OpenRefunds() {
  const [{ loading, items, error }] = useList(() => ec.adminRefunds(), []);
  const columns = [
    { key: "title", label: "event", render: (r) => <b>{r.title}</b> },
    { key: "workspace", label: "organizer" },
    { key: "open", label: "refunds owed" },
    { key: "amount", label: "amount", render: (r) => `PKR ${Number(r.amount || 0).toLocaleString("en-PK")}` },
    { key: "refundContact", label: "refund contact" },
    { key: "oldest", label: "open since", render: (r) => (r.oldest ? ec.karachi(r.oldest) : "–") },
  ];
  return (
    <>
      <PageHeader title="open refunds" sub="cancelled paid events where the organizer still owes students a refund. the organizer marks each student refunded; students can report one that isn't." />
      {error ? <EmptyState icon="alert" tone="red" title="couldn't load refunds" text={error} /> : <Table label="open refunds" columns={columns} rows={items} rowKey={(r) => r.eventId} loading={loading} empty={<EmptyState icon="wallet" tone="green" title="no refunds owed" />} />}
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
        {Number(d.content?.fee?.amount || 0) > 0 && <Facts rows={paidFacts(d.content)} />}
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
