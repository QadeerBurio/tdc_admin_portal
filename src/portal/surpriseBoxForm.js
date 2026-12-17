// surpriseBoxForm.js: the brand's Surprise Box form rules (fix/loyalty-boxes), kept apart from the screen so they
// can be tested on their own.
//   ALLERGENS                the checklist (the usual ones); "none known" is its own box
//   toggleAllergen(list, a)  the comma list with `a` added or removed ("gluten, dairy")
//   allergenNotesFor(form)   what the server stores as the allergen notes: "none known", or "contains or may contain:
//                            gluten, dairy" plus anything the brand wrote under "more details"
//   formProblems(form)       what stops saving (shown under the form): allergens not answered
//   formWarnings(form, now)  what the brand should look at, without stopping them: no saving for students, a free box,
//                            pickup already started
import { karachiToUtc } from "../services/surplusApi";

export const ALLERGENS = ["gluten", "dairy", "eggs", "nuts", "peanuts", "soy", "fish", "shellfish", "sesame"];
export const NONE_KNOWN = "none known";

const listOf = (s) => String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

export function toggleAllergen(list, a) {
  const items = listOf(list);
  const next = items.includes(a) ? items.filter((x) => x !== a) : [...items, a];
  return next.join(", ");
}

export const isNoneKnown = (form) => !!form?.noneKnown || String(form?.allergenNotes || "").trim().toLowerCase() === NONE_KNOWN;

/** the extra note the brand typed (the generated "contains…" part and "none known" are not theirs) */
export function extraNote(notes) {
  const s = String(notes || "").trim();
  if (s.toLowerCase() === NONE_KNOWN) return "";
  return s.replace(/^contains or may contain:[^.]*\.?\s*/i, "");
}

export function allergenNotesFor(form) {
  if (isNoneKnown(form)) return NONE_KNOWN;
  // a box saved before (or duplicated) whose allergens weren't touched keeps its notes exactly as written
  if (!form?.allergensTouched && form?.allergenExtra === undefined && String(form?.allergenNotes || "").trim()) return String(form.allergenNotes).trim();
  const items = listOf(form?.allergens);
  const extra = String(form?.allergenExtra ?? extraNote(form?.allergenNotes)).trim();
  const head = items.length ? `contains or may contain: ${items.join(", ")}.` : "";
  return [head, extra].filter(Boolean).join(" ");
}

export function formProblems(form) {
  const out = [];
  if (!isNoneKnown(form) && !listOf(form?.allergens).length && String(form?.allergenExtra ?? extraNote(form?.allergenNotes)).trim().length < 3) {
    out.push("tick the allergens in the box, or \"none known\"");
  }
  return out;
}

export function formWarnings(form, now = new Date()) {
  const out = [];
  const price = Number(form?.price);
  const usual = Number(form?.listPrice);
  if (form?.price !== "" && form?.listPrice !== "" && Number.isFinite(price) && Number.isFinite(usual)) {
    if (price === 0) out.push({ id: "free", text: "the box is free: students pay nothing at pickup." });
    else if (usual > 0 && price >= usual) out.push({ id: "no-saving", text: "students see no saving: the price is the same as the usual value. surprise boxes usually sell at a third to a half of it." });
  }
  const start = form?.pickupStart ? karachiToUtc(form.pickupStart) : null;
  if (start && new Date(start) <= now) out.push({ id: "started", text: "pickup has already started: students can only order until orders close (30 minutes before pickup ends, unless you set it)." });
  return out;
}
