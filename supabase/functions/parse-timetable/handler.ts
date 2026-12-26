import { bearerToken, corsHeaders, fail, json, readJsonBody } from '../_shared/http.ts'
import { reserve, type UsageStore } from '../_shared/usage.ts'
import {
  ALLOWED_MIME_TYPES,
  base64Bytes,
  cleanSection,
  isBase64,
  MAX_BODY_BYTES,
  MAX_FILE_BYTES,
  parseTimetable,
  redact,
  isBusy,
} from '../_shared/timetable.ts'

/** Tries per account in 24 hours, whether or not they find anything. Stops unlimited free AI calls. */
export const ATTEMPTS_PER_DAY = 15

export const NO_SCANS_MESSAGE = 'You have no scans left. Get more, or type your timetable in for free.'

/** Gemini (and Groq) are full: a crowd, or the daily cap in Google Cloud. The scan isn't counted. */
export const BUSY_MESSAGE = 'Lots of students are scanning right now. Try again in a few minutes, or type your timetable in.'

export interface ParseDeps {
  getUserId(token: string): Promise<string | null>
  /** Every scan ever added to the account. What's used is counted from `usage`. */
  getTotalScans(userId: string): Promise<number>
  usage: UsageStore
  geminiKey?: string
  groqKey?: string
  fetchFn?: typeof fetch
  /** Waits between busy retries (tests pass a no-op) */
  sleep?: (ms: number) => Promise<void>
  now?: () => Date
  log?: (msg: string) => void
}

/**
 * POST { file: base64, mimeType, section } -> 200 { subjects: [...] }
 * Errors are { code, error }: unauthorized, no_scans, bad_request, unsupported_type,
 * too_large, limit_day, busy, parse_failed, not_configured, server_error.
 */
export async function handleParse(req: Request, deps: ParseDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return fail(405, 'bad_request', 'Use POST.')

  const now = deps.now?.() ?? new Date()
  const secrets = [deps.geminiKey, deps.groqKey]
  const log = (m: string) => (deps.log ?? console.error)(redact(m, secrets))

  try {
    // 1. Who is calling
    const userId = await deps.getUserId(bearerToken(req))
    if (!userId) return fail(401, 'unauthorized', 'Sign in again to continue.')

    // 2. Has this account ever had scans? Cheap check before reading the upload.
    const totalScans = await deps.getTotalScans(userId)
    if (totalScans <= 0) return fail(402, 'no_scans', NO_SCANS_MESSAGE)

    // 3. The file
    const read = await readJsonBody(req, MAX_BODY_BYTES)
    if (!read.ok) return read.response
    const { file, mimeType, section } = read.body
    if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
      return fail(415, 'unsupported_type', 'Use a JPG, PNG or HEIC photo, or a PDF.')
    }
    if (typeof file !== 'string' || !isBase64(file)) return fail(400, 'bad_request', 'The file could not be read.')
    if (base64Bytes(file) > MAX_FILE_BYTES) return fail(413, 'too_large', 'That file is over 5 MB. Use a smaller photo or PDF.')

    if (!deps.geminiKey && !deps.groqKey) {
      log('parse-timetable: GEMINI_API_KEY and GROQ_API_KEY are both unset')
      return fail(503, 'not_configured', "Reading timetables isn't available right now. Type your timetable in instead.")
    }

    // 4. Take one scan. Failed or empty scans are given back below, so only successful scans count.
    const slot = await reserve(
      deps.usage,
      userId,
      'parse',
      [{ since: new Date(0), max: totalScans, code: 'no_scans', message: NO_SCANS_MESSAGE }],
      'pending',
      now,
    )
    if (!slot.ok) return fail(402, slot.code, slot.message)

    // Every attempt costs an AI call even when it finds nothing, so attempts have their own cap.
    const attempt = await reserve(
      deps.usage,
      userId,
      'parse_attempt',
      [
        {
          since: new Date(now.getTime() - 24 * 60 * 60 * 1000),
          max: ATTEMPTS_PER_DAY,
          code: 'limit_day',
          message: "That's too many tries for one day. Try again tomorrow, or type your timetable in.",
        },
      ],
      'ok',
      now,
    )
    if (!attempt.ok) {
      await deps.usage.remove(slot.id)
      return fail(429, attempt.code, attempt.message)
    }

    // 5. Read the timetable
    try {
      const subjects = await parseTimetable({
        base64: file,
        mimeType,
        section: cleanSection(section),
        geminiKey: deps.geminiKey,
        groqKey: deps.groqKey,
        fetchFn: deps.fetchFn,
        log,
        sleep: deps.sleep,
      })
      if (subjects.length === 0) await deps.usage.remove(slot.id)
      else await deps.usage.markOk(slot.id)
      return json({ subjects })
    } catch (e) {
      await deps.usage.remove(slot.id).catch((err) => log(`parse-timetable: could not release usage row: ${err}`))
      log(`parse-timetable: ${(e as Error)?.message ?? e}`)
      if (isBusy(e)) {
        // Our side was full, so it isn't one of their tries either
        await deps.usage.remove(attempt.id).catch((err) => log(`parse-timetable: could not release attempt row: ${err}`))
        return fail(503, 'busy', BUSY_MESSAGE)
      }
      return fail(502, 'parse_failed', "Couldn't read that timetable.")
    }
  } catch (e) {
    log(`parse-timetable: unexpected error: ${(e as Error)?.message ?? e}`)
    return fail(500, 'server_error', 'Something went wrong on our side. Try again in a minute.')
  }
}
