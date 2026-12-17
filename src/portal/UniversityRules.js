// src/portal/UniversityRules.js (feat/university-rules): the Features page's "university rules": switch a feature
// group (social, messages, skillshare, AI assistant) or one student feature off for the students of some
// universities ("restrict"), or on ONLY for some universities ("allow", a pilot: every other student loses it; the
// admin types the feature's name to confirm; phase 2).
//   new rule: pick what, pick universities (search; unmatched names say "merge first"), "hide their existing posts"
//   (groups with content, on by default), a reason; "preview" shows the counts per university, look-alike names to
//   merge first and "what <university> students will see"; then save.
//   the rules: what, universities, students (counts only), who / when / why; remove (with a reason) brings
//   everything back. Changes of university waiting for an OK (a rule lists the old or new one): approve / decline.
// Server: routes/adminFeatures.routes.js (/university-rules, /university-changes).
import React, { useCallback, useEffect, useState } from "react";
import featuresApi from "../services/featuresApi";
import { Card, Button, Pill, Table, EmptyState, SearchInput, Select, Checkbox, Field, Textarea, toast } from "./kit";
import FeatureReasonDialog from "./FeatureReasonDialog";

const date = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function UniversityRules() {
  const [targets, setTargets] = useState(null);
  const [list, setList] = useState(null);
  const [changes, setChanges] = useState([]);
  const [error, setError] = useState("");
  const [target, setTarget] = useState("group:social");
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [picked, setPicked] = useState([]); // [{ id, name }]
  const [hide, setHide] = useState(true);
  const [effect, setEffect] = useState("restrict"); // restrict | allow (phase 2)
  const [confirm, setConfirm] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [deciding, setDeciding] = useState(null); // { row, approve }

  const load = useCallback(async () => {
    try {
      const [t, l, c] = await Promise.all([featuresApi.uniTargets(), featuresApi.uniRules(), featuresApi.uniChanges()]);
      setTargets(t); setList(l); setChanges(c || []);
    } catch (e) { setError(e?.message || "could not load the university rules"); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return undefined; }
    let live = true;
    const t = setTimeout(() => { featuresApi.uniSearch(term).then((r) => { if (live) setFound(r || []); }).catch(() => {}); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const [kind, key] = target.split(":");
  const group = kind === "group" ? targets?.groups.find((g) => g.key === key) : null;
  const flag = kind === "flag" ? targets?.flags.find((f) => f.key === key) : null;
  const content = !!group?.content && effect === "restrict";
  const body = { target: { kind, key }, universityIds: picked.map((u) => u.id), hideExisting: content ? hide : false, effect };
  const changed = () => { setPreview(null); setConfirm(""); };
  const confirmText = preview?.confirmText || "";
  const confirmed = effect !== "allow" || (confirmText && confirm.trim().toLowerCase() === confirmText);

  const runPreview = async () => {
    setBusy(true);
    try { setPreview(await featuresApi.uniPreview(body)); } catch (e) { toast(e?.message || "could not preview"); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await featuresApi.uniCreate({ ...body, reason: reason.trim(), ...(effect === "allow" ? { confirm: confirm.trim() } : {}) });
      toast(effect === "allow" ? `${group?.label || flag?.label}: only for ${picked.map((u) => u.name).join(", ")}: saved` : `${group?.label || flag?.label}: off for ${picked.map((u) => u.name).join(", ")}: saved`);
      setPicked([]); setReason(""); setPreview(null); setQ(""); setConfirm("");
      await load();
    } catch (e) { toast(e?.message || "could not save"); } finally { setBusy(false); }
  };

  if (error) return <Card><EmptyState icon="alert" tone="red" title="could not load the university rules" text={error} action={<Button onClick={() => { setError(""); load(); }}>try again</Button>} /></Card>;
  if (!targets || !list) return <Card><span className="k-hint">loading university rules…</span></Card>;

  const active = list.filter((r) => r.active);
  const columns = [
    { key: "label", label: "feature", render: (r) => <span><strong>{r.label}</strong>{r.effect === "allow" ? <span className="k-hint" style={{ display: "block" }}>only these universities</span> : null}</span> },
    { key: "universities", label: "universities", style: { maxWidth: 280 }, render: (r) => r.universities.map((u) => u.name).join(", ") },
    { key: "students", label: "students", render: (r) => (r.active ? (r.students == null ? "–" : r.students) : "–") },
    { key: "hide", label: "their posts", render: (r) => (r.target.kind === "group" ? (r.hideExisting ? "hidden from others" : "still visible") : "–") },
    { key: "why", label: "set by · why", style: { maxWidth: 320, overflowWrap: "anywhere" }, render: (r) => <span>{r.setBy?.name || "admin"} on {date(r.setAt)}: “{r.reason}”{!r.active && r.removedAt ? <span className="k-hint" style={{ display: "block" }}>removed by {r.removedBy?.name || "admin"} on {date(r.removedAt)}: “{r.removeReason}”</span> : null}</span> },
    { key: "state", label: "", render: (r) => (r.active ? <Pill tone="sand" dot>on</Pill> : <Pill tone="sand">removed</Pill>) },
    { key: "act", label: "", render: (r) => (r.active ? <Button size="sm" variant="secondary" onClick={() => setRemoving(r)} aria-label={`remove the ${r.label} rule`}>remove</Button> : null) },
  ];
  const firstName = picked[0]?.name || "these";

  return (
    <div data-testid="university-rules">
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
          <strong style={{ fontSize: 18 }}>university rules</strong>
          <span className="k-hint">switch a feature off for the students of some universities. Students with no university, or another one, never change. Nothing is deleted: removing a rule brings everything back.</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, marginTop: 14 }}>
          <Field label="what" htmlFor="ur-target">
            <Select id="ur-target" value={target} onChange={(e) => { setTarget(e.target.value); changed(); }} aria-label="what to switch off">
              <optgroup label="feature groups">
                {targets.groups.map((g) => <option key={g.key} value={`group:${g.key}`}>{g.label}</option>)}
              </optgroup>
              <optgroup label="one feature">
                {targets.flags.map((f) => <option key={f.key} value={`flag:${f.key}`}>{f.label}</option>)}
              </optgroup>
            </Select>
            <span className="k-hint" style={{ display: "block", marginTop: 4 }} data-testid="ur-what">{group ? group.what : flag ? `one feature${flag.groups.length ? ` (part of ${flag.groups.join(", ")})` : ""}` : ""}</span>
            {group?.needs?.length > 0 && <span className="k-hint" style={{ display: "block", marginTop: 2 }} data-testid="ur-needs">works together with: {group.needs.join(", ")} (switching this off never switches that off)</span>}
            <Select aria-label="how" value={effect} onChange={(e) => { setEffect(e.target.value); changed(); }} style={{ marginTop: 8 }} data-testid="ur-effect">
              <option value="restrict">switch it off for these universities</option>
              <option value="allow">on ONLY for these universities (a pilot)</option>
            </Select>
          </Field>
          <Field label="universities" htmlFor="ur-search">
            <SearchInput id="ur-search" placeholder="search a university" aria-label="search a university" value={q} onChange={(e) => setQ(e.target.value)} />
            {found.length > 0 && (
              <div role="listbox" aria-label="universities found" data-testid="ur-found" style={{ marginTop: 6, border: "1px solid #ECE7DA", borderRadius: 12, maxHeight: 220, overflowY: "auto" }}>
                {found.map((u) => (
                  <button key={u.id} type="button" role="option" aria-selected={picked.some((p) => p.id === u.id)} disabled={u.mergeFirst || picked.some((p) => p.id === u.id)}
                    onClick={() => { setPicked((p) => [...p, { id: u.id, name: u.name }]); setQ(""); changed(); }}
                    style={{ display: "flex", width: "100%", justifyContent: "space-between", gap: 8, padding: "8px 10px", border: 0, borderBottom: "1px solid #F3EFE6", background: "#fff", textAlign: "left", font: "inherit", cursor: u.mergeFirst ? "not-allowed" : "pointer", opacity: u.mergeFirst ? 0.7 : 1 }}>
                    <span>{u.name}{u.city ? <span className="k-hint"> · {u.city}</span> : null}</span>
                    {u.mergeFirst ? <Pill tone="sand" title="an unmatched name: merge it into the right university first (Universities page)">merge first</Pill> : <span className="k-hint">{plural(u.students, "student", "students")}</span>}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }} data-testid="ur-picked">
              {picked.map((u) => (
                <button key={u.id} type="button" className="k-pill" onClick={() => { setPicked((p) => p.filter((x) => x.id !== u.id)); changed(); }} aria-label={`remove ${u.name}`} style={{ border: "1px solid #111", background: "#FFF6DC", borderRadius: 999, padding: "4px 10px", cursor: "pointer", font: "inherit" }}>{u.name} ✕</button>
              ))}
            </div>
          </Field>
        </div>
        {content && <div style={{ marginTop: 10 }}><Checkbox label="also hide their existing posts from other students (shown again when the rule is removed)" checked={hide} onChange={(e) => { setHide(e.target.checked); changed(); }} /></div>}
        <Field label="reason (kept in the admin log)" htmlFor="ur-reason" style={{ marginTop: 10 }}>
          <Textarea id="ur-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="why, in a sentence" />
        </Field>
        <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
          <Button variant="secondary" onClick={runPreview} loading={busy && !preview} disabled={!picked.length}>preview</Button>
          <Button onClick={save} loading={busy && !!preview} disabled={!preview || reason.trim().length < 3 || !confirmed}>{effect === "allow" ? `on only for ${plural(picked.length, "university", "universities")}` : `switch it off for ${plural(picked.length, "university", "universities")}`}</Button>
        </div>
        {preview && (
          <div data-testid="ur-preview" style={{ marginTop: 14, padding: 14, borderRadius: 16, background: "#FFF6DC" }}>
            <strong>{effect === "allow" ? `${plural(preview.students, "student", "students")} keep it · ${plural(preview.others || 0, "other student loses", "other students lose")} it` : `${plural(preview.students, "student", "students")} affected`}</strong>
            <span className="k-hint"> ({preview.universities.map((u) => `${u.name}: ${u.students}`).join(" · ")})</span>
            {preview.unmatched?.length > 0 && (
              <p className="k-hint" style={{ margin: "6px 0 0" }} data-testid="ur-merge-first">merge first (unmatched names that look like it, not covered yet): {preview.unmatched.map((u) => `${u.name} (${plural(u.students, "student", "students")})`).join(", ")}</p>
            )}
            <p style={{ margin: "10px 0 4px", fontWeight: 600 }}>{effect === "allow" ? "what changes" : `what ${firstName} students will see`}</p>
            <ul style={{ margin: 0, paddingLeft: 18 }} data-testid="ur-they-lose">
              {preview.theyLose.map((x) => <li key={x}>{x}</li>)}
            </ul>
            {effect === "allow" && (
              <Field label={`type "${confirmText}" to confirm (every other student loses it)`} htmlFor="ur-confirm" style={{ marginTop: 10 }}>
                <input id="ur-confirm" className="k-input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" data-testid="ur-confirm" />
              </Field>
            )}
          </div>
        )}
      </Card>

      <Table label="university rules" columns={columns} rows={list} rowKey={(r) => r.id} minWidth={900}
        empty={<EmptyState icon="settings" title="no university rule yet" text="every feature works the same for every university" />} />
      {active.length > 0 && <p className="k-hint" style={{ marginTop: 6 }}>{plural(active.length, "rule", "rules")} on · counts update within 30 seconds</p>}

      <Card style={{ marginTop: 16 }}>
        <strong>changes of university waiting for an OK</strong>
        <span className="k-hint" style={{ display: "block" }}>a student moving to or from a university with a rule waits for an admin, so a rule can't be skipped by switching campus</span>
        {changes.length === 0 ? <p className="k-hint" data-testid="ur-no-changes">none waiting</p> : (
          <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }} data-testid="ur-changes">
            {changes.map((c) => (
              <li key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderTop: "1px solid #F3EFE6" }}>
                <span style={{ flex: 1 }}><strong>{c.student}</strong>: {c.fromName || "–"} → {c.toName} <span className="k-hint">({date(c.at)})</span></span>
                <Button size="sm" onClick={() => setDeciding({ row: c, approve: true })}>approve</Button>
                <Button size="sm" variant="secondary" onClick={() => setDeciding({ row: c, approve: false })}>decline</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {removing && (
        <FeatureReasonDialog title={`remove the ${removing.label} rule`} sub={`${removing.universities.map((u) => u.name).join(", ")}: everything shows again for these students (within 30 seconds)`}
          confirmLabel="remove the rule"
          onConfirm={async (why) => { await featuresApi.uniRemove(removing.id, why); toast(`${removing.label}: rule removed`); setRemoving(null); await load(); }}
          onClose={() => setRemoving(null)} />
      )}
      {deciding && (
        <FeatureReasonDialog title={`${deciding.approve ? "approve" : "decline"} ${deciding.row.student}'s change`} sub={`${deciding.row.fromName || "–"} → ${deciding.row.toName}`}
          confirmLabel={deciding.approve ? "approve" : "decline"}
          onConfirm={async (why) => { await featuresApi.uniDecide(deciding.row.id, deciding.approve, why); toast(deciding.approve ? "approved" : "declined"); setDeciding(null); await load(); }}
          onClose={() => setDeciding(null)} />
      )}
    </div>
  );
}
