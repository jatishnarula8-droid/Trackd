// Razorpay rejects orders below 100 paise (₹1).
export const RAZORPAY_MIN_AMOUNT_PAISE = 100

/**
 * Clamps a coupon's discount to 0–100. Unchanged from the original create-order: a missing field
 * (undefined) counts as 100%, but an empty column (null) counts as 0%.
 */
export function discountOf(raw: unknown): number {
  const n = raw === undefined ? 100 : Number(raw) || 0
  return Math.min(100, Math.max(0, n))
}

/**
 * What the student pays, in paise. 0 means free (no payment needed).
 * create-order charges this and check-coupon previews it, so they can never disagree.
 */
export function amountInPaise(basePriceInr: number, discountPercent: number): number {
  const paise = Math.round(basePriceInr * (1 - discountPercent / 100) * 100)
  if (paise <= 0) return 0
  return Math.max(paise, RAZORPAY_MIN_AMOUNT_PAISE)
}
