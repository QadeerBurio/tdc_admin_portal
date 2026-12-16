// Admin: Brands revenue (feat/brand-revenue). Every brand's revenue through tdc from the shared server answer
// (GET /api/brand-revenue/admin/brands), the same numbers each brand sees on its own Revenue page.
//   - Revenue is what students paid the brand through tdc, after their discount
//   - period (Karachi days), search, sort, each source (offers, loyalty, Surprise Box, rewards), a 30-day trend,
//     a totals row (deleted brands kept apart), CSV
//   - a brand's name opens that brand exactly as it sees it (RevenueView), with "show combined bills separately"
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Ico from "../portal/Ico";
import { PageHeader, StatCard, Segmented, SearchInput, Button, DateInput, Field, EmptyState } from "../portal/kit";
import { SkeletonRows } from "./pushUi";
import RevenueView from "./RevenueView";
import { revenueApi, revenueCsv, SOURCE_LABELS, PERIODS, rs } from "../portal/revenueApi";
import "./styles/PushUi.css";
import "./styles/Revenue.css";

const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const SOURCES = Object.keys(SOURCE_LABELS);

function Spark({ values }) {
  const max = Math.max(1, ...values);
  return (
    <span className="rv-spark" role="img" aria-label={`last 30 days: ${rs(values.reduce((a, b) => a + b, 0))}`}>
      {values.map((v, i) => <i key={i} style={{ height: `${Math.max(v ? 8 : 0, (100 * v) / max)}%` }} />)}
    </span>
  );
}

export default function AllBrandsRevenue() {
  const [period, setPeriod] = useState("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [applied, setApplied] = useState({ from: "", to: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "revenue", dir: "desc" });
  const [open, setOpen] = useState(null); // { brandId, name }

  const params = useMemo(() => ({ period, ...(period === "custom" ? applied : {}) }), [period, applied]);
  const load = useCallback(async () => {
    if (period === "custom" && (!applied.from || !applied.to)) return;
    setError("");
    try {
      setData(await revenueApi.brands(params));
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load brands revenue.");
    }
  }, [params, period, applied]);
  useEffect(() => { load(); }, [load]);

  const value = (b, key) => (SOURCES.includes(key) ? b.bySource[key].revenue : key === "name" ? b.name.toLowerCase() : b[key]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data?.brands || []).filter((b) => !q || b.name.toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      const x = value(a, sort.key); const y = value(b, sort.key);
      const c = typeof x === "string" ? x.localeCompare(y) : x - y;
      return sort.dir === "asc" ? c : -c;
    });
  }, [data, query, sort]);
  const th = (key, label) => (
    <th aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="k-th-sort" onClick={() => setSort({ key, dir: sort.key === key && sort.dir === "desc" ? "asc" : "desc" })}>
        {label}{sort.key === key ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );

  if (open) {
    return <RevenueView admin title={open.name} onBack={() => setOpen(null)}
      load={(p) => revenueApi.brand(open.brandId, p)} csv={(p) => revenueCsv.brand(open.brandId, p)} />;
  }

  const t = data?.totals;
  return (
    <div className="tdcp k-page" data-screen="brands-revenue">
      <PageHeader title="brand revenue" sub="Revenue is what students paid each brand through tdc, after their discount: offers, loyalty, Surprise Box and rewards. Test accounts are left out; deleted brands are kept apart."
        actions={<Button variant="secondary" icon="download" disabled={!data} onClick={() => revenueCsv.brands(params)}>CSV</Button>} />

      <section className="k-card pad rv-controls" aria-label="period">
        <Segmented label="period" value={period} options={PERIODS.map(([v, label]) => ({ value: v, label }))} onChange={setPeriod} />
        {period === "custom" && (
          <div className="k-row rv-custom">
            <Field label="from" htmlFor="ab-from"><DateInput id="ab-from" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></Field>
            <Field label="to" htmlFor="ab-to"><DateInput id="ab-to" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></Field>
            <Button size="sm" disabled={!custom.from || !custom.to} onClick={() => setApplied(custom)}>show</Button>
          </div>
        )}
        <p className="k-hint">Days are Pakistan time.</p>
      </section>

      {error ? <div className="k-note bad" role="alert">{error} <Button size="sm" variant="secondary" onClick={load}>try again</Button></div>
        : !data ? <SkeletonRows rows={6} label="loading brands revenue" /> : (
          <>
            <div className="k-stats" data-testid="brands-totals">
              <StatCard label="revenue" value={rs(t.revenue)} sub="paid by students, after discount" icon="coin" tone="green" />
              <StatCard label="sales before discount" value={rs(t.sales)} sub="the bills" icon="wallet" tone="blue" />
              <StatCard label="discount given" value={rs(t.discount)} sub="through tdc" icon="gift" tone="yellow" />
              <StatCard label="transactions" value={fmt(t.transactions)} sub={t.combined ? `${fmt(t.combined)} combined bills` : "sales"} icon="receipt" tone="purple" />
              <StatCard label="unique students" value={fmt(t.uniqueStudents)} sub="each counted once" icon="users" tone="pink" />
              <StatCard label="without a bill" value={fmt(t.withoutBill)} sub="used, no bill entered" icon="ticket" tone="sand" />
            </div>
            <section className="k-card pad" aria-labelledby="ab-table">
              <div className="pc-step-head"><Ico kind="store" tone="green" size={32} /><h3 id="ab-table">brands</h3></div>
              <SearchInput aria-label="search brands" placeholder="search brands" value={query} onChange={(e) => setQuery(e.target.value)} />
              {!rows.length ? <EmptyState icon="store" title="no brands match." /> : (
                <div className="k-table-card"><div className="k-table-scroll" tabIndex={0} role="region" aria-label="brands revenue table">
                  <table className="k-table" style={{ minWidth: 980 }} aria-label="brands revenue">
                    <thead><tr>
                      {th("name", "brand")}{th("revenue", "revenue")}{th("sales", "sales")}{th("discount", "discount")}{th("transactions", "transactions")}
                      {SOURCES.map((s) => <React.Fragment key={s}>{th(s, SOURCE_LABELS[s])}</React.Fragment>)}
                      <th>last 30 days</th>
                    </tr></thead>
                    <tbody>
                      {rows.map((b) => (
                        <tr key={b.brandId}>
                          <td><button type="button" className="rv-brand-link" onClick={() => setOpen({ brandId: b.brandId, name: b.name })}>{b.name}</button></td>
                          <td><b>{rs(b.revenue)}</b></td><td>{rs(b.sales)}</td><td>{rs(b.discount)}</td><td>{fmt(b.transactions)}</td>
                          {SOURCES.map((s) => <td key={s}>{rs(b.bySource[s].revenue)}</td>)}
                          <td><Spark values={b.trend30} /></td>
                        </tr>
                      ))}
                      {data.deletedBrands && (
                        <tr className="k-muted"><td>deleted brands</td><td>{rs(data.deletedBrands.revenue)}</td><td>{rs(data.deletedBrands.sales)}</td><td>{rs(data.deletedBrands.discount)}</td><td>{fmt(data.deletedBrands.transactions)}</td>{SOURCES.map((s) => <td key={s}>–</td>)}<td /></tr>
                      )}
                      <tr className="rv-total-row" data-testid="brands-total-row">
                        <td>all brands</td><td>{rs(t.revenue)}</td><td>{rs(t.sales)}</td><td>{rs(t.discount)}</td><td>{fmt(t.transactions)}</td>
                        {SOURCES.map((s) => <td key={s}>{rs(data.bySource[s].revenue)}</td>)}<td />
                      </tr>
                    </tbody>
                  </table>
                </div></div>
              )}
            </section>
          </>
        )}
    </div>
  );
}
