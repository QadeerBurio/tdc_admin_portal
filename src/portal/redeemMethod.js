// How students redeem (feat/redeem-method). Rewards: one method; older rewards carry none, so it follows from the
// voucher type (a QR brand voucher is scanned at the counter, everything else is a code), as on the server.
// Offers: in-store = QR at counter, online = promo code, or both.
export const REDEEM_LABELS = { qr: "QR at counter", code: "Promo code" };
export const redeemMethodOf = (r) => r?.redeemMethod || (Number(r?.voucher?.version) === 2 ? "qr" : "code");
// one or both (feat/redeem-methods): the reward's redeemMethods, else its single method as before
export const redeemMethodsOf = (r) => (Array.isArray(r?.redeemMethods) && r.redeemMethods.length
  ? ["qr", "code"].filter((m) => r.redeemMethods.includes(m))
  : [redeemMethodOf(r)]);
export const rewardRedeemsBy = (r) => `Redeems by: ${redeemMethodsOf(r).map((m) => REDEEM_LABELS[m]).join(" · ")}`;
// the admin form's three choices
export const METHOD_CHOICES = { qr: ["qr"], code: ["code"], both: ["qr", "code"] };
export const choiceOf = (methods) => (methods.length === 2 ? "both" : methods[0]);
export const offerRedeemsBy = (o) => {
  const methods = [o?.isInStore && REDEEM_LABELS.qr, o?.isOnline && REDEEM_LABELS.code].filter(Boolean);
  return methods.length ? `Redeems by: ${methods.join(" or ")}` : "";
};
