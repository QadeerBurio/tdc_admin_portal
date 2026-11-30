// AdminAppGrowth.js: the admin "app growth" page (feat/app-growth, under general): downloads, uninstalls, the funnel,
// accounts, active students and retention, feature usage and the uninstall signal, in one place. One server
// calculation (GET /api/analytics/admin/app-growth, services/analytics/appGrowth.js); Karachi days and the previous
// period of the same length, like the metrics page (adminMetricsShared: range picker, "i" tooltips, change, CSV).
// Every number's "i" says what it counts and where it comes from (Google Play, App Store or tdc). A store whose
// Railway variables aren't set shows "not connected".
import React, { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader, PageLoading, EmptyState, Button, Pill } from "../portal/kit";
import Ico from "../portal/Ico";
import { InfoTip, Change, RangePicker, fmtNum } from "./adminMetricsShared";
import { TrendChart, BarList } from "./adminCharts";
import analyticsApi, { downloadCsv } from "../services/analyticsApi";
import "./styles/AdminMetrics.css";

const tipText = (m) => `${m.definition}${m.source ? ` source: ${m.source}.` : ""}`;
const pctText = (v) => (v == null ? "–" : `${v}%`);

function Tile({ label, m, suffix }) {
  if (!m) return null;
  return (
    <div className="am-tile" data-metric={label}>
      <div className="am-tile-lbl">{label} <InfoTip label={label} text={tipText(m)} /></div>
      <div className="am-tile-num">{m.unit === "%" ? pctText(m.value) : fmtNum(m.value)}{suffix}</div>
      <Change m={m} />
    </div>
  );
}

function Section({ id, title, icon, tone, onCsv, children, note }) {
  return (
    <section className="k-card pad am-group" aria-labelledby={`ag-${id}`} data-section={id}>
      <div className="k-card-head">
        <Ico kind={icon} tone={tone} size={32} />
        <h2 id={`ag-${id}`} className="am-group-title">{title}</h2>
        {onCsv && <Button size="sm" variant="secondary" icon="download" onClick={onCsv} aria-label={`export ${title} as csv`}>csv</Button>}
      </div>
      {note && <p className="k-hint" style={{ margin: "0 0 10px" }}>{note}</p>}
      {children}
    </section>
  );
}

/** the data for a range; refetches when it changes */
function useAppGrowth(initial) {
  const [range, setRange] = useState(initial);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await analyticsApi.appGrowth(range.preset === "custom" ? range : { preset: range.preset });
      if (mine === seq.current) setData(d);
    } catch (e) {
      if (mine === seq.current) { setError(e.message || "could not load the figures"); setData(null); }
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [range]);
  useEffect(() => { load(); }, [load]);
  return { range, setRange, data, loading, error, load };
}

// ---------- CSV per section ----------
const head = (d) => [["range", `${d.range.from} to ${d.range.to} (Karachi)`, "previous", `${d.range.previous.from} to ${d.range.previous.to}`]];
const metricRows = (pairs) => pairs.filter(([, m]) => m).map(([label, m]) => [label, m.value, m.snapshot ? "as of now" : m.previous ?? "", m.change?.pct ?? "", m.source || "", m.definition]);
const file = (d, name) => `tdc-app-growth-${name}-${d.range.from}-to-${d.range.to}.csv`;
const CSV = {
  downloads: (d) => downloadCsv(file(d, "downloads"), [...head(d), [], ["metric", "value", "previous", "change %", "source", "definition"],
    ...metricRows([["downloads", d.downloads.total], ["android", d.downloads.android], ["iphone", d.downloads.ios]]),
    [], ["day", "android", "iphone", "total"], ...d.downloads.byDay.map((x) => [x.day, x.android, x.ios, x.total]),
    [], ["country", "android", "iphone", "total", "uninstalls"], ...d.downloads.byCountry.map((x) => [x.country, x.android, x.ios, x.total, x.uninstalls])]),
  uninstalls: (d) => downloadCsv(file(d, "uninstalls"), [...head(d), [], ["metric", "value", "previous", "change %", "source", "definition"],
    ...metricRows([["uninstalls", d.uninstalls.total], ["android", d.uninstalls.android], ["iphone deletions", d.uninstalls.ios], ["net growth", d.uninstalls.net], ["uninstall rate %", d.uninstalls.rate]]),
    [], ["day", "uninstalls"], ...d.uninstalls.byDay.map((x) => [x.day, x.uninstalls])]),
  funnel: (d) => downloadCsv(file(d, "funnel"), [...head(d), [], ["step", "value", "previous", "conversion from the step before %", "kind", "source", "definition"],
    ...d.funnel.map((s) => [s.label, s.value, s.previous ?? "", s.conversion ?? "", s.conversionKind || "", s.source, s.definition])]),
  accounts: (d) => downloadCsv(file(d, "accounts"), [...head(d), [], ["metric", "value", "previous", "change %", "source", "definition"],
    ...metricRows([["students", d.accounts.totalStudents], ["sign-ups", d.accounts.signups]]),
    [], ["day", "sign-ups"], ...d.accounts.byDay.map((x) => [x.day, x.signups]),
    [], ["university", "sign-ups"], ...d.accounts.byUniversity.map((x) => [x.name, x.count]),
    [], ["city", "sign-ups"], ...d.accounts.byCity.map((x) => [x.name, x.count])]),
  active: (d) => downloadCsv(file(d, "active"), [...head(d), [], ["metric", "value", "previous", "change %", "source", "definition"],
    ...metricRows([["daily active (average)", d.active.dau], ["weekly active", d.active.wau], ["monthly active", d.active.mau]]),
    [], ["day", "active students"], ...d.active.byDay.map((x) => [x.day, x.students]),
    [], ["sign-up week (Monday)", "students", "day 1 %", "day 7 %", "day 30 %", "definition"],
    ...d.active.retention.map((w) => [w.week, w.students, w.d1.pct ?? w.d1.note ?? "", w.d7.pct ?? w.d7.note ?? "", w.d30.pct ?? w.d30.note ?? "", d.active.retentionDefinition])]),
  features: (d) => downloadCsv(file(d, "features"), [...head(d), [], ["feature", "students", "previous students", "change %", "times", "times means", "source", "definition"],
    ...d.features.map((f) => [f.label, f.students, f.previousStudents ?? "", f.change?.pct ?? "", f.times, f.timesKind === "days" ? "days used" : "times", f.source, f.definition])]),
  signal: (d) => downloadCsv(file(d, "uninstall-signal"), [...head(d), [], ["metric", "value", "source", "definition"],
    ["students (estimate)", d.uninstallSignal.students, d.uninstallSignal.source, d.uninstallSignal.definition],
    ["tokens removed", d.uninstallSignal.removals, d.uninstallSignal.source, ""], ["android", d.uninstallSignal.android, "", ""], ["iphone", d.uninstallSignal.ios, "", ""],
    [], ["day", "tokens removed"], ...d.uninstallSignal.byDay.map((x) => [x.day, x.removals])]),
};

function StoreStatus({ stores }) {
  const row = (name, s) => (
    <li key={name} className="ag-store" data-store={name}>
      <strong>{name}</strong>{" "}
      {s.connected ? <Pill tone="green">connected</Pill> : <Pill tone="sand">not connected</Pill>}{" "}
      <span className="k-hint">
        {!s.connected ? `set ${s.missing.join(", ")} in Railway` : s.lastImported ? `imported up to ${s.lastImported.lastDay || "–"} (last run ${new Date(s.lastRun?.at || s.lastImported.at).toLocaleString("en-GB", { timeZone: "Asia/Karachi" })})` : "waiting for the first nightly import (02:00 Karachi)"}
        {s.lastRun && s.lastRun.status === "error" ? ` · last run failed: ${s.lastRun.message}` : s.lastRun?.message && s.connected ? ` · ${s.lastRun.message}` : ""}
      </span>
    </li>
  );
  return <ul className="ag-stores" aria-label="store connections">{row("Google Play", stores.play)}{row("App Store", stores.appstore)}</ul>;
}

export default function AdminAppGrowth() {
  const { range, setRange, data: d, loading, error, load } = useAppGrowth({ preset: "30d" });
  return (
    <div className="tdcp k-page" data-screen="admin-app-growth">
      <PageHeader title="app growth" sub="downloads, uninstalls, sign-ups and feature use in one place. Karachi days, compared with the period before." />
      <RangePicker value={range} onChange={setRange} />
      {error ? (
        <div className="k-card" role="alert"><EmptyState icon="alert" tone="red" title="couldn't load app growth" text={error} action={<Button icon="refresh" onClick={load}>try again</Button>} /></div>
      ) : loading && !d ? (
        <PageLoading label="loading app growth…" />
      ) : d ? (
        <div className="am-groups" aria-busy={loading || undefined}>
          <p className="k-hint am-scope" aria-live="polite">{d.range.from} to {d.range.to} (Karachi time) vs {d.range.previous.from} to {d.range.previous.to}. test and deleted accounts are left out.</p>
          <StoreStatus stores={d.stores} />

          <Section id="downloads" title="downloads" icon="download" tone="green" onCsv={() => CSV.downloads(d)}
            note={!d.downloads.connected.android || !d.downloads.connected.ios ? "a store that isn't connected counts as 0 until it is." : undefined}>
            <div className="am-tiles">
              <Tile label="downloads" m={d.downloads.total} />
              <Tile label="android" m={d.downloads.android} />
              <Tile label="iphone" m={d.downloads.ios} />
            </div>
            <p className="k-hint">iphone: {fmtNum(d.downloads.ios.firstTime)} first-time, {fmtNum(d.downloads.ios.redownloads)} redownloads.</p>
            <div className="am-charts">
              <TrendChart title="android downloads per day" points={d.downloads.byDay.map((x) => ({ day: x.day, count: x.android }))} />
              <TrendChart title="iphone downloads per day" points={d.downloads.byDay.map((x) => ({ day: x.day, count: x.ios }))} />
              <BarList title="downloads by country" rows={d.downloads.byCountry.slice(0, 10).map((c) => ({ label: c.country, value: c.total }))} empty="no store data in this range" valueLabel="downloads" />
            </div>
          </Section>

          <Section id="uninstalls" title="uninstalls and net growth" icon="chart" tone="red" onCsv={() => CSV.uninstalls(d)}>
            <div className="am-tiles">
              <Tile label="uninstalls" m={d.uninstalls.total} />
              <Tile label="android uninstalls" m={d.uninstalls.android} />
              <Tile label="iphone deletions" m={d.uninstalls.ios} />
              <Tile label="net growth" m={d.uninstalls.net} />
              <Tile label="uninstall rate" m={d.uninstalls.rate} />
            </div>
            <div className="am-charts"><TrendChart title="uninstalls per day" points={d.uninstalls.byDay.map((x) => ({ day: x.day, count: x.uninstalls }))} /></div>
          </Section>

          <Section id="funnel" title="funnel" icon="chart" tone="blue" onCsv={() => CSV.funnel(d)}
            note="downloads → app opened → account created compares totals in the range (not the same people); verified and first action are the students who signed up in the range.">
            <ol className="ag-funnel" aria-label="funnel steps">
              {d.funnel.map((s, i) => (
                <li key={s.key} className="ag-step" data-step={s.key}>
                  <div className="am-tile-lbl">{s.label} <InfoTip label={`${s.label} step`} text={tipText(s)} /></div>
                  <div className="am-tile-num">{fmtNum(s.value)}</div>
                  {i > 0 && <div className="k-hint">{pctText(s.conversion)} of {d.funnel[i - 1].label}{s.conversionKind === "ratio" ? " (totals)" : ""}</div>}
                  <Change m={s} />
                </li>
              ))}
            </ol>
          </Section>

          <Section id="accounts" title="accounts" icon="grad" tone="orange" onCsv={() => CSV.accounts(d)}>
            <div className="am-tiles">
              <Tile label="students" m={d.accounts.totalStudents} />
              <Tile label="new sign-ups" m={d.accounts.signups} />
            </div>
            <div className="am-charts">
              <TrendChart title="sign-ups per day" points={d.accounts.byDay.map((x) => ({ day: x.day, count: x.signups }))} />
              <BarList title="sign-ups by university" rows={d.accounts.byUniversity.slice(0, 10).map((x) => ({ label: x.name, value: x.count }))} empty="no sign-ups in this range" valueLabel="sign-ups" />
              <BarList title="sign-ups by city" rows={d.accounts.byCity.slice(0, 10).map((x) => ({ label: x.name, value: x.count }))} empty="no sign-ups in this range" valueLabel="sign-ups" />
            </div>
          </Section>

          <Section id="active" title="active students" icon="heart" tone="pink" onCsv={() => CSV.active(d)}>
            <div className="am-tiles">
              <Tile label="daily active (average)" m={d.active.dau} />
              <Tile label="weekly active" m={d.active.wau} />
              <Tile label="monthly active" m={d.active.mau} />
            </div>
            <div className="am-charts"><TrendChart title="active students per day" points={d.active.byDay.map((x) => ({ day: x.day, count: x.students }))} /></div>
            <div className="k-table-scroll">
              <table className="k-table ag-retention" aria-label="retention by sign-up week">
                <caption className="k-hint" style={{ textAlign: "left", captionSide: "top", padding: "4px 0 8px" }}>
                  retention by sign-up week <InfoTip label="retention" text={`${d.active.retentionDefinition} source: tdc.`} />
                </caption>
                <thead><tr><th scope="col">sign-up week (Monday)</th><th scope="col">students</th><th scope="col">day 1</th><th scope="col">day 7</th><th scope="col">day 30</th></tr></thead>
                <tbody>
                  {d.active.retention.length === 0 && <tr><td colSpan={5} className="k-hint">no sign-ups in this range</td></tr>}
                  {d.active.retention.map((w) => (
                    <tr key={w.week}>
                      <th scope="row">{w.week}</th><td>{fmtNum(w.students)}</td>
                      {["d1", "d7", "d30"].map((k) => <td key={k}>{w[k].pct != null ? `${w[k].pct}%` : <span className="k-hint">{w[k].note}</span>}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="features" title="feature usage" icon="star" tone="yellow" onCsv={() => CSV.features(d)} note="students who used each feature in the range, and how many times (or on how many days, where only days are recorded).">
            <div className="k-table-scroll">
              <table className="k-table ag-features" aria-label="feature usage">
                <thead><tr><th scope="col">feature</th><th scope="col">students</th><th scope="col">vs previous</th><th scope="col">times</th></tr></thead>
                <tbody>
                  {d.features.map((f) => (
                    <tr key={f.key} data-feature={f.key}>
                      <th scope="row">{f.label} <InfoTip label={f.label} text={tipText(f)} /></th>
                      <td>{fmtNum(f.students)}</td>
                      <td><Change m={{ change: f.change, previous: f.previousStudents }} /></td>
                      <td>{fmtNum(f.times)}{f.timesKind === "days" ? " days" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="signal" title="uninstall signal (our estimate)" icon="alert" tone="sand" onCsv={() => CSV.signal(d)}
            note="an estimate from our side, not the stores: phones that stopped accepting our pushes. store uninstalls are above.">
            <div className="am-tiles">
              <Tile label="students (estimate)" m={{ value: d.uninstallSignal.students, previous: d.uninstallSignal.previous, change: d.uninstallSignal.change, definition: d.uninstallSignal.definition, source: d.uninstallSignal.source }} />
              <Tile label="android tokens removed" m={{ value: d.uninstallSignal.android, definition: "of the tokens removed in the range, those from android phones.", source: "tdc" }} />
              <Tile label="iphone tokens removed" m={{ value: d.uninstallSignal.ios, definition: "of the tokens removed in the range, those from iphones.", source: "tdc" }} />
            </div>
            {d.uninstallSignal.trackingSince
              ? <p className="k-hint">counted since {new Date(d.uninstallSignal.trackingSince).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi" })}.</p>
              : <p className="k-hint">not counted yet (starts with this release). before it, only engagement pushes were checked: {fmtNum(d.uninstallSignal.pushLogStudents)} students in this range.</p>}
          </Section>
        </div>
      ) : null}
    </div>
  );
}
