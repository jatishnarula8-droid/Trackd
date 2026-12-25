import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/** One semester. */
export const PREMIUM_MONTHS = 5

/** Adds calendar months in UTC, clamping to the month's last day (31 Jan + 1 month = 28/29 Feb, not 3 Mar). */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime())
  const day = d.getUTCDate()
  d.setUTCMonth(d.getUTCMonth() + months)
  if (d.getUTCDate() < day) d.setUTCDate(0)
  return d
}

export type PremiumWindow = { active: false } | { active: true; since: Date; until: Date | null }

/**
 * Whether a profile's Premium is live right now, and when its current semester began.
 * No end date recorded (older accounts) counts as active, matching the app; the semester is then
 * taken as the last 5 months.
 */
export function premiumWindow(
  profile: { is_premium?: boolean | null; premium_until?: string | null } | null,
  now = new Date(),
): PremiumWindow {
  if (!profile?.is_premium) return { active: false }
  const until = profile.premium_until ? new Date(profile.premium_until) : null
  if (until && (Number.isNaN(until.getTime()) || until <= now)) return { active: false }
  return { active: true, since: addMonths(until ?? now, -PREMIUM_MONTHS), until }
}

/**
 * Turns Premium on until `startsAt` + 5 months. Never shortens a later end date the user
 * already has. The result depends only on `startsAt`, so calling this twice for the same
 * payment gives the same end date (a replayed verify-payment can't extend Premium).
 * Returns the end date as an ISO string.
 */
export async function grantPremium(
  supabase: SupabaseClient,
  userId: string,
  status: 'Paid' | 'Code',
  startsAt: Date,
): Promise<string> {
  const { data: profile, error: readError } = await supabase
    .from('profiles')
    .select('premium_until')
    .eq('id', userId)
    .maybeSingle()
  if (readError) throw new Error('Failed to read profile: ' + readError.message)

  let until = addMonths(startsAt, PREMIUM_MONTHS)
  const current = profile?.premium_until ? new Date(profile.premium_until) : null
  if (current && current > until) until = current

  const { error: updateError } = await supabase
    .from('profiles')
    .update({
      is_premium: true,
      premium_status: status,
      premium_until: until.toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)
  if (updateError) throw new Error('Failed to unlock premium: ' + updateError.message)

  return until.toISOString()
}
