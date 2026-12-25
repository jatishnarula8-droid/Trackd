import { adminClient, userIdFromToken } from '../_shared/clients.ts'
import { supabaseUsageStore } from '../_shared/usage.ts'
import { handleParse } from './handler.ts'

const supabase = adminClient()

Deno.serve((req) =>
  handleParse(req, {
    getUserId: (token) => userIdFromToken(supabase, token),
    getProfile: async (userId) => {
      const { data, error } = await supabase.from('profiles').select('is_premium, premium_until').eq('id', userId).maybeSingle()
      if (error) throw new Error(`profile lookup failed: ${error.message}`)
      return data
    },
    usage: supabaseUsageStore(supabase),
    geminiKey: Deno.env.get('GEMINI_API_KEY')?.trim() || undefined,
    groqKey: Deno.env.get('GROQ_API_KEY')?.trim() || undefined,
  })
)
