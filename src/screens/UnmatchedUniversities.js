// UnmatchedUniversities.js: the admin's "unmatched names" (old names students typed at signup), made fast.
// Every name comes with the most likely official university and how sure that is (the server's matcher: name, short
// name, aliases, initials, city; tolerant of case, spacing, abbreviations, city suffixes and typos), in three cards:
//   high confidence  ticked to start; "match all selected": one confirm with the count and examples
//   check these      (medium / low) the suggestion, a dropdown of other likely ones or "another university…"
//   no match         "add as new", or pick one (dropdown / search)
// Matching merges the old entry into the official one on the server: students, offers and confessions move, the old
// spelling becomes an alias (later signups with it match by themselves), every match is logged. It can't be undone:
// every confirm says so in plain words. Counts on top: unmatched names, students on them, matched today. Reading
// changes nothing; only a click (and its confirm) does. After a match the list and the page's counters reload.
// feat/universities-pages: 50 names a page (high confidence first, as the server pages them; an older server answers
// with every name and the page is made here), a pager on top and at the bottom, every name a card (the typed name,
// its students, the likely university with its city, a big "match" button); "match all selected (N)" sticks to the
// bottom of the screen while the high-confidence cards scroll. The page comes from the admin screen (?page=).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Checkbox, EmptyState, Modal, Pill, Select, toast } from "../portal/kit";
import Ico from "../portal/Ico";
import universitiesApi from "../services/universitiesApi";
import UniversitySearch from "./UniversitySearch";
import { ErrorNote, PER_PAGE, Pager, pageLocal, plainError, plural } from "./universitiesUi";
import { SkeletonRows } from "./pushUi";
import "./styles/UniversitiesUi.css";

const OTHER = "__other";
const CONF = {
  high: { label: "high", tone: "green", title: "high confidence", text: "nearly the same name and nothing else close. tick the ones to match, then match them in one go (you confirm first)." },
  review: { title: "check these", text: "a likely university, but check it: keep the suggestion or pick another one." },
  medium: { label: "medium", tone: "yellow" },
  low: { label: "low", tone: "orange" },
  none: { label: "none", tone: "sand", title: "no match", text: "nothing on the list looks like it: add it as a new university, or pick one yourself." },
};
const short = (u) => (u ? u.shortName || u.name : "");
const place = (u) => [u.shortName, u.city].filter(Boolean).join(" · ");

const groupOf = (r) => (r.confidence === "high" && r.suggestion ? "high" : (r.confidence === "medium" || r.confidence === "low") && r.suggestion ? "review" : "none");
const ORDER = { high: 0, review: 1, none: 2 };

export default function UnmatchedUniversities({ onAddNew, onChanged, reloadKey = 0, page: pageProp, onPage, narrow }) {
  const [ownPage, setOwnPage] = useState(1); // used alone (tests): its own page
  const page = pageProp || ownPage;
  const goPage = onPage || ((p) => setOwnPage(p));
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null); // { total, page, pages, limit, groups }
  const [minH, setMinH] = useState(0);
  const boxRef = useRef(null);
  const ask = useRef(0);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState(null);
  const [picked, setPicked] = useState({}); // id -> ticked (high)
  const [choice, setChoice] = useState({}); // id -> the university chosen (medium / low / none): dropdown or search
  const [single, setSingle] = useState(null); // { r, into }  one name, confirm (or search when into is null)
  const [bulk, setBulk] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const n = ++ask.current;
    setMinH(boxRef.current?.offsetHeight || 0);
    setRows(null); setError(null);
    Promise.resolve().then(() => universitiesApi.unmatched({ page, limit: PER_PAGE }))
      .then((d) => {
        if (n !== ask.current) return;
        let got;
        if (Array.isArray(d)) { // an older server: every name; the same order and page made here
          const all = d.map((r, i) => [r, i]).sort((a, b) => ORDER[groupOf(a[0])] - ORDER[groupOf(b[0])] || a[1] - b[1]).map(([r]) => r);
          const groups = { high: 0, review: 0, none: 0 };
          for (const r of all) groups[groupOf(r)] += 1;
          got = { ...pageLocal(all, page), groups };
        } else got = d && Array.isArray(d.rows) ? d : { ...pageLocal([], 1), groups: { high: 0, review: 0, none: 0 } };
        if (got.total && page > got.pages) { goPage(got.pages); return; }
        const list = got.rows;
        setMeta(got);
        setRows(list);
        setPicked(Object.fromEntries(list.filter((r) => r.exact && r.suggestion).map((r) => [r.id, true])));
        setChoice(Object.fromEntries(list.filter((r) => r.suggestion).map((r) => [r.id, r.suggestion])));
      })
      .catch((e) => { if (n !== ask.current) return; setError(plainError(e, "the unmatched names")); setRows([]); setMeta(null); });
    Promise.resolve().then(() => universitiesApi.unmatchedSummary()).then(setSummary).catch(() => setSummary(null));
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, reloadKey]);
  const reload = () => { load(); onChanged?.(); };

  const groups = useMemo(() => {
    const g = { high: [], review: [], none: [] };
    for (const r of rows || []) g[groupOf(r)].push(r);
    return g;
  }, [rows]);
  const selected = groups.high.filter((r) => picked[r.id]);
  const exact = groups.high.filter((r) => r.exact);
  const selectedStudents = selected.reduce((a, r) => a + (r.students || 0), 0);
  const allTicked = groups.high.length > 0 && selected.length === groups.high.length;

  // the universities a row can be matched to from its dropdown: the suggestion, then the alternatives
  const optionsOf = (r) => {
    const seen = new Set();
    return [choice[r.id], r.suggestion, ...(r.alternatives || [])].filter((u) => u && !seen.has(u.id) && seen.add(u.id));
  };
  const targetOf = (r) => choice[r.id] || null;

  const matchBulk = async () => {
    setBusy(true);
    try {
      const items = selected.map((r) => ({ id: r.id, toId: r.suggestion.id }));
      const totals = { matched: 0, students: 0, failed: [] };
      for (let i = 0; i < items.length; i += 200) {
        const result = await universitiesApi.matchBulk(items.slice(i, i + 200));
        totals.matched += result.matched;
        totals.students += result.students;
        totals.failed.push(...(result.failed || []));
      }
      const { matched, students, failed } = totals;
      toast(`${plural(matched, "name")} matched, ${plural(students, "student")} moved${failed.length ? `; ${failed.length} not matched: ${failed.slice(0, 3).map((f) => f.message).join("; ")}` : ""}`, failed.length ? "bad" : "ok");
      setBulk(false);
      reload();
    } catch (e) { toast(e.message, "bad"); setBulk(false); reload(); } finally { setBusy(false); }
  };
  const matchOne = async () => {
    setBusy(true);
    try {
      const d = await universitiesApi.matchTo(single.r.id, single.into.id);
      toast(`${plural(d.moved?.students || 0, "student")} moved to ${d.to?.name || single.into.name}; "${single.r.name}" kept as another name`, "ok");
      setSingle(null);
      reload();
    } catch (e) { toast(e.message, "bad"); } finally { setBusy(false); }
  };

  const typed = (r) => <div className="uni-typed"><span className="uni-typed-lbl">typed at signup</span><strong>{r.name}</strong><span className="uni-typed-n"><Ico kind="users" tone="plain" size={15} />{plural(r.students || 0, "student")}</span></div>;
  const dropdown = (r, placeholder) => (
    <Select aria-label={`match ${r.name} to`} value={choice[r.id]?.id || ""}
      onChange={(e) => (e.target.value === OTHER ? setSingle({ r, into: null }) : setChoice({ ...choice, [r.id]: optionsOf(r).find((u) => u.id === e.target.value) || null }))}>
      {placeholder && <option value="">{placeholder}</option>}
      {optionsOf(r).map((u) => <option key={u.id} value={u.id}>{u.name}{u.city ? ` (${u.city})` : ""}</option>)}
      <option value={OTHER}>another university…</option>
    </Select>
  );
  const total = (key) => meta?.groups?.[key] ?? groups[key].length;
  const head = (id, key, icon, tone) => (
    <div className="uni-group-head">
      <h3 id={id}><Ico kind={icon} tone={tone} size={30} />{CONF[key].title} · {total(key)}</h3>
    </div>
  );
  const suggestion = (u) => <div className="uni-sugg"><span className="uni-typed-lbl">likely</span><strong>{u.name}</strong><span className="k-hint">{place(u) || "–"}</span></div>;
  const pager = (at) => meta && rows && <Pager label="unmatched names" where={at} live={at === "top"} narrow={narrow} page={meta.page} pages={meta.pages} total={meta.total} limit={meta.limit || PER_PAGE} onPage={goPage} />;

  return (
    <div data-screen="admin-universities-unmatched">
      <p className="uni-explainer">names students typed that aren't on the list yet. Match them to a university, or add them as new.</p>
      <div className="uni-counts" role="group" aria-label="unmatched counts">
        <span><strong>{summary?.unmatched ?? (meta ? meta.total : 0)}</strong><span>unmatched names</span></span>
        <span><strong>{summary?.students ?? 0}</strong><span>students affected</span></span>
        <span><strong>{summary?.matchedToday ?? 0}</strong><span>matched today</span></span>
      </div>

      {error && <ErrorNote text={error} onRetry={load} />}
      {pager("top")}
      <div ref={boxRef} style={!rows && minH ? { minHeight: minH } : undefined}>
      {!rows && <SkeletonRows rows={5} label="loading unmatched names" />}
      {rows && !rows.length && !error && <EmptyState icon="check" tone="green" title="every name is matched" text="new names students type at signup show here." />}

      {groups.high.length > 0 && (
        <section className="uni-group" aria-labelledby="um-high" data-group="high">
          {head("um-high", "high", "checkCircle", "green")}
          <p className="k-hint uni-group-text">{CONF.high.text}</p>
          <div className="uni-group-tools">
            {exact.length > 0 && <Button variant="secondary" size="sm" onClick={() => setPicked(Object.fromEntries(exact.map((r) => [r.id, true])))}>Select exact matches ({exact.length})</Button>}
            <Checkbox label={`select all (${groups.high.length})`} checked={allTicked} onChange={(e) => setPicked(e.target.checked ? Object.fromEntries(groups.high.map((r) => [r.id, true])) : {})} />
          </div>
          <div role="region" aria-label="high confidence names"><ul className="uni-ucards">
            {groups.high.map((r) => (
              <li key={r.id} className={`uni-ucard${picked[r.id] ? " on" : ""}`}>
                <div className="uni-ucard-pick"><Checkbox aria-label={`select ${r.name}`} checked={!!picked[r.id]} onChange={(e) => setPicked({ ...picked, [r.id]: e.target.checked })} /></div>
                {typed(r)}
                <div className="uni-arrow" aria-hidden="true">→</div>
                <div className="uni-to">{suggestion(r.suggestion)}{r.reason && <div className="k-hint">{r.reason}</div>}</div>
                <div className="uni-row-act">
                  <Pill tone={CONF.high.tone}>{r.exact ? "Exact" : CONF.high.label}</Pill>
                  <Button className="uni-big" onClick={() => setSingle({ r, into: r.suggestion })} aria-label={`match ${r.name}`}>match</Button>
                </div>
              </li>
            ))}
          </ul></div>
          <div className="uni-bulkbar" role="group" aria-label="match the selected names">
            <span><strong>{selected.length}</strong> of {groups.high.length} selected · {plural(selectedStudents, "student")}</span>
            <Button icon="check" disabled={!selected.length || busy} onClick={() => setBulk(true)}>match all selected ({selected.length})</Button>
          </div>
        </section>
      )}

      {groups.review.length > 0 && (
        <section className="uni-group" aria-labelledby="um-review" data-group="review">
          {head("um-review", "review", "eye", "yellow")}
          <p className="k-hint uni-group-text">{CONF.review.text}</p>
          <div role="region" aria-label="names to check"><ul className="uni-ucards">
            {groups.review.map((r) => (
              <li key={r.id} className="uni-ucard no-pick">
                {typed(r)}
                <div className="uni-arrow" aria-hidden="true">→</div>
                <div className="uni-to">
                  {dropdown(r)}
                  <div className="k-hint" style={{ marginTop: 6 }}><Pill tone={CONF[r.confidence].tone}>{CONF[r.confidence].label}</Pill> {[targetOf(r) && place(targetOf(r)), r.reason].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="uni-row-act">
                  <Button className="uni-big" disabled={!targetOf(r)} onClick={() => setSingle({ r, into: targetOf(r) })} aria-label={`match ${r.name}`}>match to {short(targetOf(r))}</Button>
                  <Button size="sm" variant="secondary" onClick={() => onAddNew?.(r)} aria-label={`add ${r.name} as new`}>add as new</Button>
                </div>
              </li>
            ))}
          </ul></div>
        </section>
      )}

      {groups.none.length > 0 && (
        <section className="uni-group" aria-labelledby="um-none" data-group="none">
          {head("um-none", "none", "search", "sand")}
          <p className="k-hint uni-group-text">{CONF.none.text}</p>
          <div role="region" aria-label="names with no likely match"><ul className="uni-ucards">
            {groups.none.map((r) => (
              <li key={r.id} className="uni-ucard no-pick">
                {typed(r)}
                <div className="uni-arrow" aria-hidden="true">→</div>
                <div className="uni-to">{dropdown(r, "pick from the list…")}{targetOf(r) && <div className="k-hint" style={{ marginTop: 6 }}>{place(targetOf(r))}</div>}</div>
                <div className="uni-row-act">
                  <Button className="uni-big" onClick={() => onAddNew?.(r)} aria-label={`add ${r.name} as new`}>add as new</Button>
                  <Button size="sm" variant="secondary" disabled={!targetOf(r)} onClick={() => setSingle({ r, into: targetOf(r) })} aria-label={`match ${r.name}`}>{targetOf(r) ? `match to ${short(targetOf(r))}` : "match"}</Button>
                </div>
              </li>
            ))}
          </ul></div>
        </section>
      )}
      </div>
      {meta && rows && meta.pages > 1 && pager("bottom")}

      <Modal open={bulk} onClose={() => setBulk(false)} icon="grad" tone="green" title={`match ${plural(selected.length, "name")}?`}
        sub={`${plural(selectedStudents, "student")} move to the official university shown next to each name. each old spelling becomes an alias of it, so later signups with it match by themselves. every match is logged. this can't be undone.`}
        footer={<><Button variant="secondary" onClick={() => setBulk(false)}>cancel</Button><Button loading={busy} onClick={matchBulk}>match {selected.length}</Button></>}>
        <ul aria-label="examples" style={{ margin: 0, paddingLeft: 18 }}>
          {selected.slice(0, 5).map((r) => <li key={r.id} style={{ marginBottom: 6 }}><strong>{r.name}</strong> → {r.suggestion.name} <span className="k-hint">({plural(r.students || 0, "student")})</span></li>)}
        </ul>
        {selected.length > 5 && <p className="k-hint">and {selected.length - 5} more</p>}
      </Modal>

      <Modal open={!!single} onClose={() => setSingle(null)} icon="grad" tone="blue" title={single ? `match "${single.r.name}"` : ""}
        sub={single ? (single.into
          ? `${plural(single.r.students || 0, "student")} move to ${single.into.name}. "${single.r.name}" becomes an alias of it. this can't be undone.`
          : `${plural(single.r.students || 0, "student")} move to the university you pick; "${single.r.name}" becomes an alias of it. this can't be undone.`) : ""}
        footer={<><Button variant="secondary" onClick={() => setSingle(null)}>cancel</Button><Button loading={busy} disabled={!single?.into} onClick={matchOne}>{single?.into ? `move to ${short(single.into)}` : "pick a university"}</Button></>}>
        {single && <UniversitySearch id="uni-match-into" label="into" value={single.into} excludeId={single.r.id} onChange={(u) => { setChoice({ ...choice, [single.r.id]: u }); setSingle({ ...single, into: u }); }} />}
      </Modal>
    </div>
  );
}
