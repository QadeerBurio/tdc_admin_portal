// AdminAdmissions.js: the admissions tracker (admin, under "student app"; server routes/adminAdmissions.routes.js,
// feat/admissions). University admission calls worldwide, from official university / government pages only.
//   all admissions   list with state / status / country filters and search; add, edit, verify, publish, archive
//   review queue     drafts to publish (the editor, imports, next-intake estimates) and queued edits to published rows
//   not verified     published, not closed, not checked against the official page in 30+ days (or never)
//   import           CSV / Excel: a dry run first, then drafts; duplicates and bad rows listed with reasons
// scholarships.manage proposes; admissions.review publishes, archives and approves (the buttons follow the admin's
// permissions; the server checks every call). An edit to a published row waits in the review queue.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader, PageLoading, Button, Field, Input, Select, Tabs, EmptyState, Pill, Table, Modal, SearchInput, Checkbox, Textarea, FileUpload, toast } from "../portal/kit";
import { useAdminCan } from "../portal/adminAccess";
import admissionsApi, { CALLS, LEVELS, STEPS, STATUS_TONE, STATE_TONE, blankForm, formOf, bodyOf, describeChange } from "../services/admissionsApi";
import universitiesApi from "../services/universitiesApi";

const callLabel = Object.fromEntries(CALLS);
const levelLabel = Object.fromEntries(LEVELS);
const ago = (d) => {
  if (!d) return "never";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};
const feeText = (r) => (r.fee?.none ? "no fee" : r.fee?.amount != null ? `${r.fee.amount} ${r.fee.currency}` : "–");

function StatusPill({ r }) {
  return <Pill tone={STATUS_TONE[r.status?.code] || "sand"} title={r.isEstimate ? "expected: last cycle's dates rolled forward, not confirmed" : undefined}>{r.status?.label}{r.isEstimate ? " (estimate)" : ""}</Pill>;
}

export default function AdminAdmissions() {
  const can = useAdminCan();
  const canReview = can("admissions.review");
  const canPropose = can("scholarships.manage");
  const [available, setAvailable] = useState(null);
  useEffect(() => { admissionsApi.available().then(setAvailable); }, []);
  const [tab, setTab] = useState("list");
  const [rows, setRows] = useState(null);
  const [filters, setFilters] = useState({ state: "", status: "", country: "", q: "" });
  const [review, setReview] = useState(null);
  const [stale, setStale] = useState(null);
  const [edit, setEdit] = useState(null); // { id?, state?, form, errors }
  const [unis, setUnis] = useState([]);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(() => {
    setRows(null);
    const p = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    admissionsApi.list(p).then((d) => setRows(d?.items || [])).catch((e) => { toast(e.message, "bad"); setRows([]); });
  }, [filters]);
  const loadReview = useCallback(() => { setReview(null); admissionsApi.review().then(setReview).catch((e) => { toast(e.message, "bad"); setReview({ drafts: [], changes: [] }); }); }, []);
  const loadStale = useCallback(() => { setStale(null); admissionsApi.stale().then((d) => setStale(d?.items || [])).catch((e) => { toast(e.message, "bad"); setStale([]); }); }, []);
  const reload = useCallback(() => { if (tab === "list") loadList(); if (tab === "review") loadReview(); if (tab === "stale") loadStale(); }, [tab, loadList, loadReview, loadStale]);
  useEffect(() => { if (!available) return undefined; const t = setTimeout(reload, 200); return () => clearTimeout(t); }, [available, reload]);
  useEffect(() => { if (available) universitiesApi.list({ status: "approved" }).then((d) => setUnis((d || []).filter((u) => u.status === "approved"))).catch(() => {}); }, [available]);

  const run = async (task, done) => {
    setBusy(true);
    try { const r = await task(); toast(done(r), "ok"); reload(); return r; } catch (e) { toast(e.message, "bad"); return null; } finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true);
    try {
      const body = bodyOf(edit.form);
      if (!edit.id) await admissionsApi.create(body);
      else {
        const r = await admissionsApi.update(edit.id, body);
        if (r?.change) { toast("sent to the review queue: it changes in the app once approved", "ok"); setEdit(null); reload(); return; }
      }
      toast(edit.id ? "saved" : "draft saved: publish it from the review queue", "ok");
      setEdit(null);
      reload();
    } catch (e) {
      setEdit((x) => ({ ...x, errors: e.errors?.length ? e.errors : [{ field: "", message: e.message }] }));
    } finally {
      setBusy(false);
    }
  };

  if (available === null) return <PageLoading />;
  if (!available) return <div className="tdcp k-page" data-screen="admin-admissions"><PageHeader title="admissions" /><EmptyState icon="grad" tone="blue" title="couldn't load admissions" text="try again in a moment." /></div>;

  const actions = (r) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {canPropose && r.state !== "archived" && <Button size="sm" variant="secondary" onClick={() => setEdit({ id: r.id, state: r.state, form: formOf(r), errors: [] })} aria-label={`edit ${r.university.name} ${r.intake} ${r.call}`}>edit</Button>}
      {canPropose && r.state !== "archived" && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => admissionsApi.verify(r.id), () => "marked verified today")} aria-label={`mark verified ${r.university.name} ${r.intake} ${r.call}`}>verified</Button>}
      {canReview && r.state === "draft" && <Button size="sm" disabled={busy} onClick={() => run(() => admissionsApi.publish(r.id), (d) => `published${d?.movedSaves ? `: ${d.movedSaves} saved estimate${d.movedSaves === 1 ? "" : "s"} moved here` : ""}`)} aria-label={`publish ${r.university.name} ${r.intake} ${r.call}`}>publish</Button>}
      {canReview && r.state === "published" && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => admissionsApi.archive(r.id), () => "archived: hidden from the app")} aria-label={`archive ${r.university.name} ${r.intake} ${r.call}`}>archive</Button>}
      {canPropose && r.state === "draft" && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => admissionsApi.remove(r.id), () => "draft deleted")} aria-label={`delete draft ${r.university.name} ${r.intake} ${r.call}`}>delete</Button>}
    </div>
  );
  const columns = [
    { key: "uni", label: "university", render: (r) => <><strong>{r.university.name}</strong><div className="k-hint">{[r.city, r.countryName].filter(Boolean).join(", ")}</div></> },
    { key: "call", label: "call", render: (r) => <>{r.intake} · {callLabel[r.call] || r.call}<div className="k-hint">{levelLabel[r.level] || r.level}{r.programme ? ` · ${r.programme}` : ""}</div></> },
    { key: "dates", label: "dates", render: (r) => <>{r.opens || "–"} → {r.deadline || "no deadline"}{r.deadlineTime ? ` ${r.deadlineTime}` : ""}</> },
    { key: "status", label: "status", render: (r) => <><StatusPill r={r} /> <Pill tone={STATE_TONE[r.state]}>{r.state}</Pill>{r.pendingChanges > 0 && <div className="k-hint">{r.pendingChanges} edit waiting for review</div>}</> },
    { key: "fee", label: "fee", render: (r) => feeText(r) },
    { key: "verified", label: "last verified", render: (r) => <span className={r.isStale ? "k-hint" : undefined}>{ago(r.lastVerifiedAt)}</span> },
    { key: "act", label: "", render: actions },
  ];

  const f = edit?.form || blankForm();
  const setF = (k) => (e) => setEdit({ ...edit, form: { ...edit.form, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e } });
  const errOf = (field) => (edit?.errors || []).filter((x) => x.field === field).map((x) => x.message).join("; ") || undefined;
  const setStep = (i, k, v) => setEdit({ ...edit, form: { ...edit.form, steps: edit.form.steps.map((s, j) => (j === i ? { ...s, [k]: v } : s)) } });
  const pickedUni = unis.find((u) => u.id === f.universityId);

  return (
    <div className="tdcp k-page" data-screen="admin-admissions">
      <PageHeader title="admissions" sub="university admission calls, from official university and government pages only. drafts and edits reach the app once a reviewer publishes or approves them."
        actions={canPropose && <Button icon="plus" onClick={() => setEdit({ form: blankForm(), errors: [] })}>add admission</Button>} />
      <Tabs label="admissions" value={tab} onChange={setTab} tabs={[
        { id: "list", label: "all admissions", icon: "grad" },
        { id: "review", label: "review queue", icon: "check" },
        { id: "stale", label: "not verified in 30+ days", icon: "alert" },
        ...(canPropose ? [{ id: "import", label: "import", icon: "upload" }] : []),
      ]} />

      {tab === "list" && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <SearchInput value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="university, programme, city or intake" aria-label="search admissions" style={{ minWidth: 260 }} />
            <Select aria-label="filter by state" value={filters.state} onChange={(e) => setFilters({ ...filters, state: e.target.value })} style={{ maxWidth: 180 }}>
              <option value="">every state</option><option value="draft">draft</option><option value="published">published</option><option value="archived">archived</option>
            </Select>
            <Select aria-label="filter by status" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} style={{ maxWidth: 180 }}>
              <option value="">every status</option><option value="open">open</option><option value="closing_soon">closing soon</option><option value="upcoming">upcoming</option><option value="expected">expected</option><option value="closed">closed</option>
            </Select>
            <Input aria-label="filter by country code" placeholder="country (e.g. IT)" value={filters.country} maxLength={2} onChange={(e) => setFilters({ ...filters, country: e.target.value.toUpperCase() })} style={{ maxWidth: 160 }} />
          </div>
          <Table loading={!rows} rows={rows || []} rowKey={(r) => r.id} minWidth={1000} label="admissions" columns={columns} empty={<EmptyState icon="grad" tone="sand" title="no admissions yet" text="add one or import a CSV." />} />
        </div>
      )}

      {tab === "review" && (
        <div style={{ marginTop: 16, display: "grid", gap: 20 }}>
          <section aria-label="drafts to publish">
            <h3>drafts to publish</h3>
            <p className="k-hint">new rows, imports and next-intake estimates. an estimate always shows in the app as "expected", never as open.</p>
            <Table loading={!review} rows={review?.drafts || []} rowKey={(r) => r.id} minWidth={1000} label="drafts" columns={columns} empty={<EmptyState icon="check" tone="green" title="no drafts waiting" />} />
          </section>
          <section aria-label="edits to approve">
            <h3>edits to published admissions</h3>
            <Table loading={!review} rows={review?.changes || []} rowKey={(c) => c.id} minWidth={900} label="edits" empty={<EmptyState icon="check" tone="green" title="no edits waiting" />}
              columns={[
                { key: "a", label: "admission", render: (c) => <><strong>{c.admission.university.name}</strong><div className="k-hint">{c.admission.intake} · {callLabel[c.admission.call]} · {levelLabel[c.admission.level]}{c.admission.programme ? ` · ${c.admission.programme}` : ""}</div></> },
                { key: "c", label: "change", render: (c) => <ul style={{ margin: 0, paddingLeft: 16 }}>{describeChange(c.changes).map((l) => <li key={l} style={{ wordBreak: "break-word" }}>{l}</li>)}</ul> },
                { key: "act", label: "", render: (c) => canReview ? (
                  <div style={{ display: "flex", gap: 6 }}>
                    <Button size="sm" disabled={busy} onClick={() => run(() => admissionsApi.approve(c.id), () => "approved: the app shows it now")} aria-label={`approve change to ${c.admission.university.name}`}>approve</Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => admissionsApi.reject(c.id, ""), () => "rejected")} aria-label={`reject change to ${c.admission.university.name}`}>reject</Button>
                  </div>
                ) : <span className="k-hint">a reviewer decides</span> },
              ]} />
          </section>
        </div>
      )}

      {tab === "stale" && (
        <div style={{ marginTop: 16 }}>
          <p className="k-hint">published and not closed, not checked against the official page in 30 days or more. open the source link, check it, then press "verified".</p>
          <Table loading={!stale} rows={stale || []} rowKey={(r) => r.id} minWidth={1000} label="not verified" columns={[...columns.slice(0, -1), { key: "src", label: "source", render: (r) => <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">official page</a> }, columns[columns.length - 1]]}
            empty={<EmptyState icon="check" tone="green" title="everything was checked in the last 30 days" />} />
        </div>
      )}

      {tab === "import" && canPropose && <ImportTab onDone={() => setTab("review")} />}

      <Modal open={!!edit} onClose={() => setEdit(null)} icon="grad" tone="blue" size="lg"
        title={edit?.id ? "edit admission" : "add an admission"}
        sub={edit?.state === "published" ? "it's published: your edit goes to the review queue and changes in the app once approved." : "saved as a draft: a reviewer publishes it."}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>cancel</Button><Button loading={busy} disabled={!f.universityId || !f.intake || !f.applyUrl || !f.sourceUrl} onClick={save}>{edit?.state === "published" ? "send for review" : "save draft"}</Button></>}>
        {(edit?.errors || []).length > 0 && <div role="alert" className="k-hint" style={{ color: "#B63935", marginBottom: 8 }}>{edit.errors.map((e) => <div key={e.field + e.message}>{e.message}</div>)}</div>}
        <Field label="university" htmlFor="adm-uni" error={errOf("university")} hint={pickedUni ? (pickedUni.officialDomains?.length ? `official domains: ${pickedUni.officialDomains.join(", ")}` : "no official domains yet: add them on the universities page") : "not on the list? add it (with its country and official domains) on the universities page"}>
          <Select id="adm-uni" value={f.universityId} onChange={setF("universityId")} disabled={!!edit?.id}>
            <option value="">pick a university</option>
            {unis.map((u) => <option key={u.id} value={u.id}>{u.name}{u.country && u.country !== "PK" ? ` (${u.country})` : ""}</option>)}
          </Select>
        </Field>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
          <Field label="intake" htmlFor="adm-intake" hint="e.g. 2027/28" error={errOf("intake")}><Input id="adm-intake" value={f.intake} onChange={setF("intake")} /></Field>
          <Field label="call" htmlFor="adm-call" error={errOf("call")}><Select id="adm-call" value={f.call} onChange={setF("call")}>{CALLS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="level" htmlFor="adm-level" error={errOf("level")}><Select id="adm-level" value={f.level} onChange={setF("level")}>{LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="programme" htmlFor="adm-prog" hint="blank = the general call"><Input id="adm-prog" value={f.programme} onChange={setF("programme")} /></Field>
          <Field label="city" htmlFor="adm-city"><Input id="adm-city" value={f.city} onChange={setF("city")} /></Field>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
          <Field label="opens" htmlFor="adm-opens" hint="YYYY-MM-DD or blank" error={errOf("opens")}><Input id="adm-opens" value={f.opens} onChange={setF("opens")} placeholder="2027-01-15" /></Field>
          <Field label="deadline" htmlFor="adm-deadline" hint="YYYY-MM-DD or blank" error={errOf("deadline")}><Input id="adm-deadline" value={f.deadline} onChange={setF("deadline")} placeholder="2027-03-31" /></Field>
          <Field label="deadline time" htmlFor="adm-time" hint="HH:MM, optional" error={errOf("deadlineTime")}><Input id="adm-time" value={f.deadlineTime} onChange={setF("deadlineTime")} placeholder="13:00" /></Field>
          <Field label="time zone" htmlFor="adm-tz" error={errOf("timezone")}><Input id="adm-tz" value={f.timezone} onChange={setF("timezone")} /></Field>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, alignItems: "end" }}>
          <Checkbox label="no application fee" checked={f.noFee} onChange={setF("noFee")} />
          {!f.noFee && <Field label="application fee" htmlFor="adm-fee" error={errOf("fee")}><Input id="adm-fee" value={f.feeAmount} onChange={setF("feeAmount")} inputMode="decimal" /></Field>}
          {!f.noFee && <Field label="currency" htmlFor="adm-cur"><Input id="adm-cur" value={f.feeCurrency} maxLength={3} onChange={(e) => setF("feeCurrency")(e.target.value.toUpperCase())} /></Field>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <Field label="English tests and minimum scores" htmlFor="adm-tests" hint="e.g. IELTS 6.0; TOEFL_iBT 80" error={errOf("english")}><Input id="adm-tests" value={f.tests} onChange={setF("tests")} /></Field>
          <Field label="MOI / English proficiency letter accepted" htmlFor="adm-moi"><Select id="adm-moi" value={f.moiAccepted} onChange={setF("moiAccepted")}><option value="unknown">not stated</option><option value="yes">yes</option><option value="no">no</option></Select></Field>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
          <Field label="minimum CGPA" htmlFor="adm-cgpa" error={errOf("cgpa")}><Input id="adm-cgpa" value={f.cgpaMin} onChange={setF("cgpaMin")} inputMode="decimal" /></Field>
          <Field label="CGPA scale" htmlFor="adm-scale"><Select id="adm-scale" value={f.cgpaScale} onChange={setF("cgpaScale")}>{["4", "5", "10", "100"].map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
          <Field label="for students from" htmlFor="adm-for" hint="all, or a country code (PK)"><Input id="adm-for" value={f.cgpaAppliesTo} onChange={setF("cgpaAppliesTo")} /></Field>
        </div>
        <Field label="extra steps" error={errOf("extraSteps")} hint="links must be official (the university's domains or a government site)">
          <div style={{ display: "grid", gap: 8 }}>
            {f.steps.map((s, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(140px, 1fr) 2fr minmax(120px, 1fr) auto", gap: 8 }}>
                <Select aria-label={`extra step ${i + 1}`} value={s.kind} onChange={(e) => setStep(i, "kind", e.target.value)}>{STEPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                <Input aria-label={`extra step ${i + 1} link`} placeholder="https://…" value={s.url} onChange={(e) => setStep(i, "url", e.target.value)} />
                <Input aria-label={`extra step ${i + 1} deadline`} placeholder="YYYY-MM-DD" value={s.deadline} onChange={(e) => setStep(i, "deadline", e.target.value)} />
                <Button size="sm" variant="secondary" onClick={() => setEdit({ ...edit, form: { ...f, steps: f.steps.filter((_, j) => j !== i) } })} aria-label={`remove extra step ${i + 1}`}>remove</Button>
              </div>
            ))}
            <div><Button size="sm" variant="secondary" icon="plus" onClick={() => setEdit({ ...edit, form: { ...f, steps: [...f.steps, { kind: "universitaly", url: "", deadline: "" }] } })}>add a step</Button></div>
          </div>
        </Field>
        <Field label="documents" htmlFor="adm-docs" hint="separated by ;"><Input id="adm-docs" value={f.documents} onChange={setF("documents")} /></Field>
        <Field label="official apply link" htmlFor="adm-apply" error={errOf("applyUrl")}><Input id="adm-apply" value={f.applyUrl} onChange={setF("applyUrl")} placeholder="https://" /></Field>
        <Field label="source (the official page the dates come from)" htmlFor="adm-src" error={errOf("sourceUrl")}><Input id="adm-src" value={f.sourceUrl} onChange={setF("sourceUrl")} placeholder="https://" /></Field>
        {!edit?.id && <Checkbox label="this is an estimate (last cycle's dates, not confirmed)" checked={f.isEstimate} onChange={setF("isEstimate")} />}
        <Field label="notes for the team" htmlFor="adm-notes"><Textarea id="adm-notes" value={f.notes} onChange={setF("notes")} rows={2} /></Field>
      </Modal>
    </div>
  );
}

function ImportTab({ onDone }) {
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const go = async (dryRun) => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await admissionsApi.importFile(file, { dryRun });
      setReport(r);
      if (!dryRun) { toast(`${r.created} draft${r.created === 1 ? "" : "s"} added, ${r.skipped} skipped`, "ok"); if (r.created) onDone(); }
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  };
  const template = async () => {
    try {
      const text = await admissionsApi.template();
      const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url; a.download = "admissions_template.csv"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast(e.message, "bad");
    }
  };
  return (
    <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
      <p className="k-hint">one row per university + intake + call (+ level, + programme). dates as YYYY-MM-DD or blank. every row becomes a draft; duplicates, universities that aren't on the list, wrong countries, links that aren't official and unreadable dates are skipped with a reason. official university and government sources only: never copy another site's tables.</p>
      <FileUpload accept=".csv,.xlsx,.xls" file={file} inputRef={input} label="choose a .csv or .xlsx file" onChange={(e) => { setFile(e.target.files?.[0] || null); setReport(null); }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button variant="secondary" icon="download" onClick={template}>download template</Button>
        <Button variant="secondary" disabled={!file || busy} onClick={() => go(true)}>check (dry run)</Button>
        <Button disabled={!file || busy || !report || !report.dryRun || report.created === 0} loading={busy} onClick={() => go(false)}>import {report?.dryRun ? `${report.created} draft${report.created === 1 ? "" : "s"}` : ""}</Button>
      </div>
      {report && (
        <div aria-live="polite">
          <p><strong>{report.dryRun ? "dry run: " : ""}{report.created} {report.dryRun ? "would be added" : "added"}, {report.skipped} skipped</strong> of {report.totalRows} rows</p>
          {report.skippedRows.length > 0 && (
            <Table rows={report.skippedRows} rowKey={(r) => `${r.row}`} minWidth={600} label="skipped rows"
              columns={[{ key: "row", label: "row" }, { key: "university", label: "university" }, { key: "reason", label: "why it was skipped" }]} />
          )}
        </div>
      )}
    </div>
  );
}
