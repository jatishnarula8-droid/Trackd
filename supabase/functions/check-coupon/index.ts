import { adminClient, userIdFromToken } from '../_shared/clients.ts'
import { priceKey } from '../_shared/scans.ts'
import { supabaseUsageStore } from '../_shared/usage.ts'
import { handleCheckCoupon } from './handler.ts'

const supabase = adminClient()

Deno.serve((req) =>
  handleCheckCoupon(req, {
    getUserId: (token) => userIdFromToken(supabase, token),
    findCoupon: async (code) => {
      const { data, error } = await supabase.from('coupons').select('discount_percent').eq('code', code).maybeSingle()
      if (error) throw new Error(`coupon lookup failed: ${error.message}`)
      return data ?? undefined
    },
    hasUsed: async (userId, code) => {
      const { data, error } = await supabase
        .from('user_coupons')
        .select('coupon_code')
        .eq('user_id', userId)
        .eq('coupon_code', code)
        .maybeSingle()
      if (error) throw new Error(`redemption lookup failed: ${error.message}`)
      return !!data
    },
    getBasePrice: async (product) => {
      const { data, error } = await supabase.from('app_settings').select('value').eq('key', priceKey(product)).single()
      const price = parseFloat(data?.value)
      if (error || !Number.isFinite(price) || price < 0) throw new Error(`${priceKey(product)} setting is missing or invalid`)
      return price
    },
    usage: supabaseUsageStore(supabase),
  })
)
