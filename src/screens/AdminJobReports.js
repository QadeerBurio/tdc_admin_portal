// AdminJobReports.js: admin "job reports" (permission jobs.manage; server routes/adminJobReports.routes.js).
// People report jobs from the jobs site; 3 open reports hide a job from the app and the site until an admin decides.
// Per job: the reports (reason, note, when; reporters aren't shown), whether it's hidden or removed, and two actions
// while reports are open: restore (visible again) or take down (removed like a deleted job; applications stay).
// Both need a reason of at least 10 characters, which goes in the admin action log.
import React, { useCallback, useEffect, useState } from "react";
import { PageHeader, Button, Field, Textarea, Segmented, EmptyState, Pill, Table, Modal, toast } from "../portal/kit";
import jobReportsApi from "../services/jobReportsApi";
import { inKarachi } from "../services/careerApi";

export const REASON_MIN = 10;
export const REASON_LABEL = {
  scam: "scam",
  fake: "fake job",
  asks_for_money: "asks for money",
  wrong_details: "wrong details",
  offensive: "offensive",
  other: "other",
};
const STATUS = [
  { value: "open", label: "open" },
  { value: "restored", label: "restored" },
  { value: "taken_down", label: "taken down" },
  { value: "all", label: "all" },
];
const STATUS_TONE = { open: "orange", restored: "green", taken_down: "red" };
const STATUS_LABEL = { open: "open", restored: "restored", taken_down: "taken down" };

function jobState(job) {
  if (!job) return <Pill tone="sand">job deleted</Pill>;
  if (job.removed) return <Pill tone="red">removed</Pill>;
  if (job.hidden) return <Pill tone="orange">hidden</Pill>;
  return <Pill tone="green">visible</Pill>;
}

export default function AdminJobReports() {
  const [status, setStatus] = useState("open");
  const [rows, setRows] = useState(null);
  const [deciding, setDeciding] = useState(null); // { row, action }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => jobReportsApi.list(status).then((d) => setRows(Array.isArray(d?.jobs) ? d.jobs : [])).catch((e) => {
    toast(e.message, "bad");
    setRows([]);
  }), [status]);
  useEffect(() => { setRows(null); load(); }, [load]);

  const open = (row, action) => { setDeciding({ row, action }); setReason(""); };
  const decide = async () => {
    setBusy(true);
    try {
      const d = await jobReportsApi.decide(deciding.row.jobId, { action: deciding.action, reason: reason.trim() });
      const n = d?.reportsClosed || 0;
      toast(`${deciding.action === "restore" ? "job restored" : "job taken down"}: ${n} ${n === 1 ? "report" : "reports"} closed`, "ok");
      setDeciding(null);
    } catch (e) {
      toast(e.message, "bad");
    } finally { setBusy(false); load(); }
  };

  const title = (r) => r.job?.title || "a deleted job";
  const restore = deciding?.action === "restore";
  return (
    <div className="tdcp k-page" data-screen="job-reports">
      <PageHeader title="job reports" sub="people reported these jobs on the jobs site. 3 open reports hide a job until you decide: restore it or take it down. your reason is recorded." />
      <Segmented label="report status" value={status} onChange={setStatus} options={STATUS} />
      <div style={{ marginTop: 12 }}>
        <Table label="job reports" loading={!rows} rows={rows || []} rowKey={(r) => r.jobId} minWidth={980} empty={<EmptyState icon="check" tone="green" title="no reports here" />}
          columns={[
            { key: "job", label: "job", render: (r) => <><strong>{title(r)}</strong><div className="k-hint">{[r.job?.company, r.job?.location, r.job?.external ? "imported" : ""].filter(Boolean).join(" · ") || "–"}</div></> },
            { key: "state", label: "job now", render: (r) => jobState(r.job) },
            { key: "reports", label: "reports", render: (r) => (
              <ul style={{ margin: 0, paddingLeft: 16 }} data-field="reports">
                {r.reports.map((x) => (
                  <li key={x.id}>
                    <strong>{REASON_LABEL[x.reason] || x.reason}</strong>{x.note && <span> · “{x.note}”</span>}
                    <div className="k-hint">{inKarachi(x.at)}{status === "all" && ` · ${STATUS_LABEL[x.status] || x.status}`}</div>
                  </li>
                ))}
              </ul>
            ) },
            { key: "count", label: "count", render: (r) => <Pill tone={STATUS_TONE[status] || "sand"}>{r.count}</Pill> },
            { key: "act", label: "", render: (r) => r.reports.some((x) => x.status === "open") && r.job && (
              <div style={{ display: "flex", gap: 6 }}>
                <Button size="sm" variant="secondary" onClick={() => open(r, "restore")} aria-label={`restore ${title(r)}`}>restore</Button>
                {!r.job.removed && <Button size="sm" onClick={() => open(r, "take_down")} aria-label={`take down ${title(r)}`}>take down</Button>}
              </div>
            ) },
          ]} />
      </div>
      <Modal open={!!deciding} onClose={() => setDeciding(null)} icon="alert" tone={restore ? "green" : "red"}
        title={deciding ? `${restore ? "restore" : "take down"} “${title(deciding.row)}”` : ""}
        sub={restore ? "the job shows in the app and on the jobs site again. its open reports are closed." : "the job is removed like a deleted job; its applications stay. its open reports are closed."}
        footer={<><Button variant="secondary" onClick={() => setDeciding(null)}>cancel</Button><Button loading={busy} disabled={reason.trim().length < REASON_MIN} onClick={decide}>{restore ? "restore" : "take down"}</Button></>}>
        <Field label={`reason (required, at least ${REASON_MIN} characters)`} htmlFor="job-report-reason"><Textarea id="job-report-reason" data-field="decide-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}
