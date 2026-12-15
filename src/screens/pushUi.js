// pushUi.js: pieces shared by push campaigns (PushCampaigns.js), brand requests (BrandRequests.js) and "promote my
// offer" (BrandPromote.js): the phone notification mocks, the status timeline, step cards, the bar chart (counts
// only), character counters and plain big numbers. Display only: no API calls, no logic the server relies on.
// Styles: styles/PushUi.css (the portal's tokens, scoped under .tdcp).
import React from "react";
import Ico from "../portal/Ico";
import "./styles/PushUi.css";

export const fmt = (n) => Number(n || 0).toLocaleString("en-US");
export const pct = (part, whole) => (whole > 0 ? `${Math.round((100 * (part || 0)) / whole)}%` : "–");

// characters as the server counts them (String length: an emoji counts as 2)
export const charCount = (s) => String(s || "").length;
/** "ok" / "near" (85% of the limit or more) / "over" */
export const limitTone = (n, max) => (n > max ? "over" : n >= Math.ceil(max * 0.85) ? "near" : "ok");
/** a field label with its counter: "title (12/65)", orange near the limit, red over it */
export function CountLabel({ label, value, max }) {
  const n = charCount(value);
  const tone = limitTone(n, max);
  return <span className={`pc-limit ${tone}`} data-tone={tone}>{`${label} (${n}/${max})`}</span>;
}

// cut to n characters without splitting an emoji (a surrogate pair stays whole)
export const cutText = (s, n) => {
  const str = String(s || "");
  if (str.length <= n) return str;
  let out = "";
  for (const ch of Array.from(str)) { if (out.length + ch.length > n - 1) break; out += ch; }
  return `${out.trimEnd()}…`;
};

/** the tdc app icon of the mocks */
const AppIcon = () => <span className="pc-icon" aria-hidden="true">tdc</span>;

/**
 * Android and iPhone notification mocks. android / ios: { title, body } (already cut to what a phone shows).
 * testIds: { android, ios } on each mock (tests read them).
 */
export function PhonePreview({ android, ios, testIds = { android: "preview-android", ios: "preview-ios" }, note }) {
  const one = (kind, label, p) => (
    <div>
      <div className="pc-phone-label">{label}</div>
      <div className={`pc-phone ${kind}`} data-testid={testIds[kind]} role="img" aria-label={`${label} notification: ${p.title || "no title yet"}. ${p.body || "no message yet"}`}>
        <div className="pc-notif" aria-hidden="true">
          {kind === "ios" && <AppIcon />}
          <div className="pc-notif-body">
            <div className="pc-notif-meta">
              {kind === "android" && <AppIcon />}
              <span className="pc-app">tdc</span>
              {kind === "android" && <span>·</span>}
              <span>now</span>
            </div>
            <strong className={`pc-notif-title${p.title ? "" : " pc-notif-empty"}`}>{p.title || "title"}</strong>
            <span className={`pc-notif-text${p.body ? "" : " pc-notif-empty"}`}>{p.body || "message"}</span>
          </div>
        </div>
      </div>
    </div>
  );
  return (
    <section className="k-card pad" aria-label="preview">
      <div className="pc-step-head"><Ico kind="phone" tone="yellow" size={32} /><h3>preview</h3></div>
      {note && <p className="k-hint" style={{ marginTop: 0 }}>{note}</p>}
      <div className="pc-phones">
        {one("android", "Android", android)}
        {one("ios", "iPhone", ios)}
      </div>
    </section>
  );
}

/** a numbered step card with a check once it's filled in */
export function StepCard({ n, title, done, children, id }) {
  return (
    <section className="k-card pad" aria-labelledby={id ? `${id}-h` : undefined} data-testid={id} data-done={done ? "yes" : "no"}>
      <div className="pc-step-head">
        <span className={`pc-step-num${done ? " done" : ""}`} aria-hidden="true">{done ? "✓" : n}</span>
        <h3 id={id ? `${id}-h` : undefined}>{`${n}. ${title}`}<span className="sr-only">{done ? " (done)" : " (to do)"}</span></h3>
      </div>
      <div className="pc-step-body">{children}</div>
    </section>
  );
}

// draft → submitted → approved → scheduled / sending → sent (cancelled / failed: where it stopped)
const ORDER = { draft: 0, pending_approval: 1, approved: 2, scheduled: 3, sending: 3, paused: 3, sent: 4 };
export function StatusTimeline({ status, stoppedAt = null }) {
  const stopped = status === "cancelled" || status === "failed";
  const reached = stopped ? (stoppedAt == null ? 0 : stoppedAt) : ORDER[status] ?? 0;
  const third = status === "sending" ? "sending" : status === "paused" ? "paused" : "scheduled / sending";
  const steps = ["draft", "submitted", "approved", third, "sent"];
  return (
    <ol className="pc-timeline" aria-label="campaign status" data-testid="status-timeline">
      {steps.map((s, i) => {
        const cls = stopped ? (i < reached ? "done" : i === reached ? "stop" : "") : i < reached ? "done" : i === reached ? "now" : "";
        const label = stopped && i === reached ? status : s;
        return (
          <li key={s} className={cls} aria-current={!stopped && i === reached ? "step" : undefined}>
            <span className="pc-dot" aria-hidden="true" />
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** groups under `min` students are added to "other" (counts only); biggest first, "other" last */
export function groupSmall(rows, min = 5) {
  const out = []; const other = { name: "other", students: 0, sent: 0, opened: 0 };
  for (const r of rows || []) {
    if (r.name === "other" || (r.students || 0) < min) { other.students += r.students || 0; other.sent += r.sent || 0; other.opened += r.opened || 0; } else out.push(r);
  }
  out.sort((a, b) => (b.students || 0) - (a.students || 0));
  if (other.students > 0) out.push(other);
  return out;
}

/** a horizontal bar chart: students sent and opened per group (counts only) */
export function BarChart({ rows, label }) {
  const list = groupSmall(rows);
  const max = Math.max(1, ...list.map((r) => r.students || r.sent || 0));
  if (!list.length) return <p className="k-hint">nothing sent yet.</p>;
  return (
    <>
      <div className="pc-legend" aria-hidden="true"><span className="l-sent">sent</span><span className="l-opened">opened</span></div>
      <ul className="pc-bars" aria-label={label} data-testid={`bars-${label}`}>
        {list.map((r) => (
          <li key={r.name} className="pc-bar-row">
            <div className="pc-bar-top">
              <span className="pc-bar-name">{r.name}</span>
              <span className="pc-bar-nums">{`${fmt(r.students)} students · ${fmt(r.opened)} opened (${pct(r.opened, r.sent || r.students)})`}</span>
            </div>
            <div className="pc-bar" role="presentation">
              <i className="sent" style={{ width: `${(100 * (r.sent || r.students || 0)) / max}%` }} />
              <i className="opened" style={{ width: `${(100 * (r.opened || 0)) / max}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** plain big numbers (no count-up animation) */
export function BigNumbers({ items }) {
  return (
    <div className="pc-nums">
      {items.map(([label, value]) => (
        <div key={label} className="pc-num"><div className="pc-num-val">{value}</div><div className="pc-num-lbl">{label}</div></div>
      ))}
    </div>
  );
}

/** skeleton rows while a list loads */
export function SkeletonRows({ rows = 4, label = "loading" }) {
  return (
    <div className="k-table-card" role="status" aria-label={label}>
      <div className="pc-skel-rows">
        {Array.from({ length: rows }, (_, i) => <span key={i} className="k-skel" style={{ height: 18, width: `${90 - i * 12}%` }} />)}
      </div>
    </div>
  );
}
