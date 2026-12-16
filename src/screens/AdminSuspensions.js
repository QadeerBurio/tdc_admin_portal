// AdminSuspensions.js (feat/account-suspension): the Suspended accounts page (admins with students.suspend).
//   accounts: everyone suspended now (students, brands, employers), until (Karachi time) or permanently, the reason,
//             who and when, an appeal waiting; filters for role, reason, length and appeals; a row opens the profile
//   appeals:  appeals waiting (oldest first): lift the suspension now, or keep it with a reply the account sees
// An older suspension from a report flow shows as "earlier report action"; an older ban as permanently suspended.
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, EmptyState, Field, Modal, PageHeader, Pill, SearchInput, Segmented, Select, StatCard, Table, Tabs, Textarea } from "../portal/kit";
import { EnforcementOff } from "../portal/AccountSuspension";
import { REASONS, errorText, karachiText, reasonLabel, suspensionsApi } from "../portal/suspension";

const ROLES = [{ value: "", label: "all" }, { value: "student", label: "students" }, { value: "brand", label: "brands" }, { value: "employee", label: "employers" }];
const LENGTHS = [{ value: "", label: "any length" }, { value: "no", label: "with an end" }, { value: "yes", label: "permanently" }];
const untilCell = (r) => (r.permanent ? <Pill tone="red">permanently</Pill> : <span>{r.untilText || karachiText(r.until)}</span>);

function Accounts({ onCounts }) {
  const navigate = useNavigate();
  const [role, setRole] = useState("");
  const [code, setCode] = useState("");
  const [permanent, setPermanent] = useState("");
  const [appeals, setAppeals] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(1); }, [role, code, permanent, appeals, q]);
  useEffect(() => {
    let live = true;
    setLoading(true); setError("");
    const t = setTimeout(() => {
      suspensionsApi.list({ role: role || undefined, code: code || undefined, permanent: permanent || undefined, appeals: appeals ? "waiting" : undefined, q: q || undefined, page, pageSize: 25 })
        .then((d) => { if (live) { setData(d); onCounts?.(d); } })
        .catch((e) => { if (live) setError(errorText(e, "couldn't load suspended accounts.")); })
        .finally(() => { if (live) setLoading(false); });
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [role, code, permanent, appeals, q, page, onCounts]);

  const columns = [
    { key: "name", label: "account", render: (r) => <div><b>{r.name || "(no name)"}</b><div className="muted" style={{ fontSize: 12.5 }}>{r.roleLabel}{r.university ? ` · ${r.university}` : ""}</div></div> },
    { key: "until", label: "until (Karachi time)", render: untilCell },
    { key: "reason", label: "reason", render: (r) => (r.code ? reasonLabel(r.code) : <span className="muted">{r.reason || "–"}</span>) },
    { key: "by", label: "by", render: (r) => (r.source === "older" ? <span className="muted">earlier report action</span> : r.byName || "–") },
    { key: "at", label: "since", render: (r) => (r.at ? karachiText(r.at) : "–") },
    { key: "appeal", label: "appeal", render: (r) => (r.appealWaiting ? <Pill tone="orange" dot>waiting</Pill> : <span className="muted">–</span>) },
  ];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {data && data.enforcementConfigured === false && <EnforcementOff />}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Segmented label="role" options={ROLES} value={role} onChange={setRole} />
        <Segmented label="length" options={LENGTHS} value={permanent} onChange={setPermanent} />
        <Select aria-label="reason" value={code} onChange={(e) => setCode(e.target.value)} style={{ maxWidth: 200 }}>
          <option value="">every reason</option>
          {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </Select>
        <Segmented label="appeals" options={[{ value: false, label: "all" }, { value: true, label: "appeal waiting" }]} value={appeals} onChange={setAppeals} />
        <SearchInput placeholder="search by name" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 200 }} />
      </div>
      {error ? <div className="k-note bad" role="alert">{error}</div> : (
        <Table label="suspended accounts" columns={columns} rows={data?.rows || []} rowKey={(r) => r.id} loading={loading}
          onRowClick={(r) => navigate(`/admin/users/${r.role === "traveler" ? "traveler" : r.role}/${r.id}`)}
          empty={<EmptyState icon="check" tone="green" title="no suspended accounts" text="nobody matches these filters." />} />
      )}
      {pages > 1 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end" }}>
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>previous</Button>
          <span className="muted" style={{ fontSize: 13 }}>page {page} of {pages}</span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>next</Button>
        </div>
      )}
    </div>
  );
}

function DecideDialog({ appeal, decision, onClose, onDone }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keep = decision === "keep";
  const submit = async () => {
    setBusy(true); setError("");
    try { await suspensionsApi.decide(appeal.id, decision, reply.trim()); onDone(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title={keep ? "keep the suspension" : "lift the suspension"} sub={keep ? "the account sees your reply on its suspended screen and by e-mail." : "the account works again at once and gets an 'active again' push and e-mail."}
      icon={keep ? "pause" : "check"} tone={keep ? "orange" : "green"} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>cancel</Button><Button loading={busy} disabled={busy || (keep && reply.trim().length < 3)} onClick={submit}>{keep ? "keep with reply" : "lift now"}</Button></>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label={keep ? "reply to the account (required)" : "note (optional)"} htmlFor="appeal-reply">
          <Textarea id="appeal-reply" rows={4} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} />
        </Field>
        {error && <div className="k-note bad" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

function Appeals({ onChanged }) {
  const [status, setStatus] = useState("open");
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [deciding, setDeciding] = useState(null);
  const load = useCallback(() => {
    setError(""); setRows(null);
    suspensionsApi.appeals(status).then((d) => setRows(d.rows || [])).catch((e) => setError(errorText(e, "couldn't load appeals.")));
  }, [status]);
  useEffect(() => { load(); }, [load]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Segmented label="appeal status" value={status} onChange={setStatus}
        options={[{ value: "open", label: "waiting" }, { value: "lifted", label: "lifted" }, { value: "kept", label: "kept" }, { value: "all", label: "all" }]} />
      {error && <div className="k-note bad" role="alert">{error}</div>}
      {!rows && !error && <div className="tdcp-card tdcp-empty" role="status">loading appeals…</div>}
      {rows && rows.length === 0 && <EmptyState icon="check" tone="green" title={status === "open" ? "no appeals waiting" : "no appeals"} />}
      {(rows || []).map((a) => (
        <section key={a.id} className="tdcp-card" style={{ padding: 20 }} data-testid="appeal-card">
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <b style={{ fontSize: 16 }}>{a.user?.name || "(deleted account)"}</b>
            {a.user && <span className="muted">{a.user.roleLabel}</span>}
            <span style={{ flex: 1 }} />
            <Pill tone={a.status === "open" ? "orange" : a.status === "lifted" ? "green" : "sand"} dot>{a.status === "open" ? "waiting" : a.status}</Pill>
          </div>
          <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
            sent {karachiText(a.at)}{a.current ? ` · suspended ${a.current.permanent ? "permanently" : `until ${a.current.untilText}`}${a.current.code ? ` · ${reasonLabel(a.current.code)}` : ""}` : " · no longer suspended"}
          </div>
          <blockquote style={{ margin: 0, padding: "10px 14px", background: "var(--sand)", borderRadius: 14, whiteSpace: "pre-wrap" }}>{a.text}</blockquote>
          {a.current?.note && <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>admin note: {a.current.note}</p>}
          {a.reply && <p style={{ fontSize: 14, margin: "10px 0 0" }}><b>reply:</b> {a.reply}</p>}
          {a.status === "open" && (
            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <Button onClick={() => setDeciding({ appeal: a, decision: "lift" })} disabled={!a.current}>lift suspension</Button>
              <Button variant="secondary" onClick={() => setDeciding({ appeal: a, decision: "keep" })}>keep, with a reply</Button>
            </div>
          )}
        </section>
      ))}
      {deciding && <DecideDialog {...deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); load(); onChanged?.(); }} />}
    </div>
  );
}

export default function AdminSuspensions() {
  const [tab, setTab] = useState("accounts");
  const [counts, setCounts] = useState(null);
  const [refresh, setRefresh] = useState(0);
  // "suspended now" is everyone, whatever the filters (fix/suspension-check: it showed the filtered count)
  const onCounts = useCallback((d) => setCounts({ total: d.allTotal ?? d.total, appeals: d.appealsWaiting }), []);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <PageHeader title="suspended accounts" sub="students, brands and employers suspended now, and their appeals. times are Karachi time." />
      <div className="tdcp-grid-small">
        <StatCard label="suspended now" value={counts ? counts.total : "–"} icon="pause" tone="orange" />
        <StatCard label="appeals waiting" value={counts ? counts.appeals : "–"} icon="alert" tone={counts?.appeals ? "red" : "sand"} onClick={() => setTab("appeals")} />
      </div>
      <Tabs value={tab} onChange={setTab} label="suspension sections"
        tabs={[{ id: "accounts", label: "accounts" }, { id: "appeals", label: counts?.appeals ? `appeals (${counts.appeals})` : "appeals" }]} />
      {tab === "accounts" ? <Accounts key={refresh} onCounts={onCounts} /> : <Appeals onChanged={() => setRefresh((n) => n + 1)} />}
    </div>
  );
}
