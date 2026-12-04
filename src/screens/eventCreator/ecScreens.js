// eventCreator/ecScreens.js — the Event Creator portal's screens (EventCreator.js routes them; the editor is
// EventEditor.js): Dashboard, MyEvents, Registrations, ReviewInbox, Settings. Every call goes to the organizer API,
// which only ever answers for this workspace's own events.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, EmptyState, Facts, Field, Input, Modal, PageHeader, PageLoading, Pill, Select, StatCard, Table, TypeToConfirm, Checkbox, Textarea, toast } from "../../portal/kit";
import * as ec from "./ecApi";
import { EventPreview } from "./EventEditor";

const ACTION_TEXT = {
  "application.submitted": "application sent", "application.approved": "application approved", "application.rejected": "application not approved", "workspace.suspended": "workspace paused",
  "draft.submitted": "event sent for review", "draft.changes_requested": "tdc asked for changes", "draft.approved": "event approved", "event.published": "event published",
  "event.republished": "changes published", "cancel.requested": "cancellation requested", "event.cancelled": "event cancelled", "event.students_notified": "registered students told about a change",
};
const ago = (d) => (d ? new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const useLoad = (fn, deps) => {
  const [state, setState] = useState({ loading: true });
  const run = useCallback(() => { setState((s) => ({ ...s, loading: true })); Promise.resolve(fn()).then((data) => setState({ loading: false, data })).catch((e) => setState({ loading: false, error: ec.errorText(e) })); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [run]);
  return [state, run];
};
export function StatusPill({ draft }) {
  const s = ec.statusOf(draft);
  return <Pill tone={ec.STATUS_TONE[s]}>{draft?.cancel?.status === "requested" && s !== "cancelled" ? "cancel requested" : ec.STATUS_LABEL[s]}</Pill>;
}

export function Dashboard({ wid }) {
  const [{ loading, data, error }] = useLoad(() => ec.dashboard(wid), [wid]);
  if (loading) return <PageLoading />;
  if (error) return <EmptyState icon="alert" tone="red" title="couldn't load the dashboard" text={error} />;
  const t = data.totals || {};
  return (
    <>
      <PageHeader title={data.workspace?.name || "dashboard"} sub="your events at a glance." actions={<Link className="tdcp-btn tdcp-btn-primary" to="/event-creator/events/new">create event</Link>} />
      <div className="k-grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 16 }}>
        <StatCard label="upcoming events" value={data.upcoming.length} icon="calendar" tone="purple" />
        <StatCard label="in review" value={data.inReview.length} sub={data.changesRequested ? `${data.changesRequested} need changes` : ""} icon="check" tone="sky" />
        <StatCard label="registrations" value={t.registrations || 0} icon="users" tone="blue" />
        <StatCard label="seats left" value={t.seatsLeft == null ? "∞" : t.seatsLeft} sub={t.seatsLeft == null ? "some events have no limit" : ""} icon="ticket" tone="green" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
        <Card title="upcoming" icon="calendar" tone="purple">
          {data.upcoming.length ? data.upcoming.map((e) => (
            <div key={e.eventId} className="tdcp-row" style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0" }}>
              <Link to={`/event-creator/events/${e.draftId}`} style={{ fontWeight: 600 }}>{e.title}</Link>
              <span className="muted" style={{ fontSize: 13 }}>{e.date} · {e.seatsTaken} booked{e.seatsLeft != null ? `, ${e.seatsLeft} left` : ""}</span>
            </div>
          )) : <p className="muted">no upcoming events yet.</p>}
        </Card>
        <Card title="drafts in review" icon="check" tone="sky">
          {data.inReview.length ? data.inReview.map((d) => (
            <div key={d.draftId} style={{ padding: "8px 0" }}><Link to={`/event-creator/events/${d.draftId}`}>{d.title || "untitled"}</Link> <span className="muted" style={{ fontSize: 13 }}>sent {ago(d.submittedAt)}</span></div>
          )) : <p className="muted">nothing waiting for review.</p>}
        </Card>
        <Card title="recent activity" icon="clock" tone="sand">
          {data.activity.length ? data.activity.map((a, i) => (
            <div key={i} style={{ padding: "6px 0", fontSize: 14 }}>{ACTION_TEXT[a.action] || a.action} <span className="muted">· {ago(a.at)}</span>{a.note ? <div className="muted" style={{ fontSize: 13 }}>{a.note}</div> : null}</div>
          )) : <p className="muted">nothing yet.</p>}
        </Card>
      </div>
    </>
  );
}

export function MyEvents({ wid }) {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ status: "", category: "", from: "", to: "" });
  const [cats, setCats] = useState([]);
  useEffect(() => { ec.meta().then((m) => setCats((m?.categories || []).map((c) => c.name))).catch(() => {}); }, []);
  const params = useMemo(() => ({ ...(filters.status ? { status: filters.status } : {}), ...(filters.category ? { category: filters.category } : {}), ...(filters.from ? { from: ec.fromKarachiInput(`${filters.from}T00:00`) } : {}), ...(filters.to ? { to: ec.fromKarachiInput(`${filters.to}T23:59`) } : {}) }), [filters]);
  const [{ loading, data, error }, reload] = useLoad(() => ec.listEvents(wid, params), [wid, params]);
  const [cancelFor, setCancelFor] = useState(null);
  const [confirmFor, setConfirmFor] = useState(null);
  const [preview, setPreview] = useState(null);
  const act = async (fn, ok) => { try { await fn(); toast(ok); reload(); } catch (e) { toast(ec.errorText(e), "error"); } };
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const columns = [
    { key: "title", label: "event", render: (d) => <Link to={`/event-creator/events/${d.id}`} style={{ fontWeight: 600 }}>{d.title || "untitled"}</Link> },
    { key: "status", label: "status", render: (d) => <StatusPill draft={d} /> },
    { key: "category", label: "category" },
    { key: "audience", label: "audience", render: (d) => (d.audience === "university" ? `My Campus: ${d.audienceUniversityName || "one university"}` : "everyone") },
    { key: "startAt", label: "starts (Karachi)", render: (d) => ec.karachi(d.startAt) },
    { key: "seats", label: "seats", render: (d) => (d.registrations ? `${d.registrations.seatsTaken}${d.registrations.capacity != null ? ` / ${d.registrations.capacity}` : ""}` : "–") },
    { key: "actions", label: "", render: (d) => (
      <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setPreview(d); }}>preview</Button>
        {["draft", "changes_requested"].includes(d.status) && d.cancel.status !== "cancelled" && <Button size="sm" variant="secondary" onClick={() => navigate(`/event-creator/events/${d.id}`)}>edit</Button>}
        {["draft", "changes_requested"].includes(d.status) && d.cancel.status !== "cancelled" && <Button size="sm" onClick={() => act(() => ec.submitEvent(wid, d.id), "sent for review")}>submit</Button>}
        <Button size="sm" variant="secondary" onClick={() => act(() => ec.duplicateEvent(wid, d.id), "duplicated as a new draft")}>duplicate</Button>
        {d.cancel.status === "none" && d.published && <Button size="sm" variant="danger" onClick={() => setCancelFor(d)}>request cancel</Button>}
        {d.cancel.status === "requested" && <Button size="sm" variant="danger" onClick={() => setConfirmFor(d)}>confirm cancel</Button>}
      </span>
    ) },
  ];
  return (
    <>
      <PageHeader title="my events" sub="drafts stay private until tdc approves them." actions={<Link className="tdcp-btn tdcp-btn-primary" to="/event-creator/events/new">create event</Link>} />
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <Field label="status" htmlFor="f-status"><Select id="f-status" value={filters.status} onChange={set("status")}><option value="">all</option><option value="draft">draft</option><option value="submitted">in review</option><option value="changes_requested">changes requested</option><option value="approved">published</option><option value="live">live (incl. edits)</option><option value="cancelled">cancelled</option></Select></Field>
        <Field label="category" htmlFor="f-cat"><Select id="f-cat" value={filters.category} onChange={set("category")}><option value="">all</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
        <Field label="from" htmlFor="f-from"><Input id="f-from" type="date" value={filters.from} onChange={set("from")} /></Field>
        <Field label="to" htmlFor="f-to"><Input id="f-to" type="date" value={filters.to} onChange={set("to")} /></Field>
      </div>
      {error ? <EmptyState icon="alert" tone="red" title="couldn't load your events" text={error} /> : (
        <Table label="my events" columns={columns} rows={data?.items || []} rowKey={(d) => d.id} loading={loading} empty={<EmptyState icon="calendar" tone="purple" title="no events yet" text="create your first event: it stays a private draft until you submit it." />} />
      )}
      <CancelRequest draft={cancelFor} onClose={() => setCancelFor(null)} onSend={(reason) => act(() => ec.requestCancel(wid, cancelFor.id, reason), "cancellation requested").then(() => setCancelFor(null))} />
      {confirmFor && (
        <TypeToConfirm title="cancel this event" sub="registered students get a notice. their registrations and tickets are kept. this can't be undone." expected={confirmFor.title} confirmLabel="cancel event"
          onClose={() => setConfirmFor(null)} onConfirm={() => act(() => ec.confirmCancel(wid, confirmFor.id, confirmFor.title), "event cancelled").then(() => setConfirmFor(null))} />
      )}
      {preview && <PreviewModal wid={wid} id={preview.id} onClose={() => setPreview(null)} />}
    </>
  );
}

function CancelRequest({ draft, onClose, onSend }) {
  const [reason, setReason] = useState("");
  if (!draft) return null;
  return (
    <Modal title="request a cancellation" sub={`"${draft.title}". you confirm it in a second step; tdc can confirm it too.`} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>keep the event</Button><Button variant="danger" disabled={reason.trim().length < 5} onClick={() => onSend(reason.trim())}>request cancel</Button></>}>
      <Field label="why (registered students see this)" htmlFor="cancel-reason"><Textarea id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
    </Modal>
  );
}

function PreviewModal({ wid, id, onClose }) {
  const [d, setD] = useState(null);
  useEffect(() => { ec.getEvent(wid, id).then((r) => setD(r.draft)).catch((e) => toast(ec.errorText(e), "error")); }, [wid, id]);
  return (
    <Modal title="preview" sub="how students see it in the tdc app" onClose={onClose} size="lg">
      {d ? <EventPreview content={d.content} organizer="" /> : <PageLoading />}
    </Modal>
  );
}

export function Registrations({ wid, canExport = false }) {
  const [{ data: list }] = useLoad(() => ec.listEvents(wid, { status: "live" }), [wid]);
  const events = (list?.items || []).filter((d) => d.published);
  const [eventId, setEventId] = useState(() => new URLSearchParams(window.location.search).get("event") || "");
  const [filters, setFilters] = useState({ university: "", ticketStatus: "", page: 1 });
  const chosen = eventId || events[0]?.id || "";
  const [state, setState] = useState({ loading: false });
  const [stat, setStat] = useState(null);
  const [answers, setAnswers] = useState(null);
  useEffect(() => {
    if (!chosen) return;
    setState({ loading: true });
    const params = { page: filters.page, limit: 25, ...(filters.university ? { university: filters.university } : {}), ...(filters.ticketStatus ? { ticketStatus: filters.ticketStatus } : {}) };
    ec.registrations(wid, chosen, params).then((data) => setState({ loading: false, data })).catch((e) => setState({ loading: false, error: ec.errorText(e) }));
    ec.stats(wid, chosen).then(setStat).catch(() => setStat(null));
  }, [wid, chosen, filters]);
  const qs = state.data?.questions || [];
  const [exporting, setExporting] = useState(false);
  // Phase 3a: the CSV (owner, manager; phone and e-mail only for students who agreed to share them; 10 an hour)
  const download = async () => {
    setExporting(true);
    try {
      const blob = await ec.exportCsv(wid, chosen);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(events.find((d) => d.id === chosen)?.title || "event").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-") || "event"}-registrations.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast(e?.response?.status === 429 ? "you can download 10 exports an hour. try again later." : "couldn't download the export", "error");
    } finally { setExporting(false); }
  };
  const columns = [
    { key: "name", label: "name" },
    { key: "university", label: "university" },
    { key: "registeredAt", label: "registered (Karachi)", render: (r) => ec.karachi(r.registeredAt) },
    { key: "seats", label: "seats" },
    { key: "ticketStatus", label: "ticket", render: (r) => <Pill tone={{ valid: "green", used: "blue", cancelled: "red", pending: "sand" }[r.ticketStatus]}>{r.ticketStatus}</Pill> },
    ...(qs.length ? [{ key: "answers", label: "answers", render: (r) => <Button size="sm" variant="secondary" onClick={() => setAnswers(r)}>view</Button> }] : []),
  ];
  return (
    <>
      <PageHeader title="registrations" sub={canExport ? "names, universities and ticket status. phone and e-mail only for students who chose to share them." : "names, universities and ticket status. contact details stay with tdc."}
        actions={canExport && chosen ? <Button variant="secondary" icon="download" loading={exporting} onClick={download}>export CSV</Button> : null} />
      {!events.length ? <EmptyState icon="users" tone="blue" title="no published events yet" text="registrations show here once an event is live." /> : (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <Field label="event" htmlFor="r-event"><Select id="r-event" value={chosen} onChange={(e) => { setEventId(e.target.value); setFilters((f) => ({ ...f, page: 1 })); }}>{events.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</Select></Field>
            <Field label="university" htmlFor="r-uni"><Input id="r-uni" value={filters.university} onChange={(e) => setFilters((f) => ({ ...f, university: e.target.value, page: 1 }))} placeholder="filter by university" /></Field>
            <Field label="ticket" htmlFor="r-ticket"><Select id="r-ticket" value={filters.ticketStatus} onChange={(e) => setFilters((f) => ({ ...f, ticketStatus: e.target.value, page: 1 }))}><option value="">all</option><option value="valid">valid</option><option value="used">used</option><option value="cancelled">cancelled</option><option value="pending">pending</option></Select></Field>
          </div>
          {stat && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 12 }}>
              <StatCard label="views" value={stat.views || 0} icon="eye" tone="sky" />
              {/* saves live only on the student's phone for now: the card appears once the server counts them */}
              {typeof stat.saves === "number" && <StatCard label="saves" value={stat.saves} icon="star" tone="yellow" />}
              <StatCard label="registrations" value={stat.registrations || 0} icon="users" tone="blue" />
              <StatCard label="seats left" value={stat.seatsLeft == null ? "∞" : stat.seatsLeft} icon="ticket" tone="green" />
            </div>
          )}
          {state.error ? <EmptyState icon="alert" tone="red" title="couldn't load registrations" text={state.error} /> : (
            <Table label="registrations" columns={columns} rows={state.data?.items || []} rowKey={(r) => r.id} loading={state.loading} empty={<EmptyState icon="users" tone="blue" title="no registrations yet" />} />
          )}
          {state.data?.pages > 1 && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
              <Button size="sm" variant="secondary" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>previous</Button>
              <span>page {state.data.page} of {state.data.pages} ({state.data.total})</span>
              <Button size="sm" variant="secondary" disabled={filters.page >= state.data.pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>next</Button>
            </div>
          )}
          {answers && (
            <Modal title={answers.name} sub={answers.university} onClose={() => setAnswers(null)}>
              <Facts rows={qs.map((q) => [q.label, Array.isArray(answers.answers[q.key]) ? answers.answers[q.key].join(", ") : answers.answers[q.key]])} />
            </Modal>
          )}
        </>
      )}
    </>
  );
}

export function ReviewInbox({ wid }) {
  const [{ loading, data, error }] = useLoad(() => ec.listEvents(wid, {}), [wid]);
  if (loading) return <PageLoading />;
  if (error) return <EmptyState icon="alert" tone="red" title="couldn't load the inbox" text={error} />;
  const items = (data.items || []).filter((d) => d.status !== "draft" || d.published);
  return (
    <>
      <PageHeader title="review inbox" sub="what tdc said about your events. a live event stays as it is while an edit is in review." />
      {!items.length ? <EmptyState icon="check" tone="sky" title="nothing sent for review yet" /> : items.map((d) => (
        <Card key={d.id} title={d.title || "untitled"} icon="calendar" tone="purple" action={<StatusPill draft={d} />}>
          {d.reviewerNotes && <div className="alert" role="note" style={{ marginBottom: 8 }}><b>tdc:</b> {d.reviewerNotes}</div>}
          <Facts rows={[
            ["sent", d.submittedAt ? ec.karachi(d.submittedAt) : ""],
            ["reviewed", d.reviewedAt ? ec.karachi(d.reviewedAt) : ""],
            ["live version", d.published ? (d.published.live ? `live since ${ec.karachi(d.published.at)}` : d.published.eventStatus) : "not published"],
            ["edit in review", d.editUnderReview ? "yes: students still see the live version" : d.hasUnpublishedChanges ? "unsent changes" : ""],
          ]} />
          <Link to={`/event-creator/events/${d.id}`} className="tdcp-btn tdcp-btn-secondary" style={{ marginTop: 8, display: "inline-block" }}>open</Link>
        </Card>
      ))}
    </>
  );
}

export function Settings({ wid, onSaved, team = false }) {
  const [{ loading, data, error }] = useLoad(() => ec.workspace(wid), [wid]);
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data?.workspace) setV({ name: data.workspace.name, city: data.workspace.city, phone: data.workspace.contact?.phone || "", publicContact: data.workspace.publicContact || "", ...data.workspace.notificationPrefs }); }, [data]);
  if (loading || (!v && !error)) return <PageLoading />;
  if (error) return <EmptyState icon="alert" tone="red" title="couldn't load settings" text={error} />;
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await ec.saveWorkspace(wid, { name: v.name, city: v.city, phone: v.phone, publicContact: v.publicContact, notificationPrefs: { reviewEmails: !!v.reviewEmails, ...(team ? { dailySummary: !!v.dailySummary } : { registrationDigest: !!v.registrationDigest }) } }); toast("saved"); onSaved?.(); } catch (err) { toast(ec.errorText(err), "error"); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  return (
    <form onSubmit={save} noValidate>
      <PageHeader title="settings" sub="your organizer profile. the name shows on your events once tdc publishes the next change." />
      <Card title="organizer profile" icon="users" tone="purple">
        <Field label="organizer name" htmlFor="s-name"><Input id="s-name" value={v.name} onChange={set("name")} maxLength={120} /></Field>
        <Field label="city" htmlFor="s-city"><Input id="s-city" value={v.city} onChange={set("city")} maxLength={80} /></Field>
        <Field label="phone (for tdc only)" htmlFor="s-phone"><Input id="s-phone" value={v.phone} onChange={set("phone")} inputMode="numeric" maxLength={11} /></Field>
        <Facts rows={[["account e-mail (for tdc only)", data.workspace.contact?.email], ["type", (ec.WORKSPACE_TYPES.find(([id]) => id === data.workspace.type) || [])[1]], ["university", data.workspace.universityName]]} />
      </Card>
      <Card title="public contact" icon="mail" tone="sky">
        <Field label="shown on your events as the contact" hint="e.g. your society's Instagram handle or a general e-mail" htmlFor="s-public"><Input id="s-public" value={v.publicContact} onChange={set("publicContact")} maxLength={200} /></Field>
      </Card>
      <Card title="notifications" icon="bell" tone="yellow">
        <Checkbox label="e-mail me when tdc reviews an event" checked={!!v.reviewEmails} onChange={set("reviewEmails")} />
        {team ? (
          <>
            <Checkbox label="a daily registrations summary (8 pm, only on days with new registrations)" checked={!!v.dailySummary} onChange={set("dailySummary")} />
            <p className="muted" style={{ fontSize: 13 }}>sent to your account e-mail. organizers can't send pushes to students: tdc decides event pushes.</p>
            <Link to="/event-creator/team" className="tdcp-btn tdcp-btn-secondary" style={{ display: "inline-block" }}>manage your team</Link>
          </>
        ) : (
          <>
            <Checkbox label="a daily registrations summary" checked={!!v.registrationDigest} onChange={set("registrationDigest")} />
            <p className="muted" style={{ fontSize: 13 }}>saved with your profile; tdc starts sending these e-mails in a later update. organizers can't send pushes to students: tdc decides event pushes.</p>
          </>
        )}
      </Card>
      <Button type="submit" loading={busy}>save</Button>
    </form>
  );
}
