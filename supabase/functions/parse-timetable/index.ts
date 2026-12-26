import { adminClient, userIdFromToken } from '../_shared/clients.ts'
import { totalScans } from '../_shared/scans.ts'
import { supabaseUsageStore } from '../_shared/usage.ts'
import { handleParse } from './handler.ts'

const supabase = adminClient()

Deno.serve((req) =>
  handleParse(req, {
    getUserId: (token) => userIdFromToken(supabase, token),
    getTotalScans: (userId) => totalScans(supabase, userId),
    usage: supabaseUsageStore(supabase),
    geminiKey: Deno.env.get('GEMINI_API_KEY')?.trim() || undefined,
    groqKey: Deno.env.get('GROQ_API_KEY')?.trim() || undefined,
  })
)
