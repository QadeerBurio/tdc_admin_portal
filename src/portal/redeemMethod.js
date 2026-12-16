// How students redeem (feat/redeem-method). Rewards: one method; older rewards carry none, so it follows from the
// voucher type (a QR brand voucher is scanned at the counter, everything else is a code), as on the server.
// Offers: in-store = QR at counter, online = promo code, or both.
export const REDEEM_LABELS = { qr: "QR at counter", code: "Promo code" };
export const redeemMethodOf = (r) => r?.redeemMethod || (Number(r?.voucher?.version) === 2 ? "qr" : "code");
export const rewardRedeemsBy = (r) => `Redeems by: ${REDEEM_LABELS[redeemMethodOf(r)]}`;
export const offerRedeemsBy = (o) => {
  const methods = [o?.isInStore && REDEEM_LABELS.qr, o?.isOnline && REDEEM_LABELS.code].filter(Boolean);
  return methods.length ? `Redeems by: ${methods.join(" or ")}` : "";
};
