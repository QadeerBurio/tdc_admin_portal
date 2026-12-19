// BusinessAnalytics.js: figures counted from authoritative records only (server services/analytics/).
//   AdminOverview    admin: discounts, loyalty, Surprise Box, hiring, employers, Resume Studio; date range; CSV export
//   BrandInsights    brand: its own redemptions, repeat customers, loyalty, Surprise Box
//   HiringResults    employer: its own hiring funnel, plus the First Hire Free summary when piloted
// Each figure shows what it counts (definitions from the server) and its denominator. Figures built from
// fewer than 5 students are hidden by the server and shown as "hidden". No student names anywhere.
import React, { useCallback, useEffect, useState } from "react";
import Ico from "../portal/Ico";
import { PageHeader, PageLoading, Button, Field, DateInput, EmptyState, Pill, Table, toast } from "../portal/kit";
import analyticsApi, { defaultRange, downloadCsv } from "../services/analyticsApi";
import { EmployerRatingCard } from "./CareerRatings";
import InsightsTabs from "./InsightsTabs";
import "./styles/BrandInsights.css";
import "./styles/HiringResults.css";

const n = (v) => (v == null ? "hidden" : typeof v === "number" ? v.toLocaleString("en-PK") : String(v));
const pkr = (v) => (v == null ? "hidden" : `PKR ${Number(v).toLocaleString("en-PK")}`);
const pct = (v, den) => (v == null ? (den === 0 ? "no data" : "hidden") : `${v}%${den != null ? ` of ${den}` : ""}`);

function useFigures(fetcher) {
  const [range, setRange] = useState(defaultRange);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await fetcher(range)); } catch (e) { toast(e.message, "bad"); setData(null); } finally { setLoading(false); }
  }, [fetcher, range]);
  useEffect(() => { load(); }, [load]);
  return { range, setRange, data, loading, load };
}

function RangeBar({ range, setRange, onExport }) {
  return (
    <div className="k-toolbar" style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 16 }}>
      <Field label="from" htmlFor="ba-from"><DateInput id="ba-from" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></Field>
      <Field label="to" htmlFor="ba-to"><DateInput id="ba-to" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></Field>
      {onExport && <Button variant="secondary" icon="download" onClick={onExport}>export csv</Button>}
    </div>
  );
}

// one card: rows of [label, value, definition?]
function Figures({ title, icon, tone, rows, note, definitions }) {
  return (
    <section className="k-card pad" data-card={title}>
      <div className="k-card-head"><Ico kind={icon} tone={tone} size={30} /><h3>{title}</h3></div>
      <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "6px 12px", margin: 0 }}>
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="k-hint" style={{ margin: 0 }}>{label}</dt>
            <dd style={{ margin: 0, fontWeight: 700, textAlign: "right" }}>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {note && <p className="k-hint" style={{ marginTop: 8 }}>{note}</p>}
      {definitions && (
        <details style={{ marginTop: 8 }}>
          <summary className="k-hint">what these count</summary>
          <ul className="k-hint" style={{ margin: "6px 0 0", paddingLeft: 18 }}>{Object.entries(definitions).map(([k, v]) => <li key={k}><strong>{k}</strong>: {v}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 };

const discountRows = (d) => [
  ["redemptions (brand-confirmed)", n(d.redemptions)], ["students who redeemed", n(d.uniqueStudents)], ["bills", pkr(d.billTotal)], ["savings given", pkr(d.savedTotal)],
  ["repeat customers", n(d.repeatCustomers)], ["repeat rate", pct(d.repeatRatePct, d.studentBrandPairs)],
];
const loyaltyRows = (l) => [["visits counted", n(l.countedVisits)], ["credits that didn't count", n(l.creditsNotCounted)], ["reversals", n(l.reversals)], ["net visits", n(l.netVisits)], ["members", n(l.members)], ...Object.entries(l.membersByTier || {}).map(([t, c]) => [`members: ${t}`, n(c)])];
const surplusRows = (s) => [["orders placed", n(s.ordersPlaced)], ["boxes ordered", n(s.boxesOrdered)], ["verified pickups", n(s.verifiedPickups)], ["pickup rate", pct(s.pickupRatePct, s.pickupRateDenominator)], ["collected at pickup (by brands)", pkr(s.collectedAtPickup)], ["no-shows", n(s.noShows)], ["cancelled by students / brands", `${n(s.cancelledByStudent)} / ${n(s.cancelledByBrand)}`], ["support cases open", n(s.disputes)]];
const secs = (v) => (v == null ? "no data" : v < 90 ? `${Math.round(v)} s` : `${Math.round(v / 6) / 10} min`);
const resumeStudioRows = (s) => [
  ["tailoring started", n(s.tailoringStarted)], ["completed / failed / in progress", `${n(s.tailoringCompleted)} / ${n(s.tailoringFailed)} / ${n(s.inProgress)}`],
  ["students tailoring", n(s.studentsTailoring)], ["approvals", n(s.approvals)], ["applications with a tailored version", n(s.applicationsWithTailoredVersion)],
  ["blocked by the factual check", `${n(s.factualCheckRejections)} (${pct(s.factualCheckRejectionPct, s.suggestions)})`], ["needs the student's confirmation", n(s.needsConfirmation)],
  ["time to draft: median / p95", `${secs(s.timeToDraftSeconds?.p50)} / ${secs(s.timeToDraftSeconds?.p95)}`],
];
const hiringRows = (c, conv) => [["applications", n(c.applications)], ["shortlisted", n(c.shortlisted)], ["interviews completed", n(c.interviewsCompleted)], ["offers accepted", n(c.offersAccepted)], ["verified hires", n(c.verifiedHires)], ["offer to verified hire", pct(conv?.acceptedToVerifiedHire, c.offersAccepted)]];

// only: show just these sections (the metrics page uses ["resumeStudio", "employers"]; the rest is on the metrics tab)
export function AdminOverview({ only } = {}) {
  const f = useFigures(analyticsApi.adminOverview);
  const d = f.data;
  const show = (k) => !only || only.includes(k);
  const exportCsv = () => {
    if (!d) return;
    const rows = [["section", "metric", "value"], ["range", "from", d.range.from], ["range", "to", d.range.to]];
    const add = (section, list) => list.forEach(([k, v]) => rows.push([section, k, v]));
    if (show("discounts")) add("discounts", discountRows(d.discounts));
    if (show("loyalty")) add("loyalty", loyaltyRows(d.loyalty));
    if (show("surpriseBox")) add("surprise box", surplusRows(d.surpriseBox));
    if (show("hiring")) add("hiring", hiringRows(d.hiring.counts, d.hiring.conversions));
    if (d.resumeStudio && show("resumeStudio")) add("resume studio", resumeStudioRows(d.resumeStudio));
    if (show("employers")) add("employers", Object.entries(d.employers).filter(([k]) => k !== "definitions").map(([k, v]) => [k, v == null ? "" : v]));
    downloadCsv(`tdc-overview-${f.range.from}-to-${f.range.to}.csv`, rows);
  };
  return (
    <div className="tdcp k-page" data-screen="business-overview">
      {only ? <p className="k-hint">from the hiring ledger, company verifications and Resume Studio requests (all accounts).</p> : <PageHeader title="overview" sub="counted from confirmed records only: redemptions the brand confirmed, orders, the hiring timeline, the hiring ledger. claims, holds and scheduled interviews never count." />}
      <RangeBar range={f.range} setRange={f.setRange} onExport={d ? exportCsv : null} />
      {f.loading && !d ? <PageLoading /> : !d ? <EmptyState icon="alert" title="couldn't load" action={<Button onClick={f.load}>retry</Button>} /> : (
        <div style={grid}>
          {show("discounts") && <Figures title="discounts" icon="tag" tone="red" rows={[...discountRows(d.discounts), ["of which deleted brands", n(d.discounts.archivedRedemptions)]]} definitions={d.discounts.definitions} note={d.discounts.brandsHidden ? `${d.discounts.brandsHidden} brand(s) with fewer than ${d.minCohort} students not listed below.` : ""} />}
          {show("loyalty") && <Figures title="loyalty" icon="star" tone="yellow" rows={loyaltyRows(d.loyalty)} definitions={d.loyalty.definitions} note={d.loyalty.membersByTierNote} />}
          {show("surpriseBox") && <Figures title="surprise box" icon="gift" tone="orange" rows={surplusRows(d.surpriseBox)} definitions={d.surpriseBox.definitions} />}
          {show("hiring") && <Figures title="hiring" icon="briefcase" tone="coral" rows={[...hiringRows(d.hiring.counts, d.hiring.conversions), ["median first employer response", d.hiring.medianHours?.firstEmployerResponse == null ? "no data" : `${d.hiring.medianHours.firstEmployerResponse} h`]]} note="from the hiring timeline: a hire counts only when the candidate accepted and the employer confirmed it, and it wasn't revoked." />}
          {show("employers") && <Figures title="employers" icon="hat" tone="sky" rows={[["companies verified", n(d.employers.companiesVerified)], ["verifications to check / suspected duplicates", `${n(d.employers.verificationsPending)} / ${n(d.employers.suspectedDuplicates)}`], ["free-hire trials issued", n(d.employers.trialsIssued)], ["trials active / used / under review", `${n(d.employers.trialsActive)} / ${n(d.employers.trialsUsed)} / ${n(d.employers.trialsUnderReview)}`], ["free hires used (net of restored)", n(d.employers.netFreeHires)], ["hires pending pricing", n(d.employers.hiresPendingPricing)], ["paying employers", n(d.employers.payingEmployers)], ["trial to paid", d.employers.trialToPaidPct == null ? "not measurable yet" : `${d.employers.trialToPaidPct}%`]]} definitions={d.employers.definitions} />}
          {d.resumeStudio && show("resumeStudio") && (
            <Figures title="resume studio" icon="file" tone="purple" rows={resumeStudioRows(d.resumeStudio)} definitions={d.resumeStudio.definitions}
              note={Object.keys(d.resumeStudio.failedByReason || {}).length ? `failed: ${Object.entries(d.resumeStudio.failedByReason).map(([k, v]) => `${k.toLowerCase().replace(/_/g, " ")} ${v}`).join(", ")}` : ""} />
          )}
          {show("discounts") && d.discounts.topBrands.length > 0 && (
            <section className="k-card pad" style={{ gridColumn: "1 / -1" }}>
              <div className="k-card-head"><Ico kind="store" tone="red" size={30} /><h3>brands by redemptions</h3></div>
              <Table rows={d.discounts.topBrands} rowKey={(r) => r.id} minWidth={560}
                columns={[{ key: "name", label: "brand" }, { key: "r", label: "redemptions", render: (r) => n(r.redemptions) }, { key: "s", label: "students", render: (r) => n(r.uniqueStudents) }, { key: "rep", label: "repeat rate", render: (r) => pct(r.repeatRatePct, r.studentBrandPairs) }, { key: "saved", label: "savings given", render: (r) => pkr(r.savedTotal) }]} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}

const brandSections = [["all", "All activity"], ["customers", "Customers"], ["loyalty", "Loyalty"], ["boxes", "Surprise Boxes"]];
const karachiDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric" });
const karachiIso = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });
const reportDate = (value) => karachiDay.format(new Date(value.length === 10 ? value + "T12:00:00Z" : value));

function recentBrandRange(days) {
  const to = karachiIso.format(new Date());
  const from = new Date(Date.parse(to + "T00:00:00Z") - (days - 1) * 864e5).toISOString().slice(0, 10);
  return { from, to };
}

function BrandMetricCard({ title, icon, tone, description, primary, rows, note }) {
  return (
    <section className={`bi-metric bi-metric-${tone}`} aria-label={title}>
      <div className="bi-metric-head">
        <Ico kind={icon} tone={tone} size={38} />
        <div><h3>{title}</h3><p>{description}</p></div>
      </div>
      <dl className="bi-metric-main">
        <dt>{primary[0]}</dt>
        <dd>{primary[1]}</dd>
      </dl>
      <dl className="bi-metric-rows">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {note && <p className="bi-metric-note">{note}</p>}
    </section>
  );
}

export function BrandInsights() {
  const f = useFigures(analyticsApi.brandInsights);
  const [dates, setDates] = useState(f.range);
  const [section, setSection] = useState("all");
  const d = f.data;
  const validRange = Boolean(dates.from && dates.to && dates.from <= dates.to);
  const changed = dates.from !== f.range.from || dates.to !== f.range.to;

  const highlights = d ? [
    { label: "Confirmed bill total", value: pkr(d.discounts.billTotal), icon: "coin", tone: "yellow" },
    { label: "Confirmed redemptions", value: n(d.discounts.redemptions), icon: "tag", tone: "blue" },
    { label: "Savings given", value: pkr(d.discounts.savedTotal), icon: "wallet", tone: "green" },
  ] : [];

  const show = (key) => section === "all" || section === key;
  const privateCount = (value) => value == null ? "Private" : n(value);
  const boxes = d?.surpriseBox;

  return (
    <div className="tdcp k-page bi-page" data-screen="brand-insights">
      <PageHeader title="Insights" sub="Track your redemptions, revenue, loyalty activity and Surprise Box orders." />
      <InsightsTabs />
      <form className="bi-range" aria-label="Reporting period" onSubmit={(event) => {
        event.preventDefault();
        if (validRange && changed && !f.loading) f.setRange(dates);
      }}>
        <div className="bi-range-title">
          <Ico kind="calendar" tone="yellow" size={34} />
          <strong>Reporting period</strong>
        </div>
        <div className="bi-date-fields">
          <Field label="From" htmlFor="bi-from"><DateInput id="bi-from" value={dates.from} onChange={(event) => setDates({ ...dates, from: event.target.value })} /></Field>
          <Field label="To" htmlFor="bi-to"><DateInput id="bi-to" value={dates.to} onChange={(event) => setDates({ ...dates, to: event.target.value })} /></Field>
          <Button type="submit" disabled={!validRange || !changed || f.loading}>Apply</Button>
        </div>
        <div className="bi-presets" aria-label="Quick date ranges">
          {[7, 30, 90].map((days) => {
            const preset = recentBrandRange(days);
            return <Button key={days} size="sm" variant="secondary" disabled={f.loading}
              aria-pressed={dates.from === preset.from && dates.to === preset.to}
              onClick={() => { setDates(preset); if (preset.from !== f.range.from || preset.to !== f.range.to) f.setRange(preset); }}>
              Last {days} days
            </Button>;
          })}
        </div>
        {!validRange && <p className="k-hint bi-date-error" role="status">Choose a start date on or before the end date.</p>}
      </form>

      {f.loading && !d ? <PageLoading /> : !d ? (
        <EmptyState icon="alert" title="Could not load insights" action={<Button onClick={f.load}>Retry</Button>} />
      ) : (
        <div className="bi-results" aria-busy={f.loading}>
          <div className="bi-overview-head">
            <h2>Overview</h2>
            {f.loading ? <span role="status">Updating insights...</span> : d.range && <span>{reportDate(d.range.from)} to {reportDate(d.range.to)}</span>}
          </div>
          <dl className="bi-highlights">
            {highlights.map(({ label, value, icon, tone }) => (
              <div className={`bi-highlight bi-highlight-${tone}`} key={label}>
                <Ico kind={icon} tone={tone} size={34} />
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="bi-filter" aria-label="Filter insight sections" role="group">
            {brandSections.map(([key, label]) => (
              <button type="button" key={key} aria-pressed={section === key} onClick={() => setSection(key)}>{label}</button>
            ))}
          </div>
          <div className={`bi-detail-grid ${section !== "all" ? "bi-detail-single" : ""}`}>
            {show("customers") && <BrandMetricCard title="Customers" icon="users" tone="blue"
              description="Student activity from confirmed redemptions."
              primary={["Students who redeemed", privateCount(d.discounts.uniqueStudents)]}
              rows={[
                ["Repeat customers", privateCount(d.discounts.repeatCustomers)],
                ["Repeat rate", d.discounts.repeatRatePct == null ? "Private" : `${d.discounts.repeatRatePct}%`],
              ]}
              note={d.discounts.note ? `Student figures are private when fewer than ${d.minCohort ?? 5} students redeemed.` : "Repeat customers redeemed at least twice during this period."} />}
            {show("loyalty") && <BrandMetricCard title="Loyalty" icon="star" tone="yellow"
              description="Visits earned through confirmed redemptions."
              primary={["Net loyalty visits", n(d.loyalty.netVisits)]}
              rows={[
                ["Counted visits", n(d.loyalty.countedVisits)],
                ["Credits excluded", n(d.loyalty.creditsNotCounted)],
                ["Reversed credits", n(d.loyalty.reversals)],
                ["Loyalty members", n(d.loyalty.members)],
                ...Object.entries(d.loyalty.membersByTier || {}).map(([tier, count]) => [`${tier} members`, n(count)]),
              ]}
              note={d.loyalty.membersByTierNote ? `Member counts by tier are private below ${d.minCohort ?? 5} students.` : undefined} />}
            {show("boxes") && <BrandMetricCard title="Surprise Boxes" icon="gift" tone="orange"
              description="Confirmed orders, pickups and cancellations."
              primary={["Orders placed", n(boxes.ordersPlaced)]}
              rows={[
                ["Boxes ordered", n(boxes.boxesOrdered)], ["Verified pickups", n(boxes.verifiedPickups)],
                ["Pickup rate", pct(boxes.pickupRatePct, boxes.pickupRateDenominator)],
                ["Collected at pickup", pkr(boxes.collectedAtPickup)], ["No-shows", n(boxes.noShows)],
                ["Cancelled by students", n(boxes.cancelledByStudent)], ["Cancelled by your brand", n(boxes.cancelledByBrand)],
                ["Open support cases", n(boxes.disputes)],
              ]}
              note="Pickup rate measures verified pickups among orders that were not cancelled." />}
          </div>
        </div>
      )}
    </div>
  );
}

const hiringStages = [
  { key: "applications", label: "Applications", icon: "file", tone: "blue" },
  { key: "shortlisted", label: "Shortlisted", icon: "users", tone: "purple" },
  { key: "interviewsCompleted", label: "Interviews completed", icon: "calendar", tone: "orange" },
  { key: "offersAccepted", label: "Offers accepted", icon: "checkCircle", tone: "green" },
  { key: "verifiedHires", label: "Verified hires", icon: "trophy", tone: "yellow" },
];

export function HiringResults() {
  const f = useFigures(analyticsApi.employerResults);
  const d = f.data;
  const counts = d?.hiring.counts;
  const responseHours = d?.hiring.medianHours?.firstEmployerResponse;
  const trial = d?.trial;

  return (
    <div className="tdcp k-page hr-page" data-screen="hiring-results">
      <div className="hr-hero">
        <Ico kind="trophy" tone="yellow" size={56} />
        <PageHeader title="Hiring results" sub="See applications, interviews, accepted offers, and verified hires from your hiring timeline." />
      </div>

      <section className="hr-period" aria-labelledby="hr-period-title">
        <div className="hr-heading">
          <Ico kind="calendar" tone="blue" size={36} />
          <h2 id="hr-period-title">Reporting period</h2>
        </div>
        <RangeBar range={f.range} setRange={f.setRange} />
      </section>

      {f.loading && !d ? <PageLoading label="Loading hiring results..." /> : !d ? (
        <EmptyState icon="alert" title="Could not load hiring results" action={<Button onClick={f.load}>Retry</Button>} />
      ) : (
        <div className="hr-results" aria-busy={f.loading}>
          <section className="hr-card" data-card="your funnel" aria-labelledby="hr-funnel-title">
            <div className="hr-heading hr-funnel-head">
              <Ico kind="briefcase" tone="blue" size={40} />
              <div>
                <h2 id="hr-funnel-title">Your funnel</h2>
                <p>Activity recorded during the selected period.</p>
              </div>
              {f.loading && <span className="hr-updating" role="status">Updating results...</span>}
            </div>
            <dl className="hr-stages">
              {hiringStages.map(({ key, label, icon, tone }) => (
                <div key={key} className={key === "verifiedHires" ? "hr-stage hr-stage-verified" : "hr-stage"}>
                  <Ico kind={icon} tone={tone} size={34} />
                  <dt>{label}</dt>
                  <dd>{n(counts[key])}</dd>
                </div>
              ))}
            </dl>
            <p className="hr-note">A hire is verified once the candidate accepts the offer and you confirm the hire.</p>
          </section>

          <section className="hr-card" aria-labelledby="hr-performance-title">
            <div className="hr-heading">
              <Ico kind="clock" tone="purple" size={36} />
              <h2 id="hr-performance-title">Hiring performance</h2>
            </div>
            <dl className="hr-metrics">
              <div>
                <dt>Offer to verified hire</dt>
                <dd>{pct(d.hiring.conversions?.acceptedToVerifiedHire, counts.offersAccepted)}</dd>
              </div>
              <div>
                <dt>Median time to first response</dt>
                <dd>{responseHours == null ? "no data" : `${n(responseHours)} h`}</dd>
              </div>
            </dl>
          </section>

          {trial && (
            <section className="hr-card" data-card="first hire free" aria-labelledby="hr-trial-title">
              <div className="hr-heading hr-trial-head">
                <Ico kind="trophy" tone="green" size={36} />
                <h2 id="hr-trial-title">First Hire Free</h2>
                <Pill tone={{ active: "green", used: "blue", under_review: "orange" }[trial.status] || "sand"}>{trial.status.replaceAll("_", " ")}</Pill>
              </div>
              <dl className="hr-metrics">
                {[
                  ["Free hires left", n(trial.remainingFreeHires)],
                  ["Applicants", n(trial.summary.applicants)],
                  ["Interviews completed", n(trial.summary.completedInterviews)],
                  ["Verified hires", n(trial.summary.verifiedHires)],
                  ["Free hire used", trial.summary.freeHireUsed ? "Yes" : "No"],
                ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
              {trial.furtherHires && <p className="hr-note">{trial.furtherHires}</p>}
            </section>
          )}

          <EmployerRatingCard />
        </div>
      )}
    </div>
  );
}
