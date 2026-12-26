import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/** What the current app sells. It sends `product: 'scan_pack'`. */
export const SCANS_PER_PACK = 5
/** What Premium included. Old installs still sell it; they send no product. */
export const SCANS_PER_PREMIUM = 15

export type Product = 'scan_pack' | 'premium'

/** Anything other than an explicit scan pack is an old install buying Premium. */
export const productOf = (raw: unknown): Product => (raw === 'scan_pack' ? 'scan_pack' : 'premium')

/** The app_settings key holding a product's price in rupees. */
export const priceKey = (product: Product) => (product === 'scan_pack' ? 'scan_pack_price' : 'premium_price')

export const scansFor = (product: Product) => (product === 'scan_pack' ? SCANS_PER_PACK : SCANS_PER_PREMIUM)

/**
 * Adds scans to an account. `reference` names the payment or coupon; the table allows each one once
 * per account, so repeating a request can't add scans twice. Returns how many were added (0 if repeated).
 */
export async function grantScans(
  supabase: SupabaseClient,
  userId: string,
  scans: number,
  reference: string,
): Promise<number> {
  const { error } = await supabase.from('scan_credits').insert({ user_id: userId, scans, reference })
  if (!error) return scans
  if (error.code === '23505') return 0
  throw new Error(`Failed to add scans: ${error.message}`)
}

/** Every scan ever added to an account (not what's left). */
export async function totalScans(supabase: SupabaseClient, userId: string): Promise<number> {
  const { data, error } = await supabase.from('scan_credits').select('scans').eq('user_id', userId)
  if (error) throw new Error(`scan_credits lookup failed: ${error.message}`)
  return (data ?? []).reduce((sum: number, row: { scans: number }) => sum + row.scans, 0)
}
