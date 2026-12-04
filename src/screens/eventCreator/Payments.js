// eventCreator/Payments.js — Phase 3b (flag eventPaidV1): a paid event's payments, for the owner and managers (check-in
// staff never see this page or its API). Students pay the organizer directly and upload a screenshot:
//   to check   verify (issues the ticket) or reject with a reason (the seat is freed; the student can send a new one)
//   screenshot opens through a 5-minute signed link (logged); it's deleted 180 days after the event ends
//   refunds    a cancelled paid event: every paid (or paying) student is owed a refund; mark each one refunded
import React, { useCallback, useEffect, useState } from "react";
import { Button, EmptyState, Facts, Field, Modal, PageHeader, Pill, Select, Table, Textarea, toast } from "../../portal/kit";
import * as ec from "./ecApi";

const TABS = [["pending", "to check"], ["verified", "verified"], ["rejected", "rejected"], ["refund_pending", "refund owed"], ["refunded", "refunded"]];
const money = (n) => `PKR ${Number(n || 0).toLocaleString("en-PK")}`;

export default function Payments({ wid, canDecide = true, canRefund = true }) {
  const [events, setEvents] = useState(null);
  const [eventId, setEventId] = useState(() => new URLSearchParams(window.location.search).get("event") || "");
  const [tab, setTab] = useState("pending");
  const [state, setState] = useState({ loading: false });
  const [proof, setProof] = useState(null);
  const [reject, setReject] = useState(null);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let on = true;
    ec.listEvents(wid).then((r) => on && setEvents((r?.items || []).filter((d) => d.published && d.price > 0))).catch(() => on && setEvents([]));
    return () => { on = false; };
  }, [wid]);
  const chosen = eventId || events?.[0]?.id || "";
  const load = useCallback(() => {
    if (!chosen) return;
    setState((s) => ({ ...s, loading: true }));
    ec.payments(wid, chosen, tab).then((data) => setState({ loading: false, data })).catch((e) => setState({ loading: false, error: ec.errorText(e) }));
  }, [wid, chosen, tab]);
  useEffect(() => { load(); }, [load]);

  const verify = async (r) => {
    setBusy(`v-${r.id}`);
    try { await ec.decidePayment(wid, chosen, r.id, "verify"); toast(`${r.name}'s payment verified: their ticket is issued`); load(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };
  const sendReject = async () => {
    setBusy("reject");
    try { await ec.decidePayment(wid, chosen, reject.row.id, "reject", reject.reason); toast("rejected: the student can send a new screenshot"); setReject(null); load(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };
  const openProof = async (r) => {
    setBusy(`p-${r.id}`);
    try { const l = await ec.proofLink(wid, chosen, r.id); setProof({ row: r, url: ec.proofUrl(l.url), expiresAt: l.expiresAt }); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };
  const refund = async (r, status) => {
    setBusy(`r-${r.id}`);
    try { await ec.markRefund(wid, chosen, r.id, status); toast(status === "refunded" ? `${r.name} marked refunded` : "marked as still owed"); load(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(""); }
  };

  const counts = state.data?.counts || {};
  const columns = [
    { key: "name", label: "student" },
    { key: "university", label: "university" },
    { key: "amount", label: "amount", render: (r) => `${money(r.amount)}${r.seats > 1 ? ` (${r.seats} seats)` : ""}` },
    { key: "method", label: "paid by", render: (r) => ec.METHOD_LABEL[r.method] || r.method || "—" },
    { key: "transactionId", label: "transaction ID" },
    { key: "submittedAt", label: "sent (Karachi)", render: (r) => (r.submittedAt ? ec.karachi(r.submittedAt) : "—") },
    { key: "status", label: "status", render: (r) => <Pill tone={ec.PAYMENT_TONE[r.refund?.status !== "none" ? r.refund.status : r.status]}>{ec.PAYMENT_LABEL[r.refund?.status !== "none" ? r.refund.status : r.status] || r.status}</Pill> },
    {
      key: "actions", label: "", render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {r.hasProof && <Button size="sm" variant="secondary" loading={busy === `p-${r.id}`} onClick={() => openProof(r)}>screenshot</Button>}
          {canDecide && r.status === "pending" && r.refund?.status === "none" && <Button size="sm" loading={busy === `v-${r.id}`} onClick={() => verify(r)}>verify</Button>}
          {canDecide && r.status === "pending" && r.refund?.status === "none" && <Button size="sm" variant="secondary" onClick={() => setReject({ row: r, reason: "" })}>reject</Button>}
          {canRefund && r.refund?.status === "refund_pending" && <Button size="sm" loading={busy === `r-${r.id}`} onClick={() => refund(r, "refunded")}>mark refunded</Button>}
          {canRefund && r.refund?.status === "refunded" && <Button size="sm" variant="secondary" loading={busy === `r-${r.id}`} onClick={() => refund(r, "refund_pending")}>undo</Button>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="payments" sub="students pay you directly and send a screenshot. verify it to issue their ticket. tdc takes no fee and never holds the money." />
      {events === null ? null : !events.length ? (
        <EmptyState icon="wallet" tone="green" title="no paid events yet" text="set a ticket price on an event: its payments show here once it's live." />
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12, alignItems: "end" }}>
            <Field label="event" htmlFor="pay-event"><Select id="pay-event" value={chosen} onChange={(e) => setEventId(e.target.value)}>{events.map((d) => <option key={d.id} value={d.id}>{d.title} ({money(d.price)})</option>)}</Select></Field>
          </div>
          <div role="tablist" aria-label="payment status" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            {TABS.map(([k, label]) => (
              <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "primary" : "secondary"} onClick={() => setTab(k)}>{label}{counts[k] ? ` (${counts[k]})` : ""}</Button>
            ))}
          </div>
          {tab === "refund_pending" && counts.refund_pending > 0 && <p role="note" style={{ fontSize: 14 }}>this event was cancelled: refund each student, then mark them refunded. students can report an unpaid refund to tdc.</p>}
          {state.error ? <EmptyState icon="alert" tone="red" title="couldn't load payments" text={state.error} /> : (
            <Table label="payments" columns={columns} rows={state.data?.items || []} rowKey={(r) => r.id} loading={state.loading} empty={<EmptyState icon="wallet" tone="green" title={tab === "pending" ? "nothing to check" : "none here"} />} />
          )}
        </>
      )}
      {proof && (
        <Modal title={`${proof.row.name}'s payment`} sub={`${money(proof.row.amount)} · ${ec.METHOD_LABEL[proof.row.method] || proof.row.method} · ${proof.row.transactionId}`} onClose={() => setProof(null)} size="lg">
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>this link works for 5 minutes and is logged. check the amount and transaction ID against your account before verifying.</p>
          <img src={proof.url} alt={`payment screenshot from ${proof.row.name}`} referrerPolicy="no-referrer" style={{ maxWidth: "100%", borderRadius: 12, display: "block" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
          <a href={proof.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>open in a new tab (PDF screenshots open here)</a>
          <Facts rows={[["transaction ID", proof.row.transactionId], ["sent", proof.row.submittedAt ? ec.karachi(proof.row.submittedAt) : "—"]]} />
        </Modal>
      )}
      {reject && (
        <Modal title={`reject ${reject.row.name}'s payment`} sub="the student sees your reason and can send a new screenshot. their seat is freed meanwhile." onClose={() => setReject(null)}
          footer={<><Button variant="secondary" onClick={() => setReject(null)}>cancel</Button><Button loading={busy === "reject"} disabled={reject.reason.trim().length < 3} onClick={sendReject}>reject payment</Button></>}>
          <Field label="reason (the student sees it)" htmlFor="pay-reason"><Textarea id="pay-reason" maxLength={300} value={reject.reason} onChange={(e) => setReject((x) => ({ ...x, reason: e.target.value }))} placeholder="e.g. the amount doesn't match, or I can't find this transaction ID" /></Field>
        </Modal>
      )}
    </>
  );
}
