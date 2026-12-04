// eventCreator/CheckIn.js — /event-creator/check-in (Phase 3a, flag eventTeamV1): checking students in at the door from a
// phone browser. The camera reads the ticket QR on the student's app ticket screen (the code TDC-XXXX-XXXX); the code
// can also be typed. Each scan shows one big result with a colour and a sound:
//   valid (green)  already checked in (orange: when, by whom)  wrong event / cancelled / invalid (red)
// The server checks a ticket in once (two phones scanning the same ticket: one check-in). The counter
// (checked in / registered) refreshes after every scan and every 10 seconds. Owner and manager can undo a check-in;
// outside the window (3 hours before the start to 6 hours after the end) only the owner can override.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, EmptyState, Field, Input, PageHeader, PageLoading, Pill, Select, Checkbox, toast } from "../../portal/kit";
import * as ec from "./ecApi";

export const RESULT = {
  valid: { title: "valid: let them in", tone: "#1f9d55", text: "#ffffff" },
  already: { title: "already checked in", tone: "#f0a020", text: "#111111" },
  wrong_event: { title: "wrong event", tone: "#d64545", text: "#ffffff" },
  cancelled: { title: "cancelled ticket", tone: "#d64545", text: "#ffffff" },
  invalid: { title: "not a valid ticket", tone: "#d64545", text: "#ffffff" },
};
const REPEAT_MS = 3000; // the same code seen again by the camera within 3 s is the same scan

// a short beep (Web Audio): high for valid, a double low tone otherwise. Silently nothing without audio.
let audioCtx = null;
function beep(ok) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    const tones = ok ? [[880, 0, 0.18]] : [[220, 0, 0.18], [220, 0.25, 0.18]];
    for (const [hz, at, len] of tones) {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = hz;
      o.type = ok ? "sine" : "square";
      g.gain.value = 0.15;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(audioCtx.currentTime + at);
      o.stop(audioCtx.currentTime + at + len);
    }
  } catch { /* no sound */ }
  try { if (navigator.vibrate) navigator.vibrate(ok ? 80 : [120, 60, 120]); } catch { /* no vibration */ }
}

// the camera, kept running between scans
function Scanner({ onCode, paused }) {
  const id = useMemo(() => `ec-qr-${Math.random().toString(36).slice(2)}`, []);
  const [error, setError] = useState("");
  const cb = useRef(onCode);
  cb.current = onCode;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  useEffect(() => {
    let scanner = null;
    let stopped = false;
    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (stopped) return;
      scanner = new Html5Qrcode(id);
      return scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 240 }, (text) => { if (!pausedRef.current) cb.current(text); }, () => {});
    }).catch((e) => setError(e?.message || "the camera isn't available: type the code instead"));
    return () => { stopped = true; if (scanner) scanner.stop().catch(() => {}); };
  }, [id]);
  return (
    <>
      <div id={id} className="sb-qr" style={{ width: "100%", maxWidth: 420, margin: "0 auto" }} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
    </>
  );
}

export function ScanResult({ result, canUndo, onUndo, busy }) {
  if (!result) return null;
  const r = RESULT[result.result] || RESULT.invalid;
  const t = result.ticket;
  return (
    <section data-result={result.result} aria-live="assertive" role="status"
      style={{ background: r.tone, color: r.text, borderRadius: 18, padding: "20px 18px", margin: "12px 0", textAlign: "center" }}>
      <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.15 }}>{r.title}</div>
      {t && result.result !== "wrong_event" && (
        <div style={{ fontSize: 18, marginTop: 8 }}>
          <b>{t.name}</b>{t.university ? ` · ${t.university}` : ""}
          <div>seat {t.seat} of {t.seats}{t.tier ? ` · ${t.tier}` : ""} · {t.code}</div>
        </div>
      )}
      {result.result === "already" && <div style={{ fontSize: 16, marginTop: 6 }}>at {ec.karachi(result.checkedInAt, { weekday: undefined, year: undefined })}{result.checkedInBy ? ` by ${result.checkedInBy}` : ""}</div>}
      {result.result === "wrong_event" && <div style={{ fontSize: 16, marginTop: 6 }}>this ticket is for another event</div>}
      {result.result === "cancelled" && <div style={{ fontSize: 16, marginTop: 6 }}>{result.reason === "event" ? "this event was cancelled" : "this ticket was cancelled or isn't paid"}</div>}
      {canUndo && ["valid", "already"].includes(result.result) && t && (
        <Button variant="secondary" size="sm" style={{ marginTop: 12 }} loading={busy} onClick={() => onUndo(t.code)}>undo this check-in</Button>
      )}
    </section>
  );
}

export default function CheckIn({ wid }) {
  const [list, setList] = useState({ loading: true });
  const [draftId, setDraftId] = useState(() => new URLSearchParams(window.location.search).get("event") || "");
  const [ev, setEv] = useState(null);
  const [result, setResult] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [override, setOverride] = useState(false);
  const last = useRef({ code: "", at: 0 });
  const inflight = useRef(false);

  useEffect(() => {
    ec.checkinEvents(wid).then((d) => setList({ loading: false, data: d })).catch((e) => setList({ loading: false, error: ec.errorText(e) }));
  }, [wid]);
  const items = list.data?.items || [];
  const chosen = items.find((i) => i.draftId === draftId) || items.find((i) => i.open) || items[0] || null;
  const canUndo = !!list.data?.canUndo;
  const canOverride = !!list.data?.canOverride;

  const refresh = useCallback(() => {
    if (!chosen) return;
    ec.checkinEvent(wid, chosen.draftId).then((d) => { if (d?.event) setEv(d.event); }).catch(() => {});
  }, [wid, chosen]);
  useEffect(() => { setEv(chosen); setResult(null); }, [chosen]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 10000); return () => clearInterval(t); }, [refresh]);

  const send = useCallback(async (raw) => {
    if (!chosen || inflight.current) return;
    const text = String(raw || "").trim();
    if (!text) return;
    const now = Date.now();
    if (text === last.current.code && now - last.current.at < REPEAT_MS) return;
    last.current = { code: text, at: now };
    inflight.current = true;
    setBusy(true);
    try {
      const r = await ec.scan(wid, chosen.draftId, text, override);
      setResult(r);
      setEv((e) => ({ ...(e || chosen), checkedIn: r.checkedIn, registered: r.registered }));
      beep(r.result === "valid");
      setCode("");
    } catch (e) {
      const d = e?.response?.data;
      if (d?.code === "OUTSIDE_WINDOW") toast(canOverride ? "check-in is closed for this event now: tick override to check in anyway" : "check-in is closed for this event now", "error");
      else toast(ec.errorText(e), "error");
      beep(false);
    } finally { inflight.current = false; setBusy(false); }
  }, [wid, chosen, override, canOverride]);

  const undo = async (c) => {
    if (!chosen) return;
    setBusy(true);
    try {
      const r = await ec.undoCheckin(wid, chosen.draftId, c);
      setResult(null);
      setEv((e) => ({ ...(e || chosen), checkedIn: r.checkedIn, registered: r.registered }));
      toast("check-in undone");
    } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(false); }
  };

  if (list.loading) return <PageLoading label="loading your events…" />;
  if (list.error) return <EmptyState icon="alert" tone="red" title="couldn't open check-in" text={list.error} />;
  if (!items.length) return <EmptyState icon="qr" tone="green" title="no events to check in" text="published events you can check in for show here." />;
  const cur = ev || chosen;
  const w = cur.window;
  return (
    <>
      <PageHeader title="check-in" sub="scan the QR on the student's ticket, or type the code." />
      <Field label="event" htmlFor="ci-event">
        <Select id="ci-event" value={chosen.draftId} onChange={(e) => setDraftId(e.target.value)}>
          {items.map((i) => <option key={i.draftId} value={i.draftId}>{i.title}{i.date ? ` · ${i.date}` : ""}</option>)}
        </Select>
      </Field>
      <Card title={cur.title} icon="ticket" tone="green" action={cur.open ? <Pill tone="green">check-in open</Pill> : <Pill tone="sand">closed</Pill>}>
        <div data-counter style={{ fontSize: 34, fontWeight: 800, textAlign: "center" }} aria-live="polite">
          {cur.checkedIn ?? 0} <span style={{ fontSize: 18, fontWeight: 600 }}>/ {cur.registered ?? 0} checked in</span>
        </div>
        {w && <p className="muted" style={{ textAlign: "center", fontSize: 13, margin: "6px 0 0" }}>open {ec.karachi(w.opensAt)} to {ec.karachi(w.closesAt)}</p>}
        {cur.status === "cancelled" && <p className="alert alert-error">this event was cancelled</p>}
        {!cur.open && canOverride && <Checkbox label="override: check in outside the window (logged)" checked={override} onChange={(e) => setOverride(e.target.checked)} />}
      </Card>
      <ScanResult result={result} canUndo={canUndo} onUndo={undo} busy={busy} />
      <Card title="scan" icon="qr" tone="sand">
        {camera ? <Scanner onCode={send} paused={busy} /> : <Button icon="qr" onClick={() => setCamera(true)}>start the camera</Button>}
        {camera && <Button variant="secondary" size="sm" style={{ marginTop: 8 }} onClick={() => setCamera(false)}>stop the camera</Button>}
        <form onSubmit={(e) => { e.preventDefault(); last.current = { code: "", at: 0 }; send(code); }} style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <Input aria-label="ticket code" placeholder="TDC-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" style={{ flex: "1 1 180px", fontSize: 18 }} />
          <Button type="submit" loading={busy} disabled={!code.trim()}>check in</Button>
        </form>
      </Card>
    </>
  );
}
