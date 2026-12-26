import { bearerToken, corsHeaders, fail, json, readJsonBody } from '../_shared/http.ts'
import { amountInPaise, discountOf } from '../_shared/pricing.ts'
import { type Offer, PACK_GONE, type Product, productOf } from '../_shared/scans.ts'
import { reserve, type UsageStore } from '../_shared/usage.ts'

export const CHECKS_PER_HOUR = 10
const INVALID = "That coupon isn't valid or has already been used."

export interface CouponDeps {
  getUserId(token: string): Promise<string | null>
  /** The coupon's discount_percent, or undefined if there's no such code */
  findCoupon(code: string): Promise<{ discount_percent: number | null } | undefined>
  hasUsed(userId: string, code: string): Promise<boolean>
  getOffer(product: Product, packId: unknown): Promise<Offer | null>
  usage: UsageStore
  now?: () => Date
  log?: (msg: string) => void
}

/**
 * POST { code, product?, packId? } -> 200 { valid: false, error } or { valid: true, code, discountPercent, basePrice, price, free }
 * Prices are in rupees and match what create-order will charge. Unknown and already-used codes get the
 * same answer, so the response doesn't reveal which codes exist.
 */
export async function handleCheckCoupon(req: Request, deps: CouponDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return fail(405, 'bad_request', 'Use POST.')
  const now = deps.now?.() ?? new Date()
  const log = deps.log ?? console.error

  try {
    const userId = await deps.getUserId(bearerToken(req))
    if (!userId) return fail(401, 'unauthorized', 'Sign in again to continue.')

    const read = await readJsonBody(req, 1024)
    if (!read.ok) return read.response
    const code = typeof read.body.code === 'string' ? read.body.code.trim().toUpperCase() : ''
    if (!code) return fail(400, 'bad_request', 'Enter a coupon code.')

    // Every check counts, valid or not: this is what stops someone guessing codes.
    const slot = await reserve(
      deps.usage,
      userId,
      'coupon_check',
      [
        {
          since: new Date(now.getTime() - 60 * 60 * 1000),
          max: CHECKS_PER_HOUR,
          code: 'limit_hour',
          message: 'Too many coupon attempts. Try again in an hour.',
        },
      ],
      'ok',
      now,
    )
    if (!slot.ok) return fail(429, slot.code, slot.message)

    if (code.length > 32 || !/^[A-Z0-9_-]+$/.test(code)) return json({ valid: false, error: INVALID })
    const coupon = await deps.findCoupon(code)
    if (!coupon || (await deps.hasUsed(userId, code))) return json({ valid: false, error: INVALID })

    const offer = await deps.getOffer(productOf(read.body.product), read.body.packId)
    if (!offer) return fail(400, 'pack_gone', PACK_GONE)
    const basePrice = offer.price
    const discountPercent = discountOf(coupon.discount_percent)
    const paise = amountInPaise(basePrice, discountPercent)
    return json({ valid: true, code, discountPercent, basePrice, price: paise / 100, free: paise === 0 })
  } catch (e) {
    log(`check-coupon: unexpected error: ${(e as Error)?.message ?? e}`)
    return fail(500, 'server_error', "Couldn't check the coupon. Try again in a minute.")
  }
}
