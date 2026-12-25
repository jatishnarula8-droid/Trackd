import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/** Service-role client: bypasses RLS, so every function must check the caller itself. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** The signed-in user's id from their session token, or null if the token isn't valid. */
export async function userIdFromToken(supabase: SupabaseClient, token: string): Promise<string | null> {
  if (!token) return null
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data?.user) return null
  return data.user.id
}
