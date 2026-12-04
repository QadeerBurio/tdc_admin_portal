// eventCreator/OrganizerFields.js — the Events application fields, shared by the sign-up page (a new Events account)
// and "Apply for Events access" in the portal (an existing brand or employer). Only these are sent for Events.
//   <OrganizerFields value={v} onChange={setV} errors={{ field: "message" }} />
//   organizerErrors(v) → { field: message } (empty when ready to send)
//   organizerBody(v)   → the request body (without e-mail / password)
import React from "react";
import UniversitySelect from "../../portal/UniversitySelect";
import { WORKSPACE_TYPES } from "./ecApi";

export const EMPTY_ORGANIZER = { organizationName: "", type: "", universityName: "", universityId: "", phone: "", city: "", verificationMethod: "", universityEmail: "", documentKind: "society_letter", file: null };
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export function organizerErrors(v, { needsPhone = true } = {}) {
  const e = {};
  if (v.organizationName.trim().length < 2) e.organizationName = "organizer or organization name is required";
  if (!v.type) e.type = "pick a type";
  if (v.type === "university_society" && !v.universityId) e.universityId = "pick the society's university from the list";
  if (needsPhone && !/^0\d{10}$/.test(v.phone)) e.phone = "11 digits, starting with 0";
  if (!v.city.trim()) e.city = "city is required";
  if (!v.verificationMethod) e.verificationMethod = "choose how we verify you";
  if (v.verificationMethod === "university_email" && !validEmail(v.universityEmail)) e.universityEmail = "enter your official university e-mail";
  if (v.verificationMethod === "document" && !v.file) e.file = "choose a letter or ID card (PDF, JPEG, PNG or WebP, up to 5 MB)";
  if (v.file && v.file.size > 5 * 1024 * 1024) e.file = "the file is over 5 MB";
  return e;
}
export const organizerBody = (v) => ({
  organizationName: v.organizationName.trim(),
  type: v.type,
  ...(v.type === "university_society" ? { universityId: v.universityId } : {}),
  phone: v.phone,
  city: v.city.trim(),
  verificationMethod: v.verificationMethod,
  ...(v.verificationMethod === "university_email" ? { universityEmail: v.universityEmail.trim() } : {}),
});

export default function OrganizerFields({ value: v, onChange, errors = {}, showPhone = true, inputClass = "input", labelSuffix = "" }) {
  const set = (k, x) => onChange({ ...v, [k]: x });
  const err = (k) => (errors[k] ? <span className="field-error" id={`${k}-err`}>{errors[k]}</span> : null);
  const cls = (k) => `${inputClass}${errors[k] ? " invalid" : ""}`;
  return (
    <>
      <div className="field">
        <label htmlFor="organizationName">organizer / organization name{labelSuffix}</label>
        <input id="organizationName" className={cls("organizationName")} value={v.organizationName} onChange={(e) => set("organizationName", e.target.value)} placeholder="e.g. IBA Debating Society" autoComplete="organization" aria-describedby={errors.organizationName ? "organizationName-err" : undefined} />
        {err("organizationName")}
      </div>
      <div className="field">
        <label htmlFor="organizerType">type</label>
        <select id="organizerType" className={cls("type")} value={v.type} onChange={(e) => onChange({ ...v, type: e.target.value, ...(e.target.value !== "university_society" ? { universityId: "", universityName: "" } : {}), documentKind: e.target.value === "university_society" ? "society_letter" : "company_letter" })}>
          <option value="">choose…</option>
          {WORKSPACE_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {err("type")}
      </div>
      {v.type === "university_society" && (
        <div className="field">
          <label htmlFor="organizerUniversity">university</label>
          <UniversitySelect id="organizerUniversity" value={v.universityName} onChange={(name, u) => onChange({ ...v, universityName: name, universityId: u?.id || "" })} placeholder="pick the society's university" />
          {v.universityName && !v.universityId && <span className="field-error">the list is still loading: pick the university again</span>}
          {err("universityId")}
        </div>
      )}
      {showPhone && (
        <div className="field">
          <label htmlFor="organizerPhone">phone</label>
          <input id="organizerPhone" type="tel" inputMode="numeric" maxLength={11} className={cls("phone")} value={v.phone} onChange={(e) => set("phone", e.target.value.replace(/[^0-9]/g, ""))} placeholder="03XXXXXXXXX" autoComplete="tel" />
          {err("phone")}
        </div>
      )}
      <div className="field">
        <label htmlFor="organizerCity">city</label>
        <input id="organizerCity" className={cls("city")} value={v.city} onChange={(e) => set("city", e.target.value)} placeholder="e.g. Karachi" autoComplete="address-level2" />
        {err("city")}
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label">verification (reviewed by tdc)</legend>
        <label className="check"><input type="radio" name="verificationMethod" value="university_email" checked={v.verificationMethod === "university_email"} onChange={() => set("verificationMethod", "university_email")} /> <span>my official university e-mail</span></label>
        <label className="check"><input type="radio" name="verificationMethod" value="document" checked={v.verificationMethod === "document"} onChange={() => set("verificationMethod", "document")} /> <span>upload a letter or ID card</span></label>
        {err("verificationMethod")}
      </fieldset>
      {v.verificationMethod === "university_email" && (
        <div className="field">
          <label htmlFor="universityEmail">official university e-mail</label>
          <input id="universityEmail" type="email" className={cls("universityEmail")} value={v.universityEmail} onChange={(e) => set("universityEmail", e.target.value)} placeholder="you@university.edu.pk" autoComplete="off" />
          {err("universityEmail")}
        </div>
      )}
      {v.verificationMethod === "document" && (
        <div className="field">
          <label htmlFor="verificationFile">letter or ID card <span className="muted" style={{ fontWeight: 500 }}>(PDF, JPEG, PNG or WebP, up to 5 MB)</span></label>
          <select aria-label="what the document is" className={inputClass} value={v.documentKind} onChange={(e) => set("documentKind", e.target.value)} style={{ marginBottom: 8 }}>
            <option value="society_letter">society letter</option>
            <option value="university_id_card">university ID card</option>
            <option value="company_letter">company letter</option>
            <option value="other">other</option>
          </select>
          <input id="verificationFile" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => set("file", e.target.files?.[0] || null)} />
          {err("file")}
        </div>
      )}
    </>
  );
}
