// BrandSurpriseBoxes.js: the brand's Surprise Boxes (FLAG_SURPLUS_BOXES): merchant surplus food, pickup only,
// pay at pickup (tdc never takes money).
//   today     today's numbers and the live orders board: confirm, preparing, ready, cancel (with a reason)
//   listings  create / edit a box with the food disclosures (contents may vary, allergens, best-before),
//             quantity, prices and the pickup window; publish, pause, close. Once a student has ordered,
//             the disclosures, price and window are locked (they accepted them).
//             duplicate (same box, next possible pickup day, as a draft); stop selling: close it (open orders
//             stay) or close it and cancel its open orders with one reason the students see (one choice)
//   fix/loyalty-boxes: the essentials first and "more details" folded away; an allergen checklist with "none known";
//   warnings for no saving / a free box / pickup already started; orders show first name + university; cancelling
//   one order puts the box back on sale unless "remove it from sale"; orders tdc marked paid automatically can be
//   switched to "not paid" within 7 days
//   pickup    verify a student's 6-character code or QR at the branch, then "paid at pickup" completes it
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Ico from "../portal/Ico";
import { PageHeader, PageLoading, Button, Field, Input, Textarea, Select, DateInput, Checkbox, Segmented, Tabs, StatCard, EmptyState, Pill, Facts, Modal, toast, confirmDialog } from "../portal/kit";
import surplusApi, { STATE_LABEL, STATE_TONE, ACTION_LABEL, karachi, karachiToUtc, utcToKarachiInput } from "../services/surplusApi";
import { duplicateForm, cancellableOrders } from "../portal/surplusDuplicate";
import { ALLERGENS, toggleAllergen, isNoneKnown, extraNote, allergenNotesFor, formProblems, formWarnings } from "../portal/surpriseBoxForm";
import useFlagsMe from "../portal/useFlagsMe";
import "./styles/BrandSurpriseBoxes.css";

const money = (n, c = "PKR") => `${c} ${Number(n || 0).toLocaleString("en-PK")}`;
const time = (iso) => karachi(iso, { hour: "2-digit", minute: "2-digit" });
const blankListing = (branchId = "") => ({ branchId, title: "", description: "", contentsMayVary: true, allergens: "", allergenNotes: "", dietary: "", bestBefore: "", quantityTotal: 5, listPrice: "", price: "", pickupStart: "", pickupEnd: "", orderCutoff: "", publish: true });

export default function BrandSurpriseBoxes() {
  const liveFlags = useFlagsMe(); // refreshed on focus: no reload after a flag change
  const enabled = liveFlags ? !!liveFlags.surplusBoxes : null;
  const [tab, setTab] = useState("today");
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    if (enabled) surplusApi.branches().then(setBranches).catch(() => setBranches([]));
  }, [enabled]);
  if (enabled === null) return <PageLoading />;
  if (!enabled) return <div className="tdcp k-page"><EmptyState icon="gift" tone="orange" title="surprise boxes aren't available for your brand yet" text="tdc is piloting them with a few brands." /></div>;
  return (
    <div className="tdcp k-page sb-page" data-screen="surprise-boxes">
      <div className="sb-header">
        <Ico kind="gift" tone="yellow" size={56} />
        <PageHeader title="Surprise Boxes" sub="Sell surplus food for pickup. Students pay at your branch when they collect." />
      </div>
      <Tabs label="surprise boxes" value={tab} onChange={setTab} tabs={[{ id: "today", label: "Today", icon: "clock" }, { id: "listings", label: "Listings", icon: "gift" }, { id: "pickup", label: "Verify pickup", icon: "qr" }]} />
      <div className="sb-content">
        {tab === "today" && <Today />}
        {tab === "listings" && <Listings branches={branches} />}
        {tab === "pickup" && <Pickup branches={branches} />}
      </div>
    </div>
  );
}

// ---------- today: numbers + live board ----------
function Today() {
  const [summary, setSummary] = useState(null);
  const [orders, setOrders] = useState(null);
  const [busy, setBusy] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState("");
  const [removeBox, setRemoveBox] = useState(false);
  const [autoPaid, setAutoPaid] = useState([]);
  const [paying, setPaying] = useState(null); // an auto-paid order being switched: { order, reason }
  const load = useCallback(async () => {
    try {
      const [s, o, all] = await Promise.all([surplusApi.summary(), surplusApi.orders("live"), surplusApi.orders("all").catch(() => [])]);
      setSummary(s); setOrders(o); setAutoPaid((all || []).filter((x) => x.canChangePayment));
    } catch (e) { toast(e.message, "bad"); setOrders([]); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  const move = async (o, to, extra = {}) => {
    setBusy(o.id);
    try {
      await surplusApi.transition(o.id, { to, version: o.version, ...extra });
      toast(`order ${o.ref}: ${STATE_LABEL[to] || to}`, "ok");
      setCancelling(null); setReason(""); setRemoveBox(false);
    } catch (e) {
      toast(e.code === "STALE_VERSION" ? "this order changed meanwhile; reloaded" : e.message, "bad");
    } finally { setBusy(null); load(); }
  };
  if (!orders) return <PageLoading />;
  const cols = [
    { id: "new", label: "New orders", states: ["ORDER_PLACED"] },
    { id: "prep", label: "Preparing", states: ["CONFIRMED", "PREPARING"] },
    { id: "ready", label: "Ready for pickup", states: ["READY_FOR_PICKUP"] },
    { id: "handed", label: "Awaiting payment", states: ["PICKUP_VERIFIED"] },
  ];
  return (
    <>
      <div className="sb-stats">
        <StatCard label="orders today" value={summary?.orders || 0} icon="receipt" tone="blue" />
        <StatCard label="boxes ordered" value={summary?.boxesOrdered || 0} icon="gift" tone="orange" />
        <StatCard label="to collect at pickup" value={money(summary?.toCollectAtPickup)} icon="coin" tone="yellow" />
        <StatCard label="collected at pickup" value={money(summary?.collectedAtPickup)} icon="check" tone="green" />
        <StatCard label="no-shows" value={summary?.noShows || 0} icon="alert" tone="red" />
        <StatCard label="boxes left on sale" value={summary?.boxesLeft || 0} icon="store" tone="sand" />
      </div>
      <h2 className="sb-section-title">Live orders</h2>
      <div className="sb-board" aria-label="Live orders">
        {cols.map((c) => {
          const list = orders.filter((o) => c.states.includes(o.state));
          return (
            <section key={c.id} className="sb-lane" aria-label={c.label}>
              <div className="sb-card-heading"><h3>{c.label}</h3><Pill>{list.length}</Pill></div>
              {list.length === 0 && <p className="sb-lane-empty">No orders at this stage</p>}
              {list.map((o) => (
                <div key={o.id} className="k-card sb-order" data-order={o.ref}>
                  <div className="sb-card-heading">
                    <strong>{o.ref}</strong><Pill tone={STATE_TONE[o.state]}>{STATE_LABEL[o.state]}</Pill>
                  </div>
                  <div className="sb-order-title">{o.qty} × {o.title}</div>
                  <div className="k-hint">{o.student.firstName}{o.student.university ? ` · ${o.student.university}` : ""} · pickup {time(o.pickupStart)}–{time(o.pickupEnd)} · {o.branchName}</div>
                  <div className="sb-order-total">collect {money(o.total, o.currency)} at pickup</div>
                  <div className="sb-actions">
                    {o.next.filter((n) => n !== "MERCHANT_CANCELLED").map((n) => (
                      <Button key={n} size="sm" disabled={busy === o.id} onClick={() => move(o, n, n === "COMPLETED" ? { markPaid: true } : {})}>{n === "COMPLETED" ? `paid ${money(o.total, o.currency)}: complete` : ACTION_LABEL[n]}</Button>
                    ))}
                    {o.next.includes("MERCHANT_CANCELLED") && <Button size="sm" variant="secondary" disabled={busy === o.id} onClick={() => { setCancelling(o); setReason(""); setRemoveBox(false); }}>cancel</Button>}
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>
      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title={`cancel order ${cancelling?.ref || ""}?`} sub="the student is told straight away, with your reason." icon="close" tone="red"
        footer={<><Button variant="secondary" onClick={() => setCancelling(null)}>keep it</Button><Button variant="danger" disabled={reason.trim().length < 3} loading={busy === cancelling?.id} onClick={() => move(cancelling, "MERCHANT_CANCELLED", { reason, removeBox })}>cancel order</Button></>}>
        <Field label="reason (the student sees it)" htmlFor="sb-cancel-reason"><Textarea id="sb-cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. we sold out earlier than expected" /></Field>
        <Checkbox label={`also remove ${cancelling?.qty === 1 ? "this box" : "these boxes"} from sale (otherwise ${cancelling?.qty === 1 ? "it goes" : "they go"} back on sale)`} checked={removeBox} onChange={(e) => setRemoveBox(e.target.checked)} />
      </Modal>
      {autoPaid.length > 0 && (
        <>
          <h2 className="sb-section-title">Marked paid by tdc</h2>
          <p className="k-hint">these were handed over but not marked paid, so tdc marked them paid 2 hours after pickup. if a student didn't pay, switch it within 7 days: your revenue follows.</p>
          <div className="sb-autopaid" aria-label="marked paid by tdc">
            {autoPaid.map((o) => (
              <div key={o.id} className="k-card sb-order" data-order={o.ref}>
                <div className="sb-card-heading"><strong>{o.ref}</strong><Pill tone={o.paymentState === "paid_at_pickup" ? "green" : "red"}>{o.paymentState === "paid_at_pickup" ? "paid · auto" : "not paid"}</Pill></div>
                <div className="sb-order-title">{o.qty} × {o.title}</div>
                <div className="k-hint">{o.student.firstName}{o.student.university ? ` · ${o.student.university}` : ""} · {money(o.total, o.currency)}{o.notPaid?.reason ? ` · ${o.notPaid.reason}` : ""}</div>
                <div className="sb-actions">
                  {o.paymentState === "paid_at_pickup"
                    ? <Button size="sm" variant="secondary" onClick={() => setPaying({ order: o, reason: "" })}>not paid</Button>
                    : <Button size="sm" variant="secondary" onClick={async () => { try { await surplusApi.setPayment(o.id, { paid: true }); toast(`order ${o.ref}: paid`, "ok"); } catch (e) { toast(e.message, "bad"); } load(); }}>paid after all</Button>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <Modal open={!!paying} onClose={() => setPaying(null)} title={`order ${paying?.order?.ref || ""} wasn't paid?`} sub="it comes out of your surprise box revenue. the reason is recorded." icon="coin" tone="orange"
        footer={<><Button variant="secondary" onClick={() => setPaying(null)}>keep it paid</Button><Button variant="danger" disabled={(paying?.reason || "").trim().length < 3} onClick={async () => { try { await surplusApi.setPayment(paying.order.id, { paid: false, reason: paying.reason.trim() }); toast(`order ${paying.order.ref}: not paid`, "ok"); setPaying(null); } catch (e) { toast(e.message, "bad"); } load(); }}>mark not paid</Button></>}>
        <Field label="what happened" htmlFor="sb-notpaid-reason"><Textarea id="sb-notpaid-reason" value={paying?.reason || ""} onChange={(e) => { const v = e.target.value; setPaying((p) => ({ ...p, reason: v })); }} placeholder="e.g. the student left without paying" /></Field>
      </Modal>
    </>
  );
}

// ---------- listings ----------
function Listings({ branches }) {
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null); // { listing | null, duplicateOf?, form }
  const [saving, setSaving] = useState(false);
  // cancel box: { listing, cancel: [orders] | null, stay: [orders], reason, busy, result }
  const [cancelBox, setCancelBox] = useState(null);
  const load = useCallback(() => surplusApi.listings().then(setData).catch((e) => { toast(e.message, "bad"); setData({ listings: [] }); }), []);
  useEffect(() => { load(); }, [load]);
  const branchOptions = branches.filter((b) => b.isActive !== false);
  const open = (l = null) => setEditing({
    listing: l,
    form: l ? {
      branchId: l.branch.id, title: l.title, description: l.disclosures?.description || "", contentsMayVary: l.contentsMayVary, allergens: (l.allergens || []).join(", "), allergenNotes: l.disclosures?.allergenNotes || "",
      dietary: (l.dietary || []).join(", "), bestBefore: utcToKarachiInput(l.disclosures?.bestBefore), quantityTotal: l.quantityTotal, listPrice: l.listPrice, price: l.price,
      pickupStart: utcToKarachiInput(l.pickupStart), pickupEnd: utcToKarachiInput(l.pickupEnd), orderCutoff: utcToKarachiInput(l.orderCutoff), publish: l.status === "published",
    } : blankListing(branchOptions[0]?._id || ""),
  });
  const duplicate = (l) => setEditing({ listing: null, duplicateOf: l, form: duplicateForm(l, branchOptions.map((b) => b._id)) });
  const set = (k, v) => setEditing((e) => ({ ...e, form: { ...e.form, [k]: v } }));
  const locked = !!editing?.listing && editing.listing.orders > 0;
  const save = async () => {
    const f = editing.form;
    const problems = locked ? [] : formProblems(f);
    if (problems.length) return toast(problems[0], "bad");
    setSaving(true);
    try {
      const disclosures = {
        title: f.title, description: f.description, contentsMayVary: !!f.contentsMayVary, allergens: isNoneKnown(f) ? "" : f.allergens, allergenNotes: allergenNotesFor(f), dietary: f.dietary,
        bestBefore: f.bestBefore ? karachiToUtc(f.bestBefore) : null, listPrice: Number(f.listPrice), price: Number(f.price),
        pickupStart: karachiToUtc(f.pickupStart), pickupEnd: karachiToUtc(f.pickupEnd), ...(f.orderCutoff ? { orderCutoff: karachiToUtc(f.orderCutoff) } : {}),
      };
      if (!editing.listing) {
        await surplusApi.createListing({ ...disclosures, branchId: f.branchId, quantityTotal: Number(f.quantityTotal), status: f.publish ? "published" : "draft" });
        toast(f.publish ? "published: students can see it now" : "saved as a draft", "ok");
      } else {
        await surplusApi.updateListing(editing.listing.id, { version: editing.listing.version, ...(locked ? {} : disclosures), quantityTotal: Number(f.quantityTotal) });
        toast("saved", "ok");
      }
      setEditing(null);
    } catch (e) { toast(e.code === "STALE_VERSION" ? "this listing changed meanwhile (a student may have just ordered); reloaded" : e.message, "bad"); }
    finally { setSaving(false); load(); }
  };
  const openCancel = async (l) => {
    setCancelBox({ listing: l, cancel: null, stay: [], reason: "", busy: false, result: null, mode: "stop" });
    try {
      const { cancel, stay } = cancellableOrders(await surplusApi.orders("live"), l.id);
      setCancelBox((c) => c && { ...c, cancel, stay });
    } catch (e) { toast(e.message, "bad"); setCancelBox(null); }
  };
  // one request: the server closes the box (no new orders) and cancels each open order with the reason; a student
  // is told straight away; handed-over orders stay (POST /api/surplus/merchant/listings/:id/cancel)
  const runCancel = async () => {
    const { listing: l, reason } = cancelBox;
    setCancelBox((c) => ({ ...c, busy: true }));
    try {
      const r = await surplusApi.cancelBox(l.id, { reason: reason.trim(), version: l.version });
      const done = r.cancelled.length;
      const failed = r.failed.map((f) => ({ ref: f.ref, message: f.message }));
      setCancelBox((c) => ({ ...c, busy: false, result: { done, failed } }));
      toast(failed.length ? `box closed; ${done} order${done === 1 ? "" : "s"} cancelled, ${failed.length} couldn't be` : `box closed; ${done} order${done === 1 ? "" : "s"} cancelled`, failed.length ? "bad" : "ok");
    } catch (e) {
      toast(e.code === "STALE_VERSION" ? "this box changed meanwhile (a student may have just ordered); try again" : e.message, "bad");
      setCancelBox((c) => ({ ...c, busy: false }));
    }
    load();
  };
  // stop selling, keep the orders already placed (the box closes: no new orders)
  const stopOnly = async () => {
    const l = cancelBox.listing;
    setCancelBox((c) => ({ ...c, busy: true }));
    try { await surplusApi.updateListing(l.id, { version: l.version, status: "closed" }); toast("stopped selling: open orders stay", "ok"); setCancelBox(null); }
    catch (e) { toast(e.code === "STALE_VERSION" ? "this box changed meanwhile (a student may have just ordered); try again" : e.message, "bad"); setCancelBox((c) => c && { ...c, busy: false }); }
    load();
  };
  const setStatus = async (l, status) => {
    if (status === "closed" && !(await confirmDialog("close this listing? no new orders; existing orders stay."))) return;
    try { await surplusApi.updateListing(l.id, { version: l.version, status }); toast(status === "published" ? "published" : status, "ok"); }
    catch (e) { toast(e.message, "bad"); } finally { load(); }
  };
  if (!data) return <PageLoading />;
  return (
    <>
      {data.blocked && <div className="sb-notice sb-notice-danger" role="alert">tdc has paused your surprise box listings. contact support.</div>}
      <div className="sb-listings-heading">
        <h2 className="sb-section-title">Box listings</h2>
        <Button icon="plus" disabled={data.blocked || branchOptions.length === 0} onClick={() => open()}>New surprise box</Button>
        {branchOptions.length === 0 && <span className="sb-branch-note k-hint">Add a branch first: every box is picked up at one of your branches.</span>}
      </div>
      {data.listings.length === 0 ? <EmptyState icon="gift" tone="orange" title="No surprise boxes yet" text="Create a listing with a price, quantity, and pickup window." /> : (
        <div className="sb-listings">
          {data.listings.map((l) => (
            <section key={l.id} className="k-card sb-listing" data-listing={l.title}>
              <BoxPhoto l={l} onChanged={load} />
              <div className="sb-card-heading"><h3>{l.title}</h3><Pill tone={l.status === "published" ? "green" : l.status === "blocked" ? "red" : "sand"}>{l.status.replace("_", " ")}</Pill></div>
              <div className="sb-listing-metrics">
                <div><span>Price at pickup</span><strong>{money(l.price, l.currency)}</strong><small>Usually {money(l.listPrice, l.currency)}</small></div>
                <div><span>Boxes available</span><strong>{l.quantityLeft} / {l.quantityTotal}</strong><small>{l.orders} {l.orders === 1 ? "order" : "orders"}</small></div>
              </div>
              <Facts rows={[
                ["Pickup", `${karachi(l.pickupStart)} – ${time(l.pickupEnd)}`],
                ["Branch", l.branch.name],
                ["Allergens", l.disclosures?.allergenNotes || "–"],
              ]} />
              <div className="sb-actions sb-listing-actions">
                {!["closed", "blocked"].includes(l.status) && <Button size="sm" variant="secondary" onClick={() => open(l)}>edit</Button>}
                {["draft", "paused"].includes(l.status) && <Button size="sm" onClick={() => setStatus(l, "published")}>publish</Button>}
                {["published", "sold_out"].includes(l.status) && <Button size="sm" variant="secondary" onClick={() => setStatus(l, "paused")}>pause</Button>}
                {!data.blocked && branchOptions.length > 0 && <Button size="sm" variant="secondary" icon="copy" onClick={() => duplicate(l)} aria-label={`duplicate ${l.title}`}>duplicate</Button>}
                {l.status !== "blocked" && (l.status !== "closed" || l.orders > 0) && <Button size="sm" variant="danger" onClick={() => openCancel(l)} aria-label={`stop selling ${l.title}`}>stop selling</Button>}
              </div>
            </section>
          ))}
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} size="lg" icon="gift" tone="orange" title={editing?.listing ? "edit surprise box" : editing?.duplicateOf ? "duplicate surprise box" : "new surprise box"}
        sub="students see all of this before they confirm. pickup only; they pay you at pickup."
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>cancel</Button><Button loading={saving} onClick={save}>{editing?.listing ? "save" : editing?.form.publish ? "publish" : "save draft"}</Button></>}>
        {editing && (
          <div className="sb-editor">
            {editing.duplicateOf && (
              <p className="sb-notice" role="note">
                a copy of "{editing.duplicateOf.title}". check the pickup times{editing.form.shiftedDays ? ` (moved ${editing.form.shiftedDays} day${editing.form.shiftedDays === 1 ? "" : "s"} ahead, same times)` : ""}{editing.form.branchChanged ? ", and the branch: the original one isn't active" : ""}. it's saved as a draft unless you tick "publish now".
              </p>
            )}
            {locked && <p className="sb-notice" role="note">students have ordered this box, so its contents, allergens, prices and pickup window are locked. you can still change the quantity.</p>}
            <fieldset className="sb-fieldset">
              <legend>The box</legend>
              {!editing.listing && (
                <Field label="branch (pickup place)" htmlFor="sb-branch">
                  <Select id="sb-branch" value={editing.form.branchId} onChange={(e) => set("branchId", e.target.value)}>{branchOptions.map((b) => <option key={b._id} value={b._id}>{b.name}{b.city ? `, ${b.city}` : ""}</option>)}</Select>
                </Field>
              )}
              <Field label="title" htmlFor="sb-title"><Input id="sb-title" disabled={locked} value={editing.form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. evening bakery box" /></Field>
            </fieldset>
            <fieldset className="sb-fieldset sb-fieldset-grid">
              <legend>Price and stock</legend>
              <Field label="boxes" htmlFor="sb-qty"><Input id="sb-qty" type="number" min={1} max={500} value={editing.form.quantityTotal} onChange={(e) => set("quantityTotal", e.target.value)} /></Field>
              <Field label="usual value (PKR)" htmlFor="sb-list"><Input id="sb-list" type="number" min={0} disabled={locked} value={editing.form.listPrice} onChange={(e) => set("listPrice", e.target.value)} /></Field>
              <Field label="price at pickup (PKR)" htmlFor="sb-price"><Input id="sb-price" type="number" min={0} disabled={locked} value={editing.form.price} onChange={(e) => set("price", e.target.value)} /></Field>
            </fieldset>
            <fieldset className="sb-fieldset sb-fieldset-grid">
              <legend>Pickup (Karachi time)</legend>
              <Field label="pickup from" htmlFor="sb-start"><DateInput withTime id="sb-start" disabled={locked} value={editing.form.pickupStart} onChange={(e) => set("pickupStart", e.target.value)} /></Field>
              <Field label="pickup until" htmlFor="sb-end"><DateInput withTime id="sb-end" disabled={locked} value={editing.form.pickupEnd} onChange={(e) => set("pickupEnd", e.target.value)} /></Field>
            </fieldset>
            <fieldset className="sb-fieldset" aria-describedby="sb-allergen-hint">
              <legend>Allergens (students see this before they order)</legend>
              <p id="sb-allergen-hint" className="k-hint">tick everything the box contains or may contain.</p>
              <div className="sb-checklist" role="group" aria-label="allergens">
                {ALLERGENS.map((a) => (
                  <Checkbox key={a} label={a} disabled={locked || isNoneKnown(editing.form)} checked={editing.form.allergens.split(",").map((x) => x.trim()).includes(a)} onChange={() => setEditing((x) => ({ ...x, form: { ...x.form, allergens: toggleAllergen(x.form.allergens, a), allergensTouched: true } }))} />
                ))}
              </div>
              <Checkbox label="none known" disabled={locked} checked={isNoneKnown(editing.form)} onChange={(e) => { const on = e.target.checked; setEditing((x) => ({ ...x, form: { ...x.form, noneKnown: on, allergensTouched: true, allergens: on ? "" : x.form.allergens, allergenNotes: on ? "none known" : "" } })); }} />
            </fieldset>
            <details className="sb-advanced">
              <summary>more details (optional)</summary>
              <div className="sb-advanced-body">
                <Field label="what's usually inside" htmlFor="sb-desc"><Textarea id="sb-desc" disabled={locked} value={editing.form.description} onChange={(e) => set("description", e.target.value)} placeholder="e.g. 3-4 breads and pastries from today" /></Field>
                <Checkbox label="contents may vary (shown to students)" disabled={locked} checked={!!editing.form.contentsMayVary} onChange={(e) => set("contentsMayVary", e.target.checked)} />
                {!isNoneKnown(editing.form) && <Field label="allergen note (optional)" hint="anything else, e.g. made in a kitchen that uses nuts" htmlFor="sb-allergen-extra"><Input id="sb-allergen-extra" disabled={locked} value={editing.form.allergenExtra ?? extraNote(editing.form.allergenNotes)} onChange={(e) => set("allergenExtra", e.target.value)} /></Field>}
                <Field label="dietary (comma separated)" htmlFor="sb-dietary"><Input id="sb-dietary" disabled={locked} value={editing.form.dietary} onChange={(e) => set("dietary", e.target.value)} placeholder="halal, vegetarian" /></Field>
                <div className="sb-fieldset-grid">
                  <Field label="orders close" hint="default: 30 minutes before pickup ends" htmlFor="sb-cutoff"><DateInput withTime id="sb-cutoff" disabled={locked} value={editing.form.orderCutoff} onChange={(e) => set("orderCutoff", e.target.value)} /></Field>
                  <Field label="best before" hint="must be after pickup ends" htmlFor="sb-best"><DateInput withTime id="sb-best" disabled={locked} value={editing.form.bestBefore} onChange={(e) => set("bestBefore", e.target.value)} /></Field>
                </div>
              </div>
            </details>
            {formWarnings(editing.form).map((w) => <p key={w.id} className="sb-notice sb-notice-warn" role="status" data-warning={w.id}>{w.text}</p>)}
            {formProblems(editing.form).map((p) => <p key={p} className="sb-notice sb-notice-danger" role="alert">{p}</p>)}
            <p className="sb-notice">cancellation rule shown to students: they can cancel until 30 minutes before pickup starts; after that, not collecting is a no-show. you can cancel any time with a reason.</p>
            {!editing.listing && <Checkbox label="publish now" checked={!!editing.form.publish} onChange={(e) => set("publish", e.target.checked)} />}
          </div>
        )}
      </Modal>
      <Modal open={!!cancelBox} onClose={() => !cancelBox?.busy && setCancelBox(null)} icon="close" tone="red"
        title={cancelBox ? `stop selling "${cancelBox.listing.title}"?` : ""}
        sub="the box closes: no new orders. choose what happens to the orders students already placed."
        footer={cancelBox?.result
          ? <Button onClick={() => setCancelBox(null)}>done</Button>
          : <><Button variant="secondary" disabled={cancelBox?.busy} onClick={() => setCancelBox(null)}>keep it</Button>
            {cancelBox?.mode === "stop" && cancelBox?.listing?.status !== "closed"
              ? <Button variant="danger" loading={cancelBox?.busy} disabled={!cancelBox?.cancel} onClick={stopOnly}>stop selling</Button>
              : <Button variant="danger" loading={cancelBox?.busy} disabled={!cancelBox?.cancel || (cancelBox?.reason || "").trim().length < 5} onClick={runCancel}>
                {cancelBox?.cancel?.length ? `stop selling and cancel ${cancelBox.cancel.length} order${cancelBox.cancel.length === 1 ? "" : "s"}` : "stop selling"}
              </Button>}</>}>
        {cancelBox && (
          <div className="sb-editor">
            {!cancelBox.cancel ? <PageLoading /> : cancelBox.result ? (
              <div role="status">
                <p><strong>{cancelBox.result.done}</strong> order{cancelBox.result.done === 1 ? "" : "s"} cancelled; the box is closed.</p>
                {cancelBox.result.failed.length > 0 && (
                  <>
                    <p className="k-hint">these couldn't be cancelled; check them on the today tab:</p>
                    <ul>{cancelBox.result.failed.map((f) => <li key={f.ref}>{f.ref}: {f.message}</li>)}</ul>
                  </>
                )}
              </div>
            ) : (
              <>
                {cancelBox.cancel.length > 0 && cancelBox.listing.status !== "closed" && (
                  <Segmented label="the orders already placed" value={cancelBox.mode} onChange={(v) => setCancelBox((c) => ({ ...c, mode: v }))}
                    options={[{ value: "stop", label: "keep them (students still collect)" }, { value: "cancel", label: "cancel them too" }]} />
                )}
                {(cancelBox.mode === "cancel" || cancelBox.cancel.length === 0 || cancelBox.listing.status === "closed") && (<>
                <p>{cancelBox.cancel.length ? `${cancelBox.cancel.length} open order${cancelBox.cancel.length === 1 ? "" : "s"} will be cancelled: ${cancelBox.cancel.map((o) => o.ref).join(", ")}.` : "no open orders to cancel."}</p>
                {cancelBox.stay.length > 0 && <p className="k-hint">{cancelBox.stay.length} order{cancelBox.stay.length === 1 ? "" : "s"} already handed over ({cancelBox.stay.map((o) => o.ref).join(", ")}) stay as they are.</p>}
                <Field label="reason (students see it)" htmlFor="sb-box-cancel-reason" hint="at least 5 characters">
                  <Textarea id="sb-box-cancel-reason" value={cancelBox.reason} onChange={(e) => { const v = e.target.value; setCancelBox((c) => ({ ...c, reason: v })); }} placeholder="e.g. our oven broke down this evening" />
                </Field>
                </>)}
                {cancelBox.mode === "stop" && cancelBox.cancel.length > 0 && cancelBox.listing.status !== "closed" && <p className="k-hint">{cancelBox.cancel.length} open order{cancelBox.cancel.length === 1 ? "" : "s"} stay: hand {cancelBox.cancel.length === 1 ? "it" : "them"} over as usual.</p>}
              </>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

// ---------- a box's optional photo ----------
// images only (jpg, png, webp, heic), at most 5 MB: checked here first, and again on the server. Once a student
// has ordered, the photo is part of what they saw and can't change.
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const PHOTO_MAX = 5 * 1024 * 1024;
export function photoProblem(file) {
  if (!file) return "choose a photo";
  if (!PHOTO_TYPES.includes(String(file.type || "").toLowerCase()) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || "")) return "only jpg, png, webp or heic photos";
  if (file.size > PHOTO_MAX) return "the photo can be at most 5 MB";
  return null;
}
function BoxPhoto({ l, onChanged }) {
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const locked = l.orders > 0 || ["closed", "blocked"].includes(l.status);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = photoProblem(file);
    if (problem) return toast(problem, "bad");
    setBusy(true);
    try { await surplusApi.uploadPhoto(l.id, file, l.version); toast("photo saved", "ok"); }
    catch (err) { toast(err.code === "STALE_VERSION" ? "this box changed meanwhile; reloaded" : err.message, "bad"); }
    finally { setBusy(false); onChanged(); }
  };
  const remove = async () => {
    setBusy(true);
    try { await surplusApi.removePhoto(l.id, l.version); toast("photo removed", "ok"); }
    catch (err) { toast(err.message, "bad"); }
    finally { setBusy(false); onChanged(); }
  };
  return (
    <div className="sb-photo">
      {l.image ? <img src={l.image} alt={l.title} loading="lazy" /> : (
        <div className="sb-photo-placeholder"><Ico kind="gift" tone="orange" size={42} /><span>No box photo</span></div>
      )}
      {!locked && (
        <div className="sb-photo-tools sb-actions">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={pick} style={{ display: "none" }} aria-label={`photo for ${l.title}`} data-photo-input={l.id} />
          <Button size="sm" variant="secondary" icon="image" loading={busy} onClick={() => input.current?.click()}>{l.image ? "change photo" : "add photo"}</Button>
          {l.image && <Button size="sm" variant="secondary" disabled={busy} onClick={remove} aria-label={`remove the photo of ${l.title}`}>remove photo</Button>}
        </div>
      )}
      {locked && l.orders > 0 && !l.image && <p className="k-hint sb-photo-tools">Photo changes are locked after the first order.</p>}
    </div>
  );
}

// ---------- verify pickup ----------
function Pickup({ branches }) {
  const options = branches.filter((b) => b.isActive !== false);
  const [branchId, setBranchId] = useState(options[0]?._id || "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [scanning, setScanning] = useState(false);
  useEffect(() => { if (!branchId && options[0]) setBranchId(options[0]._id); }, [options, branchId]);
  const verify = async (payload) => {
    if (!branchId) return toast("choose the branch you're at", "bad");
    setBusy(true);
    try {
      const o = await surplusApi.verifyPickup({ ...payload, branchId, markPaid: false });
      setResult(o); setCode("");
      toast(`code ok: hand over order ${o.ref}`, "ok");
    } catch (e) {
      setResult(null);
      toast(e.message + (e.ref ? ` (order ${e.ref})` : ""), "bad");
    } finally { setBusy(false); }
  };
  const markPaid = async () => {
    setBusy(true);
    try {
      const o = await surplusApi.transition(result.id, { to: "COMPLETED", version: result.version, markPaid: true });
      setResult(o);
      toast(`order ${o.ref} completed`, "ok");
    } catch (e) { toast(e.message, "bad"); } finally { setBusy(false); }
  };
  return (
    <div className="sb-pickup">
      <section className="k-card sb-pickup-card">
        <div className="k-card-head"><Ico kind="qr" tone="green" size={30} /><h3>Verify a pickup</h3></div>
        <p className="k-hint">Ask for the six-character code in the student's app or scan their QR. Each code works once, at the listing's branch, before the pickup window ends.</p>
        <Field label="branch you're at" htmlFor="sb-pick-branch"><Select id="sb-pick-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>{options.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>
        <form onSubmit={(e) => { e.preventDefault(); verify({ code }); }} className="sb-pickup-form">
          <Field label="pickup code" htmlFor="sb-code"><Input id="sb-code" value={code} maxLength={8} autoComplete="off" onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. K7QM2X" className="sb-pickup-code" /></Field>
          <Button type="submit" loading={busy} disabled={code.replace(/\W/g, "").length !== 6}>Verify code</Button>
          <Button variant="secondary" icon="qr" onClick={() => setScanning(true)}>Scan QR</Button>
        </form>
      </section>
      {result && (
        <section className="k-card sb-pickup-card sb-pickup-result" aria-live="polite" data-result={result.ref}>
          <div className="k-card-head"><Ico kind="checkCircle" tone="green" size={30} /><h3>{result.state === "COMPLETED" ? "Pickup completed" : "Hand over this order"}</h3></div>
          <Facts rows={[["order", result.ref], ["student", result.student.firstName], ["box", `${result.qty} × ${result.title}`], ["collect", money(result.total, result.currency)], ["status", STATE_LABEL[result.state]]]} />
          {result.state === "PICKUP_VERIFIED" && <Button icon="check" loading={busy} onClick={markPaid}>student paid {money(result.total, result.currency)}: complete</Button>}
        </section>
      )}
      {scanning && <QrScan onClose={() => setScanning(false)} onScan={(text) => { setScanning(false); verify({ qr: text }); }} />}
    </div>
  );
}

function QrScan({ onScan, onClose }) {
  const ref = useRef(null);
  const [error, setError] = useState("");
  const id = useMemo(() => `sb-qr-${Math.random().toString(36).slice(2)}`, []);
  useEffect(() => {
    let scanner = null;
    let done = false;
    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (done) return;
      scanner = new Html5Qrcode(id);
      ref.current = scanner;
      return scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 240 }, (text) => { if (!done) { done = true; scanner.stop().catch(() => {}); onScan(text); } }, () => {});
    }).catch((e) => setError(e?.message || "camera not available: type the code instead"));
    return () => { done = true; if (scanner) scanner.stop().catch(() => {}); };
  }, [id, onScan]);
  return (
    <Modal open onClose={onClose} title="scan the student's QR" icon="qr" tone="green" footer={<Button variant="secondary" onClick={onClose}>close</Button>}>
      <div id={id} className="sb-qr" />
      {error && <p className="sb-notice sb-notice-danger" role="alert">{error}</p>}
    </Modal>
  );
}
