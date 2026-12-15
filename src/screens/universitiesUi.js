// universitiesUi.js: the parts of the universities admin redesign (feat/universities-ui), in the style of the push
// campaigns screens (pushUi.js). Display only: every call is in AdminUniversities.js / UnmatchedUniversities.js.
//   AliasPreview   the first 2 other names + "+N" (a button that shows them all)
//   AliasChips     other names as chips: type and press Enter or a comma to add, × to remove
//   similarTo      names on the list that look like a typed one (the live duplicate warning)
//   HistoryList    a university's history from the admin log (who, what, when, why)
//   karachiText    a time in Karachi
// feat/universities-pages:
//   Pager          "showing 51–100 of 301", ‹ previous / next ›, page numbers (1 2 3 4 … 7), go to page (wide screens);
//                  previous / next and "page 2 of 7" on a phone
//   RowMenu        a row's actions behind "⋯" (a menu: arrows, Home / End, Esc, click outside)
//   TypePill       university blue, college green, school orange, not set grey
//   StudentsBar    the number with a small bar (the page's biggest = full)
//   FilterChips    the active filters as removable chips + "clear all"
//   useNarrow      true on a phone-sized screen (cards instead of the table)
//   urlState / setUrlState   ?tab= and ?page= in the address bar (refresh and back keep the page)
import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Input, Pill } from "../portal/kit";

export const plural = (n, one, many = `${one}s`) => `${Number(n || 0).toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const pctText = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const KARACHI = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
export const karachiText = (d) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(t.getTime()) ? KARACHI.format(t) : ""; };

export function AliasPreview({ aliases = [], name }) {
  const [open, setOpen] = useState(false);
  if (!aliases.length) return <span className="k-hint">–</span>;
  const shown = open ? aliases : aliases.slice(0, 2);
  const more = aliases.length - 2;
  return (
    <span className="uni-alias-preview">
      {shown.map((a) => <span key={a} className="uni-alias">{a}</span>)}
      {more > 0 && (
        <button type="button" className="uni-alias-more" aria-expanded={open} title={aliases.join(", ")}
          aria-label={open ? `show fewer other names of ${name}` : `show all ${aliases.length} other names of ${name}`}
          onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>{open ? "less" : `+${more}`}</button>
      )}
    </span>
  );
}

// value: the chips (strings); draft: what's typed and not added yet (saved with the chips).
// onChange(chips, draft): both at once (one update, so a pasted "a, b" keeps "a" as a chip and "b" typed)
export function AliasChips({ id, label, value, draft, onChange }) {
  const withAdded = (text) => {
    const parts = String(text).split(",").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    const next = [...value];
    for (const p of parts) if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) next.push(p);
    return next;
  };
  return (
    <div className="uni-chipbox">
      {value.length > 0 && (
        <ul className="uni-chips" aria-label={`${label}: added`}>
          {value.map((a) => (
            <li key={a} className="uni-chip">
              <span>{a}</span>
              <button type="button" aria-label={`remove ${a}`} onClick={() => onChange(value.filter((x) => x !== a), draft)}>×</button>
            </li>
          ))}
        </ul>
      )}
      <Input id={id} value={draft} placeholder="type a name, then Enter"
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(",")) { const cut = v.lastIndexOf(","); onChange(withAdded(v.slice(0, cut)), v.slice(cut + 1).replace(/^\s+/, "")); } else onChange(value, v);
        }}
        onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) { e.preventDefault(); onChange(withAdded(draft), ""); } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1), ""); }} />
    </div>
  );
}

// the same name for the duplicate check: case, accents, punctuation, "&" = "and", and the words every name has
const STOP = new Set(["the", "of", "and", "university", "college", "institute", "campus", "school", "pakistan"]);
export const nameKey = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ")
  .replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !STOP.has(w)).join(" ");
export function similarTo(list, name, excludeId = null) {
  const k = nameKey(name);
  if (k.replace(/ /g, "").length < 3) return [];
  const out = [];
  for (const u of list || []) {
    if (!u || u.id === excludeId || u.mergedInto) continue;
    const keys = [u.name, u.shortName, ...(u.aliases || [])].map(nameKey).filter(Boolean);
    const exact = keys.includes(k);
    const close = !exact && k.length >= 5 && keys.some((x) => x.length >= 5 && (x.includes(k) || k.includes(x)));
    if (exact || close) out.push({ u, exact });
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact) || (b.u.students || 0) - (a.u.students || 0)).slice(0, 3);
}

// one admin log row → plain words (the log keeps no names in before / after: names come from the list)
const ACTION = {
  "university.add": "added it to the list",
  "university.edit": "edited it",
  "university.hide": "hid it",
  "university.show": "showed it again",
  "university.add_unmatched": "added it as a new university",
};
export function historyText(row, byId) {
  const self = byId.get(String(row.targetId));
  const into = self?.mergedInto ? byId.get(String(self.mergedInto)) : null;
  const moved = row.after?.moved?.students;
  const n = moved != null ? ` (${plural(moved, "student")} moved)` : "";
  if (row.action === "university.match") return `matched "${self?.name || "a typed name"}" into ${into?.name || "a university"}${n}`;
  if (row.action === "university.merge") return `merged "${self?.name || "an entry"}" into ${into?.name || "another university"}${n}`;
  if (row.action === "university.add_unmatched") return `added "${self?.name || "a typed name"}" as a new university`;
  return ACTION[row.action] || row.action;
}
export function HistoryList({ rows, byId, label = "history" }) {
  if (!rows.length) return <p className="k-hint" style={{ margin: 0 }}>nothing in the log yet.</p>;
  return (
    <ol className="uni-history" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id}>
          <div className="uni-history-what">{historyText(r, byId)}</div>
          <div className="k-hint">{[karachiText(r.at) && `${karachiText(r.at)} Karachi`, r.admin?.name ? `by ${r.admin.name}` : ""].filter(Boolean).join(" · ")}</div>
          {r.reason && <div className="k-hint">why: {r.reason}</div>}
        </li>
      ))}
    </ol>
  );
}

export function StatusPill({ status, labels, tones }) {
  return <Pill tone={tones[status] || "sand"}>{labels[status] || status}</Pill>;
}

export function ErrorNote({ text, onRetry }) {
  return <div className="k-note bad" role="alert">{text} {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>try again</Button>}</div>;
}
// a server error in plain words
export const plainError = (e, what) => (e?.status === 403 ? `you don't have access to ${what}.`
  : !e?.status ? `couldn't reach the server to load ${what}. check your connection.`
    : e?.message && !/^request failed|status code/i.test(e.message) ? e.message : `the server couldn't load ${what} just now.`);

/* ---------------- feat/universities-pages ---------------- */
export const PER_PAGE = 50;

// the page numbers to show: every page up to 7, else 7 slots (1 … around the page … last) so the pager never jumps
export function pageNumbers(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, "…", pages];
  if (page >= pages - 3) return [1, "…", pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, "…", page - 1, page, page + 1, "…", pages];
}
// an older server answers with every row (no paging): the same page made here
export function pageLocal(list, page, limit = PER_PAGE) {
  const pages = Math.max(1, Math.ceil(list.length / limit));
  return { rows: list.slice((page - 1) * limit, page * limit), total: list.length, page, limit, pages };
}

export function Pager({ page, pages, total, limit, onPage, label, where = "top", narrow, live }) {
  const [jump, setJump] = useState("");
  const id = useId();
  if (!total) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const go = (n) => { const p = Math.min(pages, Math.max(1, n)); if (p !== page) onPage(p, where); };
  const info = `showing ${from.toLocaleString("en-US")}–${to.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;
  return (
    <nav className={`uni-pager${narrow ? " narrow" : ""}`} aria-label={`${label} pages (${where})`} data-pager={where}>
      <span className="uni-pager-info" aria-live={live ? "polite" : undefined}>{info}</span>
      {pages > 1 && (
        <div className="uni-pager-ctl">
          <button type="button" className="k-btn secondary sm" disabled={page <= 1} onClick={() => go(page - 1)} aria-label="previous page"><span aria-hidden="true">‹</span> previous</button>
          {narrow ? <span className="uni-pager-of">page {page} of {pages}</span> : (
            <ol className="uni-pager-nums">
              {pageNumbers(page, pages).map((n, i) => (n === "…"
                ? <li key={`gap${i}`} aria-hidden="true" className="uni-pager-gap">…</li>
                : <li key={n}><button type="button" className={n === page ? "on" : ""} aria-current={n === page ? "page" : undefined} aria-label={`page ${n}`} onClick={() => go(n)}>{n}</button></li>))}
            </ol>
          )}
          <button type="button" className="k-btn secondary sm" disabled={page >= pages} onClick={() => go(page + 1)} aria-label="next page">next <span aria-hidden="true">›</span></button>
          {!narrow && (
            <form className="uni-pager-jump" onSubmit={(e) => { e.preventDefault(); const n = parseInt(jump, 10); if (n) go(n); setJump(""); }}>
              <label htmlFor={`${id}-jump`}>go to page</label>
              <input id={`${id}-jump`} className="k-input" type="number" inputMode="numeric" min={1} max={pages} value={jump} onChange={(e) => setJump(e.target.value)} />
              <button type="submit" className="k-btn secondary sm" disabled={!jump}>go</button>
            </form>
          )}
        </div>
      )}
    </nav>
  );
}

// items: [{ label, onSelect, disabled, danger }]
export function RowMenu({ name, items }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);
  const id = useId();
  const usable = items.filter((x) => !x.disabled);
  const close = (refocus) => { setOpen(false); if (refocus) btn.current?.focus(); };
  const place = () => {
    const r = btn.current?.getBoundingClientRect?.();
    if (!r) return setPos({});
    const below = window.innerHeight - r.bottom > 48 * items.length + 16;
    return setPos({ right: Math.max(8, window.innerWidth - r.right), ...(below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 }) });
  };
  useEffect(() => {
    if (!open) return undefined;
    const first = menu.current?.querySelector('[role="menuitem"]:not([disabled])');
    first?.focus({ preventScroll: true });
    const outside = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) close(false); };
    // the page scrolls or resizes: the menu follows its button (closes once the button is off screen)
    const follow = () => {
      const r = btn.current?.getBoundingClientRect?.();
      if (r && (r.bottom < 0 || r.top > window.innerHeight)) close(false); else place();
    };
    document.addEventListener("mousedown", outside);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => { document.removeEventListener("mousedown", outside); window.removeEventListener("resize", follow); window.removeEventListener("scroll", follow, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e) => {
    const list = [...(menu.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])];
    const at = list.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); close(true); } else if (e.key === "Tab") close(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); list[(at + 1) % list.length]?.focus({ preventScroll: true }); } else if (e.key === "ArrowUp") { e.preventDefault(); list[(at - 1 + list.length) % list.length]?.focus({ preventScroll: true }); } else if (e.key === "Home") { e.preventDefault(); list[0]?.focus({ preventScroll: true }); } else if (e.key === "End") { e.preventDefault(); list[list.length - 1]?.focus({ preventScroll: true }); }
  };
  if (!usable.length) return null;
  return (
    <span className="uni-menu" onClick={(e) => e.stopPropagation()}>
      <button ref={btn} type="button" className="k-icon-btn ghost sm uni-menu-btn" aria-label={`actions for ${name}`} title="actions" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => { if (open) close(false); else { place(); setOpen(true); } }}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); place(); setOpen(true); } }}>
        <span aria-hidden="true">⋯</span>
      </button>
      {open && createPortal( // on the page itself: a card's animation (transform) would move a fixed menu
        <div className="tdcp uni-menu-layer"><ul ref={menu} id={id} role="menu" aria-label={`actions for ${name}`} className="uni-menu-list" style={{ position: "fixed", ...pos }} onKeyDown={onKey}>
          {items.map((x) => (
            <li key={x.label} role="none">
              <button type="button" role="menuitem" tabIndex={-1} disabled={x.disabled} className={x.danger ? "danger" : undefined} onClick={() => { close(true); x.onSelect(); }}>{x.label}</button>
            </li>
          ))}
        </ul></div>,
        document.body,
      )}
    </span>
  );
}

export const TYPE_TONE = { university: "blue", college: "green", school: "orange" };
export function TypePill({ type }) {
  return <span className={`uni-type${type ? "" : " none"}`}><Pill tone={TYPE_TONE[type] || "sand"}>{type || "not set"}</Pill></span>;
}

export function StudentsBar({ n, max }) {
  const w = max ? Math.max(n ? 4 : 0, Math.round(((n || 0) / max) * 100)) : 0;
  return (
    <span className="uni-students">
      <span className="uni-students-n">{Number(n || 0).toLocaleString("en-US")}</span>
      <span className="uni-bar" aria-hidden="true"><span style={{ width: `${w}%` }} /></span>
    </span>
  );
}

// chips: [{ key, text, onRemove }]
export function FilterChips({ chips, onClear }) {
  if (!chips.length) return null;
  return (
    <div className="uni-active" aria-label="active filters" role="group">
      <ul className="uni-chips">
        {chips.map((c) => (
          <li key={c.key} className="uni-chip on">
            <span>{c.text}</span>
            <button type="button" aria-label={`remove filter ${c.text}`} onClick={c.onRemove}>×</button>
          </li>
        ))}
      </ul>
      {chips.length > 1 && <button type="button" className="uni-clearall" onClick={onClear}>clear all</button>}
    </div>
  );
}

const NARROW = "(max-width: 720px)";
const narrowNow = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && !!window.matchMedia(NARROW)?.matches;
export function useNarrow() {
  const [narrow, setNarrow] = useState(narrowNow);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia(NARROW);
    if (!mq) return undefined;
    const on = () => setNarrow(!!mq.matches);
    on();
    if (mq.addEventListener) mq.addEventListener("change", on); else if (mq.addListener) mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", on); else if (mq.removeListener) mq.removeListener(on); };
  }, []);
  return narrow;
}

// ?tab= and ?page= (the admin page itself stays in the history state the dashboard keeps)
export const TABS = ["list", "unmatched", "pending", "history"];
export function urlState() {
  const q = new URLSearchParams(window.location.search);
  const tab = TABS.includes(q.get("tab")) ? q.get("tab") : "list";
  const page = Math.max(1, parseInt(q.get("page"), 10) || 1);
  return { tab, page };
}
export function setUrlState({ tab, page }, replace = false) {
  const q = new URLSearchParams(window.location.search);
  if (tab && tab !== "list") q.set("tab", tab); else q.delete("tab");
  if (page > 1) q.set("page", String(page)); else q.delete("page");
  const s = q.toString();
  const url = `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`;
  if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history[replace ? "replaceState" : "pushState"](window.history.state, "", url);
}
