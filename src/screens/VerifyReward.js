// src/pages/VerifyReward.jsx
// Brand-side reward verification (design/portal/BrReward).
// Layout: Header, stats (always visible), tabs (verify/history), content.
// Rule: brand-locked codes only work at that brand · platform-wide codes work anywhere.

import React, { useState, useContext, useEffect, useMemo, useCallback, useRef } from "react";
import { AuthContext } from "../context/AuthContext";
import axios from "axios";
import Ico from "../portal/Ico";
import BrandVoucherOverview from "./BrandVoucherOverview";
import VoucherCounterQr from "./VoucherCounterQr";
import { Button, Field, IconButton, Input, Select, Checkbox, SearchInput, Segmented, StatCard, Tabs, EmptyState, PageLoading, Pill } from "../portal/kit";
import "./styles/VerifyReward.css";
import { API_ORIGIN } from "../config/api";
import { rewardRedeemsBy } from "../portal/redeemMethod";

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
    : benefit?.kind === "item" ? `Free item: ${benefit.item}`
      : benefit?.kind === "bogo" ? `Buy ${benefit.buyQty}, get ${benefit.getQty} free: ${benefit.item}`
        : benefit?.kind === "combo" ? `${benefit.item || "Combo"} for ${money(benefit.value)}`
          : benefit?.kind === "cashback" ? `${benefit.value} Crew Points cashback` : benefit?.item || null;
const HISTORY_PAGE_SIZE = 20;

const VerifyReward = () => {
  const { token, user } = useContext(AuthContext);

  const [activeTab, setActiveTab] = useState("verify"); // verify | history

  // Verify state
  const [code, setCode] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [branchId, setBranchId] = useState("");
  const [dineIn, setDineIn] = useState(false);
  const [basket, setBasket] = useState({});
  const setBasketField = (field, value) => setBasket(previous => ({ ...previous, [field]: value }));
  const [showCounter, setShowCounter] = useState(false);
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
  const qrVoucher = voucher?.version === 2;
  const scopedItems = qrVoucher && !!(voucher.eligibleItems?.length || voucher.excludedItems?.length);
  const measuredOffer = ["combo", "bogo"].includes(benefit?.kind);
  const monetary = measuredOffer || ["percent", "amount"].includes(benefit?.kind);
  const needsSubtotal = measuredOffer || (scopedItems && monetary);
  const needsConfirmation = qrVoucher && ["item", "upgrade", "entry", "custom"].includes(benefit?.kind);
  const voucherReady = (!voucher?.branchIds?.length || !!branchId) && (!voucher?.dineInOnly || dineIn || basket.orderMode === "dine_in") &&
    (!voucher?.orderModes?.length || voucher.orderModes.includes(basket.orderMode)) &&
    (!(scopedItems || measuredOffer) || basket.itemsConfirmed) && (!needsConfirmation || basket.fulfilled);
  const needsBill = monetary || voucher?.minimumOrder != null;
  const minimumOrder = benefit?.minBillAmount ?? voucher?.minimumOrder;
  const billNumber = Number(billAmount);
  const paisa = Math.round(billNumber * 100);
  const validBill = Number.isSafeInteger(paisa) && billNumber === paisa / 100 && paisa > 0 && paisa <= 100000000;
  const subtotal = needsSubtotal ? Number(basket.eligibleSubtotal) : billNumber;
  const subtotalPaisa = Math.round(subtotal * 100);
  const eligiblePaisa = benefit?.maxBillAmount != null ? Math.min(subtotalPaisa, benefit.maxBillAmount * 100) : subtotalPaisa;
  const belowMinimum = validBill && minimumOrder != null && paisa < minimumOrder * 100;
  const freeValue = Number(basket.freeItemsTotal);
  const quantity = Number(basket.itemQuantity);
  const validSubtotal = !needsSubtotal || (subtotal > 0 && subtotal <= billNumber && subtotal === subtotalPaisa / 100);
  const validOffer = benefit?.kind === "combo" ? subtotal > benefit.value
    : benefit?.kind !== "bogo" || (Number.isSafeInteger(quantity) && quantity >= benefit.buyQty + benefit.getQty && freeValue > 0 && freeValue <= subtotal);
  const canUseBill = validBill && !belowMinimum && validSubtotal && validOffer;
  const cap = (benefit?.maxDiscountAmount ?? Infinity) * 100;
  let discount = null;
  if (needsBill && canUseBill) {
    switch (benefit?.kind) {
      case "percent": discount = Math.min(Math.round(eligiblePaisa * benefit.value / 100), cap) / 100; break;
      case "amount": discount = Math.min(eligiblePaisa, benefit.value * 100) / 100; break;
      case "combo": discount = Math.min(eligiblePaisa - benefit.value * 100, cap) / 100; break;
      case "bogo": discount = Math.min(Math.round(freeValue * 100), cap) / 100; break;
      default: discount = 0;
    }
  }

  const regularDiscount = discount !== null && basket.applyRegularDiscount && voucher?.regularDiscountPercent
    ? Math.min(paisa - Math.round(discount * 100), Math.round(paisa * voucher.regularDiscountPercent / 100)) / 100 : 0;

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
      setBasket({});
      setLookup(res.data);
    } catch (e) {
      const data = e?.response?.data;
      setError(data?.reason || data?.message || "lookup failed");
    } finally {
      setLoading(false);
    }
  }, [actionLoading, code, loading, token]);


  const receiveCounterScan = useCallback(qr => { setShowCounter(false); handleLookup(qr); }, [handleLookup]);

  const handleUse = async () => {
    if (loading || actionLoading || !lookup?.valid || !lookup?.redemption?._id || !voucherReady || (needsBill && !canUseBill)) return;
    setActionLoading(true);
    setError(null);

    try {
      const res = await axios.post(
        `${API_BASE}/engagement/brand/redemptions/${lookup.redemption._id}/use`,
        { ...(needsBill ? { billAmount: billNumber } : {}), ...(voucher ? { branchId, dineIn, orderMode: basket.orderMode, applyRegularDiscount: basket.applyRegularDiscount, itemsConfirmed: basket.itemsConfirmed, fulfilled: basket.fulfilled,
          ...(needsSubtotal ? { eligibleSubtotal: subtotal } : {}),
          ...(benefit?.kind === "bogo" ? { freeItemsTotal: freeValue, itemQuantity: quantity } : {}),
        } : {}), confirmation: lookup.confirmation },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSuccess({ ...res.data, rewardTitle: lookup.redemption.reward?.title, platformWide: !!lookup.redemption.reward?.platformWide });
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
          r.user?.university?.toLowerCase().includes(q) ||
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
  const checkoutDue = discount === null ? null : (paisa - Math.round((discount + regularDiscount) * 100)) / 100;

  return (
    <div className="tdcp k-page verify-reward" data-screen="brand-reward">
      <header className="vr-hero">
        <Ico kind="gift" tone="yellow" size={56} />
        <div>
          <h1>Verify reward<span className="dot" aria-hidden="true">.</span></h1>
          <p>Review vouchers presented at your counter and confirm them when applied to the bill.</p>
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
          { id: "verify", label: "Redeem", icon: "ticket" },
          { id: "campaigns", label: "Voucher campaigns", icon: "gift" },
          { id: "history", label: "Redemption history", icon: "clock", count: history.length || null },
        ]} />
      )}

      {activeTab === "campaigns" && isBrand ? <BrandVoucherOverview token={token} /> : activeTab === "verify" ? (
        <div className="vr-layout">
          <section className="k-card vr-panel" aria-labelledby="vr-check-title">
            <div className="vr-section-heading">
              <h2 id="vr-check-title">Start a redemption</h2>
              <p>Show your counter QR and wait for the student to scan it.</p>
            </div>
            {showCounter && <VoucherCounterQr token={token} onScan={receiveCounterScan} onClose={() => setShowCounter(false)} />}
            <div className="vr-qr-option vr-qr-primary">
              <Ico kind="qr" tone="yellow" size={34} />
              <h3>Student scans your QR</h3>
              <p>They open My rewards, select their reward, and tap Scan brand counter QR. Review it here before confirming. Rewards that redeem by promo code can be typed in instead.</p>
              <Button type="button" onClick={() => setShowCounter(true)} disabled={loading || actionLoading}>Show counter QR</Button>
            </div>
            <details className="vr-legacy" open={code ? true : undefined}>
              <summary>Enter a legacy reward code</summary>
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
            </details>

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
                  <h3>Redemption confirmed</h3>
                  <p>{success.rewardTitle || "Reward"}{success.redemption?.code && <> / <span className="vr-mono">{success.redemption.code}</span></>}</p>
                  {success.platformWide && <p className="k-hint">Platform-wide reward: any partner brand can accept it.</p>}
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
                    {!!reward && <p className="k-hint">{rewardRedeemsBy(reward)}{reward.platformWide ? " · Platform-wide reward" : ""}</p>}
                    <p>{lookup.valid ? (rewardBenefit(benefit) || "Ready to use")
                      : `This code cannot be used${lookup.reason ? ` (${lookup.reason})` : ""}.`}</p>
                  </div>
                  <Pill tone={lookup.valid ? "green" : STATUS_TONE[redemption?.status] || "sand"}>{statusLabel(lookup.reason === "expired" ? "expired" : redemption?.status)}</Pill>
                </div>

                {redemption && (
                  <>
                    {!!reward?.description && <p className="vr-description">{reward.description}</p>}
                    <dl className="vr-details">
                      <div><dt>Student</dt><dd>{redemption.user?.name || "Student"}{redemption.user?.university && <small>{redemption.user.university}</small>}</dd></div>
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
                    {voucher.regularDiscountPercent ? <Checkbox checked={!!basket.applyRegularDiscount}
                      onChange={event => setBasketField("applyRegularDiscount", event.target.checked)}
                      label={`Also apply the agreed ${voucher.regularDiscountPercent}% regular counter discount`} />
                      : <p>Apply this voucher by itself.</p>}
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
                    {!!voucher.eligibleItems?.length && <p>Eligible items or categories: {voucher.eligibleItems.join(", ")}</p>}
                    {!!voucher.excludedItems?.length && <p>Excluded items or categories: {voucher.excludedItems.join(", ")}</p>}
                    {(scopedItems || measuredOffer) && <Checkbox checked={!!basket.itemsConfirmed} onChange={event => setBasketField("itemsConfirmed", event.target.checked)}
                      label="I confirm the eligible items and exclusions against the order" />}
                    {needsConfirmation && <Checkbox checked={!!basket.fulfilled} onChange={event => setBasketField("fulfilled", event.target.checked)}
                      label="I confirm the promised item, upgrade or entry was provided" />}
                    {!!voucher.orderModes?.length && (
                      <Field label="Order type" htmlFor="vr-voucher-order-mode">
                        <Select id="vr-voucher-order-mode" value={basket.orderMode || ""} onChange={event => setBasketField("orderMode", event.target.value)}>
                          <option value="">Choose order type</option>
                          {voucher.orderModes.map(mode => <option key={mode} value={mode}>{{ dine_in: "Dine-in", takeaway: "Takeaway", delivery: "Delivery" }[mode]}</option>)}
                        </Select>
                      </Field>
                    )}
                    {voucher.dineInOnly && !voucher.orderModes?.length && <Checkbox checked={dineIn} onChange={event => setDineIn(event.target.checked)} label="I confirm this is a dine-in order" />}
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
                    {needsSubtotal && <Field label="Eligible subtotal (PKR)" htmlFor="vr-voucher-subtotal">
                      <Input id="vr-voucher-subtotal" type="number" min="0.01" step="0.01" value={basket.eligibleSubtotal || ""} onChange={event => setBasketField("eligibleSubtotal", event.target.value)} />
                    </Field>}
                    {benefit?.kind === "bogo" && <>
                      <Field label="Eligible quantity, including free items" htmlFor="vr-voucher-quantity">
                        <Input id="vr-voucher-quantity" type="number" min={benefit.buyQty + benefit.getQty} step={1} value={basket.itemQuantity || ""} onChange={event => setBasketField("itemQuantity", event.target.value)} />
                      </Field>
                      <Field label="Total price of the free items (PKR)" htmlFor="vr-voucher-free-items">
                        <Input id="vr-voucher-free-items" type="number" min="0.01" step="0.01" value={basket.freeItemsTotal || ""} onChange={event => setBasketField("freeItemsTotal", event.target.value)} />
                      </Field>
                    </>}
                    <dl className="vr-bill-totals">
                      <div><dt>Reward discount</dt><dd>{discount === null ? (belowMinimum ? "Below minimum" : "Enter bill") : money(discount)}</dd></div>
                      {regularDiscount > 0 && <div><dt>Regular discount</dt><dd>{money(regularDiscount)}</dd></div>}
                      <div><dt>Amount due</dt><dd>{checkoutDue === null ? (belowMinimum ? "Below minimum" : "Enter bill") : money(checkoutDue)}</dd></div>
                    </dl>
                  </section>
                )}

                <div className="vr-actions">
                  <Button variant="secondary" disabled={actionLoading} onClick={handleReset}>{lookup.valid ? "Clear code" : "Try another code"}</Button>
                  {lookup.valid && (
                    <Button icon="check" onClick={handleUse} loading={actionLoading} disabled={!voucherReady || (needsBill && !canUseBill)}>Confirm redemption</Button>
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
              <li>Show your counter QR for the student to scan, or type the code they show you: each reward says how it redeems. Either way you get the same review.</li>
              <li>Review the reward details and enter the original bill for a discount reward.</li>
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
                  <div><b>{item.user?.name || "Student"}</b><span>{item.user?.university || rewardCost(item.costPoints)}</span></div>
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
