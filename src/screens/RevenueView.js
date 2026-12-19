// RevenueView (feat/brand-revenue): a brand's revenue through tdc. The brand portal's Revenue page and the admin
// portal's brand view render this same component from the same server answer, so both always show the same numbers.
//   - Revenue is what students paid the brand through tdc, after their discount
//   - period (today, 7 days, 30 days, this month, custom: Karachi days, worked out on the server), branch filter
//   - totals, the four sources (offers, loyalty, Surprise Box, rewards), a day-by-day trend, the transactions
//     (students as first name + university only), CSV
//   - admin only: "show separately" lists a combined bill (one bill paid two ways) as its separate records
import React, { useCallback, useEffect, useState } from "react";
import Ico from "../portal/Ico";
import { PageHeader, StatCard, Segmented, Select, DateInput, Button, Checkbox, Table, Pill, EmptyState, Field } from "../portal/kit";
import { SkeletonRows } from "./pushUi";
import { SOURCE_LABELS, PERIODS, rs } from "../portal/revenueApi";
import "./styles/PushUi.css";
import "./styles/Revenue.css";

const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const SOURCE_TONES = { offer: "orange", loyalty: "yellow", surprise_box: "pink", reward: "purple" };
const SOURCE_ICONS = { offer: "tag", loyalty: "star", surprise_box: "gift", reward: "ticket" };
const when = (iso) => new Date(iso).toLocaleString("en-PK", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** day-by-day revenue as plain bars (Karachi days from the server) */
function Trend({ days }) {
  const max = Math.max(1, ...days.map((d) => d.revenue));
  if (!days.some((d) => d.transactions)) return <p className="k-hint">No sales in this period yet.</p>;
  return (
    <ul className="rv-trend" aria-label="revenue by day" data-testid="revenue-trend">
      {days.map((d) => (
        <li key={d.day} title={`${d.day}: ${rs(d.revenue)}, ${fmt(d.transactions)} transactions`}>
          <span className="rv-trend-bar" style={{ height: `${Math.max(d.revenue ? 4 : 0, (100 * d.revenue) / max)}%` }} />
          <span className="sr-only">{`${d.day}: ${rs(d.revenue)}, ${d.transactions} transactions`}</span>
        </li>
      ))}
    </ul>
  );
}

export default function RevenueView({ load, csv, admin = false, title = "revenue", onBack, tabs = null }) {
  const [period, setPeriod] = useState("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [applied, setApplied] = useState({ from: "", to: "" });
  const [branch, setBranch] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(1);
  const [separate, setSeparate] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const params = useCallback(() => ({
    period, ...(period === "custom" ? applied : {}), ...(branch ? { branch } : {}), ...(source ? { source } : {}), page, pageSize: 25, ...(separate ? { separate: 1 } : {}),
  }), [period, applied, branch, source, page, separate]);

  const fetchIt = useCallback(async () => {
    if (period === "custom" && (!applied.from || !applied.to)) return;
    setBusy(true);
    setError("");
    try {
      setData(await load(params()));
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load the revenue.");
    } finally {
      setBusy(false);
    }
  }, [load, params, period, applied]);
  useEffect(() => { fetchIt(); }, [fetchIt]);

  const t = data?.totals;
  const tx = data?.transactions;
  return (
    <div className="tdcp k-page" data-screen="revenue">
      <PageHeader title={title} sub="Revenue is what students paid you through tdc, after their discount."
        actions={<>
          {onBack && <Button variant="secondary" icon="chevronLeft" onClick={onBack}>all brands</Button>}
          <Button variant="secondary" icon="download" disabled={!data || busy} onClick={() => csv(params())}>CSV</Button>
        </>} />
      {tabs}

      <section className="k-card pad rv-controls" aria-label="period and filters">
        <Segmented label="period" value={period} options={PERIODS.map(([value, label]) => ({ value, label }))}
          onChange={(v) => { setPeriod(v); setPage(1); }} />
        {period === "custom" && (
          <div className="k-row rv-custom">
            <Field label="from" htmlFor="rv-from"><DateInput id="rv-from" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></Field>
            <Field label="to" htmlFor="rv-to"><DateInput id="rv-to" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></Field>
            <Button size="sm" disabled={!custom.from || !custom.to} onClick={() => { setApplied(custom); setPage(1); }}>show</Button>
          </div>
        )}
        <Field label="branch" htmlFor="rv-branch">
          <Select id="rv-branch" value={branch} onChange={(e) => { setBranch(e.target.value); setPage(1); }}>
            <option value="">all branches</option>
            {(data?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="none">branch not recorded</option>
          </Select>
        </Field>
        {admin && <Checkbox label="show combined bills separately" checked={separate} onChange={(e) => { setSeparate(e.target.checked); setPage(1); }} />}
        <p className="k-hint">Days are Pakistan time. Offers and loyalty don't record a branch yet: they show under "branch not recorded".</p>
      </section>

      {error ? (
        <div className="k-note bad" role="alert">{error} <Button size="sm" variant="secondary" onClick={fetchIt}>try again</Button></div>
      ) : !data ? <SkeletonRows rows={5} label="loading revenue" /> : (
        <>
          <div className="k-stats" data-testid="revenue-totals">
            <StatCard label="Revenue (paid by students)" value={rs(t.revenue)} sub="after discount" icon="coin" tone="green" />
            <StatCard label="Sales before discount" value={rs(t.sales)} sub="the bills" icon="wallet" tone="blue" />
            <StatCard label="Discount given" value={rs(t.discount)} sub="through tdc" icon="gift" tone="yellow" />
            <StatCard label="Transactions" value={fmt(t.transactions)} sub={t.combined ? `${fmt(t.combined)} combined bill${t.combined === 1 ? "" : "s"}` : "sales"} icon="receipt" tone="purple" />
            <StatCard label="Students" value={fmt(t.uniqueStudents)} sub="each counted once" icon="users" tone="pink" />
            <StatCard label="without a bill" value={fmt(t.withoutBill)} sub="used, no bill entered" icon="ticket" tone="sand" />
          </div>

          <section className="k-card pad" aria-labelledby="rv-sources">
            <div className="pc-step-head"><Ico kind="chart" tone="green" size={32} /><h3 id="rv-sources">by source</h3></div>
            <div className="k-stats" data-testid="revenue-sources">
              {Object.keys(SOURCE_LABELS).map((s) => (
                <StatCard key={s} label={SOURCE_LABELS[s]} value={rs(data.bySource[s].revenue)} icon={SOURCE_ICONS[s]} tone={SOURCE_TONES[s]}
                  sub={`${fmt(data.bySource[s].transactions)} transactions${data.bySource[s].withoutBill ? ` · ${fmt(data.bySource[s].withoutBill)} without a bill` : ""}`} />
              ))}
            </div>
          </section>

          <section className="k-card pad" aria-labelledby="rv-trend">
            <div className="pc-step-head"><Ico kind="chart" tone="blue" size={32} /><h3 id="rv-trend">revenue by day</h3></div>
            <Trend days={data.trend} />
          </section>

          <section className="k-card pad" aria-labelledby="rv-tx">
            <div className="pc-step-head"><Ico kind="receipt" tone="purple" size={32} /><h3 id="rv-tx">transactions</h3></div>
            <Segmented label="source" value={source} onChange={(v) => { setSource(v); setPage(1); }}
              options={[{ value: "", label: "all" }, ...Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label }))]} />
            {!tx.total ? <EmptyState icon="receipt" title="no transactions in this period." /> : (
              <>
                <Table label="transactions" minWidth={760} rows={tx.rows} rowKey={(r) => r.id} loading={busy}
                  columns={[
                    { key: "at", label: "date", render: (r) => when(r.at) },
                    { key: "source", label: "source", render: (r) => <>{r.sources.map((s) => SOURCE_LABELS[s]).join(" + ")}{r.combined && <> <Pill tone="blue" title="one bill paid two ways: counted once">combined</Pill></>}{r.disputed && <> <Pill tone="orange">disputed</Pill></>}</> },
                    { key: "branch", label: "branch", render: (r) => r.branch?.name || <span className="k-muted">not recorded</span> },
                    { key: "student", label: "student", render: (r) => <>{r.student?.name || "Student"}{r.student?.university && <div className="k-hint">{r.student.university}</div>}</> },
                    { key: "bill", label: "bill", render: (r) => (r.bill == null ? <span className="k-muted">no bill</span> : rs(r.bill)) },
                    { key: "discount", label: "discount", render: (r) => (r.bill == null ? "–" : rs(r.discount)) },
                    { key: "paid", label: "paid", render: (r) => (r.bill == null ? "–" : <b>{rs(r.paid)}</b>) },
                  ]} />
                <div className="k-row rv-pager">
                  <Button size="sm" variant="secondary" disabled={tx.page <= 1 || busy} onClick={() => setPage(tx.page - 1)}>previous</Button>
                  <span className="k-hint" aria-live="polite">{`page ${tx.page} of ${tx.pages} · ${fmt(tx.total)} transactions`}</span>
                  <Button size="sm" variant="secondary" disabled={tx.page >= tx.pages || busy} onClick={() => setPage(tx.page + 1)}>next</Button>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
