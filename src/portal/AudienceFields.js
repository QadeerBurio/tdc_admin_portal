// portal/AudienceFields.js — who sees an event (Phase 2: event audience + My Campus), for Admin Events and the Event
// Creator form. Public: every student and guest (All Events). University: only students whose saved university is that
// one (My Campus in the app); the university comes from the directory (UniversitySelect), never typed.
// Locked (read only) once the event has registrations: the server refuses the change too.
//   <AudienceFields idPrefix="ev2" value={{ audience, universityId, universityName }} onChange={(v) => …} locked={bool} error="…" />
import React from "react";
import UniversitySelect from "./UniversitySelect";

export const EMPTY_AUDIENCE = { audience: "public", universityId: "", universityName: "" };

/** the error for an audience, or "" */
export function audienceError(v) {
  return v?.audience === "university" && !v.universityId ? "Choose the university from the list" : "";
}

export default function AudienceFields({ idPrefix = "aud", value = EMPTY_AUDIENCE, onChange, locked = false, error = "" }) {
  const v = { ...EMPTY_AUDIENCE, ...(value || {}) };
  const set = (patch) => onChange?.({ ...v, ...patch });
  const uniId = `${idPrefix}-audience-university`;
  return (
    <fieldset className="k-field" data-audience-fields={idPrefix} style={{ border: 0, padding: 0, margin: 0 }} aria-describedby={`${idPrefix}-audience-help`}>
      <legend className="k-label">audience *</legend>
      {locked ? (
        <div className="k-note" id={`${idPrefix}-audience-help`}>
          {v.audience === "university" ? `University: ${v.universityName || "one university"} (My Campus)` : "Public: every student (All Events)"}.
          {" "}Students have registered, so the audience can't change.
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label="audience" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" name={`${idPrefix}-audience`} value="public" checked={v.audience !== "university"} onChange={() => set({ audience: "public", universityId: "", universityName: "" })} />
              public
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" name={`${idPrefix}-audience`} value="university" checked={v.audience === "university"} onChange={() => set({ audience: "university" })} />
              university
            </label>
          </div>
          <div className="k-hint" id={`${idPrefix}-audience-help`}>
            {v.audience === "university"
              ? "Only students whose saved university is this one see it, in My Campus in the app. Guests and other universities' students can't open it."
              : "Every student and guest sees it in All Events."}
          </div>
          {v.audience === "university" && (
            <div style={{ marginTop: 8 }}>
              <label className="k-label" htmlFor={uniId}>university *</label>
              <UniversitySelect id={uniId} value={v.universityName} onChange={(name, u) => set({ universityName: name, universityId: u?.id || "" })} />
            </div>
          )}
          {error && <div className="k-note bad" role="alert">{error}</div>}
        </>
      )}
    </fieldset>
  );
}
