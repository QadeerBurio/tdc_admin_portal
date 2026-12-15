// universitiesUi.js: the parts of the universities admin redesign (feat/universities-ui), in the style of the push
// campaigns screens (pushUi.js). Display only: every call is in AdminUniversities.js / UnmatchedUniversities.js.
//   AliasPreview   the first 2 other names + "+N" (a button that shows them all)
//   AliasChips     other names as chips: type and press Enter or a comma to add, × to remove
//   similarTo      names on the list that look like a typed one (the live duplicate warning)
//   HistoryList    a university's history from the admin log (who, what, when, why)
//   karachiText    a time in Karachi
import React, { useState } from "react";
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
