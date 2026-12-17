// BrandLoyalty.js: the brand's loyalty program (FLAG_LOYALTY_V2). Tiers by verified visit (default
// visits 1-5 = 15%, visit 6 onward = 25%) or a stamp card (1 to 10 visits = % off, PKR off or a free item, on top of
// the offer or replacing it), which offers and branches count, the dates it runs, and the numbers. No fixed cap: only
// a maximum tdc sets for the brand (shown when there is one).
// Flow: save a draft -> preview the card students will see -> publish -> pause or edit -> end (final).
// A visit counts only when the brand confirms the bill (verify student / promo confirm, or a paid order
// on the connected store); claims and QR codes never do.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import Ico from "../portal/Ico";
import { PageLoading, Button, IconButton, Field, Input, Textarea, Dropdown, DateInput, Modal, PageHeader, Segmented, Select, StatCard, EmptyState, Pill, Facts, Tabs, Checkbox, toast, confirmDialog } from "../portal/kit";
import { loyaltyWarnings } from "../portal/loyaltyWarnings";
import LoyaltyMembers from "../portal/LoyaltyMembers";
import LoyaltyPreview, { ruleText, StampPreview, rewardLabelOf } from "../portal/LoyaltyPreview";
import loyaltyApi from "../services/loyaltyApi";
import api from "../services/api";
import useFlagsMe from "../portal/useFlagsMe";
import "./styles/BrandPortal.css";
import "./styles/BrandLoyalty.css";

const DEFAULT_TIERS = [
  { name: "Member", minVisit: 1, maxVisit: 5, discountPct: 15 },
  { name: "Regular", minVisit: 6, maxVisit: null, discountPct: 25 },
];
const blankForm = () => ({
  tiers: DEFAULT_TIERS.map((t) => ({ ...t })),
  maxVisitsPerDay: 1,
  resetMonths: 12,
  terms: "",
  eligibleOfferIds: [],
  branchIds: [],
  startDate: "",
  endDate: "",
  mode: "tiers",
  reward: { visitsNeeded: 5, kind: "item", value: "", item: "", maxPerStudent: "", maxPerMonth: "", combine: "stack", expiryDays: 60 },
  boxVisits: false, // fix/loyalty-boxes (D6): Surprise Box pickups count as visits
});
const QUICK_VISITS = [1, 2, 3, 5, 10];
export const MIN_VISITS = 1;
export const MAX_VISITS = 10;
// the discount on a bill, as the verify screen applies it (the server's services/loyalty.js breakdownOf)
export function exampleBill({ bill = 1000, offerPct = 0, reward, combine = "stack" }) {
  const offer = Math.round((bill * offerPct) / 100);
  const r = reward.kind === "percent" ? Math.round((bill * (Number(reward.value) || 0)) / 100) : reward.kind === "amount" ? Math.min(Number(reward.value) || 0, bill) : 0;
  if (reward.kind === "item") return { total: offer, pay: bill - offer };
  const total = combine === "replace" ? Math.max(offer, r) : Math.min(bill, offer + r);
  return { total, pay: bill - total };
}

// keep tiers contiguous: each tier starts right after the previous one ends, the last has no end
const chain = (tiers) => {
  const out = tiers.map((t) => ({ ...t }));
  out.forEach((t, i) => {
    t.minVisit = i === 0 ? 1 : (Number(out[i - 1].maxVisit) || out[i - 1].minVisit) + 1;
    if (i === out.length - 1) t.maxVisit = null;
    else if (t.maxVisit == null || Number(t.maxVisit) < t.minVisit) t.maxVisit = t.minVisit;
  });
  return out;
};

// dates: the brand picks days; the program starts at the start of the first and ends at the end of the last (local time)
const pad = (n) => String(n).padStart(2, "0");
export const toDay = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const startOfDay = (day) => (day ? new Date(`${day}T00:00:00`).toISOString() : null);
const endOfDay = (day) => (day ? new Date(`${day}T23:59:59.999`).toISOString() : null);

// what the brand sees as the program's state, including dates
export function phaseOf(p, now = new Date()) {
  if (!p) return { key: "none", label: "not set up", tone: "sand" };
  if (p.status === "ended") return { key: "ended", label: "ended", tone: "sand" };
  if (p.status === "paused") return { key: "paused", label: "paused", tone: "sand" };
  if (p.status === "draft") return { key: "draft", label: "draft", tone: "sand" };
  if (p.startsAt && new Date(p.startsAt) > now) return { key: "scheduled", label: "scheduled", tone: "blue" };
  if (p.endsAt && new Date(p.endsAt) < now) return { key: "finished", label: "past its end date", tone: "orange" };
  return { key: "on", label: "on", tone: "green" };
}

export default function BrandLoyalty() {
  const { offers = [], brandName = "" } = useOutletContext() || {};
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [program, setProgram] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [branches, setBranches] = useState([]);
  const [stats, setStats] = useState(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewVisits, setPreviewVisits] = useState("0");
  const [tab, setTab] = useState("program"); // program | members
  const loadMembers = useCallback((filter) => loyaltyApi.members(filter), []);
  const loadMembersCsv = useCallback((filter) => loyaltyApi.membersCsv(filter), []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const flags = await loyaltyApi.flagsMe().catch(() => ({}));
      setEnabled(!!flags.loyaltyV2);
      if (!flags.loyaltyV2) return;
      const [p, a, b] = await Promise.all([
        loyaltyApi.myProgram(),
        loyaltyApi.analytics().catch(() => null),
        api.get("/branches/my-branches").then((r) => r.data?.branches || []).catch(() => []),
      ]);
      setProgram(p);
      setStats(a);
      setBranches(b);
      if (p) {
        setForm({
          tiers: p.tiers.map((t) => ({ name: t.name, minVisit: t.minVisit, maxVisit: t.maxVisit, discountPct: t.discountPct })),
          maxVisitsPerDay: p.maxVisitsPerDay,
          resetMonths: p.resetMonths,
          terms: p.terms || "",
          eligibleOfferIds: p.eligibleOfferIds || [],
          branchIds: p.branchIds || [],
          mode: p.mode === "reward" ? "reward" : "tiers",
          reward: p.reward ? { visitsNeeded: p.reward.visitsNeeded, kind: p.reward.kind, value: p.reward.value ?? "", item: p.reward.item || "", maxPerStudent: p.reward.maxPerStudent ?? "", maxPerMonth: p.reward.maxPerMonth ?? "", combine: p.reward.combine === "replace" ? "replace" : "stack", expiryDays: p.reward.expiryDays ?? 60 } : blankForm().reward,
          startDate: toDay(p.startsAt),
          endDate: toDay(p.endsAt),
          boxVisits: !!p.boxVisits,
        });
      }
    } catch (err) {
      toast(err.message || "couldn't load your loyalty program", "bad");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // the flag changed on the server while the page was open (seen on focus): load again
  const liveFlags = useFlagsMe();
  useEffect(() => {
    if (liveFlags && !loading && !!liveFlags.loyaltyV2 !== enabled) load();
  }, [liveFlags]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTier = (i, key, value) => setForm((f) => ({ ...f, tiers: chain(f.tiers.map((t, j) => (j === i ? { ...t, [key]: value } : t))) }));
  const addTier = () => setForm((f) => {
    const tiers = f.tiers.map((t) => ({ ...t }));
    const last = tiers[tiers.length - 1];
    last.maxVisit = last.minVisit + 4;
    tiers.push({ name: `Tier ${tiers.length + 1}`, minVisit: last.maxVisit + 1, maxVisit: null, discountPct: Math.min(Number(last.discountPct) + 5, 100) });
    return { ...f, tiers: chain(tiers) };
  });
  const removeTier = (i) => setForm((f) => ({ ...f, tiers: chain(f.tiers.filter((_, j) => j !== i)) }));

  const offerOptions = useMemo(() => offers.map((o) => ({ value: String(o._id), label: `${o.title || "offer"} · ${o.discountPercentage || 0}%` })), [offers]);
  const branchOptions = useMemo(() => branches.map((b) => ({ value: String(b._id), label: b.name + (b.city ? ` · ${b.city}` : "") })), [branches]);
  // the only cap: a maximum tdc set for this brand (none by default)
  const adminCap = program?.adminMaxDiscountPct ?? null;
  const cap = adminCap ?? 100;

  const tiersForSave = () => form.tiers.map((t) => ({ name: t.name, minVisit: Number(t.minVisit), maxVisit: t.maxVisit == null ? null : Number(t.maxVisit), discountPct: Number(t.discountPct) }));
  const body = () => ({
    tiers: tiersForSave(),
    maxVisitsPerDay: Number(form.maxVisitsPerDay),
    resetMonths: Number(form.resetMonths),
    terms: form.terms,
    eligibleOfferIds: form.eligibleOfferIds,
    branchIds: form.branchIds,
    mode: form.mode,
    ...(form.mode === "reward" ? { reward: {
      visitsNeeded: Number(form.reward.visitsNeeded), kind: form.reward.kind, combine: form.reward.combine === "replace" ? "replace" : "stack",
      ...(form.reward.kind === "item" ? { item: form.reward.item.trim() } : { value: Number(form.reward.value) }),
      maxPerStudent: form.reward.maxPerStudent === "" ? null : Number(form.reward.maxPerStudent),
      maxPerMonth: form.reward.maxPerMonth === "" ? null : Number(form.reward.maxPerMonth),
      expiryDays: form.reward.expiryDays === "" ? null : Number(form.reward.expiryDays),
    } } : {}),
    boxVisits: !!form.boxVisits,
    startsAt: startOfDay(form.startDate),
    endsAt: endOfDay(form.endDate),
  });

  const dateError = form.startDate && form.endDate && form.endDate < form.startDate ? "the end date must be on or after the start date" : null;
  const endInPast = form.endDate && new Date(endOfDay(form.endDate)) < new Date();
  const tierError = form.mode === "tiers" && form.tiers.some((t) => Number(t.discountPct) > cap);
  // reward mode: visits 1-10; % 1-100 (within tdc's maximum, if one is set), PKR a whole amount, or a named item
  const rw = form.reward;
  const rewardError = form.mode !== "reward" ? null
    : !(Number.isInteger(Number(rw.visitsNeeded)) && rw.visitsNeeded >= MIN_VISITS && rw.visitsNeeded <= MAX_VISITS) ? `visits needed: ${MIN_VISITS} to ${MAX_VISITS}`
      : rw.kind === "percent" && !(Number(rw.value) >= 1 && Number(rw.value) <= cap) ? `% off: 1 to ${cap}`
        : rw.kind === "amount" && !(Number.isInteger(Number(rw.value)) && Number(rw.value) >= 1) ? "PKR off: a whole amount"
          : rw.kind === "item" && rw.item.trim().length < 2 ? "name the free item"
            : rw.expiryDays !== "" && !(Number.isInteger(Number(rw.expiryDays)) && (Number(rw.expiryDays) === 0 || (Number(rw.expiryDays) >= 7 && Number(rw.expiryDays) <= 365))) ? "use within: 7 to 365 days, or 0 for no end"
              : null;
  const setReward = (k, v) => setForm((f) => ({ ...f, reward: { ...f.reward, [k]: v } }));
  const invalid = !!dateError || tierError || !!rewardError;

  const save = async (status) => {
    if (invalid && status !== "paused" && status !== "ended") { toast("fix the highlighted fields first", "bad"); return false; }
    setSaving(true);
    try {
      // pausing or ending changes only the status; the rest is saved with "save changes" or "publish"
      const payload = status === "paused" || status === "ended" ? { status } : { ...body(), ...(status ? { status } : {}) };
      const next = program
        ? await loyaltyApi.updateProgram(program.id, { ...payload, version: program.version })
        : await loyaltyApi.createProgram(payload);
      toast(
        status === "active" ? (form.startDate && new Date(startOfDay(form.startDate)) > new Date() ? "published: visits start counting on the start date" : "published: verified visits now count")
          : status === "paused" ? "loyalty paused: visits stop counting"
            : status === "ended" ? "loyalty ended: visits no longer count"
              : program ? "changes saved" : "saved as a draft",
        "ok"
      );
      setProgram(next);
      await load();
      return true;
    } catch (err) {
      toast(err.message, "bad");
      if (err.code === "VERSION_CONFLICT") load();
      return false;
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (await save("active")) setPreview(false);
  };
  const endProgram = async () => {
    const ok = await confirmDialog(
      "Students stop earning visits and discounts from this program right away. Visits already counted stay in your numbers. Ending is final for this program.",
      { title: "end your loyalty program?", confirmLabel: "end program" }
    );
    if (ok) await save("ended");
  };

  const restart = async () => {
    const ok = await confirmDialog(
      "This makes a new draft of your program with the same rules. Every student starts again from 0 visits: visits from before the end never count again. Nothing is live until you publish.",
      { title: "restart your loyalty program?", confirmLabel: "restart as a draft", danger: false }
    );
    if (!ok) return;
    setSaving(true);
    try {
      const next = await loyaltyApi.restartProgram(program.id, { version: program.version });
      setProgram(next);
      toast("restarted as a draft: preview it, then publish", "ok");
      await load();
    } catch (err) {
      toast(err.message, "bad");
      if (err.code === "VERSION_CONFLICT") load();
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading />;
  if (!enabled) {
    return (
      <div className="tdcp k-page" data-screen="brand-loyalty">
        <EmptyState icon="star" tone="yellow" title="loyalty is coming soon" text="repeat-visit rewards for your regulars. tdc switches it on for pilot brands first." />
      </div>
    );
  }

  const phase = phaseOf(program);
  const ended = phase.key === "ended";
  const live = program?.status === "active";
  const previewProps = {
    brandName,
    tiers: tiersForSave(),
    maxVisitsPerDay: form.maxVisitsPerDay,
    resetMonths: form.resetMonths,
    terms: form.terms,
    startsAt: startOfDay(form.startDate),
    endsAt: endOfDay(form.endDate),
    visits: Math.max(0, Number(previewVisits) || 0),
  };

  return (
    <div className="tdcp k-page bly-page" data-screen="brand-loyalty">
      <PageHeader title="Loyalty" sub="Set up rewards for repeat visits and see how students use your program." />
      <section className="bly-banner" aria-label="Program status">
        <Ico kind="star" tone="yellow" size={46} />
        <div className="bly-banner-copy">
          <h2>{form.mode === "reward" ? "Stamp card program" : "Tiered discounts"}</h2>
          <p>Visits count when you confirm a bill or a connected-store order is paid.</p>
        </div>
        <Pill tone={phase.tone} dot>{phase.key === "on" ? "Live" : phase.label}</Pill>
      </section>
      {program && <Tabs label="loyalty" value={tab} onChange={setTab} tabs={[{ id: "program", label: "Program setup" }, { id: "members", label: "Members" }]} />}
      {program && tab === "members" ? (
        <LoyaltyMembers load={loadMembers} loadCsv={loadMembersCsv} />
      ) : (<>
      {stats?.program && (
        <div className="k-stats bly-stats" aria-label="Loyalty activity">
          <StatCard label="verified visits" value={stats.verifiedVisits} icon="check" tone="green" />
          <StatCard label="members" value={stats.members} sub="students with a counted visit" icon="users" tone="blue" />
          <StatCard label="repeat customers" value={stats.repeatCustomers} sub="2 or more visits" icon="star" tone="yellow" />
          <StatCard label="reversals" value={stats.reversals} sub="refunds and corrections" icon="receipt" tone="coral" />
          {stats.rewards && <StatCard label="rewards" value={stats.rewards.earned} sub={`${stats.rewards.used} used · ${stats.rewards.waiting} waiting`} icon="gift" tone="purple" />}
        </div>
      )}

      {ended && (
        <section className="k-card pad" aria-label="program ended">
          <div className="k-card-head">
            <Ico kind="info" tone="sand" size={36} />
            <h3>this program has ended</h3>
          </div>
          <p className="k-hint">visits no longer count and students get your offer's usual discount. the visits already counted stay in your numbers below.</p>
          <p className="k-hint">restarting makes a new draft of this program (same rules, no dates). every student starts again from 0 visits; visits from before never count again.</p>
          <Button icon="refresh" loading={saving} onClick={restart}>restart as a new draft</Button>
        </section>
      )}

      <div className="bly-workspace">
      <fieldset disabled={ended} className="bly-editor">
        <section className="k-card pad" aria-label="how students are rewarded">
          <div className="k-card-head">
            <Ico kind="gift" tone="purple" size={36} />
            <h3>Choose a program type</h3>
          </div>
          <Segmented label="loyalty type" value={form.mode} onChange={(v) => setForm((f) => ({ ...f, mode: v }))} options={[{ value: "tiers", label: "Tiered discounts" }, { value: "reward", label: "Stamp card" }]} />
          <p className="k-hint">{form.mode === "tiers" ? "each visit's discount depends on how many verified visits the student has." : "every visit gets your offer's usual discount and a stamp; a full card earns a reward. after the reward is used, the card starts again."}</p>
        </section>

        {form.mode === "reward" && (
          <section className="k-card pad" aria-label="stamp card">
            <div className="k-card-head">
              <Ico kind="star" tone="yellow" size={36} />
              <h3>stamp card</h3>
            </div>
            <Field label="visits for a reward" htmlFor="rw-n" hint={`quick picks, or any number from ${MIN_VISITS} to ${MAX_VISITS}`}>
              <div className="k-row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {QUICK_VISITS.map((n) => <Button key={n} size="sm" variant={Number(rw.visitsNeeded) === n ? "primary" : "secondary"} aria-pressed={Number(rw.visitsNeeded) === n} onClick={() => setReward("visitsNeeded", n)}>{n === 1 ? "1 visit" : `${n} visits`}</Button>)}
                <Input id="rw-n" type="number" min={MIN_VISITS} max={MAX_VISITS} aria-label="visits for a reward (any number)" style={{ width: 90 }} value={rw.visitsNeeded} onChange={(e) => setReward("visitsNeeded", e.target.value === "" ? "" : Number(e.target.value))} />
              </div>
            </Field>
            <div className="k-row" style={{ flexWrap: "wrap", gap: 12 }}>
              <Field label="the reward" htmlFor="rw-kind" style={{ flex: "1 1 180px" }}>
                <Select id="rw-kind" value={rw.kind} onChange={(e) => setReward("kind", e.target.value)}>
                  <option value="item">a free item</option>
                  <option value="percent">% off the bill</option>
                  <option value="amount">PKR off the bill</option>
                </Select>
              </Field>
              {rw.kind === "item"
                ? <Field label="free item" htmlFor="rw-item" style={{ flex: "2 1 220px" }}><Input id="rw-item" maxLength={80} value={rw.item} onChange={(e) => setReward("item", e.target.value)} placeholder="e.g. a free coffee" /></Field>
                : <Field label={rw.kind === "percent" ? (adminCap != null ? `% off (tdc's maximum for you: ${adminCap}%)` : "% off (1 to 100)") : "PKR off (up to the bill)"} htmlFor="rw-value" style={{ flex: "1 1 160px" }}><Input id="rw-value" type="number" min={1} max={rw.kind === "percent" ? cap : undefined} value={rw.value} onChange={(e) => setReward("value", e.target.value)} /></Field>}
            </div>
            <div className="k-row" style={{ flexWrap: "wrap", gap: 12 }}>
              <Field label="most rewards per student" hint="empty = no limit" htmlFor="rw-max" style={{ flex: "1 1 160px" }}><Input id="rw-max" type="number" min={1} max={100} value={rw.maxPerStudent} onChange={(e) => setReward("maxPerStudent", e.target.value)} /></Field>
              <Field label="use within (days)" hint="new rewards only; 0 = no end (default 60)" htmlFor="rw-expiry" style={{ flex: "1 1 160px" }}><Input id="rw-expiry" type="number" min={0} max={365} value={rw.expiryDays} onChange={(e) => setReward("expiryDays", e.target.value)} /></Field>
              <Field label="most rewards per student a month" hint="empty = no limit" htmlFor="rw-month" style={{ flex: "1 1 160px" }}><Input id="rw-month" type="number" min={1} max={31} value={rw.maxPerMonth} onChange={(e) => setReward("maxPerMonth", e.target.value)} /></Field>
            </div>
            {rw.kind !== "item" && (
              <Field label="how the reward works with your offer" htmlFor="rw-combine">
                <Segmented label="how the reward works with your offer" value={rw.combine === "replace" ? "replace" : "stack"} onChange={(v) => setReward("combine", v)}
                  options={[{ value: "stack", label: "add on top of the offer" }, { value: "replace", label: "replace the offer (use the bigger discount)" }]} />
              </Field>
            )}
            {!rewardError && rw.kind !== "item" && Number(rw.value) > 0 && (() => {
              const offerPct = Number(offers[0]?.discountPercentage) || 15;
              const ex = exampleBill({ bill: 1000, offerPct, reward: rw, combine: rw.combine });
              return <p className="k-hint" data-example>e.g. a PKR 1,000 bill with a {offerPct}% offer and this reward: the student pays PKR {ex.pay.toLocaleString("en-PK")} (PKR {ex.total.toLocaleString("en-PK")} off).</p>;
            })()}
            {rewardError ? <p className="k-hint" role="alert" style={{ color: "var(--red, #b3261e)" }}>{rewardError}</p> : <p className="k-hint">students see: {rw.visitsNeeded} {Number(rw.visitsNeeded) === 1 ? "visit" : "visits"} = {rewardLabelOf(rw)}.</p>}
          </section>
        )}

        {form.mode === "tiers" && (
        <section className="k-card pad">
          <div className="k-card-head">
            <Ico kind="tag" tone="red" size={36} />
            <h3>Discount tiers</h3>
          </div>
          <p className="k-hint">a visit is one bill you confirm (verify student, promo code, or a paid order on your store). claims and QR scans don't count.</p>
          {form.tiers.map((t, i) => (
            <div className="k-row bly-tier" key={i}>
              <Field label="tier name" htmlFor={`tier-name-${i}`} style={{ flex: "2 1 140px" }}>
                <Input id={`tier-name-${i}`} value={t.name} maxLength={40} onChange={(e) => setTier(i, "name", e.target.value)} />
              </Field>
              <Field label="from visit" htmlFor={`tier-from-${i}`} style={{ flex: "1 1 90px" }}>
                <Input id={`tier-from-${i}`} value={t.minVisit} readOnly aria-readonly="true" />
              </Field>
              <Field label="to visit" htmlFor={`tier-to-${i}`} style={{ flex: "1 1 90px" }}>
                {t.maxVisit == null
                  ? <Input id={`tier-to-${i}`} value="and up" readOnly aria-readonly="true" />
                  : <Input id={`tier-to-${i}`} type="number" min={t.minVisit} value={t.maxVisit} onChange={(e) => setTier(i, "maxVisit", Math.max(Number(e.target.value) || t.minVisit, t.minVisit))} />}
              </Field>
              <Field label="discount %" htmlFor={`tier-pct-${i}`} style={{ flex: "1 1 90px" }} error={Number(t.discountPct) > cap ? `max ${cap}%` : undefined}>
                <Input id={`tier-pct-${i}`} type="number" min={1} max={100} value={t.discountPct} invalid={Number(t.discountPct) > cap} onChange={(e) => setTier(i, "discountPct", e.target.value)} />
              </Field>
              {form.tiers.length > 1 && !ended && <IconButton icon="trash" label={`remove tier ${i + 1}`} variant="ghost" onClick={() => removeTier(i)} />}
            </div>
          ))}
          <div className="k-row" style={{ gap: 8, flexWrap: "wrap" }}>
            {form.tiers.length < 10 && !ended && <Button variant="secondary" icon="plus" onClick={addTier}>add tier</Button>}
            <span className="k-muted">{form.tiers.map((t) => `${ruleText(t)}: ${t.discountPct}%`).join(" · ")}</span>
          </div>
        </section>
        )}

        <section className="k-card pad">
          <div className="k-card-head">
            <Ico kind="shield" tone="blue" size={36} />
            <h3>Visit rules and eligibility</h3>
          </div>
          <div className="k-row" style={{ flexWrap: "wrap", gap: 12 }}>
            {adminCap != null && <p className="k-hint" data-admin-cap style={{ flex: "1 1 100%" }}><Pill tone="blue">tdc maximum: {adminCap}%</Pill> tdc set a maximum discount for your brand; tiers and % rewards can't go above it.</p>}
            <Field label="max visits counted per day" hint="per student (default 1; 0 = no limit). a second visit that day still gets the discount, and you and the student see: visit already counted today" htmlFor="loy-day" style={{ flex: "1 1 160px" }}>
              <Input id="loy-day" type="number" min={0} max={10} value={form.maxVisitsPerDay} onChange={(e) => setForm((f) => ({ ...f, maxVisitsPerDay: e.target.value }))} />
            </Field>
            <Field label="visits expire after (months)" hint="0 = never" htmlFor="loy-reset" style={{ flex: "1 1 160px" }}>
              <Input id="loy-reset" type="number" min={0} max={60} value={form.resetMonths} onChange={(e) => setForm((f) => ({ ...f, resetMonths: e.target.value }))} />
            </Field>
          </div>
          <div className="k-row" style={{ flexWrap: "wrap", gap: 12 }}>
            <Field label="start date" hint="empty = as soon as you publish" htmlFor="loy-start" style={{ flex: "1 1 160px" }}>
              <DateInput id="loy-start" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} />
            </Field>
            <Field label="end date" hint={endInPast ? "this date has passed: visits won't count" : "empty = no end date; it stops counting after this day"} htmlFor="loy-end" style={{ flex: "1 1 160px" }} error={dateError || undefined}>
              <DateInput id="loy-end" value={form.endDate} aria-invalid={dateError ? "true" : undefined} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} />
            </Field>
          </div>
          <Field label="offers that count" hint="none selected = all your offers">
            <Dropdown multiple options={offerOptions} value={form.eligibleOfferIds} onChange={(v) => setForm((f) => ({ ...f, eligibleOfferIds: v }))} placeholder="all offers" disabled={ended} />
          </Field>
          <Field label="branches that count" hint="none selected = every branch">
            <Dropdown multiple options={branchOptions} value={form.branchIds} onChange={(v) => setForm((f) => ({ ...f, branchIds: v }))} placeholder="every branch" disabled={ended} />
          </Field>
          <Checkbox label="surprise box pickups count as visits (a box picked up and paid adds a visit)" checked={!!form.boxVisits} disabled={ended} onChange={(e) => setForm((f) => ({ ...f, boxVisits: e.target.checked }))} />
          {loyaltyWarnings(form, offers).map((w) => <p key={w.id} className="k-note warn" role="status" data-warning={w.id}>{w.text}</p>)}
          <Field label="terms students see" htmlFor="loy-terms">
            <Textarea id="loy-terms" rows={3} maxLength={1000} value={form.terms} onChange={(e) => setForm((f) => ({ ...f, terms: e.target.value }))} placeholder="e.g. one visit a day counts. dine-in only." />
          </Field>
        </section>
      </fieldset>

      <aside className="bly-sidebar" aria-label="Program summary and actions">
      {!ended && (
        <section className="k-card pad">
          <div className="k-card-head">
            <Ico kind="spark" tone="green" size={36} />
            <h3>{live ? "Manage program" : "Review and publish"}</h3>
          </div>
          <p className="k-hint">
            {!program ? "Save a draft or preview what students will see before publishing."
              : live ? (phase.key === "scheduled" ? "Visits start counting on the scheduled start date."
                : phase.key === "finished" ? "The end date has passed. Extend the dates or end the program."
                  : "Changes you save apply to the live program.")
                : program.status === "paused" ? "Visits are paused. Publish again when you are ready to resume."
                  : "This draft is private until you publish."}
          </p>
          <dl className="bly-summary">
            <div><dt>Reward</dt><dd>{form.mode === "reward" ? (rewardError ? "Complete the reward details" : rewardLabelOf(rw)) : form.tiers.length + (form.tiers.length === 1 ? " discount tier" : " discount tiers")}</dd></div>
            <div><dt>Offers</dt><dd>{form.eligibleOfferIds.length ? form.eligibleOfferIds.length + " selected" : "All offers"}</dd></div>
            <div><dt>Branches</dt><dd>{form.branchIds.length ? form.branchIds.length + " selected" : "All branches"}</dd></div>
          </dl>
          <div className="bly-actions">
            <Button variant="secondary" icon="check" loading={saving} disabled={invalid} onClick={() => save()}>{program ? "save changes" : "save as draft"}</Button>
            <Button variant={live ? "secondary" : "primary"} icon="eye" disabled={invalid} onClick={() => setPreview(true)}>{live ? "preview" : "preview and publish"}</Button>
            {live && <Button variant="secondary" icon="pause" loading={saving} onClick={() => save("paused")}>pause</Button>}
            {program && <Button variant="danger" icon="xCircle" loading={saving} onClick={endProgram}>end program</Button>}
          </div>
        </section>
      )}

      {stats?.program && (
        <section className="k-card pad">
          <div className="k-card-head">
            <Ico kind="users" tone="purple" size={36} />
            <h3>members by tier</h3>
          </div>
          <Facts rows={Object.entries(stats.tierCounts || {}).map(([name, n]) => [name, String(n)])} />
          <p className="k-hint">{stats.creditsNotCounted} confirmed bills didn't count as visits (e.g. a second visit on the same day).</p>
        </section>
      )}
      </aside>
      </div>
      </>)}

      <Modal
        open={preview}
        onClose={() => setPreview(false)}
        title="preview: what students see"
        sub="the loyalty card on your offer screen in the app"
        icon="eye"
        tone="yellow"
        footer={<>
          <Button variant="secondary" onClick={() => setPreview(false)}>{live ? "close" : "back to editing"}</Button>
          {!live && <Button icon="check" loading={saving} onClick={publish}>publish</Button>}
        </>}
      >
        {form.mode === "reward" ? (
          <StampPreview brandName={brandName} reward={rw} stamps={1} terms={form.terms} />
        ) : (
          <>
            <div style={{ marginBottom: 12 }}>
              <span className="k-hint" id="loy-prev-label" style={{ display: "block", marginBottom: 6 }}>as a student with this many verified visits</span>
              <Segmented
                label="verified visits in the preview"
                value={previewVisits}
                onChange={setPreviewVisits}
                options={[...new Set([0, ...form.tiers.map((t) => t.minVisit - 1).filter((n) => n > 0), Math.max(...form.tiers.map((t) => t.minVisit))])].sort((a, b) => a - b).slice(0, 6).map((n) => ({ value: String(n), label: String(n) }))}
              />
            </div>
            <LoyaltyPreview {...previewProps} />
          </>
        )}
        {!live && (
          <p className="k-hint" style={{ marginTop: 12 }}>
            {form.startDate && new Date(startOfDay(form.startDate)) > new Date() ? `publishing schedules it: visits count from ${form.startDate}.` : "publishing turns it on now: confirmed bills start counting as visits."}
          </p>
        )}
      </Modal>
    </div>
  );
}
