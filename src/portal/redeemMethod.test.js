// feat/redeem-method: one wording for how students redeem, on every portal card (rewards, offers, the brand's checks).
import { offerRedeemsBy, rewardRedeemsBy, redeemMethodOf } from "./redeemMethod";

test("rewards: the stored choice, or the voucher type for older rewards", () => {
  expect(rewardRedeemsBy({ redeemMethod: "qr" })).toBe("Redeems by: QR at counter");
  expect(rewardRedeemsBy({ voucher: { version: 2 } })).toBe("Redeems by: QR at counter");
  expect(rewardRedeemsBy({ kind: "tdc_card_discount" })).toBe("Redeems by: Promo code");
  expect(rewardRedeemsBy({ kind: "brand_perk", voucher: { totalStock: 4 } })).toBe("Redeems by: Promo code");
  // feat/redeem-methods: both, in a fixed order
  expect(rewardRedeemsBy({ redeemMethods: ["code", "qr"] })).toBe("Redeems by: QR at counter · Promo code");
  expect(rewardRedeemsBy({ redeemMethods: ["code"], voucher: { version: 2 } })).toBe("Redeems by: Promo code");
  expect(redeemMethodOf(null)).toBe("code");
});

test("offers: in-store = QR at counter, online = promo code, or both; none says nothing", () => {
  expect(offerRedeemsBy({ isInStore: true })).toBe("Redeems by: QR at counter");
  expect(offerRedeemsBy({ isOnline: true })).toBe("Redeems by: Promo code");
  expect(offerRedeemsBy({ isInStore: true, isOnline: true })).toBe("Redeems by: QR at counter or Promo code");
  expect(offerRedeemsBy({ isInStore: false, isOnline: false })).toBe("");
});
