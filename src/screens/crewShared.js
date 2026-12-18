// crewShared.js: what the four admin crew screens (inbox, partners, campaigns, credentials) share, so they look and
// behave the same: the portal kit's layout, one error card with "try again", people shown with an initial, dates as
// "3 days ago", and the server's own message when something fails.
import React from "react";
import { Button, EmptyState } from "../portal/kit";
import "./styles/Crew.css";

export const errorText = (e, fallback = "something went wrong. try again.") => e?.response?.data?.message || e?.response?.data?.error || fallback;

const DAY = 86400000;
export function ago(d) {
  const t = d ? new Date(d).getTime() : NaN;
  if (!Number.isFinite(t)) return "–";
  const days = Math.floor((Date.now() - t) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
export const daysSince = (d) => { const t = d ? new Date(d).getTime() : NaN; return Number.isFinite(t) ? Math.floor((Date.now() - t) / DAY) : 0; };
export const shortDate = (d) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(t.getTime()) ? t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–"; };

// a name with its initial and one line under it (e-mail, university ...)
export function Person({ name, sub }) {
  const n = String(name || "").trim();
  return (
    <div className="crew-person">
      <span className="crew-avatar" aria-hidden="true">{(n[0] || "?").toUpperCase()}</span>
      <div style={{ minWidth: 0 }}>
        <div className="crew-person-name">{n || "–"}</div>
        {sub && <div className="crew-person-sub">{sub}</div>}
      </div>
    </div>
  );
}

export function LoadError({ what, message, onRetry }) {
  return (
    <div className="k-card" role="alert">
      <EmptyState icon="alert" tone="red" title={`couldn't load ${what}`} text={message} action={<Button icon="refresh" onClick={onRetry}>try again</Button>} />
    </div>
  );
}

// a 0-100 bar with the number (partners' % sorted, a campaign's cap)
export function Meter({ value, max = 100, label, tone }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (Number(value) / max) * 100)) : 0;
  return (
    <div className="crew-meter" title={label}>
      <div className="crew-meter-track"><div className={`crew-meter-fill ${tone || ""}`} style={{ width: `${pct}%` }} /></div>
      <span className="crew-meter-num">{label}</span>
    </div>
  );
}
