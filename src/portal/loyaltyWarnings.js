// loyaltyWarnings.js (fix/loyalty-boxes): what a brand should look at before publishing a loyalty program. These
// never stop saving; they explain a choice that is easy to make by accident.
//   no end date          the program runs until the brand ends it
//   stamp card, 1 visit  every visit earns the reward
//   "replace" on 0%      an offer that gives 0% always loses to the reward: "replace" and "add on top" are the same
//   no reward expiry     rewards can wait for ever (use within 0 days)
export function loyaltyWarnings(form, offers = []) {
  const out = [];
  if (!form) return out;
  if (!form.endDate) out.push({ id: "no-end", text: "no end date: the program runs until you end it. you can add one any time." });
  if (form.mode === "reward") {
    const rw = form.reward || {};
    if (Number(rw.visitsNeeded) === 1) out.push({ id: "one-visit", text: "a stamp card with 1 visit gives the reward on every visit. most brands pick 3 to 5." });
    if (rw.kind !== "item" && rw.combine === "replace") {
      const chosen = (form.eligibleOfferIds || []).length ? offers.filter((o) => form.eligibleOfferIds.includes(String(o._id))) : offers;
      if (chosen.some((o) => !Number(o.discountPercentage))) out.push({ id: "replace-zero", text: "some of your offers give 0%: there the reward always replaces the offer, so \"replace\" works like \"add on top\"." });
    }
    if (rw.expiryDays !== "" && Number(rw.expiryDays) === 0) out.push({ id: "no-expiry", text: "rewards never expire: students can keep one for as long as they like." });
  }
  return out;
}
