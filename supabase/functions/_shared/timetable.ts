// Timetable parsing with Gemini, falling back to Groq. Moved here from the app's GeminiService.ts
// so the API keys never leave the server. Prompt, models and fallback rule are unchanged.

export const MAX_FILE_BYTES = 5 * 1024 * 1024
/** base64 is 4/3 the size of the file, plus room for the rest of the JSON body */
export const MAX_BODY_BYTES = Math.ceil((MAX_FILE_BYTES * 4) / 3) + 16 * 1024

export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
])

const PROVIDER_TIMEOUT_MS = 100_000

export interface ParsedSubject {
  id: string
  name: string
  code: string
  teacher: string
  days: string[]
  time: string
  threshold: number
}

/** Size in bytes of the data a base64 string encodes. */
export function base64Bytes(b64: string): number {
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  return Math.floor((b64.length * 3) / 4) - padding
}

export const isBase64 = (s: string) => s.length > 0 && s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s)

/** Sections look like "A2" or "UG1-E". Anything else is dropped so it can't steer the prompt. */
export function cleanSection(raw: unknown): string {
  if (typeof raw !== 'string') return 'N.A.'
  const s = raw.replace(/[^A-Za-z0-9 ._()/-]/g, '').trim().slice(0, 20)
  return s || 'N.A.'
}

export function buildPrompt(section: string): string {
  return `You are a timetable parser for an Indian engineering college. Extract subjects from this timetable as SEPARATE entries for each type: Lecture (L), Tutorial (T), and Practical/Lab (P) — because attendance is tracked independently for each.

The user belongs to section: ${section}.

HOW TO IDENTIFY THE USER'S SUBJECTS:
- The timetable may have multiple sections arranged in columns or rows (e.g., A1, A2, A3, A4, or labels like "ALL", "Common", "UG1-E-ALL").
- A subject belongs to the user if it appears under:
  a) The user's exact section column/row (e.g., "${section}"), OR
  b) A combined/shared group that includes the user's section (e.g., a cell that spans multiple sections, or is labelled "ALL", "Common", "UG1-E-ALL", "UG1AI-ALL", etc.)
- If a row/column/cell is not labelled with any section, it applies to ALL students.

STRICT RULES:
1. ONLY extract subjects that belong to section "${section}" OR are shared across all sections. Ignore all entries that belong exclusively to other sections.
2. Create a SEPARATE entry for each course code + type combination. Example: 22PHT102(L) and 22PHT102(T) are two separate entries.
3. Create a SEPARATE entry for EACH day a class occurs. If a class happens on Monday and Wednesday, do NOT combine them into one entry. Make one entry for Monday and a separate entry for Wednesday.
4. If a class or lab spans multiple consecutive periods (e.g., 09:00–11:00 AM), DO NOT create a merged time slot. Instead, split it into individual period rows matching the institution's standard period timings (e.g., one entry for "09:00–09:55 AM" and another for "10:00–10:55 AM").. CRITICAL: When splitting, you MUST use the exact time strings from the column/row headers of the timetable. Do NOT invent or guess time intervals like "12:00 to 12:50".
5. For all time slots, use the EXACT time strings as printed in the headers of the timetable. Do not round, approximate, or change them (e.g., "09:00–09:55 AM" must NOT become "09:00–09:50 AM").
6. Use the course list table (usually at the bottom of the timetable image) to resolve the full subject name from the course code.
7. Append the type to the name. Example: "Modern Physics - Lecture", "Modern Physics - Tutorial", "Modern Physics - Lab".
8. Ignore Saturday, Sunday, empty/free slots, and any entry that does NOT belong to section "${section}".
9. Return ONLY a raw JSON array. No markdown, no backticks, no explanation text.
10. SORTING: The final JSON array MUST be strictly ordered chronologically. First by Day of the week (Monday to Friday), and then by Time (morning to evening). Do not return a jumbled sequence.

Output format:
[{"name": "Modern Physics - Lecture", "code": "22PHT102-L", "teacher": "Dr. Manoj Kumar", "days": ["Monday"], "time": "09:00-09:55AM"}, {"name": "Modern Physics - Lecture", "code": "22PHT102-L", "teacher": "Dr. Manoj Kumar", "days": ["Wednesday"], "time": "09:00-09:55AM"}]`
}

/**
 * A provider call that failed. `message` is safe to log; `detail` holds the provider's response body,
 * which is only ever logged after redact() and never sent to the app.
 */
export class ProviderError extends Error {
  constructor(
    readonly provider: 'gemini' | 'groq',
    readonly status: number | null,
    readonly detail: string,
  ) {
    super(`${provider} failed${status ? ` (${status})` : ''}`)
  }
}

/** Removes the given secrets from text before it is logged. */
export function redact(text: string, secrets: (string | undefined)[]): string {
  let out = text
  for (const s of secrets) if (s && s.length >= 8) out = out.split(s).join('[redacted]')
  return out
}

export interface ParseOptions {
  base64: string
  mimeType: string
  section: string
  geminiKey?: string
  groqKey?: string
  fetchFn?: typeof fetch
  log?: (msg: string) => void
  /** Waits between retries. Tests pass a no-op so they don't actually wait. */
  sleep?: (ms: number) => Promise<void>
  /** Clock for the retry deadline. */
  nowMs?: () => number
}

/** Waits before each Gemini retry when it's busy. Random jitter is added so a crowd doesn't retry in step. */
export const BUSY_RETRY_DELAYS_MS = [2_000, 5_000]
const RETRY_JITTER_MS = 1_000
/** No retries after this long, so the whole request stays inside Supabase's time limit. */
const RETRY_DEADLINE_MS = 60_000

/** Over its rate limit (429) or overloaded (503): worth waiting and trying again, not the photo's fault. */
export function isBusy(e: unknown): boolean {
  return e instanceof ProviderError && (e.status === 429 || e.status === 503)
}

const asProviderError = (provider: 'gemini' | 'groq', e: unknown) =>
  e instanceof ProviderError ? e : new ProviderError(provider, null, String((e as Error)?.message ?? e))

/**
 * Gemini first, retried twice when busy. Then Groq when Gemini is busy, out of quota or blocked
 * (the app's original rule, plus 503 overload). Throws a ProviderError; check isBusy() on it.
 */
export async function parseTimetable(opts: ParseOptions): Promise<ParsedSubject[]> {
  const prompt = buildPrompt(opts.section)
  const fetchFn = opts.fetchFn ?? fetch
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const nowMs = opts.nowMs ?? Date.now
  const log = (m: string) => opts.log?.(redact(m, [opts.geminiKey, opts.groqKey]))

  if (!opts.geminiKey) {
    if (!opts.groqKey) throw new ProviderError('gemini', null, 'no provider keys configured')
    return await callGroq(opts.base64, opts.mimeType, opts.groqKey, prompt, fetchFn)
  }

  const started = nowMs()
  let err: ProviderError
  for (let attempt = 0; ; attempt++) {
    try {
      return await callGemini(opts.base64, opts.mimeType, opts.geminiKey, prompt, fetchFn)
    } catch (e) {
      err = asProviderError('gemini', e)
      log(`${err.message}: ${err.detail.slice(0, 300)}`)
      const canRetry = isBusy(err) && attempt < BUSY_RETRY_DELAYS_MS.length && nowMs() - started < RETRY_DEADLINE_MS
      if (!canRetry) break
      const wait = BUSY_RETRY_DELAYS_MS[attempt] + Math.floor(Math.random() * RETRY_JITTER_MS)
      log(`gemini busy, retrying in ${wait} ms`)
      await sleep(wait)
    }
  }

  const fallBack =
    isBusy(err) ||
    err.status === 403 ||
    err.detail.includes('PERMISSION_DENIED') ||
    err.detail.includes('API_KEY_SERVICE_BLOCKED')
  if (!fallBack || !opts.groqKey) throw err
  log('falling back to groq')
  try {
    return await callGroq(opts.base64, opts.mimeType, opts.groqKey, prompt, fetchFn)
  } catch (e2) {
    const err2 = asProviderError('groq', e2)
    log(`${err2.message}: ${err2.detail.slice(0, 300)}`)
    // Gemini was busy, so nothing has judged the photo yet: report busy, not "couldn't read"
    throw isBusy(err) ? err : err2
  }
}

async function callGemini(base64: string, mimeType: string, apiKey: string, prompt: string, fetchFn: typeof fetch) {
  // Key in a header, not the URL, so it can't end up in any logged URL or error.
  const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: base64 } }, { text: prompt }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 65536, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  })
  if (!res.ok) throw new ProviderError('gemini', res.status, await res.text().catch(() => ''))

  const data = await res.json()
  const parts = data?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parts) || parts.length === 0) {
    const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || 'empty response'
    throw new ProviderError('gemini', res.status, `no content (${reason})`)
  }
  return parseJsonResponse(parts.map((p: { text?: string }) => p.text || '').join(''))
}

async function callGroq(base64: string, mimeType: string, apiKey: string, prompt: string, fetchFn: typeof fetch) {
  const res = await fetchFn('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'qwen/qwen3.6-27b',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
          ],
        },
      ],
      temperature: 0,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  })
  if (!res.ok) throw new ProviderError('groq', res.status, await res.text().catch(() => ''))

  const data = await res.json()
  const text = data?.choices?.[0]?.message?.content
  if (!text) throw new ProviderError('groq', res.status, 'no content')
  return parseJsonResponse(text)
}

export function parseJsonResponse(raw: string): ParsedSubject[] {
  let text = raw
  // Pull out the JSON part if the model wrapped it in prose or code fences
  const firstArrayIdx = text.indexOf('[')
  const firstObjectIdx = text.indexOf('{')
  const startIdx =
    firstArrayIdx !== -1 && (firstObjectIdx === -1 || firstArrayIdx < firstObjectIdx) ? firstArrayIdx : firstObjectIdx
  if (startIdx !== -1) {
    const lastIdx = text.lastIndexOf(startIdx === firstArrayIdx ? ']' : '}')
    if (lastIdx !== -1 && lastIdx > startIdx) text = text.substring(startIdx, lastIdx + 1)
  }

  let parsed: unknown
  try {
    // Fast path: valid JSON. The repairs below can corrupt valid values, so they're only a fallback.
    parsed = JSON.parse(text)
  } catch {
    parsed = parseLenientJson(text)
  }
  return normalizeParsed(parsed)
}

function parseLenientJson(text: string): unknown {
  let cleaned = text.replace(/\/\*[\s\S]*?\*\/|([^\\:]|^)\/\/.*$/gm, '$1')
  cleaned = cleaned.replace(/,(\s*[\]}])/g, '$1').trim()
  cleaned = cleaned.replace(/([{,]\s*)'([\w\-]+)'(\s*:)/g, '$1"$2"$3')
  cleaned = cleaned.replace(/([{,]\s*)([\w\-]+)(\s*:)/g, '$1"$2"$3')
  cleaned = cleaned.replace(/(:\s*)'([^']*)'/g, '$1"$2"')
  cleaned = cleaned.replace(/([\[,]\s*)'([^']*)'/g, '$1"$2"')
  try {
    return JSON.parse(cleaned)
  } catch (err) {
    // Timetable content isn't logged; the length is enough to debug with.
    throw new Error(`model output was not JSON (${(err as Error).message}; ${text.length} chars)`)
  }
}

const newId = () => `${Date.now()}${Math.random().toString().slice(2, 10)}`

function normalizeParsed(input: unknown): ParsedSubject[] {
  let parsed = input
  // Groq's json_object mode returns an object, e.g. { "subjects": [...] }
  if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
    const first = Object.values(parsed as Record<string, unknown>)[0]
    if (Array.isArray(first)) parsed = first
  }
  if (!Array.isArray(parsed)) throw new Error('Parsed timetable content is not an array.')

  return parsed
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      id: newId(),
      name: String(item.name || 'Unknown'),
      code: String(item.code || item.name || 'UNKNOWN').toUpperCase(),
      teacher: String(item.teacher || ''),
      days: Array.isArray(item.days) ? item.days.map(String) : item.days ? [String(item.days)] : [],
      time: String(item.time || ''),
      threshold: 75,
    }))
}
