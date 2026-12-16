// AccountSuspension.js (feat/account-suspension): suspend / extend / lift on a student, brand or employer profile
// (admins with students.suspend). The server refuses admin accounts and your own; the reason code and a note are
// required; a custom end is the end of that day in Karachi. While the enforcement switch is off, the dialog says so in
// orange: the suspension is stored but nothing is blocked yet.
//   <SuspensionCard id onChanged />   the account's current suspension, its actions and its history
//   <SuspendDialog id name enforced onClose onDone />
//   <ExtendDialog id current onClose onDone /> · <LiftDialog id onClose onDone />
import React, { useCallback, useEffect, useState } from "react";
import { Button, Checkbox, DateInput, Field, Modal, Pill, Select, Textarea } from "./kit";
import { DURATIONS, REASONS, errorText, karachiText, reasonLabel, suspensionsApi } from "./suspension";

const karachiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
const untilWords = (c) => (!c ? "" : c.permanent ? "permanently" : `until ${c.untilText || karachiText(c.until)} (Karachi time)`);
const ACTION = { suspend: "suspended", extend: "extended", lift: "lifted early", auto_lift: "ended on time", appeal_lift: "lifted on appeal" };

export function EnforcementOff() {
  return (
    <div className="k-note orange" role="note" data-testid="enforcement-off">
      <b>enforcement is off.</b> the suspension is saved, but the account keeps working until the account-status switch is turned on.
    </div>
  );
}

function DurationFields({ duration, setDuration, date, setDate, options = DURATIONS }) {
  return (
    <>
      <Field label="how long" htmlFor="susp-duration">
        <Select id="susp-duration" value={duration} onChange={(e) => setDuration(e.target.value)}>
          {options.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </Select>
      </Field>
      {duration === "custom" && (
        <Field label="last day (the end of that day, Karachi time)" htmlFor="susp-date">
          <DateInput id="susp-date" min={karachiToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      )}
    </>
  );
}

export function SuspendDialog({ id, name, enforced, onClose, onDone }) {
  const [duration, setDuration] = useState("7d");
  const [date, setDate] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = !!code && note.trim().length >= 3 && (duration !== "custom" || !!date);
  const submit = async () => {
    setBusy(true); setError("");
    try {
      const r = await suspensionsApi.suspend(id, { duration, date: duration === "custom" ? date : undefined, code, note: note.trim(), notify });
      onDone?.(r);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title={`suspend ${name || "this account"}`} sub="students, brands and employers. the account can still sign in to see why, appeal once, or delete itself." icon="pause" tone="orange" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>cancel</Button><Button variant="danger" loading={busy} disabled={!ready || busy} onClick={submit} data-testid="suspend-confirm">suspend</Button></>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {enforced === false && <EnforcementOff />}
        <DurationFields duration={duration} setDuration={setDuration} date={date} setDate={setDate} />
        <Field label="reason" htmlFor="susp-reason" hint="the account sees this in plain words.">
          <Select id="susp-reason" value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">choose a reason…</option>
            {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>
        </Field>
        <Field label="note (admins only)" htmlFor="susp-note" hint="what happened. required, never shown to the account.">
          <Textarea id="susp-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Checkbox label="e-mail the account that it's suspended" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        {error && <div className="k-note bad" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

export function ExtendDialog({ id, current, enforced, onClose, onDone }) {
  const [duration, setDuration] = useState("30d");
  const [date, setDate] = useState("");
  const [code, setCode] = useState(current?.code || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = note.trim().length >= 3 && (duration !== "custom" || !!date);
  const submit = async () => {
    setBusy(true); setError("");
    try {
      onDone?.(await suspensionsApi.extend(id, { duration, date: duration === "custom" ? date : undefined, code: code || undefined, note: note.trim() }));
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="extend the suspension" sub={`now ${untilWords(current)}. the new end must be later.`} icon="clock" tone="orange" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>cancel</Button><Button loading={busy} disabled={!ready || busy} onClick={submit}>extend</Button></>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {enforced === false && <EnforcementOff />}
        <DurationFields duration={duration} setDuration={setDuration} date={date} setDate={setDate} />
        <Field label="reason" htmlFor="ext-reason">
          <Select id="ext-reason" value={code} onChange={(e) => setCode(e.target.value)}>
            {!current?.code && <option value="">keep as it is</option>}
            {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>
        </Field>
        <Field label="why extend (admins only)" htmlFor="ext-note">
          <Textarea id="ext-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <div className="k-note bad" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

export function LiftDialog({ id, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true); setError("");
    try { onDone?.(await suspensionsApi.lift(id, note.trim())); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="lift the suspension now" sub="the account works again at once and gets an 'active again' push and e-mail." icon="check" tone="green" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>cancel</Button><Button loading={busy} disabled={note.trim().length < 3 || busy} onClick={submit}>lift now</Button></>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Field label="why (admins only)" htmlFor="lift-note">
          <Textarea id="lift-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <div className="k-note bad" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

/** The account's suspension on its profile: state, actions, history */
export function SuspensionCard({ id, name, onChanged }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState("");
  const load = useCallback(() => {
    setError("");
    suspensionsApi.account(id).then(setInfo).catch((e) => setError(errorText(e, "couldn't load the suspension.")));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const done = () => { setDialog(""); load(); onChanged?.(); };
  if (error) return <div className="k-note bad" role="alert">{error}</div>;
  if (!info) return <div className="tdcp-card tdcp-empty" role="status">loading suspension…</div>;
  const c = info.current;
  return (
    <section className="tdcp-card" style={{ padding: 22 }} data-testid="suspension-card">
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, flex: 1 }}>suspension</h2>
        {c ? <Pill tone="red" dot>{c.permanent ? "permanently suspended" : "suspended"}</Pill> : <Pill tone="green" dot>active</Pill>}
      </div>
      {info.enforced === false && <div style={{ marginBottom: 12 }}><EnforcementOff /></div>}
      {c ? (
        <div className="tdcp-facts" style={{ marginBottom: 14 }}>
          <div className="tdcp-fact"><span>until</span><span>{c.permanent ? "permanently" : `${c.untilText || karachiText(c.until)} (Karachi time)`}</span></div>
          <div className="tdcp-fact"><span>reason</span><span>{c.code ? reasonLabel(c.code) : c.reason || "–"}</span></div>
          {c.note && <div className="tdcp-fact"><span>note</span><span>{c.note}</span></div>}
          <div className="tdcp-fact"><span>by</span><span>{c.source === "older" ? "an earlier report action" : (info.history.find((h) => h.action === "suspend")?.byName || "–")}</span></div>
          {c.at && <div className="tdcp-fact"><span>since</span><span>{karachiText(c.at)}</span></div>}
        </div>
      ) : null}
      {info.canSuspend ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!c && <Button variant="danger" icon="pause" onClick={() => setDialog("suspend")} data-testid="open-suspend">suspend…</Button>}
          {c && !c.permanent && <Button variant="secondary" onClick={() => setDialog("extend")}>extend…</Button>}
          {c && <Button variant="secondary" onClick={() => setDialog("lift")}>lift now…</Button>}
        </div>
      ) : <div className="k-note" role="note">{info.cannotReason}</div>}
      {info.history.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ fontSize: 14, margin: "0 0 8px", color: "var(--muted)" }}>history</h3>
          <div className="tdcp-facts">
            {info.history.map((h, i) => (
              <div className="tdcp-fact" key={i}>
                <span>{ACTION[h.action] || h.action}{h.code ? ` · ${reasonLabel(h.code)}` : ""}{h.untilText ? ` · until ${h.untilText}` : h.action === "suspend" || h.action === "extend" ? " · permanently" : ""}{h.note ? ` · ${h.note}` : ""}</span>
                <span>{karachiText(h.at)}{h.byName ? ` · ${h.byName}` : ""}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {dialog === "suspend" && <SuspendDialog id={id} name={name} enforced={info.enforced} onClose={() => setDialog("")} onDone={done} />}
      {dialog === "extend" && <ExtendDialog id={id} current={c} enforced={info.enforced} onClose={() => setDialog("")} onDone={done} />}
      {dialog === "lift" && <LiftDialog id={id} onClose={() => setDialog("")} onDone={done} />}
    </section>
  );
}

export default SuspensionCard;
