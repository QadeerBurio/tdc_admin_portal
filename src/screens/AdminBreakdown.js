// AdminBreakdown.js (feat/admin-breakdown): the overview's university / city filter and the "by university" / "by city"
// tables. One server calculation (GET /api/analytics/admin/breakdown, services/analytics/breakdown.js): the metrics
// page's definitions and exclusions, split by each student's current university or city.
//   FilterBar         university + student's city pickers and the "filtered: X" chip (clear)
//   BreakdownSection  data quality panel, then the table (by university | by student's city, with a campus-city
//                     toggle), a CSV per table. Fewer than 5 students in a row: "–".
//   useBreakdown(range, filter, by)  the data (refetches when any changes)
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, EmptyState, PageLoading, Segmented, Select } from "../portal/kit";
import Ico from "../portal/Ico";
import { InfoTip, fmtNum } from "./adminMetricsShared";
import analyticsApi, { downloadCsv } from "../services/analyticsApi";

const rangeParams = (range) => (range.preset === "custom" ? { preset: "custom", from: range.from, to: range.to } : { preset: range.preset });
const filterParams = (f) => ({ ...(f?.university ? { university: f.university } : {}), ...(f?.city ? { city: f.city } : {}) });

export function useBreakdown(range, filter, by) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await analyticsApi.breakdown({ by, ...rangeParams(range), ...filterParams(filter) });
      if (mine === seq.current) setData(d);
    } catch (e) {
      if (mine === seq.current) { setError(e.message || "could not load the breakdown"); setData(null); }
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [by, range.preset, range.from, range.to, filter?.university, filter?.city]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { data, loading, error, load };
}

/** the options for the two pickers: every university / city row (unfiltered), buckets last */
function useFilterOptions(range) {
  const uni = useBreakdown(range, null, "university");
  const city = useBreakdown(range, null, "city");
  const opts = (d) => (d?.rows || []).map((r) => ({ value: r.key, label: r.bucket ? `(${r.label})` : r.name && r.name !== r.label ? `${r.label}, ${r.name}` : r.label }));
  return { universities: opts(uni.data), cities: opts(city.data) };
}

export function FilterBar({ range, value, onChange }) {
  const { universities, cities } = useFilterOptions(range);
  const label = [value.universityLabel, value.cityLabel].filter(Boolean).join(" · ");
  const set = (k, v, options) => onChange({ ...value, [k]: v || null, [`${k}Label`]: v ? (options.find((o) => o.value === v)?.label || v).replace(/^\((.*)\)$/, "$1") : null });
  return (
    <div className="am-filter" role="group" aria-label="filter the overview by university or city">
      <Select aria-label="filter by university" value={value.university || ""} onChange={(e) => set("university", e.target.value, universities)} style={{ maxWidth: 320 }}>
        <option value="">every university</option>
        {universities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
      <Select aria-label="filter by student's city" value={value.city || ""} onChange={(e) => set("city", e.target.value, cities)} style={{ maxWidth: 260 }}>
        <option value="">every city (student's city)</option>
        {cities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
      {label && (
        <span className="am-chip" data-filter-chip>
          filtered: {label}
          <button type="button" className="am-chip-x" onClick={() => onChange({})} aria-label={`clear the filter (${label})`}><Ico kind="close" tone="plain" size={12} /></button>
        </span>
      )}
    </div>
  );
}

const cell = (v, days) => (v == null ? null : { times: v.times, students: v.students, days });
function Num({ v, days }) {
  if (v == null) return <span aria-label="fewer than 5 students">–</span>;
  return <>{fmtNum(v.times)}{days ? " days" : ""}<div className="k-hint">{fmtNum(v.students)} student{v.students === 1 ? "" : "s"}</div></>;
}

function exportCsv(d) {
  const feats = d.columns.slice(3);
  const head = [d.groupLabel, "full name", "students", "new sign-ups", "active (30 days)", ...feats.flatMap((c) => [`${c.label}${c.since ? ` (since ${c.since})` : ""}: students`, `${c.label}: ${c.times === "days" ? "days" : "times"}`])];
  const dash = (v) => (v == null ? "–" : v);
  const rows = d.rows.map((r) => [r.label, r.name, dash(r.students), dash(r.signups), dash(r.active30), ...feats.flatMap((c) => (r.features[c.key] == null ? ["–", "–"] : [r.features[c.key].students, r.features[c.key].times]))]);
  if (d.unplaced) rows.push([d.unplaced.label, "", "", "", "", ...feats.flatMap((c) => ["", d.unplaced.features[c.key]])]);
  rows.push(["total", "", d.totals.students, d.totals.signups, d.totals.active30, ...feats.flatMap((c) => [d.totals.features[c.key].students, d.totals.features[c.key].times])]);
  const f = d.filter ? `-${d.filter.label.replace(/[^A-Za-z0-9]+/g, "-")}` : "";
  downloadCsv(`tdc-students-by-${d.by.replace("_", "-")}${f}-${d.range.from}-to-${d.range.to}.csv`, [
    ["range", `${d.range.from} to ${d.range.to} (Karachi)`, "rows with fewer than", d.minCohort, "students show –"],
    ...(d.filter ? [["filter", d.filter.label]] : []),
    [], head, ...rows, [], ["definitions"], ...d.columns.map((c) => [c.label, c.definition]),
  ]);
}

function Quality({ q, go }) {
  const items = [
    ["universityNone", "no university", q.universityNone],
    ["universityUnmatched", "unmatched university names", q.universityUnmatched],
    ["cityNotSet", "city not set", q.cityNotSet],
    ["cityOther", "city not on the list", q.cityOther],
    ["cityOldDefault", "Karachi (old default, unconfirmed)", q.cityOldDefault],
  ];
  return (
    <section className="k-card pad am-quality" aria-labelledby="am-quality" data-section="quality">
      <div className="k-card-head"><Ico kind="alert" tone="sand" size={32} /><h3 id="am-quality" className="am-group-title">data quality</h3></div>
      <p className="k-hint" style={{ marginTop: 0 }}>of {fmtNum(q.students)} students, how many can't be placed exactly (not filtered).</p>
      <ul className="am-quality-list">
        {items.map(([k, label, n]) => (
          <li key={k} data-quality={k}>
            <span className="am-tile-lbl">{label} <InfoTip label={label} text={q.definitions[k]} /></span>
            <strong>{fmtNum(n)}</strong>
            {k === "universityUnmatched" && n > 0 && go && <Button size="sm" variant="secondary" onClick={() => go("universities")}>match names</Button>}
          </li>
        ))}
      </ul>
      {q.otherCities.length > 0 && <p className="k-hint">cities not on the list, typed by 5+ students: {q.otherCities.map((c) => `${c.raw} (${c.count})`).join(", ")}.</p>}
    </section>
  );
}

function Table({ d, go }) {
  const feats = d.columns.slice(3);
  const groupHead = d.groupLabel;
  return (
    <div className="k-table-scroll">
      <table className="k-table am-breakdown" aria-label={`students by ${groupHead}`}>
        <thead>
          <tr>
            <th scope="col">{groupHead}</th>
            {d.columns.map((c) => (
              <th scope="col" key={c.key}>{c.label}{c.since ? <span className="k-hint"> since {c.since}</span> : null} <InfoTip label={`${c.label} (by ${groupHead})`} text={`${c.definition} source: tdc.`} /></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.rows.length === 0 && <tr><td colSpan={d.columns.length + 1} className="k-hint">no students here</td></tr>}
          {d.rows.map((r) => (
            <tr key={r.key} data-row={r.key} className={r.bucket ? "am-bucket" : undefined}>
              <th scope="row" title={r.name}>
                {r.label}
                {r.key === "unmatched" && go && <> <button type="button" className="am-link" onClick={() => go("universities")}>match names</button></>}
              </th>
              <td>{r.students == null ? <span aria-label="fewer than 5 students">–</span> : fmtNum(r.students)}</td>
              <td>{r.signups == null ? "–" : fmtNum(r.signups)}</td>
              <td>{r.active30 == null ? "–" : fmtNum(r.active30)}</td>
              {feats.map((c) => <td key={c.key}><Num v={cell(r.features[c.key], c.times === "days")} days={c.times === "days"} /></td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {d.unplaced && (
            <tr className="am-unplaced">
              <th scope="row">{d.unplaced.label}</th><td /><td /><td />
              {feats.map((c) => <td key={c.key}>{d.unplaced.features[c.key] ? fmtNum(d.unplaced.features[c.key]) : ""}</td>)}
            </tr>
          )}
          <tr className="am-total">
            <th scope="row">total</th>
            <td>{fmtNum(d.totals.students)}</td><td>{fmtNum(d.totals.signups)}</td><td>{fmtNum(d.totals.active30)}</td>
            {feats.map((c) => <td key={c.key}><Num v={d.totals.features[c.key]} days={c.times === "days"} /></td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function BreakdownSection({ range, filter, go }) {
  const [tab, setTab] = useState("university");
  const [cityMode, setCityMode] = useState("city");
  const by = tab === "university" ? "university" : cityMode;
  const { data: d, loading, error, load } = useBreakdown(range, filter, by);
  return (
    <section className="k-card pad am-wide" aria-labelledby="am-breakdown" data-section="breakdown">
      <div className="k-card-head">
        <Ico kind="grad" tone="blue" size={32} />
        <h2 id="am-breakdown" className="am-group-title">students by university and city</h2>
        {d && <Button size="sm" variant="secondary" icon="download" onClick={() => exportCsv(d)} aria-label={`export students by ${d.groupLabel} as csv`}>csv</Button>}
      </div>
      <div className="am-breakdown-tabs">
        <Segmented label="group by" value={tab} onChange={setTab} options={[{ value: "university", label: "by university" }, { value: "city", label: "by city" }]} />
        {tab === "city" && <Segmented label="which city" value={cityMode} onChange={setCityMode} options={[{ value: "city", label: "student's city" }, { value: "campus_city", label: "by campus city" }]} />}
      </div>
      <p className="k-hint">split by each student's current {tab === "university" ? "university" : cityMode === "city" ? "city (student's city, cleaned)" : "university's city (campus city)"}; the same definitions as the metrics page. rows with fewer than 5 students show –.</p>
      {error ? (
        <EmptyState icon="alert" tone="red" title="couldn't load the breakdown" text={error} action={<Button icon="refresh" onClick={load}>try again</Button>} />
      ) : loading && !d ? (
        <PageLoading label="loading the breakdown…" />
      ) : d ? (
        <div aria-busy={loading || undefined}>
          <Quality q={d.quality} go={go} />
          <Table d={d} go={go} />
        </div>
      ) : null}
    </section>
  );
}

export default BreakdownSection;
