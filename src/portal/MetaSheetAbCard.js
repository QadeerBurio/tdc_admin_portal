// src/portal/MetaSheetAbCard.js
// Meta consent sheet A/B test (flag metaSheetEarlyV1). Shown on the features page for that flag only.
// Server: GET /api/app/meta-sheet/results (features.manage) → { flag, groups: { A: {...}, B: {...} } }, counts only,
// no ids. Group A: the sheet after the first value (today's rule). Group B: the sheet on Home ~1.5 s after the tour.
// Only students who signed up on their phone are in the test. An older server (404) or no permission: nothing shown.
import React, { useEffect, useState } from "react";
import api from "../services/api";
import { Card } from "./kit";

const GROUPS = [
  ["A", "A: after value (today)"],
  ["B", "B: early, on Home after the tour"],
];
const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);

/** yes rate as text: "42.5%" or "–" when the sheet was not shown yet */
export function rateText(g) {
  const shown = num(g?.shown);
  if (!shown) return "–";
  return `${((num(g?.yes) / shown) * 100).toFixed(1)}%`;
}

export default function MetaSheetAbCard() {
  const [state, setState] = useState({ status: "loading", groups: null });
  useEffect(() => {
    let live = true;
    api.get("/app/meta-sheet/results")
      .then((r) => {
        const groups = r?.data?.groups;
        if (!live) return;
        if (groups && typeof groups === "object") setState({ status: "ok", groups });
        else setState({ status: "error", groups: null });
      })
      .catch((e) => {
        if (!live) return;
        const code = e?.response?.status;
        setState({ status: code === 404 || code === 403 ? "hidden" : "error", groups: null });
      });
    return () => { live = false; };
  }, []);

  if (state.status === "hidden") return null;
  const total = state.groups ? GROUPS.reduce((n, [k]) => n + num(state.groups[k]?.shown), 0) : 0;
  return (
    <Card title="Meta sheet A/B test: yes rate" icon="chart" tone="sand" style={{ margin: "16px 0" }}>
      <p className="k-hint" style={{ marginTop: 0 }}>
        Students who signed up on their phone, split 50/50 by account. Counts only. Turn the feature on for students to start the test.
      </p>
      {state.status === "loading" && <p className="k-hint">loading…</p>}
      {state.status === "error" && <p className="k-hint" role="alert">results could not be loaded</p>}
      {state.status === "ok" && total === 0 && <p className="k-hint">no results yet: the sheet has not been shown in the test</p>}
      {state.status === "ok" && total > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
          {GROUPS.map(([k, label]) => {
            const g = state.groups[k] || {};
            return (
              <div key={k} data-testid={`meta-ab-${k}`} style={{ minWidth: 220, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{label}</div>
                <div style={{ fontSize: 28, fontWeight: 800 }} aria-label={`group ${k} yes rate`}>{rateText(g)}</div>
                <div className="k-hint">
                  shown {num(g.shown)} · yes {num(g.yes)} · not now {num(g.notNow)} · no answer {num(g.noAnswer)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
