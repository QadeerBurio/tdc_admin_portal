import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Button, Field, Input, toast } from "../portal/kit";
import { API_ORIGIN } from "../config/api";
import VoucherReportDetails from "./VoucherReportDetails";

const root = `${API_ORIGIN}/api/engagement/brand`;

export default function BrandVoucherOverview({ token }) {
  const [approvals, setApprovals] = useState([]);
  const [report, setReport] = useState(null);
  const [range, setRange] = useState({ from: "", to: "" });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const refresh = useCallback(async (dates = {}) => {
    setBusy(true);
    const headers = { Authorization: `Bearer ${token}` };
    const [requests, overview] = await Promise.allSettled([
      axios.get(`${root}/voucher-approvals`, { headers }),
      axios.get(`${root}/voucher-report`, { headers, params: { from: dates.from || undefined, to: dates.to || undefined } }),
    ]);
    if (requests.status === "fulfilled") setApprovals(requests.value.data);
    if (overview.status === "fulfilled") setReport(overview.value.data);
    setErrors({
      approvals: requests.status === "rejected" ? "Could not load campaign approvals." : "",
      report: overview.status === "rejected" ? overview.reason?.response?.data?.message || "Could not load the voucher report." : "",
    });
    setBusy(false);
  }, [token]);

  useEffect(() => { refresh(); }, [refresh]);
  async function approve(id) {
    if (busy) return;
    setBusy(true);
    try {
      await axios.post(`${root}/voucher-approvals/${id}`, {}, { headers: { Authorization: `Bearer ${token}` } });
      await refresh(range);
    } catch {
      setBusy(false);
      toast("Could not approve this campaign.", "bad");
    }
  }

  return (
    <div className="vr-stack">
      <section className="k-card">
        <h3>Campaign approvals</h3>
        {errors.approvals && <p role="alert">{errors.approvals}</p>}
        {!errors.approvals && !approvals.length && !busy && <p>No campaigns require your approval.</p>}
        {approvals.map(item => (
          <article className="rw-brand-row" key={item._id}>
            <h4>{item.title}</h4>
            {!!item.description && <p>{item.description}</p>}
            <p>Brand funding share {item.funding?.brandPercent ?? 100}%</p>
            <p>Estimated cost per redemption PKR {item.funding?.costPerRedemption || 0}</p>
            {item.approved ? <strong>Approved</strong> : <Button disabled={busy} onClick={() => approve(item._id)}>Approve for this brand</Button>}
          </article>
        ))}
      </section>
      <section className="k-card">
        <h3>Voucher report</h3>
        <form className="rw-two" onSubmit={event => { event.preventDefault(); refresh(range); }}>
          <Field label="From (PKT)" htmlFor="brand-voucher-from"><Input type="date" id="brand-voucher-from" value={range.from} onChange={event => setRange({ ...range, from: event.target.value })} /></Field>
          <Field label="To (PKT)" htmlFor="brand-voucher-to"><Input type="date" id="brand-voucher-to" value={range.to} onChange={event => setRange({ ...range, to: event.target.value })} /></Field>
          <Button type="submit" loading={busy}>Apply dates</Button>
        </form>
        {errors.report && <p role="alert">{errors.report}</p>}
        {report && (
          <>
            <p>{report.from} to {report.to} &middot; {report.claims} direct claims &middot; {report.redeemed} redemptions</p>
            <table className="vr-history-table">
              <thead><tr><th scope="col">Voucher</th><th scope="col">Total stock</th><th scope="col">Stock left</th></tr></thead>
              <tbody>{report.vouchers.map((item, index) => <tr key={index}><th scope="row">{item.title}</th><td>{item.total}</td><td>{item.left}</td></tr>)}</tbody>
            </table>
            <p className="k-hint">University, gender, and city groups with fewer than five redemptions are hidden.</p>
            <VoucherReportDetails report={report} />
          </>
        )}
      </section>
    </div>
  );
}
