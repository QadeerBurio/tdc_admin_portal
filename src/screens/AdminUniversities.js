// AdminUniversities.js: the shared university list (admin, under "users"). One list for signup, student verification,
// profiles, student lists, filters and metrics. Every change is logged in the admin action log.
// feat/universities-ui (redesign, same calls): four counts on top (each opens its tab), tabs with counts:
//   all universities  search (name, short name, alias, city), city / status / country filters (the server filters),
//                     sorted by students; merged-away entries only with "show merged" (hidden rows, no actions)
//                     and never in the counts; a row opens a side panel (details, every other name, the names merged into
//                     it, its history from the admin log); edit, merge into… / match to…, hide / show.
//                     feat/admissions: a foreign university (country other than Pakistan) is for the admissions tracker:
//                     it never shows at signup or in the dropdowns; its official domains decide which admission links
//                     are allowed. Only admins add universities; an addition shows in the app and portal within a minute.
//   unmatched names   old names students typed at signup that aren't on the list yet (UnmatchedUniversities.js)
//   pending           old entries students requested before the list (not shown); edit, show, merge or hide them
//   merge history     every match, merge and "add as new" from the admin log (who, when, why, students moved)
// feat/university-type: a type (university / college / school, blank = not set) when the server has it: a column,
// a filter (or "not set yet"), a field in add / edit and a line in the side panel. An older server: none of it shows.
// Add / edit: name (a live warning when a similar name is on the list), short name, city (known cities or a new one),
// other names as chips, country and official domains (when the server has countries). A merge / match says in plain
// words what moves and that it can't be undone; hiding can be undone (show).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader, PageLoading, Button, Checkbox, Drawer, EmptyState, Facts, Field, Input, Modal, SearchInput, Select, StatCard, Table, Tabs, toast } from "../portal/kit";
import universitiesApi, { STATUS_LABEL, STATUS_TONE } from "../services/universitiesApi";
import adminActionsApi from "../services/adminActionsApi";
import UniversitySearch from "./UniversitySearch";
import UnmatchedUniversities from "./UnmatchedUniversities";
import { AliasChips, AliasPreview, ErrorNote, HistoryList, StatusPill, karachiText, pctText, plainError, plural, similarTo } from "./universitiesUi";
import { SkeletonRows } from "./pushUi";
import "./styles/PushUi.css";
import "./styles/UniversitiesUi.css";

export { UniversitySearch };

const blankForm = { name: "", shortName: "", city: "", aliases: [], aliasDraft: "", country: "PK", officialDomains: "", type: "" };
const asForm = (u) => ({ name: u.name || "", shortName: u.shortName || "", city: u.city || "", aliases: [...(u.aliases || [])], aliasDraft: "", country: u.country || "PK", officialDomains: (u.officialDomains || []).join(", "), type: u.type || "" });
export const TYPES = ["university", "college", "school"];
const typeText = (t) => t || "not set";
const MERGE_ACTIONS = ["university.match", "university.merge", "university.add_unmatched"];
const sum = (list) => list.reduce((a, u) => a + (u.students || 0), 0);

export default function AdminUniversities() {
  const [available, setAvailable] = useState(null);
  useEffect(() => { universitiesApi.available().then(setAvailable); }, []);
  const [tab, setTab] = useState("list");
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [status, setStatus] = useState("");
  const [country, setCountry] = useState("");
  const [type, setType] = useState(""); // "" every type, a type, or "none" (not set yet)
  const [showMerged, setShowMerged] = useState(false); // merged-away entries (hidden, no actions): off by default
  const [countries, setCountries] = useState([]);
  const [cities, setCities] = useState([]);
  const [rows, setRows] = useState(null);
  const [rowsError, setRowsError] = useState(null);
  const [all, setAll] = useState(null); // every entry, unfiltered: the counts, the pending tab, the duplicate check, names
  const [allError, setAllError] = useState(null);
  const [summary, setSummary] = useState(null);
  const [unmatchedKey, setUnmatchedKey] = useState(0); // bump to reload the unmatched names
  const [edit, setEdit] = useState(null); // { u?: row, form, mode: "add" | "edit" | "add_unmatched" }
  const [merge, setMerge] = useState(null); // { u, into, mode: "merge" | "match" }
  const [panel, setPanel] = useState(null); // the row whose side panel is open
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setRows(null); setRowsError(null);
    universitiesApi.list({ ...(search.trim() ? { search: search.trim() } : {}), ...(city ? { city } : {}), ...(status ? { status } : {}), ...(country ? { country } : {}), ...(type ? { type } : {}) })
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch((e) => { setRowsError(plainError(e, "the universities")); setRows([]); });
  }, [search, city, status, country, type]);
  const loadAll = useCallback(() => {
    setAllError(null);
    Promise.resolve().then(() => universitiesApi.list({}))
      .then((d) => setAll(Array.isArray(d) ? d : []))
      .catch((e) => { setAllError(plainError(e, "the counts")); setAll((a) => a || []); });
    Promise.resolve().then(() => universitiesApi.unmatchedSummary()).then((s) => setSummary(s || null)).catch(() => setSummary(null));
  }, []);
  useEffect(() => { if (available) { loadAll(); universitiesApi.cities().then((c) => setCities(c || [])).catch(() => {}); } }, [available, loadAll]);
  useEffect(() => { if (available) Promise.resolve(universitiesApi.countries && universitiesApi.countries()).then((c) => setCountries(Array.isArray(c) ? c : [])).catch(() => {}); }, [available]);
  useEffect(() => { if (!available || tab !== "list") return undefined; const t = setTimeout(load, 250); return () => clearTimeout(t); }, [available, tab, load]);

  // the server has types once its list carries the field (an older server: no column, filter or field)
  const hasType = useMemo(() => (all || []).some((u) => u && u.type !== undefined), [all]);
  const byId = useMemo(() => new Map((all || []).map((u) => [String(u.id), u])), [all]);
  const counts = useMemo(() => {
    const every = all || [];
    const list = every.filter((u) => !u.mergedInto); // merged-away entries never count
    const approved = list.filter((u) => u.status === "approved");
    const unmatched = list.filter((u) => u.status === "unmatched");
    return {
      approved: approved.length, matched: sum(approved), linked: sum(list),
      unmatched: summary?.unmatched ?? unmatched.length, unmatchedStudents: summary?.students ?? sum(unmatched),
      pending: list.filter((u) => u.status === "pending" && !u.mergedInto),
      current: list.length, merged: every.length - list.length,
    };
  }, [all, summary]);

  const run = async (task, done) => {
    setBusy(true);
    try { const r = await task(); toast(done(r), "ok"); return r; } catch (e) { toast(e.message, "bad"); return null; } finally { setBusy(false); }
  };
  const refresh = () => { if (tab === "list") load(); else setUnmatchedKey((k) => k + 1); loadAll(); };

  const saveEdit = async () => {
    const { u, form, mode } = edit;
    const aliases = [...form.aliases, ...form.aliasDraft.split(",").map((x) => x.trim()).filter(Boolean)].join(", ");
    const body = { name: form.name, shortName: form.shortName, city: form.city, aliases };
    if (hasType) body.type = form.type; // only to a server that has types
    // feat/admissions: only sent when the server has countries (an older server keeps today's body)
    if (countries.length) Object.assign(body, { country: form.country, officialDomains: form.officialDomains });
    const r = await run(
      () => (mode === "add" ? universitiesApi.add(body) : mode === "add_unmatched" ? universitiesApi.addUnmatched(u.id, body) : universitiesApi.edit(u.id, body)),
      () => ({ add: "added: it shows in the app and portal within a minute", add_unmatched: "added to the list", edit: "saved" }[mode]),
    );
    if (r) { setEdit(null); if (panel && u && panel.id === u.id) setPanel({ ...panel, ...r }); refresh(); }
  };
  const doMerge = async () => {
    const r = await run(() => (merge.mode === "match" ? universitiesApi.matchTo(merge.u.id, merge.into.id) : universitiesApi.merge(merge.u.id, merge.into.id)),
      (d) => `${d.moved.students} student${d.moved.students === 1 ? "" : "s"} moved to ${d.to.name}; "${d.from.name}" kept as an alias`);
    if (r) { setMerge(null); setPanel(null); refresh(); }
  };
  const toggleHidden = async (u) => {
    const r = await run(() => (u.status === "approved" ? universitiesApi.hide(u.id) : universitiesApi.show(u.id)), () => (u.status === "approved" ? "hidden: \"show\" brings it back" : "shown in the dropdowns"));
    if (r) { if (panel?.id === u.id) setPanel({ ...panel, status: u.status === "approved" ? "hidden" : "approved" }); refresh(); }
  };
  const openEdit = (r) => setEdit({ mode: r.status === "unmatched" ? "add_unmatched" : "edit", u: r, form: asForm(r) });
  const openMerge = (r) => setMerge({ u: r, into: null, mode: r.status === "unmatched" ? "match" : "merge" });
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

  if (available === null) return <PageLoading />;
  if (!available) return <div className="tdcp k-page" data-screen="admin-universities"><PageHeader title="universities" /><EmptyState icon="grad" tone="blue" title="couldn't load universities" text="try again in a moment." action={<Button variant="secondary" onClick={() => { setAvailable(null); universitiesApi.available().then(setAvailable); }}>try again</Button>} /></div>;

  const f = edit?.form || blankForm;
  const typeCol = hasType ? [{ key: "type", label: "type", render: (r) => (r.type ? r.type : <span className="k-hint">{r.status === "unmatched" ? "–" : "not set"}</span>) }] : [];
  const setForm = (patch) => setEdit((e) => (e ? { ...e, form: { ...e.form, ...patch } } : e));
  const setF = (k) => (e) => setForm({ [k]: e.target.value });
  const dupes = edit ? similarTo((all || []).filter((u) => u.status === "approved" || u.status === "pending"), f.name, edit.u?.id || null) : [];
  const sorted = rows ? rows.filter((u) => showMerged || !u.mergedInto).sort((a, b) => (b.students || 0) - (a.students || 0) || a.name.localeCompare(b.name)) : null;

  const columns = [
    { key: "name", label: "university", render: (r) => <><button type="button" className="uni-name" onClick={stop(() => setPanel(r))} aria-label={`open ${r.name}`}>{r.name}</button>{r.shortName && <div className="k-hint">{r.shortName}</div>}</> },
    { key: "city", label: "city", render: (r) => <>{r.city || <span className="k-hint">–</span>}{r.country && r.country !== "PK" && <div className="k-hint">{r.country}{r.officialDomains?.length ? ` · ${r.officialDomains.join(", ")}` : " · no official domains"}</div>}</> },
    ...typeCol,
    { key: "students", label: "students", render: (r) => r.students },
    { key: "aliases", label: "other names", render: (r) => <AliasPreview aliases={r.aliases || []} name={r.name} /> },
    { key: "status", label: "status", render: (r) => <><StatusPill status={r.status} labels={STATUS_LABEL} tones={STATUS_TONE} />{r.rejectReason && <div className="k-hint">{r.rejectReason}</div>}</> },
    { key: "act", label: "", render: (r) => (
      <div className="uni-actions">
        {!r.mergedInto && <Button size="sm" variant="secondary" onClick={stop(() => openEdit(r))} aria-label={`edit ${r.name}`}>{r.status === "unmatched" ? "add as new" : "edit"}</Button>}
        {!r.mergedInto && <Button size="sm" variant="secondary" onClick={stop(() => openMerge(r))} aria-label={`merge ${r.name}`}>{r.status === "unmatched" ? "match to…" : "merge into…"}</Button>}
        {["approved", "hidden", "pending"].includes(r.status) && !r.mergedInto && <Button size="sm" variant="secondary" onClick={stop(() => toggleHidden(r))} disabled={busy} aria-label={`${r.status === "approved" ? "hide" : "show"} ${r.name}`}>{r.status === "approved" ? "hide" : "show"}</Button>}
      </div>
    ) },
  ];
  const emptyList = search || city || status || country || type
    ? <EmptyState icon="search" tone="sand" title="no university matches" text="try another name or clear the filters." action={<Button variant="secondary" onClick={() => { setSearch(""); setCity(""); setStatus(""); setCountry(""); setType(""); }}>clear filters</Button>} />
    : <EmptyState icon="grad" tone="sand" title="nothing here" text="add the first university." />;

  return (
    <div className="tdcp k-page" data-screen="admin-universities">
      <PageHeader title="universities" sub="one list for signup, student verification, profiles, student lists, filters and metrics. matching never uses it."
        actions={<Button icon="plus" onClick={() => setEdit({ mode: "add", form: { ...blankForm } })}>add university</Button>} />

      {allError && <ErrorNote text={allError} onRetry={loadAll} />}
      <div className="k-stats uni-stats" role="group" aria-label="university counts">
        <StatButton label={`open the list of approved universities (${counts.approved})`} pressed={tab === "list" && status === "approved"} onClick={() => { setStatus("approved"); setTab("list"); }}>
          <StatCard label="approved universities" value={all ? counts.approved.toLocaleString("en-US") : "–"} icon="grad" tone="green" sub="shown at signup and in the dropdowns" />
        </StatButton>
        <StatButton label={`open every university: ${pctText(counts.matched, counts.linked)} of students matched`} pressed={tab === "list" && !status} onClick={() => { setStatus(""); setTab("list"); }}>
          <StatCard label="students matched" value={all ? pctText(counts.matched, counts.linked) : "–"} icon="checkCircle" tone="blue" sub={all ? `${plural(counts.matched, "student")} of ${counts.linked.toLocaleString("en-US")} on an approved university` : ""} />
        </StatButton>
        <StatButton label={`open unmatched names (${counts.unmatched})`} pressed={tab === "unmatched"} onClick={() => setTab("unmatched")}>
          <StatCard label="unmatched names" value={all ? counts.unmatched.toLocaleString("en-US") : "–"} icon="search" tone="orange" sub={all ? `${plural(counts.unmatchedStudents, "student")} on them` : ""} />
        </StatButton>
        <StatButton label={`open pending (${counts.pending.length})`} pressed={tab === "pending"} onClick={() => setTab("pending")}>
          <StatCard label="pending" value={all ? counts.pending.length.toLocaleString("en-US") : "–"} icon="clock" tone="sand" sub="old student requests, not shown" />
        </StatButton>
      </div>

      <Tabs label="universities" value={tab} onChange={setTab} tabs={[
        { id: "list", label: "all universities", icon: "grad", count: all ? counts.current : undefined },
        { id: "unmatched", label: "unmatched names", icon: "search", count: all ? counts.unmatched : undefined },
        { id: "pending", label: "pending", icon: "clock", count: all ? counts.pending.length : undefined },
        { id: "history", label: "merge history", icon: "clock" },
      ]} />

      {tab === "list" && (
        <div>
          <div className="uni-toolbar">
            <SearchInput className="uni-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="name, short name, alias or city" aria-label="search universities" />
            <Select aria-label="filter by city" value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">all cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select aria-label="filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">every status</option><option value="approved">shown</option><option value="hidden">hidden</option><option value="unmatched">unmatched (old names)</option>
            </Select>
            {countries.length > 0 && (
              <Select aria-label="filter by country" value={country} onChange={(e) => setCountry(e.target.value)}>
                <option value="">every country</option>
                {countries.map((c) => <option key={c.code} value={c.code}>{c.code === "PK" ? "Pakistan" : c.code} ({c.count})</option>)}
              </Select>
            )}
            {hasType && (
              <Select aria-label="filter by type" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">every type</option>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                <option value="none">not set yet</option>
              </Select>
            )}
            {counts.merged > 0 && <Checkbox label={`show merged (${counts.merged})`} checked={showMerged} onChange={(e) => setShowMerged(e.target.checked)} />}
            {sorted && <span className="k-hint" aria-live="polite">{plural(sorted.length, "entry", "entries")} · most students first</span>}
          </div>
          {rowsError && <ErrorNote text={rowsError} onRetry={load} />}
          {!sorted ? <SkeletonRows rows={6} label="loading universities" /> : (
            <Table rows={sorted} rowKey={(r) => r.id} minWidth={940} label="universities" onRowClick={(r) => setPanel(r)} empty={rowsError ? <span /> : emptyList} columns={columns} />
          )}
        </div>
      )}

      {tab === "unmatched" && <div style={{ marginTop: 4 }}><UnmatchedUniversities reloadKey={unmatchedKey} onChanged={loadAll} onAddNew={(r) => setEdit({ mode: "add_unmatched", u: r, form: { ...blankForm, name: r.name } })} /></div>}

      {tab === "pending" && (
        <div style={{ marginTop: 16 }}>
          <p className="k-hint" style={{ marginTop: 0 }}>names students asked for before the list existed. they aren't shown: show one (with a city), merge it into the right university, or hide it.</p>
          {!all ? <SkeletonRows rows={4} label="loading pending entries" /> : (
            <Table rows={[...counts.pending].sort((a, b) => (b.students || 0) - (a.students || 0))} rowKey={(r) => r.id} minWidth={940} label="pending entries" onRowClick={(r) => setPanel(r)} columns={columns}
              empty={<EmptyState icon="check" tone="green" title="nothing pending" text="every old request has been handled." />} />
          )}
        </div>
      )}

      {tab === "history" && <MergeHistory byId={byId} />}

      {panel && <UniversityPanel u={byId.get(String(panel.id)) || panel} hasType={hasType} all={all || []} byId={byId} busy={busy} onClose={() => setPanel(null)}
        onEdit={(r) => openEdit(r)} onMerge={(r) => openMerge(r)} onToggle={(r) => toggleHidden(r)} />}

      <Modal open={!!edit} onClose={() => setEdit(null)} icon="grad" tone="blue"
        title={edit ? { add: "add a university", edit: `edit ${edit.u?.name}`, add_unmatched: `add "${edit.u?.name}" as a new university` }[edit.mode] : ""}
        sub={edit?.mode === "add" ? "it shows in the app and portal dropdowns within a minute." : edit?.mode === "add_unmatched" ? `its ${plural(edit.u?.students || 0, "student")} move with it.` : ""}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>cancel</Button><Button loading={busy} disabled={f.name.trim().length < 3 || !f.city.trim()} onClick={saveEdit}>save</Button></>}>
        <Field label="name" htmlFor="uni-name"><Input id="uni-name" value={f.name} onChange={setF("name")} aria-describedby={dupes.length ? "uni-dupe" : undefined} /></Field>
        {dupes.length > 0 && (
          <div id="uni-dupe" className="k-note warn uni-dupe" role="status" data-testid="duplicate-warning">
            {dupes[0].exact ? "this name is already on the list:" : "a similar name is already on the list:"}
            <ul>{dupes.map(({ u }) => <li key={u.id}><strong>{u.name}</strong>{u.city ? ` (${u.city})` : ""} · {plural(u.students || 0, "student")}</li>)}</ul>
            {edit.mode !== "edit" && <span>if it's the same place, match or merge into it instead of adding a new one.</span>}
          </div>
        )}
        <Field label="short name" htmlFor="uni-short" hint="e.g. IoBM, NUST"><Input id="uni-short" value={f.shortName} onChange={setF("shortName")} /></Field>
        <Field label="city" htmlFor="uni-city" hint="pick a known city or type a new one">
          <Input id="uni-city" list="uni-city-list" autoComplete="off" value={f.city} onChange={setF("city")} />
          <datalist id="uni-city-list">{cities.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        {hasType && (
          <Field label="type" htmlFor="uni-type" hint="university, college or school. not set: it isn't decided yet">
            <Select id="uni-type" value={f.type} onChange={setF("type")}>
              <option value="">not set</option>
              {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
        )}
        <Field label="other names (aliases)" htmlFor="uni-aliases" hint="what students also type: press Enter or a comma after each one">
          <AliasChips id="uni-aliases" label="other names (aliases)" value={f.aliases} draft={f.aliasDraft} onChange={(aliases, aliasDraft) => setForm({ aliases, aliasDraft })} />
        </Field>
        {countries.length > 0 && <>
          <Field label="country" htmlFor="uni-country" hint="2-letter code. PK = Pakistan. another country = admissions only: never at signup or in the dropdowns"><Input id="uni-country" value={f.country} maxLength={2} onChange={(e) => setForm({ country: e.target.value.toUpperCase() })} /></Field>
          <Field label="official domains" htmlFor="uni-domains" hint="comma-separated, e.g. unibo.it: admission links must be on these (or a government site)"><Input id="uni-domains" value={f.officialDomains} onChange={setF("officialDomains")} /></Field>
        </>}
      </Modal>

      <Modal open={!!merge} onClose={() => setMerge(null)} icon="grad" tone="blue" title={merge ? `${merge.mode === "match" ? "match" : "merge"} "${merge.u.name}"` : ""}
        sub={merge ? `${plural(merge.u.students || 0, "student")} move to the university you pick; "${merge.u.name}" becomes one of its other names.` : ""}
        footer={<><Button variant="secondary" onClick={() => setMerge(null)}>cancel</Button><Button loading={busy} disabled={!merge?.into} onClick={doMerge}>{merge?.into ? `move to ${merge.into.shortName || merge.into.name}` : "pick a university"}</Button></>}>
        {merge && <UniversitySearch id="uni-merge-into" label="into" value={merge.into} excludeId={merge.u.id} onChange={(u) => setMerge({ ...merge, into: u })} />}
        {merge?.into && (
          <p className="uni-what" data-testid="merge-what">
            <strong>{plural(merge.u.students || 0, "student")} move to {merge.into.name}.</strong> "{merge.u.name}" becomes an alias of it{merge.mode === "merge" ? ", and its offers and confessions move too" : ""}. This can't be undone.
          </p>
        )}
      </Modal>
    </div>
  );
}

// a count card that opens its tab (the label says where it goes: screen readers hear that, not the card's text)
function StatButton({ label, pressed, onClick, children }) {
  return <button type="button" className="uni-statbtn" aria-label={label} aria-pressed={!!pressed} onClick={onClick}>{children}</button>;
}

// the side panel: details, every other name, the names merged into it, its history (admin log: this entry and the
// entries merged into it)
function UniversityPanel({ u, hasType, all, byId, busy, onClose, onEdit, onMerge, onToggle }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState(null);
  const merged = useMemo(() => all.filter((x) => String(x.mergedInto || "") === String(u.id)), [all, u.id]);
  const ids = useMemo(() => [String(u.id), ...merged.slice(0, 10).map((x) => String(x.id))], [u.id, merged]);
  const loadHistory = useCallback(() => {
    setHistory(null); setError(null);
    Promise.all(ids.map((id) => Promise.resolve().then(() => adminActionsApi.list({ targetType: "University", targetId: id, limit: 50 }))))
      .then((pages) => setHistory(pages.flatMap((p) => p?.rows || []).sort((a, b) => new Date(b.at) - new Date(a.at))))
      .catch((e) => { setError(plainError(e, "its history")); setHistory([]); });
  }, [ids]);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  return (
    <Drawer open onClose={onClose} title={u.name} sub={[u.shortName, u.city, STATUS_LABEL[u.status] || u.status].filter(Boolean).join(" · ")}
      footer={!u.mergedInto && <div className="uni-actions">
        <Button size="sm" onClick={() => onEdit(u)}>{u.status === "unmatched" ? "add as new" : "edit"}</Button>
        <Button size="sm" variant="secondary" onClick={() => onMerge(u)}>{u.status === "unmatched" ? "match to…" : "merge into…"}</Button>
        {["approved", "hidden", "pending"].includes(u.status) && <Button size="sm" variant="secondary" disabled={busy} onClick={() => onToggle(u)}>{u.status === "approved" ? "hide" : "show"}</Button>}
      </div>}>
      <div className="uni-panel" data-testid="university-panel">
        <section aria-label="details">
          <Facts rows={[
            ["students", (u.students || 0).toLocaleString("en-US")],
            ["status", STATUS_LABEL[u.status] || u.status],
            ["city", u.city || "–"],
            ...(hasType ? [["type", typeText(u.type)]] : []),
            ["short name", u.shortName || "–"],
            ["country", !u.country || u.country === "PK" ? "Pakistan" : u.country],
            ...(u.officialDomains?.length ? [["official domains", u.officialDomains.join(", ")]] : []),
            ...(u.mergedInto ? [["merged into", byId.get(String(u.mergedInto))?.name || "another university"]] : []),
            ...(u.requestedAt ? [["on the list since", karachiText(u.requestedAt).slice(0, 10)]] : []),
          ]} />
        </section>
        <section aria-labelledby="uni-p-aliases">
          <h3 id="uni-p-aliases">other names · {(u.aliases || []).length}</h3>
          {(u.aliases || []).length ? <ul className="uni-chips" aria-label="every other name">{u.aliases.map((a) => <li key={a} className="uni-chip" style={{ paddingRight: 11 }}>{a}</li>)}</ul> : <p className="k-hint" style={{ margin: 0 }}>none yet: names students type that match it are added when an admin matches them.</p>}
        </section>
        {merged.length > 0 && (
          <section aria-labelledby="uni-p-merged">
            <h3 id="uni-p-merged">merged into it · {merged.length}</h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{merged.map((x) => <li key={x.id}>{x.name}</li>)}</ul>
          </section>
        )}
        <section aria-labelledby="uni-p-history">
          <h3 id="uni-p-history">history</h3>
          {error ? <ErrorNote text={error} onRetry={loadHistory} /> : !history ? <SkeletonRows rows={3} label="loading history" /> : <HistoryList rows={history} byId={byId} />}
        </section>
      </div>
    </Drawer>
  );
}

// every match, merge and "add as new" from the admin log
function MergeHistory({ byId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    setRows(null); setError(null);
    Promise.resolve().then(() => adminActionsApi.list({ action: "university.*", limit: 200 }))
      .then((d) => setRows((d?.rows || []).filter((r) => MERGE_ACTIONS.includes(r.action))))
      .catch((e) => { setError(plainError(e, "the merge history")); setRows([]); });
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <div style={{ marginTop: 16 }}>
      <p className="k-hint" style={{ marginTop: 0 }}>every match, merge and "add as new", newest first: who did it, when, and how many students moved.</p>
      {error && <ErrorNote text={error} onRetry={load} />}
      {!rows ? <SkeletonRows rows={5} label="loading merge history" /> : !error && !rows.length
        ? <EmptyState icon="clock" tone="sand" title="no merges yet" text="matches and merges show here once an admin makes one." />
        : !error && <div className="k-card pad"><HistoryList rows={rows} byId={byId} label="merge history" /></div>}
    </div>
  );
}
