// fix/loyalty-boxes: the brand form rules (Surprise Box allergens and warnings, loyalty warnings)
import { ALLERGENS, toggleAllergen, allergenNotesFor, formProblems, formWarnings, isNoneKnown, extraNote } from "./surpriseBoxForm";
import { loyaltyWarnings } from "./loyaltyWarnings";

const box = (over = {}) => ({ allergens: "", allergenNotes: "", price: "300", listPrice: "900", pickupStart: "", ...over });

test("allergen checklist: toggle on and off, the usual list", () => {
  expect(ALLERGENS).toEqual(expect.arrayContaining(["gluten", "dairy", "nuts"]));
  expect(toggleAllergen("", "gluten")).toBe("gluten");
  expect(toggleAllergen("gluten", "dairy")).toBe("gluten, dairy");
  expect(toggleAllergen("gluten, dairy", "gluten")).toBe("dairy");
});

test("allergen notes: none known, or contains… plus the brand's own note", () => {
  expect(allergenNotesFor(box({ noneKnown: true }))).toBe("none known");
  expect(isNoneKnown(box({ allergenNotes: "None known" }))).toBe(true);
  expect(allergenNotesFor(box({ allergens: "gluten, dairy" }))).toBe("contains or may contain: gluten, dairy.");
  expect(allergenNotesFor(box({ allergens: "nuts", allergenExtra: "made near sesame" }))).toBe("contains or may contain: nuts. made near sesame");
  // an older box's notes keep the brand's own words when edited
  expect(extraNote("contains or may contain: gluten. fried in shared oil")).toBe("fried in shared oil");
  expect(allergenNotesFor(box({ allergens: "", allergenNotes: "contains wheat and milk" }))).toBe("contains wheat and milk");
  // untouched on a duplicate / edit: kept exactly; once the checklist changes, rebuilt with the brand's note kept
  expect(allergenNotesFor(box({ allergens: "gluten, dairy", allergenNotes: "contains gluten and dairy" }))).toBe("contains gluten and dairy");
  expect(allergenNotesFor(box({ allergens: "gluten", allergenNotes: "contains gluten and dairy", allergensTouched: true }))).toBe("contains or may contain: gluten. contains gluten and dairy");
});

test("allergens must be answered: a tick, none known, or a note", () => {
  expect(formProblems(box())).toEqual(["tick the allergens in the box, or \"none known\""]);
  expect(formProblems(box({ allergens: "gluten" }))).toEqual([]);
  expect(formProblems(box({ noneKnown: true }))).toEqual([]);
});

test("warnings: no saving, a free box, pickup already started", () => {
  expect(formWarnings(box()).map((w) => w.id)).toEqual([]);
  expect(formWarnings(box({ price: "900" })).map((w) => w.id)).toEqual(["no-saving"]);
  expect(formWarnings(box({ price: "0" })).map((w) => w.id)).toEqual(["free"]);
  const now = new Date("2026-12-17T12:00:00Z"); // 17:00 in Karachi
  expect(formWarnings(box({ pickupStart: "2026-12-17T16:30" }), now).map((w) => w.id)).toEqual(["started"]);
  expect(formWarnings(box({ pickupStart: "2026-12-17T18:00" }), now).map((w) => w.id)).toEqual([]);
});

test("loyalty warnings: no end date, 1-visit stamp card, replace on a 0% offer, no expiry", () => {
  const offers = [{ _id: "o1", discountPercentage: 0 }, { _id: "o2", discountPercentage: 10 }];
  const base = { endDate: "2027-06-30", mode: "reward", eligibleOfferIds: [], reward: { visitsNeeded: 5, kind: "percent", combine: "stack", expiryDays: 60 } };
  expect(loyaltyWarnings(base, offers)).toEqual([]);
  expect(loyaltyWarnings({ ...base, endDate: "" }, offers).map((w) => w.id)).toEqual(["no-end"]);
  expect(loyaltyWarnings({ ...base, reward: { ...base.reward, visitsNeeded: 1 } }, offers).map((w) => w.id)).toEqual(["one-visit"]);
  expect(loyaltyWarnings({ ...base, reward: { ...base.reward, combine: "replace" } }, offers).map((w) => w.id)).toEqual(["replace-zero"]);
  expect(loyaltyWarnings({ ...base, eligibleOfferIds: ["o2"], reward: { ...base.reward, combine: "replace" } }, offers)).toEqual([]);
  expect(loyaltyWarnings({ ...base, reward: { ...base.reward, expiryDays: 0 } }, offers).map((w) => w.id)).toEqual(["no-expiry"]);
  expect(loyaltyWarnings({ ...base, mode: "tiers", reward: { ...base.reward, visitsNeeded: 1, expiryDays: 0 } }, offers)).toEqual([]);
});
