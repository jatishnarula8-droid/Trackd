import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

export type UsageKind = 'parse' | 'parse_attempt' | 'coupon_check'
export type UsageStatus = 'pending' | 'ok'

/** Rows in public.ai_usage. Kept behind an interface so the limit logic can be tested without a database. */
export interface UsageStore {
  insert(userId: string, kind: UsageKind, status: UsageStatus): Promise<number>
  /** Rows since `since` that are 'ok', or 'pending' and newer than `pendingSince` (older pending rows are crashed runs). */
  count(userId: string, kind: UsageKind, since: Date, pendingSince: Date): Promise<number>
  markOk(id: number): Promise<void>
  remove(id: number): Promise<void>
}

export interface Limit {
  since: Date
  max: number
  code: string
  message: string
}

/** A run that never finished (function crashed or timed out) stops counting after this long. */
export const PENDING_TTL_MS = 10 * 60 * 1000

export type Reservation = { ok: true; id: number } | { ok: false; code: string; message: string }

/**
 * Takes one unit of usage if every limit allows it.
 * Inserts first and counts after, so two requests racing each other both see both rows:
 * a burst can't slip past the limit (at worst, both of a racing pair are refused).
 */
export async function reserve(
  store: UsageStore,
  userId: string,
  kind: UsageKind,
  limits: Limit[],
  status: UsageStatus,
  now = new Date(),
): Promise<Reservation> {
  const id = await store.insert(userId, kind, status)
  const pendingSince = new Date(now.getTime() - PENDING_TTL_MS)
  for (const limit of limits) {
    const used = await store.count(userId, kind, limit.since, pendingSince)
    if (used > limit.max) {
      await store.remove(id)
      return { ok: false, code: limit.code, message: limit.message }
    }
  }
  return { ok: true, id }
}

export function supabaseUsageStore(supabase: SupabaseClient): UsageStore {
  return {
    async insert(userId, kind, status) {
      const { data, error } = await supabase
        .from('ai_usage')
        .insert({ user_id: userId, kind, status })
        .select('id')
        .single()
      if (error || !data) throw new Error(`ai_usage insert failed: ${error?.message ?? 'no row'}`)
      return data.id as number
    },
    async count(userId, kind, since, pendingSince) {
      const { count, error } = await supabase
        .from('ai_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('kind', kind)
        .gte('created_at', since.toISOString())
        .or(`status.eq.ok,created_at.gte."${pendingSince.toISOString()}"`)
      if (error) throw new Error(`ai_usage count failed: ${error.message}`)
      return count ?? 0
    },
    async markOk(id) {
      const { error } = await supabase.from('ai_usage').update({ status: 'ok' }).eq('id', id)
      if (error) throw new Error(`ai_usage update failed: ${error.message}`)
    },
    async remove(id) {
      const { error } = await supabase.from('ai_usage').delete().eq('id', id)
      if (error) throw new Error(`ai_usage delete failed: ${error.message}`)
    },
  }
}
