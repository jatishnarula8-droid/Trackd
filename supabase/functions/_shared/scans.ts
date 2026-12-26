import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/** What Premium included. Old installs still sell it; they send no product. */
export const SCANS_PER_PREMIUM = 15

export type Product = 'scan_pack' | 'premium'

/** Anything other than an explicit scan pack is an old install buying Premium. */
export const productOf = (raw: unknown): Product => (raw === 'scan_pack' ? 'scan_pack' : 'premium')

/** What's being sold: its full price in rupees and the scans it adds. */
export interface Offer {
  price: number
  scans: number
}

export const PACK_GONE = "That pack isn't on sale any more. Go back and choose another."

/**
 * Looks up the price and size on the server, never from the app. Packs are the scan_packs rows an
 * admin edits; no packId means the smallest pack. Returns null if the pack has been deleted.
 */
export async function loadOffer(supabase: SupabaseClient, product: Product, packId: unknown): Promise<Offer | null> {
  if (product === 'premium') {
    const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'premium_price').single()
    const price = parseFloat(data?.value)
    if (error || !Number.isFinite(price) || price < 0) throw new Error('premium_price setting is missing or invalid')
    return { price, scans: SCANS_PER_PREMIUM }
  }
  let query = supabase.from('scan_packs').select('scans, price_inr')
  if (packId !== undefined && packId !== null) {
    if (!Number.isSafeInteger(packId)) return null
    query = query.eq('id', packId)
  }
  const { data, error } = await query.order('scans').limit(1).maybeSingle()
  if (error) throw new Error(`scan pack lookup failed: ${error.message}`)
  return data ? { price: Number(data.price_inr), scans: data.scans } : null
}

/**
 * Scans a paid order adds. The number is written on the order when it's created, so editing or
 * deleting a pack while someone is paying doesn't change what they get.
 */
export function scansOnOrder(notes: { product?: unknown; scans?: unknown }): number {
  const scans = Number(notes.scans)
  if (Number.isSafeInteger(scans) && scans > 0) return scans
  return productOf(notes.product) === 'premium' ? SCANS_PER_PREMIUM : 5 // orders made before packs were editable
}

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
