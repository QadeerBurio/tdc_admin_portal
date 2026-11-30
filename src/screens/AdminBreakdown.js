// AdminBreakdown.js (feat/admin-breakdown): the overview's university / city filter and the "by university" / "by city"
// tables. One server calculation (GET /api/analytics/admin/breakdown, services/analytics/breakdown.js): the metrics
// page's definitions and exclusions, split by each student's current university or city.
//   FilterBar         university + student's city pickers and the "filtered: X" chip (clear)
//   BreakdownSection  one "group by" control (by university | by city | by campus city) and the CSV, the data quality
//                     row, then the table (a students group and a feature-use group; numbers right-aligned, the name
//                     column pinned while the table scrolls sideways). Fewer than 5 students in a row: "–".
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
const Dash = () => <span className="am-bd-dash" aria-label="fewer than 5 students">–</span>;
/** a feature cell: the count (times or days), and under it how many students */
function Num({ v, days }) {
  if (v == null) return <Dash />;
  return (
    <>
      <span className="am-bd-n">{fmtNum(v.times)}{days ? <span className="am-bd-unit"> {v.times === 1 ? "day" : "days"}</span> : null}</span>
      <span className="am-bd-sub">{fmtNum(v.students)} {v.students === 1 ? "student" : "students"}</span>
    </>
  );
}
const n = (v) => (v == null ? <Dash /> : <span className="am-bd-n">{fmtNum(v)}</span>);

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

const pctOf = (part, whole) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : "–");
/** data quality: one even row of tiles, each a problem bucket's size and its share of students */
function Quality({ q, go }) {
  const items = [
    ["universityNone", "no university", q.universityNone],
    ["universityUnmatched", "unmatched university names", q.universityUnmatched],
    ["cityNotSet", "city not set", q.cityNotSet],
    ["cityOther", "city not on the list", q.cityOther],
    ["cityOldDefault", "Karachi (old default, unconfirmed)", q.cityOldDefault],
  ];
  return (
    <section className="am-bd-quality" aria-labelledby="am-quality" data-section="quality">
      <div className="am-bd-quality-head">
        <h3 id="am-quality" className="am-bd-h3">data quality</h3>
        <span className="k-hint">of {fmtNum(q.students)} students, how many can't be placed exactly · not filtered</span>
      </div>
      <ul className="am-bd-qgrid">
        {items.map(([k, label, count]) => (
          <li key={k} className={`am-bd-q${count ? " has" : ""}`} data-quality={k}>
            <span className="am-bd-qlbl">{label} <InfoTip label={label} text={q.definitions[k]} /></span>
            <strong className="am-bd-qnum">{fmtNum(count)}</strong>
            <span className="am-bd-qpct">{pctOf(count, q.students)} of students</span>
            {k === "universityUnmatched" && count > 0 && go && <button type="button" className="am-link am-bd-qact" onClick={() => go("universities")}>match names →</button>}
          </li>
        ))}
      </ul>
      {q.otherCities.length > 0 && <p className="k-hint am-bd-qnote">cities not on the list, typed by 5+ students: {q.otherCities.map((c) => `${c.raw} (${c.count})`).join(", ")}.</p>}
    </section>
  );
}

function Table({ d, go }) {
  const people = d.columns.slice(0, 3);
  const feats = d.columns.slice(3);
  const groupHead = d.groupLabel;
  const head = (c) => (
    <th scope="col" key={c.key} className="am-bd-num">
      {/* a hyphen never breaks a short header ("new sign-ups") */}
      <span className="am-bd-hl">{c.label.replace(/-/g, "‑")} <InfoTip label={`${c.label} (by ${groupHead})`} text={`${c.definition} source: tdc.`} /></span>
      {c.since ? <span className="am-bd-since">since {c.since}</span> : null}
    </th>
  );
  const firstBucket = d.rows.findIndex((r) => r.bucket);
  return (
    <div className="k-table-scroll am-bd-scroll">
      <table className="k-table am-breakdown" aria-label={`students by ${groupHead}`}>
        <thead>
          <tr className="am-bd-groups">
            <td className="am-bd-sticky" />
            <th scope="colgroup" colSpan={people.length} className="am-bd-group">students</th>
            <th scope="colgroup" colSpan={feats.length} className="am-bd-group">feature use in the range <span className="am-bd-group-sub">count · students</span></th>
          </tr>
          <tr>
            <th scope="col" className="am-bd-sticky am-bd-name">{groupHead}</th>
            {people.map(head)}
            {feats.map(head)}
          </tr>
        </thead>
        <tbody>
          {d.rows.length === 0 && <tr><td colSpan={d.columns.length + 1} className="k-hint">no students here</td></tr>}
          {d.rows.map((r, i) => (
            <tr key={r.key} data-row={r.key} className={[r.bucket ? "am-bucket" : "", i === firstBucket && i > 0 ? "am-bd-first-bucket" : ""].join(" ").trim() || undefined}>
              <th scope="row" className="am-bd-sticky am-bd-name" title={r.name}>
                <span className="am-bd-label">{r.label}</span>
                {r.name && r.name !== r.label && !r.bucket && <span className="am-bd-sub">{r.name}</span>}
                {r.key === "unmatched" && go && <button type="button" className="am-link am-bd-sub" onClick={() => go("universities")}>match names</button>}
              </th>
              <td className="am-bd-num">{n(r.students)}</td>
              <td className="am-bd-num">{n(r.signups)}</td>
              <td className="am-bd-num">{n(r.active30)}</td>
              {feats.map((c) => <td key={c.key} className="am-bd-num"><Num v={cell(r.features[c.key], c.times === "days")} days={c.times === "days"} /></td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {d.unplaced && (
            <tr className="am-unplaced">
              <th scope="row" className="am-bd-sticky am-bd-name"><span className="am-bd-sub">{d.unplaced.label}</span></th><td /><td /><td />
              {feats.map((c) => <td key={c.key} className="am-bd-num">{d.unplaced.features[c.key] ? <span className="am-bd-sub">{fmtNum(d.unplaced.features[c.key])}</span> : ""}</td>)}
            </tr>
          )}
          <tr className="am-total">
            <th scope="row" className="am-bd-sticky am-bd-name">total</th>
            <td className="am-bd-num">{n(d.totals.students)}</td><td className="am-bd-num">{n(d.totals.signups)}</td><td className="am-bd-num">{n(d.totals.active30)}</td>
            {feats.map((c) => <td key={c.key} className="am-bd-num"><Num v={d.totals.features[c.key]} days={c.times === "days"} /></td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const GROUPINGS = [{ value: "university", label: "by university" }, { value: "city", label: "by city" }, { value: "campus_city", label: "by campus city" }];
const HINT = {
  university: "each student's current university (short name where there is one).",
  city: "the city each student gave (cleaned: \"karachi \", \"Karachi, Pakistan\" and \"KHI\" are Karachi).",
  campus_city: "the city of each student's university.",
};

export function BreakdownSection({ range, filter, go }) {
  const [by, setBy] = useState("university");
  const { data: d, loading, error, load } = useBreakdown(range, filter, by);
  return (
    <section className="k-card pad am-wide am-bd" aria-labelledby="am-breakdown" data-section="breakdown">
      <div className="am-bd-head">
        <div className="am-bd-title">
          <Ico kind="grad" tone="blue" size={32} />
          <div>
            <h2 id="am-breakdown" className="am-group-title">students by university and city</h2>
            <p className="k-hint am-bd-hint">{HINT[by]} same definitions as the metrics page; rows with fewer than 5 students show –.</p>
          </div>
        </div>
        <div className="am-bd-tools">
          <Segmented label="group by" value={by} onChange={setBy} options={GROUPINGS} />
          {d && <Button size="sm" variant="secondary" icon="download" onClick={() => exportCsv(d)} aria-label={`export students by ${d.groupLabel} as csv`}>csv</Button>}
        </div>
      </div>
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
