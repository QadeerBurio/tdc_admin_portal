// src/portal/CampusExcluded.js (feat/university-rules, phase 2): under an audience picker that names universities (brand
// promote, push campaigns, an event's campus audience): "N students here won't get this: <feature> is off for their
// campus" when university rules switch it off for some of them. Counts only (GET /api/campus-rules/excluded). Shows
// nothing when nobody is affected, when no university is picked, or if the server doesn't have it yet.
import React, { useEffect, useState } from "react";
import api from "../services/api";

export default function CampusExcluded({ group, universityIds }) {
  const ids = (universityIds || []).filter(Boolean).map(String);
  const key = `${group}:${ids.join(",")}`;
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!group || !ids.length) { setData(null); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      Promise.resolve().then(() => api.get("/campus-rules/excluded", { params: { group, universityIds: ids.join(",") } })) // any failure: nothing shown
        .then((r) => { if (live) setData(r?.data?.data || null); })
        .catch(() => { if (live) setData(null); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data || !data.students) return null;
  const n = data.students;
  return (
    <p className="k-hint" role="status" data-testid="campus-excluded" style={{ margin: "6px 0 0", color: "#8A5A00" }}>
      {`${n} ${n === 1 ? "student" : "students"} here won't get this: ${data.label} is off for their campus`}
      {data.universities.length > 1 ? ` (${data.universities.map((u) => `${u.name}: ${u.students}`).join(" · ")})` : ` (${data.universities[0]?.name})`}
    </p>
  );
}
