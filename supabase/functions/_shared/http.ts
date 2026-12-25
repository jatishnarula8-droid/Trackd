export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })

/** A client-safe error: a stable `code` for the app to branch on, and a message it can show. */
export const fail = (status: number, code: string, error: string) => json({ code, error }, status)

export const bearerToken = (req: Request) => (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()

/** Reads a JSON body, refusing anything over `maxBytes` before and after reading it. */
export async function readJsonBody(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: Response }> {
  const tooLarge = () => ({ ok: false as const, response: fail(413, 'too_large', 'That file is over 5 MB. Use a smaller photo or PDF.') })
  const declared = Number(req.headers.get('Content-Length') ?? '0')
  if (declared > maxBytes) return tooLarge()

  let text: string
  try {
    text = await req.text()
  } catch {
    return { ok: false, response: fail(400, 'bad_request', 'The request could not be read.') }
  }
  if (text.length > maxBytes) return tooLarge()

  try {
    const body = JSON.parse(text)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object')
    return { ok: true, body }
  } catch {
    return { ok: false, response: fail(400, 'bad_request', 'The request was not valid JSON.') }
  }
}
