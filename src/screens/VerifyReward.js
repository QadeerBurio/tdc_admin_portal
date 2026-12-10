// src/pages/VerifyReward.jsx
// Brand-side reward verification (design/portal/BrReward).
// Layout: Header, stats (always visible), tabs (verify/history), content.
// Rule: brand-locked codes only work at that brand · platform-wide codes work anywhere.

import React, { useState, useContext, useEffect, useMemo, useCallback, useRef } from "react";
import { AuthContext } from "../context/AuthContext";
import axios from "axios";
import Ico from "../portal/Ico";
import VoucherScanner from "./VoucherScanner";
import { Button, Field, IconButton, Input, Select, Checkbox, SearchInput, Segmented, StatCard, Tabs, EmptyState, PageLoading, Pill } from "../portal/kit";
import "./styles/VerifyReward.css";
import { API_ORIGIN } from "../config/api";

const API_BASE = `${API_ORIGIN}/api`;
const STATUS_TONE = { active: "blue", used: "green", expired: "sand", cancelled: "red" };

const money = (amount) => `PKR ${Number(amount).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
const dateLabel = (date) => date
  ? new Date(date).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })
  : null;
const statusLabel = (status) => ({ active: "Ready to use", used: "Used", expired: "Expired", cancelled: "Cancelled" })[status] || "Unknown";
const rewardCost = (points) => points === 0 ? "Free to claim" : `${Number(points || 0).toLocaleString()} pts`;
const rewardBenefit = (benefit) => benefit?.kind === "percent" ? `${benefit.value}% off`
  : benefit?.kind === "amount" ? `${money(benefit.value)} off`
    : benefit?.kind === "item" ? `Free item: ${benefit.item}` : null;
const HISTORY_PAGE_SIZE = 20;

const VerifyReward = () => {
  const { token, user } = useContext(AuthContext);

  const [activeTab, setActiveTab] = useState("verify"); // verify | history

  // Verify state
  const [code, setCode] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [branchId, setBranchId] = useState("");
  const [dineIn, setDineIn] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lookup, setLookup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Stats
  const [stats, setStats] = useState(null);

  // History
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [historyError, setHistoryError] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE_SIZE);
  const [statsError, setStatsError] = useState(false);
  const codeInput = useRef(null);

  const isBrand = user?.role === "brand";

  const loadStats = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/engagement/brand/redeem-stats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setStats(res.data);
      setStatsError(false);
    } catch {
      setStatsError(true);
    }
  }, [token]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      const res = await axios.get(`${API_BASE}/engagement/brand/redemptions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setHistory(res.data?.items || []);
    } catch {
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isBrand && token) {
      loadStats();
      loadHistory();
    }
  }, [isBrand, token, loadStats, loadHistory]);

  const benefit = lookup?.redemption?.reward?.benefit;
  const voucher = lookup?.redemption?.reward?.voucher;
  const voucherReady = (!voucher?.branchIds?.length || !!branchId) && (!voucher?.dineInOnly || dineIn);
  const needsBill = benefit?.kind === "percent" || benefit?.kind === "amount" || voucher?.minimumOrder != null;
  const minimumOrder = benefit?.minBillAmount ?? voucher?.minimumOrder;
  const billNumber = Number(billAmount);
  const paisa = Math.round(billNumber * 100);
  const validBill = Number.isSafeInteger(paisa) && billNumber === paisa / 100 && paisa > 0 && paisa <= 100000000;
  const eligiblePaisa = benefit?.maxBillAmount != null ? Math.min(paisa, benefit.maxBillAmount * 100) : paisa;
  const belowMinimum = validBill && minimumOrder != null && paisa < minimumOrder * 100;
  const canUseBill = validBill && !belowMinimum;
  const discount = needsBill && canUseBill
    ? (benefit.kind === "percent" ? Math.min(Math.round(eligiblePaisa * benefit.value / 100), (benefit.maxDiscountAmount ?? Infinity) * 100) : benefit.kind === "amount" ? Math.min(paisa, benefit.value * 100) : 0) / 100
    : null;

  const handleLookup = useCallback(async (qr) => {
    if ((!qr && !code.trim()) || loading || actionLoading) return;
    setLoading(true);
    setError(null);
    setLookup(null);
    setBillAmount("");
    setSuccess(null);

    try {
      const res = await axios.post(
        `${API_BASE}/engagement/brand/redemptions/lookup`,
        qr ? { qr } : { code: code.trim().toUpperCase() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setBranchId("");
      setDineIn(false);
      setLookup(res.data);
    } catch (e) {
      const data = e?.response?.data;
      setError(data?.reason || data?.message || "lookup failed");
    } finally {
      setLoading(false);
    }
  }, [actionLoading, code, loading, token]);

  const scanVoucher = useCallback((qr) => { setScanning(false); handleLookup(qr); }, [handleLookup]);

  const handleUse = async () => {
    if (loading || actionLoading || !lookup?.valid || !lookup?.redemption?._id || !voucherReady || (needsBill && !canUseBill)) return;
    setActionLoading(true);
    setError(null);

    try {
      const res = await axios.post(
        `${API_BASE}/engagement/brand/redemptions/${lookup.redemption._id}/use`,
        { ...(needsBill ? { billAmount: billNumber } : {}), ...(voucher ? { branchId, dineIn } : {}), confirmation: lookup.confirmation },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSuccess({ ...res.data, rewardTitle: lookup.redemption.reward?.title });
      setCode("");
      setLookup(null);
      setBillAmount("");
      loadStats();
      loadHistory();
    } catch (e) {
      const data = e?.response?.data;
      setError(data?.message || "failed to mark as used");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReset = () => {
    setCode("");
    setBillAmount("");
    setLookup(null);
    setError(null);
    setSuccess(null);
    codeInput.current?.focus();
  };

  // ─── Filtered history ────────────────────────────────
  const filteredHistory = useMemo(() => {
    let list = history;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.code?.toLowerCase().includes(q) ||
          r.user?.name?.toLowerCase().includes(q) ||
          r.user?.rollNo?.toLowerCase().includes(q) ||
          r.user?.email?.toLowerCase().includes(q) ||
          r.rewardTitle?.toLowerCase().includes(q)
      );
    }

    if (statusFilter !== "all") {
      list = list.filter((r) => r.status === statusFilter);
    }

    return list;
  }, [history, searchQuery, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: history.length,
      active: 0,
      used: 0,
      expired: 0,
      cancelled: 0,
    };
    history.forEach((r) => {
      if (counts[r.status] !== undefined) counts[r.status]++;
    });
    return counts;
  }, [history]);

  const redemption = lookup?.redemption;
  const reward = redemption?.reward;
  const checkoutDue = discount === null ? null : (paisa - Math.round(discount * 100)) / 100;

  return (
    <div className="tdcp k-page verify-reward" data-screen="brand-reward">
      <header className="vr-hero">
        <Ico kind="gift" tone="yellow" size={56} />
        <div>
          <h1>Verify reward<span className="dot" aria-hidden="true">.</span></h1>
          <p>Check a student's reward code and confirm it when they use it.</p>
        </div>
      </header>

      {isBrand && stats && (
        <div className="k-stats vr-stats" role="group" aria-label="Reward totals">
          <StatCard icon="gift" tone="yellow" label="Total codes" value={stats.total} />
          <StatCard icon="clock" tone="blue" label="Active" value={stats.active} />
          <StatCard icon="check" tone="green" label="Used" value={stats.used} />
          <StatCard icon="alert" tone="sand" label="Expired" value={stats.expired} />
          <StatCard icon="coin" tone="purple" label="Points redeemed" value={(stats.pointsLiability || 0).toLocaleString()} />
        </div>
      )}

      {statsError && <div className="k-note vr-message" role="status">
        <span>Reward totals could not load.</span>
        <Button size="sm" variant="secondary" onClick={loadStats}>Retry totals</Button>
      </div>}

      {isBrand && (
        <Tabs label="reward sections" value={activeTab} onChange={(tab) => {
          setActiveTab(tab);
          if (tab === "history") loadHistory();
        }} tabs={[
          { id: "verify", label: "Check a code", icon: "ticket" },
          { id: "history", label: "Redemption history", icon: "clock", count: history.length || null },
        ]} />
      )}

      {activeTab === "verify" ? (
        <div className="vr-layout">
          <section className="k-card vr-panel" aria-labelledby="vr-check-title">
            <h2 id="vr-check-title">Check a reward code</h2>
            {scanning && <VoucherScanner onScan={scanVoucher} onClose={() => setScanning(false)} />}
            <Button type="button" icon="qr" onClick={() => setScanning(true)} disabled={loading || actionLoading}>Scan voucher QR</Button>
            <form className="vr-form" onSubmit={(event) => { event.preventDefault(); handleLookup(); }}>
              <Field label="Reward code" htmlFor="vr-reward-code">
                <Input id="vr-reward-code" ref={codeInput} className="vr-code-input" value={code}
                  onChange={(event) => {
                    setCode(event.target.value.toUpperCase());
                    setLookup(null);
                    setSuccess(null);
                    setError(null);
                  }}
                  placeholder="TDC-XXXX-XXXX" autoComplete="off" spellCheck={false} maxLength={14}
                  disabled={loading || actionLoading} />
              </Field>
              <Button type="submit" icon="search" loading={loading} disabled={!code.trim() || actionLoading}>Check code</Button>
            </form>

            {error && (
              <div className="k-note bad vr-message" role="alert">
                <span>{error}</span>
                <IconButton icon="close" label="Dismiss error" variant="ghost" size="sm" onClick={() => setError(null)} />
              </div>
            )}

            {success && (
              <div className="vr-success" role="status">
                <Ico kind="checkCircle" tone="green" size={38} />
                <div>
                  <h3>Reward marked as used</h3>
                  <p>{success.rewardTitle || "Reward"} / <span className="vr-mono">{success.redemption?.code}</span></p>
                  {success.redemption?.bill && <p>{money(success.redemption.bill.discountAmount)} off. <strong>{money(success.redemption.bill.amountDue)} due.</strong></p>}
                  <Button size="sm" variant="secondary" onClick={handleReset}>Check another code</Button>
                </div>
              </div>
            )}

            {lookup && (
              <section className="vr-result-panel" aria-labelledby="vr-result-title">
                <div className="vr-result-banner">
                  <Ico kind={lookup.valid ? "checkCircle" : "alert"} tone={lookup.valid ? "green" : "orange"} size={36} />
                  <div>
                    <h3 id="vr-result-title">{reward?.title || "Reward details"}</h3>
                    <p>{lookup.valid ? (rewardBenefit(benefit) || reward?.kind?.replace(/_/g, " ") || "Ready to use")
                      : `This code cannot be used${lookup.reason ? ` (${lookup.reason})` : ""}.`}</p>
                  </div>
                  <Pill tone={lookup.valid ? "green" : STATUS_TONE[redemption?.status] || "sand"}>{statusLabel(lookup.reason === "expired" ? "expired" : redemption?.status)}</Pill>
                </div>

                {redemption && (
                  <>
                    {!!reward?.description && <p className="vr-description">{reward.description}</p>}
                    <dl className="vr-details">
                      <div><dt>Student</dt><dd>{redemption.user?.name || "Student"}{redemption.user?.rollNo && <small>{redemption.user.rollNo}</small>}</dd></div>
                      <div><dt>Reward code</dt><dd className="vr-mono">{redemption.code}</dd></div>
                      <div><dt>Issued for</dt><dd>{reward?.brand || "Any participating brand"}</dd></div>
                      <div><dt>Expires</dt><dd>{dateLabel(redemption.expiresAt) || "Unknown"}</dd></div>
                      <div><dt>Claim cost</dt><dd>{rewardCost(redemption.costPoints)}</dd></div>
                    </dl>
                  </>
                )}

                {!!lookup.redemption?.reward?.terms && <p>{lookup.redemption.reward.terms}</p>}
                {lookup.valid && voucher && (
                  <section className="vr-bill" aria-label="Voucher rules">
                    <p>Apply this voucher by itself.</p>
                    {!!voucher.weekdays?.length && <p>Valid days {voucher.weekdays.map(day => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]).join(", ")}</p>}
                    {!!voucher.startTime && <p>{voucher.startTime}?{voucher.endTime} Pakistan time</p>}
                    {!!voucher.branchIds?.length && (
                      <Field label="Redemption branch" htmlFor="vr-voucher-branch">
                        <Select id="vr-voucher-branch" value={branchId} onChange={event => setBranchId(event.target.value)}>
                          <option value="">Choose a branch</option>
                          {(voucher.branches || []).map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}
                        </Select>
                      </Field>
                    )}
                    {voucher.dineInOnly && <Checkbox checked={dineIn} onChange={event => setDineIn(event.target.checked)} label="I confirm this is a dine-in order" />}
                  </section>
                )}
                {lookup.valid && needsBill && (
                  <section className="vr-bill" aria-labelledby="vr-bill-title">
                    <h3 id="vr-bill-title">Bill breakdown</h3>
                    <Field label="Original bill (PKR)" htmlFor="vr-bill" hint={minimumOrder != null
                    ? `Minimum order: ${money(minimumOrder)}.`
                    : benefit.maxBillAmount != null
                    ? `The discount applies to the first ${money(benefit.maxBillAmount)} of this bill.`
                    : "Enter the amount before applying this reward."}>
                      <Input id="vr-bill" type="number" min="0.01" max="1000000" step="0.01" value={billAmount}
                        placeholder="0.00" disabled={actionLoading} onChange={(event) => setBillAmount(event.target.value)} />
                    </Field>
                    {benefit.maxDiscountAmount != null && <p>Maximum discount {money(benefit.maxDiscountAmount)}</p>}
                    {belowMinimum && <p role="alert">This bill is below the reward minimum of {money(minimumOrder)}.</p>}
                    <dl className="vr-bill-totals">
                      <div><dt>Reward discount</dt><dd>{discount === null ? (belowMinimum ? "Below minimum" : "Enter bill") : money(discount)}</dd></div>
                      <div><dt>Amount due</dt><dd>{checkoutDue === null ? (belowMinimum ? "Below minimum" : "Enter bill") : money(checkoutDue)}</dd></div>
                    </dl>
                  </section>
                )}

                <div className="vr-actions">
                  <Button variant="secondary" disabled={actionLoading} onClick={handleReset}>{lookup.valid ? "Clear code" : "Try another code"}</Button>
                  {lookup.valid && (
                    <Button icon="check" onClick={handleUse} loading={actionLoading} disabled={!voucherReady || (needsBill && !canUseBill)}>Mark as used</Button>
                  )}
                </div>
              </section>
            )}
          </section>

          <aside className="k-card vr-panel vr-help" aria-labelledby="vr-help-title">
            <Ico kind="ticket" tone="purple" size={40} />
            <h2 id="vr-help-title">At the counter</h2>
            <ol>
              <li>Ask the student to open <strong>Rewards / My rewards</strong> in the tdc app.</li>
              <li>Check the code and review the reward details. Enter the original bill for a discount reward.</li>
              <li>Give the reward, then select <strong>Mark as used</strong>.</li>
            </ol>
          </aside>
        </div>
      ) : (
        <section className="k-card vr-panel" aria-labelledby="vr-history-title" aria-busy={historyLoading}>
          <div className="vr-history-head">
            <div><h2 id="vr-history-title">Redemption history</h2><p>{filteredHistory.length.toLocaleString()} matching {filteredHistory.length === 1 ? "code" : "codes"}</p></div>
            <Button size="sm" variant="secondary" icon="refresh" onClick={loadHistory} disabled={historyLoading}>Refresh</Button>
          </div>
          <div className="vr-history-filters">
            <SearchInput aria-label="Search history" value={searchQuery} placeholder="Search code, student or reward"
              onChange={(event) => { setSearchQuery(event.target.value); setHistoryLimit(HISTORY_PAGE_SIZE); }} />
            <Segmented label="filter by status" value={statusFilter} onChange={(status) => { setStatusFilter(status); setHistoryLimit(HISTORY_PAGE_SIZE); }}
              options={["all", "active", "used", "expired", "cancelled"].map(st => ({
                value: st, label: st === "all" ? "All" : statusLabel(st), count: statusCounts[st],
              }))} />
          </div>
          {historyError && <div className="k-note bad vr-message" role="alert"><span>Redemption history could not load.</span><Button size="sm" variant="secondary" onClick={loadHistory}>Retry</Button></div>}
          {historyLoading && history.length === 0 ? <PageLoading label="Loading redemptions..." minHeight={120} /> : filteredHistory.length > 0 ? (
            <ul className="vr-history-list">
              {filteredHistory.slice(0, historyLimit).map(item => (
                <li key={item._id} className="vr-history-row">
                  <div><b>{item.rewardTitle || "Reward"}</b><span className="vr-mono">{item.code}</span></div>
                  <div><b>{item.user?.name || "Student"}</b><span>{item.user?.rollNo || rewardCost(item.costPoints)}</span></div>
                  <div><span>Issued {dateLabel(item.createdAt) || "Unknown"}</span>
                    {item.bill?.discountAmount != null && <span>{money(item.bill.discountAmount)} off / {money(item.bill.amountDue)} due</span>}
                  </div>
                  <Pill tone={STATUS_TONE[item.status] || "sand"}>{statusLabel(item.status)}</Pill>
                </li>
              ))}
            </ul>
          ) : !historyError && (
            <EmptyState icon="clock" tone="purple" title={history.length ? "No matching codes" : "No redemption history yet"}
              text={history.length ? "Try another search or status." : "Reward codes will appear here as students claim and use them."} />
          )}
          {filteredHistory.length > historyLimit && <Button variant="secondary" onClick={() => setHistoryLimit(limit => limit + HISTORY_PAGE_SIZE)}>Show more codes</Button>}
        </section>
      )}
    </div>
  );
};

export default VerifyReward;
