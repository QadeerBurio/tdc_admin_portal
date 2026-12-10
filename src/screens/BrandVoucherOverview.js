import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import Ico from "../portal/Ico";
import { Button, Field, Input, Pill, Select, toast } from "../portal/kit";
import { API_ORIGIN } from "../config/api";
import VoucherReportDetails from "./VoucherReportDetails";
import "./styles/BrandVoucherOverview.css";

const root = `${API_ORIGIN}/api/engagement/brand`;
const defaultRange = { from: "", to: "" };
const count = new Intl.NumberFormat("en-PK");
const reportDate = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "UTC" });

export default function BrandVoucherOverview({ token }) {
  const [approvals, setApprovals] = useState([]);
  const [report, setReport] = useState(null);
  const [range, setRange] = useState(defaultRange);
  const [status, setStatus] = useState("");
  const [loadingApprovals, setLoadingApprovals] = useState(true);
  const [loadingReport, setLoadingReport] = useState(true);
  const [approving, setApproving] = useState(null);
  const [approvalError, setApprovalError] = useState("");
  const [reportError, setReportError] = useState("");

  const loadApprovals = useCallback(async (signal) => {
    setLoadingApprovals(true);
    setApprovalError("");
    try {
      const { data } = await axios.get(`${root}/voucher-approvals`, { headers: { Authorization: `Bearer ${token}` }, signal });
      setApprovals(data);
    } catch (error) {
      if (!axios.isCancel(error)) setApprovalError("Could not load campaign approvals.");
    } finally {
      if (!signal?.aborted) setLoadingApprovals(false);
    }
  }, [token]);

  const loadReport = useCallback(async (dates, signal) => {
    setLoadingReport(true);
    setReportError("");
    try {
      const { data } = await axios.get(`${root}/voucher-report`, {
        headers: { Authorization: `Bearer ${token}` },
        params: { from: dates.from || undefined, to: dates.to || undefined },
        signal,
      });
      setReport(data);
      setRange({ from: data.from, to: data.to });
    } catch (error) {
      if (!axios.isCancel(error)) setReportError(error.response?.status === 400
        ? error.response.data?.message || "Check the report dates." : "Could not load the voucher report.");
    } finally {
      if (!signal?.aborted) setLoadingReport(false);
    }
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    loadApprovals(controller.signal);
    loadReport(defaultRange, controller.signal);
    return () => controller.abort();
  }, [loadApprovals, loadReport]);

  async function approve(id) {
    setApproving(id);
    try {
      await axios.post(`${root}/voucher-approvals/${id}`, {}, { headers: { Authorization: `Bearer ${token}` } });
      setApprovals(items => items.map(item => item._id === id ? { ...item, approved: true } : item));
      toast("Campaign approved for your brand.", "ok");
    } catch {
      toast("Could not approve this campaign. Please try again.", "bad");
    } finally {
      setApproving(null);
    }
  }

  const visible = approvals
    .filter(item => !status || item.approved === (status === "approved"))
    .sort((a, b) => Number(a.approved) - Number(b.approved));
  const pending = approvals.filter(item => !item.approved).length;

  return (
    <div className="bv-overview">
      <section className="bv-panel" aria-labelledby="bv-approvals-heading" aria-busy={loadingApprovals}>
        <header className="bv-header">
          <Ico kind="gift" tone="yellow" />
          <div>
            <h2 id="bv-approvals-heading">Campaign approvals</h2>
            <p>Review the funding terms before approving a campaign for your brand.</p>
          </div>
          {!!approvals.length && <Pill tone={pending ? "yellow" : "green"}>{pending} awaiting approval</Pill>}
        </header>
        {loadingApprovals && <p className="bv-note" role="status">Loading campaign approvals...</p>}
        {approvalError && <div className="bv-note" role="alert">{approvalError} <Button size="sm" variant="secondary" onClick={() => loadApprovals()}>Retry</Button></div>}
        {!!approvals.length && (
          <div className="bv-filter">
            <Field label="Approval status" htmlFor="bv-status">
              <Select id="bv-status" value={status} onChange={event => setStatus(event.target.value)}>
                <option value="">All requests</option>
                <option value="pending">Awaiting approval</option>
                <option value="approved">Approved</option>
              </Select>
            </Field>
          </div>
        )}
        {!loadingApprovals && !approvalError && !visible.length && (
          <p className="bv-note">{approvals.length ? "No campaigns match this status." : "No campaign approval requests for your brand yet."}</p>
        )}
        {!!visible.length && <div className="bv-grid">
          {visible.map(item => (
            <article className="bv-card" key={item._id}>
              <div className="bv-card-heading">
                <h3>{item.title}</h3>
                <Pill tone={item.approved ? "green" : "yellow"}>{item.approved ? "Approved" : "Awaiting approval"}</Pill>
              </div>
              {item.description && <p>{item.description}</p>}
              <dl className="bv-metrics">
                <div><dt>Brand funding share</dt><dd>{item.funding?.brandPercent ?? 100}%</dd></div>
                <div><dt>Estimated cost per redemption</dt><dd>PKR {count.format(item.funding?.costPerRedemption ?? 0)}</dd></div>
              </dl>
              {!item.approved && <Button size="sm" disabled={approving !== null || loadingApprovals} loading={approving === item._id} onClick={() => approve(item._id)}>Approve for this brand</Button>}
            </article>
          ))}
        </div>}
      </section>

      <section className="bv-panel" aria-labelledby="bv-report-heading" aria-busy={loadingReport}>
        <header className="bv-header">
          <Ico kind="chart" tone="blue" />
          <div>
            <h2 id="bv-report-heading">Voucher report</h2>
            <p>View claims and redemptions for your brand and check current voucher stock.</p>
          </div>
        </header>
        <form className="bv-dates" onSubmit={event => { event.preventDefault(); loadReport(range); }}>
          <Field label="From (PKT)" htmlFor="brand-voucher-from"><Input type="date" id="brand-voucher-from" max={range.to || undefined} value={range.from} disabled={loadingReport} onChange={event => setRange({ ...range, from: event.target.value })} /></Field>
          <Field label="To (PKT)" htmlFor="brand-voucher-to"><Input type="date" id="brand-voucher-to" min={range.from || undefined} value={range.to} disabled={loadingReport} onChange={event => setRange({ ...range, to: event.target.value })} /></Field>
          <Button type="submit" loading={loadingReport}>Apply dates</Button>
          <Button variant="secondary" disabled={loadingReport} onClick={() => loadReport(defaultRange)}>Last 30 days</Button>
        </form>
        {loadingReport && <p className="bv-note" role="status">Loading voucher report...</p>}
        {reportError && <p className="bv-note" role="alert">{reportError}{report && " Showing the last loaded report."}</p>}
        {report && (
          <>
            <p className="bv-note">Showing {reportDate.format(new Date(report.from))} to {reportDate.format(new Date(report.to))} (PKT)</p>
            <dl className="bv-metrics">
              <div><dt>Direct claims</dt><dd>{count.format(report.claims)}</dd></div>
              <div><dt>Redemptions</dt><dd>{count.format(report.redeemed)}</dd></div>
            </dl>
            <h3>Current voucher stock</h3>
            {report.vouchers.length ? (
              <div className="bv-scroll">
                <table className="vr-history-table">
                  <thead><tr><th scope="col">Voucher</th><th scope="col">Status</th><th scope="col">Total stock</th><th scope="col">Stock left</th></tr></thead>
                  <tbody>{report.vouchers.map((item, index) => (
                    <tr key={index}>
                      <th scope="row">{item.title}</th>
                      <td><Pill tone={item.active ? "green" : "sand"}>{item.active ? "Active" : "Inactive"}</Pill></td>
                      <td>{item.total == null ? "Unlimited" : count.format(item.total)}</td>
                      <td>{item.left == null ? "Unlimited" : count.format(item.left)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="bv-note">No vouchers are assigned to your brand yet.</p>}
            {report.redeemed > 0 && <details className="bv-breakdown">
              <summary>Redemption breakdown</summary>
              <p>University, gender, and city groups with fewer than five redemptions are hidden.</p>
              <VoucherReportDetails report={report} />
            </details>}
          </>
        )}
      </section>
    </div>
  );
}
