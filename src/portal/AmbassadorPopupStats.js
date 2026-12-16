// AmbassadorPopupStats.js (feat/ambassador-popup): the new-student "become a tdc ambassador" popup in numbers, on the
// crew partners page (crew.view). Counts only: shown, apply taps, applications started, submitted, not now.
import React, { useEffect, useState } from "react";
import { crewApi } from "../services/api";

const fmt = (n) => Number(n || 0).toLocaleString("en-US");

export default function AmbassadorPopupStats() {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    // plain markup and a guarded call: the crew screens' own tests mock the kit and the api without these
    Promise.resolve().then(() => crewApi.popupStats()).then((r) => { if (live) setD(r?.data || r || {}); }).catch(() => { if (live) setError("couldn't load the popup numbers."); });
    return () => { live = false; };
  }, []);
  return (
    <section className="tdcp" aria-labelledby="amb-popup-title" style={{ margin: "12px 0 20px" }} data-testid="ambassador-popup-stats">
      <h2 id="amb-popup-title" style={{ fontSize: 16, fontWeight: 700, margin: "0 0 4px" }}>new-student popup</h2>
      <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--muted, #6B675E)" }}>"become a tdc ambassador", shown once to students who just signed up. counts only.</p>
      {error ? <div className="k-note bad" role="alert">{error}</div> : (
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, margin: 0 }}>
          {[["shown", d?.shown], ["apply taps", d?.applyTaps], ["applications started", d?.started], ["submitted", d?.submitted], ["not now", d?.notNow]].map(([label, v]) => (
            <div key={label} style={{ background: "#fff", border: "1px solid #ECE7DB", borderRadius: 16, padding: "12px 14px" }}>
              <dt style={{ fontSize: 13, color: "#6B675E" }}>{label}</dt>
              <dd style={{ margin: "4px 0 0", fontSize: 22, fontWeight: 800 }}>{d ? fmt(v) : "–"}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
