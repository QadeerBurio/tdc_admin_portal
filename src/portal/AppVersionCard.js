// src/portal/AppVersionCard.js
// feat/app-version-admin: which app versions may still be used (features page → "app version").
//   minimum      phones below it get a full "update required" screen (can't be closed)
//   recommended  phones below it get a banner they can close
//   message      an optional line on both (what's new)
// Empty = nothing shown. The app reads it within a minute (GET /api/app/version-policy).
// Server: GET / PUT /api/admin/features/app-version (features.manage, logged with the reason).
import React, { useEffect, useState } from "react";
import featuresApi from "../services/featuresApi";
import { Card, Field, Input, Textarea, Button, Pill, PageLoading, toast } from "./kit";

const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

/** the form's problems: { minimum?, recommended?, message?, reason? } */
export function problemsOf(form) {
  const p = {};
  const min = form.minimum.trim();
  const rec = form.recommended.trim();
  if (min && !VERSION_RE.test(min)) p.minimum = "like 1.3.6, or leave empty";
  if (rec && !VERSION_RE.test(rec)) p.recommended = "like 1.3.6, or leave empty";
  if (!p.minimum && !p.recommended && min && rec && compareVersions(min, rec) > 0) p.minimum = "can't be above recommended";
  if (form.message.trim().length > 200) p.message = "200 characters at most";
  if (!form.reason.trim()) p.reason = "say why (it goes in the admin log)";
  return p;
}

export default function AppVersionCard() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState({ minimum: "", recommended: "", message: "", reason: "" });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let live = true;
    featuresApi.appVersion()
      .then((p) => { if (!live) return; setSaved(p); setForm({ minimum: p?.minimum || "", recommended: p?.recommended || "", message: p?.message || "", reason: "" }); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const problems = problemsOf(form);
  const show = (k) => (touched ? problems[k] : undefined);
  const changed = saved && (form.minimum.trim() !== (saved.minimum || "") || form.recommended.trim() !== (saved.recommended || "") || form.message.trim() !== (saved.message || ""));

  const save = async () => {
    setTouched(true);
    if (Object.keys(problemsOf(form)).length) return;
    setSaving(true);
    try {
      const p = await featuresApi.setAppVersion({ minimum: form.minimum.trim(), recommended: form.recommended.trim(), message: form.message.trim(), reason: form.reason.trim() });
      setSaved(p);
      setForm({ minimum: p.minimum || "", recommended: p.recommended || "", message: p.message || "", reason: "" });
      setTouched(false);
      toast("app version saved: phones see it within a minute");
    } catch (e) {
      toast(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (error) return <Card title="app version" icon="phone"><p className="k-note bad">couldn't load: {error}</p></Card>;
  if (!saved) return <PageLoading minHeight={200} />;

  return (
    <Card title="app version" icon="phone" action={saved.updatedAt ? <span className="k-hint">last change {new Date(saved.updatedAt).toLocaleString()}</span> : null}>
      <p className="k-hint" style={{ marginTop: 0 }}>
        Phones on an older app version are asked to update. Leave a box empty to ask nobody. The app checks when it opens.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "6px 0 14px" }}>
        <Pill tone={saved.minimum ? "red" : "sand"}>{saved.minimum ? `required: ${saved.minimum}+` : "nobody blocked"}</Pill>
        <Pill tone={saved.recommended ? "yellow" : "sand"}>{saved.recommended ? `recommended: ${saved.recommended}+` : "no banner"}</Pill>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
        <Field label="minimum version" htmlFor="av-min" error={show("minimum")} hint="below it: a full 'update required' screen that can't be closed">
          <Input id="av-min" placeholder="e.g. 1.3.5" value={form.minimum} onChange={set("minimum")} invalid={!!show("minimum")} />
        </Field>
        <Field label="recommended version" htmlFor="av-rec" error={show("recommended")} hint="below it: a banner the student can close">
          <Input id="av-rec" placeholder="e.g. 1.3.6" value={form.recommended} onChange={set("recommended")} invalid={!!show("recommended")} />
        </Field>
      </div>
      <Field label="message (optional)" htmlFor="av-msg" error={show("message")} hint={`${form.message.trim().length}/200 · shown on the screen and the banner`} style={{ marginTop: 14 }}>
        <Textarea id="av-msg" rows={2} placeholder="e.g. new push sounds and faster deals" value={form.message} onChange={set("message")} invalid={!!show("message")} />
      </Field>
      <Field label="why the change" htmlFor="av-why" error={show("reason")} style={{ marginTop: 14 }}>
        <Input id="av-why" placeholder="e.g. old builds don't get pushes" value={form.reason} onChange={set("reason")} invalid={!!show("reason")} />
      </Field>
      {form.minimum.trim() && !show("minimum") && form.minimum.trim() !== (saved.minimum || "") && (
        <p className="k-note warn" style={{ marginTop: 12 }}>
          Everyone below {form.minimum.trim()} will be blocked until they update. Make sure that version is live in both the Play Store and the App Store first.
        </p>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
        <Button icon="check" onClick={save} loading={saving} disabled={!changed}>save</Button>
      </div>
    </Card>
  );
}
