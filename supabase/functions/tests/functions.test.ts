// Run: npx deno test supabase/functions/tests/
// Uses in-memory stand-ins for the database and for Gemini/Groq, so no keys or network are needed.
import { assert, assertEquals, assertRejects, assertStringIncludes } from 'jsr:@std/assert@1'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { ATTEMPTS_PER_DAY, handleParse, type ParseDeps } from '../parse-timetable/handler.ts'
import { CHECKS_PER_HOUR, handleCheckCoupon, type CouponDeps } from '../check-coupon/handler.ts'
import { supabaseUsageStore, type UsageKind, type UsageStatus, type UsageStore } from '../_shared/usage.ts'
import { amountInPaise, discountOf } from '../_shared/pricing.ts'
import { addMonths } from '../_shared/premium.ts'
import { grantScans, loadOffer, productOf, scansOnOrder } from '../_shared/scans.ts'
import { isBusy, MAX_FILE_BYTES, parseJsonResponse, parseTimetable } from '../_shared/timetable.ts'

// ---------------------------------------------------------------- fakes

const GEMINI_KEY = 'gemini-secret-key-123456'
const GROQ_KEY = 'groq-secret-key-abcdef'

class Clock {
  constructor(public t = new Date('2027-01-10T10:00:00Z')) {}
  now = () => new Date(this.t)
  advance(ms: number) {
    this.t = new Date(this.t.getTime() + ms)
  }
}

class MemoryUsage implements UsageStore {
  rows: { id: number; userId: string; kind: UsageKind; status: UsageStatus; created: Date }[] = []
  private next = 1
  constructor(private clock: Clock) {}
  /** Scans used, without the attempt log */
  get scans() {
    return this.rows.filter((r) => r.kind === 'parse')
  }
  insert(userId: string, kind: UsageKind, status: UsageStatus) {
    const id = this.next++
    this.rows.push({ id, userId, kind, status, created: this.clock.now() })
    return Promise.resolve(id)
  }
  count(userId: string, kind: UsageKind, since: Date, pendingSince: Date) {
    return Promise.resolve(
      this.rows.filter(
        (r) => r.userId === userId && r.kind === kind && r.created >= since && (r.status === 'ok' || r.created >= pendingSince),
      ).length,
    )
  }
  markOk(id: number) {
    const r = this.rows.find((x) => x.id === id)
    if (r) r.status = 'ok'
    return Promise.resolve()
  }
  remove(id: number) {
    this.rows = this.rows.filter((x) => x.id !== id)
    return Promise.resolve()
  }
}

const SUBJECTS = [
  { name: 'Operating Systems - Lecture', code: 'cs301-l', teacher: 'Dr. Rao', days: ['Monday'], time: '09:00-09:55AM' },
  { name: 'DBMS - Lab', code: 'CS391-P', teacher: '', days: 'Tuesday', time: '11:00-12:50PM' },
]

type Call = { url: string; headers: Headers; body: string }
/**
 * Answers like Gemini/Groq would. `plan` maps provider -> status (200 = success with SUBJECTS).
 * A list gives one status per call, the last repeating: [503, 200] = busy once, then fine.
 */
type Plan = number | number[]
function fakeProviders(plan: { gemini?: Plan; groq?: Plan; empty?: boolean; leakKeys?: boolean }) {
  const calls: Call[] = []
  const seen = { gemini: 0, groq: 0 }
  const pick = (p: Plan | undefined, n: number) => (Array.isArray(p) ? p[Math.min(n, p.length - 1)] : p) ?? 200
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, headers: new Headers(init?.headers), body: String(init?.body ?? '') })
    const isGemini = url.includes('googleapis')
    const status = isGemini ? pick(plan.gemini, seen.gemini++) : pick(plan.groq, seen.groq++)
    if (status !== 200) {
      // Providers sometimes echo request details; make sure we never pass them on
      const echo = plan.leakKeys ? ` key=${GEMINI_KEY} auth=${GROQ_KEY}` : ''
      const reason = status === 403 ? 'PERMISSION_DENIED' : 'error'
      return new Response(`{"error":"${reason}${echo}"}`, { status })
    }
    const list = plan.empty ? [] : SUBJECTS
    if (isGemini) return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(list) }] } }] })
    return Response.json({ choices: [{ message: { content: JSON.stringify({ subjects: list }) } }] })
  }) as typeof fetch
  return { fetchFn, calls }
}

const PNG_B64 = btoa('fake-image-bytes-for-testing!') // valid base64, 4-aligned

function parseRequest(body: Record<string, unknown> = { file: PNG_B64, mimeType: 'image/png', section: 'A2' }, token = 'good') {
  return new Request('http://x/parse-timetable', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function parseDeps(over: Partial<ParseDeps> & { clock?: Clock; total?: number } = {}) {
  const clock = over.clock ?? new Clock()
  const logs: string[] = []
  const sleeps: number[] = []
  const deps: ParseDeps & { logs: string[]; sleeps: number[]; usage: MemoryUsage } = {
    getUserId: (t) => Promise.resolve(t === 'good' ? 'user-1' : null),
    getTotalScans: () => Promise.resolve(over.total ?? 100),
    usage: new MemoryUsage(clock),
    geminiKey: GEMINI_KEY,
    groqKey: GROQ_KEY,
    fetchFn: fakeProviders({}).fetchFn,
    now: clock.now,
    log: (m) => logs.push(m),
    sleep: (ms) => {
      sleeps.push(ms)
      return Promise.resolve()
    },
    logs,
    sleeps,
    ...over,
  } as ParseDeps & { logs: string[]; sleeps: number[]; usage: MemoryUsage }
  return deps
}

const body = async (r: Response) => await r.json()

// ---------------------------------------------------------------- parse-timetable

Deno.test('parse: refuses requests without a valid session', async () => {
  const res = await handleParse(parseRequest(undefined, 'bad'), parseDeps())
  assertEquals(res.status, 401)
  assertEquals((await body(res)).code, 'unauthorized')
})

Deno.test('parse: an account with no scans is refused before any AI call', async () => {
  const providers = fakeProviders({})
  const res = await handleParse(parseRequest(), parseDeps({ total: 0, fetchFn: providers.fetchFn }))
  assertEquals([res.status, (await body(res)).code], [402, 'no_scans'])
  assertEquals(providers.calls.length, 0)
})

Deno.test('parse: validates file type, encoding and size', async () => {
  let res = await handleParse(parseRequest({ file: PNG_B64, mimeType: 'text/html' }), parseDeps())
  assertEquals([res.status, (await body(res)).code], [415, 'unsupported_type'])

  res = await handleParse(parseRequest({ file: 'not base64!!', mimeType: 'image/png' }), parseDeps())
  assertEquals([res.status, (await body(res)).code], [400, 'bad_request'])

  const big = 'A'.repeat(Math.ceil(((MAX_FILE_BYTES + 3000) * 4) / 3 / 4) * 4)
  res = await handleParse(parseRequest({ file: big, mimeType: 'image/png' }), parseDeps())
  assertEquals([res.status, (await body(res)).code], [413, 'too_large'])

  const notJson = new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer good' }, body: '{oops' })
  res = await handleParse(notJson, parseDeps())
  assertEquals(res.status, 400)
})

Deno.test('parse: success returns the same subject format the app used before', async () => {
  const providers = fakeProviders({})
  const deps = parseDeps({ fetchFn: providers.fetchFn })
  const res = await handleParse(parseRequest(), deps)
  assertEquals(res.status, 200)
  const { subjects } = await body(res)
  assertEquals(subjects.length, 2)
  assertEquals(Object.keys(subjects[0]).sort(), ['code', 'days', 'id', 'name', 'teacher', 'threshold', 'time'])
  assertEquals(subjects[0].code, 'CS301-L') // upper-cased as before
  assertEquals(subjects[1].days, ['Tuesday']) // a string day becomes an array, as before
  assertEquals(subjects[0].threshold, 75)
  assert(!subjects[0].id.includes('.'), 'ids have no dots (PostgREST-safe)')

  // Key goes in a header, never in the URL; the prompt carries the cleaned section
  assertEquals(providers.calls.length, 1)
  assert(!providers.calls[0].url.includes(GEMINI_KEY))
  assertEquals(providers.calls[0].headers.get('x-goog-api-key'), GEMINI_KEY)
  assertStringIncludes(providers.calls[0].body, 'section: A2')

  assertEquals(deps.usage.scans.map((r) => r.status), ['ok'])
})

Deno.test('parse: a scan that finds nothing does not count', async () => {
  const deps = parseDeps({ fetchFn: fakeProviders({ empty: true }).fetchFn })
  const res = await handleParse(parseRequest(), deps)
  assertEquals(res.status, 200)
  assertEquals((await body(res)).subjects, [])
  assertEquals(deps.usage.scans.length, 0)
})

const who = (calls: Call[]) => calls.map((c) => (c.url.includes('groq') ? 'groq' : 'gemini'))

Deno.test('parse: falls back to Groq on busy/quota/blocked errors (429, 503, 403)', async () => {
  for (const [status, expected] of [
    [429, ['gemini', 'gemini', 'gemini', 'groq']], // busy: two retries first
    [503, ['gemini', 'gemini', 'gemini', 'groq']],
    [403, ['gemini', 'groq']], // blocked key: retrying won't help
  ] as const) {
    const providers = fakeProviders({ gemini: status })
    const res = await handleParse(parseRequest(), parseDeps({ fetchFn: providers.fetchFn }))
    assertEquals(res.status, 200, `gemini ${status}`)
    assertEquals(who(providers.calls), [...expected])
    assertEquals(providers.calls.at(-1)!.headers.get('authorization'), `Bearer ${GROQ_KEY}`)
    assertEquals((await body(res)).subjects.length, 2) // Groq's { subjects: [...] } wrapper unwrapped
  }
  // A plain server error does not fall back
  const providers = fakeProviders({ gemini: 500 })
  const deps = parseDeps({ fetchFn: providers.fetchFn })
  const res = await handleParse(parseRequest(), deps)
  assertEquals([res.status, (await body(res)).code], [502, 'parse_failed'])
  assertEquals(providers.calls.length, 1)
  assertEquals(deps.usage.scans.length, 0, 'a failed scan does not count')
})

Deno.test('parse: keys never appear in responses or logs, even when a provider echoes them', async () => {
  const deps = parseDeps({ fetchFn: fakeProviders({ gemini: 403, groq: 500, leakKeys: true }).fetchFn })
  const res = await handleParse(parseRequest(), deps)
  const text = await res.text()
  assertEquals(res.status, 502)
  for (const key of [GEMINI_KEY, GROQ_KEY]) {
    assert(!text.includes(key), 'response leaks a key')
    assert(!deps.logs.join('\n').includes(key), 'logs leak a key')
  }
  assert(deps.logs.some((l) => l.includes('[redacted]')), 'the echoed keys were redacted, not dropped silently')
})

Deno.test('parse: a busy Gemini is retried after a short random wait, and the scan then succeeds', async () => {
  const providers = fakeProviders({ gemini: [503, 200] })
  const deps = parseDeps({ fetchFn: providers.fetchFn })
  const res = await handleParse(parseRequest(), deps)
  assertEquals(res.status, 200)
  assertEquals(who(providers.calls), ['gemini', 'gemini'])
  assertEquals(deps.sleeps.length, 1)
  assert(deps.sleeps[0] >= 2000 && deps.sleeps[0] < 3000, `waited ${deps.sleeps[0]} ms`)
  assertEquals(deps.usage.scans.map((r) => r.status), ['ok'], 'a scan that succeeds on retry counts once')
})

Deno.test('parse: everything busy gives a clear "busy" answer, and the scan does not count', async () => {
  for (const [label, over] of [
    ['no Groq key', { groqKey: undefined }],
    ['Groq busy too', {}],
    ['Groq broken', {}],
  ] as const) {
    const groq = label === 'Groq busy too' ? 429 : 500
    const providers = fakeProviders({ gemini: 429, groq })
    const deps = parseDeps({ fetchFn: providers.fetchFn, ...over })
    const res = await handleParse(parseRequest(), deps)
    const b = await body(res)
    assertEquals([res.status, b.code], [503, 'busy'], label)
    assertStringIncludes(b.error, 'Try again in a few minutes')
    assertEquals(deps.sleeps.length, 2, `${label}: two retries`)
    assertEquals(deps.usage.rows.length, 0, `${label}: neither a scan nor a try is counted`)
  }
})

Deno.test('parse: no busy retries once 60 seconds have passed', async () => {
  const providers = fakeProviders({ gemini: 429 })
  let t = 0
  const sleeps: number[] = []
  const err = await parseTimetable({
    base64: PNG_B64, mimeType: 'image/png', section: 'A2', geminiKey: GEMINI_KEY, fetchFn: providers.fetchFn,
    nowMs: () => (t += 61_000), // every clock read is a minute later
    sleep: (ms) => (sleeps.push(ms), Promise.resolve()),
  }).catch((e) => e)
  assert(isBusy(err))
  assertEquals([providers.calls.length, sleeps.length], [1, 0])
})

Deno.test('parse: no keys configured gives a clear 503', async () => {
  const res = await handleParse(parseRequest(), parseDeps({ geminiKey: undefined, groqKey: undefined }))
  assertEquals([res.status, (await body(res)).code], [503, 'not_configured'])
})

Deno.test('parse: a pack of 5 gives 5 scans, all usable in one day; another pack gives 5 more', async () => {
  let total = 5
  const deps = parseDeps()
  deps.getTotalScans = () => Promise.resolve(total)
  for (let i = 0; i < 5; i++) assertEquals((await handleParse(parseRequest(), deps)).status, 200, `scan ${i + 1}`)
  const blocked = await handleParse(parseRequest(), deps)
  assertEquals([blocked.status, (await body(blocked)).code], [402, 'no_scans'])
  assertEquals(deps.usage.scans.length, 5, 'a refused request leaves no scan behind')
  total += 5
  assertEquals((await handleParse(parseRequest(), deps)).status, 200)
})

Deno.test('parse: scans do not expire or come back', async () => {
  const clock = new Clock()
  const deps = parseDeps({ clock, total: 1 })
  assertEquals((await handleParse(parseRequest(), deps)).status, 200)
  clock.advance(400 * 24 * 60 * 60 * 1000)
  assertEquals((await handleParse(parseRequest(), deps)).status, 402)
})

Deno.test(`parse: ${ATTEMPTS_PER_DAY} tries a day, even when nothing is found`, async () => {
  const clock = new Clock()
  const providers = fakeProviders({ empty: true })
  const deps = parseDeps({ clock, fetchFn: providers.fetchFn })
  for (let i = 0; i < ATTEMPTS_PER_DAY; i++) assertEquals((await handleParse(parseRequest(), deps)).status, 200)
  const blocked = await handleParse(parseRequest(), deps)
  assertEquals([blocked.status, (await body(blocked)).code], [429, 'limit_day'])
  assertEquals(providers.calls.length, ATTEMPTS_PER_DAY, 'no AI call once refused')
  assertEquals(deps.usage.scans.length, 0, 'no scans used')
  clock.advance(24 * 60 * 60 * 1000 + 1000)
  assertEquals((await handleParse(parseRequest(), deps)).status, 200)
})

Deno.test('parse: a crashed run stops counting after 10 minutes; a running one counts', async () => {
  const clock = new Clock()
  const deps = parseDeps({ clock, total: 1 })
  await deps.usage.insert('user-1', 'parse', 'pending')
  assertEquals((await handleParse(parseRequest(), deps)).status, 402, 'in-flight scans count')
  clock.advance(11 * 60 * 1000)
  assertEquals((await handleParse(parseRequest(), deps)).status, 200, 'stale pending rows are ignored')
})

Deno.test('parse: one user running out does not affect another', async () => {
  const deps = parseDeps({ total: 1 })
  await handleParse(parseRequest(), deps)
  assertEquals((await handleParse(parseRequest(), deps)).status, 402)
  deps.getUserId = () => Promise.resolve('user-2')
  assertEquals((await handleParse(parseRequest(), deps)).status, 200)
})

// ---------------------------------------------------------------- check-coupon

const COUPONS: Record<string, { discount_percent: number | null }> = {
  HALF: { discount_percent: 50 },
  FREE: { discount_percent: 100 },
  TINY: { discount_percent: 99 },
  EMPTY: { discount_percent: null },
}

function couponDeps(clock = new Clock(), used: string[] = []) {
  const deps: CouponDeps & { usage: MemoryUsage } = {
    getUserId: (t) => Promise.resolve(t === 'good' ? 'user-1' : null),
    findCoupon: (code) => Promise.resolve(COUPONS[code]),
    hasUsed: (_u, code) => Promise.resolve(used.includes(code)),
    getOffer: (product, packId) =>
      Promise.resolve(product === 'premium' ? { price: 25, scans: 15 } : packId === 7 ? { price: 19, scans: 5 } : null),
    usage: new MemoryUsage(clock),
    now: clock.now,
    log: () => {},
  }
  return deps
}
const couponRequest = (code: unknown, token = 'good') =>
  new Request('http://x/check-coupon', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ code }) })

Deno.test('coupon: needs a session', async () => {
  assertEquals((await handleCheckCoupon(couponRequest('HALF', 'bad'), couponDeps())).status, 401)
})

Deno.test('coupon: valid codes return the price create-order will charge', async () => {
  const deps = couponDeps()
  assertEquals(await body(await handleCheckCoupon(couponRequest(' half '), deps)), {
    valid: true, code: 'HALF', discountPercent: 50, basePrice: 25, price: 12.5, free: false,
  })
  assertEquals((await body(await handleCheckCoupon(couponRequest('FREE'), deps))).free, true)
  assertEquals((await body(await handleCheckCoupon(couponRequest('TINY'), deps))).price, 1, 'Razorpay ₹1 minimum')
  assertEquals((await body(await handleCheckCoupon(couponRequest('EMPTY'), deps))).price, 25, 'empty discount = 0%, as before')
})

Deno.test('coupon: a scan pack is quoted its own price; a deleted pack is refused', async () => {
  const ask = (packId: number) => new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer good' }, body: JSON.stringify({ code: 'HALF', product: 'scan_pack', packId }) })
  const b = await body(await handleCheckCoupon(ask(7), couponDeps()))
  assertEquals([b.basePrice, b.price], [19, 9.5])
  const gone = await handleCheckCoupon(ask(8), couponDeps())
  assertEquals([gone.status, (await body(gone)).code], [400, 'pack_gone'])
})

Deno.test('coupon: unknown, used and malformed codes all get the same answer', async () => {
  const deps = couponDeps(new Clock(), ['HALF'])
  const answers = await Promise.all(
    ['NOPE', 'HALF', "x'; drop table--"].map(async (c) => await body(await handleCheckCoupon(couponRequest(c), deps))),
  )
  for (const a of answers) assertEquals(a, { valid: false, error: "That coupon isn't valid or has already been used." })
})

Deno.test(`coupon: ${CHECKS_PER_HOUR} checks per hour, valid or not`, async () => {
  const clock = new Clock()
  const deps = couponDeps(clock)
  for (let i = 0; i < CHECKS_PER_HOUR; i++) assertEquals((await handleCheckCoupon(couponRequest(`GUESS${i}`), deps)).status, 200)
  const blocked = await handleCheckCoupon(couponRequest('HALF'), deps)
  assertEquals([blocked.status, (await body(blocked)).code], [429, 'limit_hour'])
  clock.advance(60 * 60 * 1000 + 1000)
  assertEquals((await handleCheckCoupon(couponRequest('HALF'), deps)).status, 200)
})

// ---------------------------------------------------------------- shared pieces

Deno.test('pricing: matches the original create-order arithmetic exactly', () => {
  const original = (base: number, raw: unknown) => {
    const r = raw === undefined ? 100 : Number(raw) || 0
    const d = Math.min(100, Math.max(0, r))
    const paise = Math.round(base * (1 - d / 100) * 100)
    return paise <= 0 ? 0 : Math.max(paise, 100)
  }
  for (const base of [0, 0.5, 1, 9.99, 25, 49, 99, 199.5])
    for (const raw of [undefined, null, 0, 1, 33, 50, 99, 99.9, 100, 150, -5, '20', 'abc'])
      assertEquals(amountInPaise(base, discountOf(raw)), original(base, raw), `base ${base} discount ${raw}`)
})

Deno.test('premium (old installs): 5 calendar months, clamped to the month end', () => {
  assertEquals(addMonths(new Date('2027-01-10T00:00:00Z'), 5).toISOString().slice(0, 10), '2027-06-10')
  assertEquals(addMonths(new Date('2026-09-30T00:00:00Z'), 5).toISOString().slice(0, 10), '2027-02-28')
})

Deno.test('products: only an explicit scan pack is one; old installs send nothing and get Premium', () => {
  assertEquals([productOf('scan_pack'), productOf(undefined), productOf('x')], ['scan_pack', 'premium', 'premium'])
})

Deno.test('loadOffer: reads the chosen pack from the database, and null once it is deleted', async () => {
  const urls: string[] = []
  const client = (rows: unknown) =>
    createClient('http://db.test', 'service-key', {
      global: { fetch: ((u: string | URL | Request) => (urls.push(String(u)), Promise.resolve(Response.json(rows)))) as typeof fetch },
    })
  assertEquals(await loadOffer(client([{ scans: 15, price_inr: 49 }]), 'scan_pack', 3), { price: 49, scans: 15 })
  assertStringIncludes(urls[0], '/scan_packs?')
  assertStringIncludes(urls[0], 'id=eq.3')
  assertEquals(await loadOffer(client([]), 'scan_pack', 3), null)
  assertEquals(await loadOffer(client([{ scans: 1, price_inr: 1 }]), 'scan_pack', '3 or 1=1'), null, 'only a number is accepted')
  assertEquals(await loadOffer(client({ value: '49' }), 'premium', undefined), { price: 49, scans: 15 })
})

Deno.test('scansOnOrder: a paid order adds the scans it was sold with', () => {
  assertEquals(scansOnOrder({ product: 'scan_pack', scans: '12' }), 12)
  assertEquals([scansOnOrder({ product: 'scan_pack' }), scansOnOrder({}), scansOnOrder({ scans: '-4' })], [5, 15, 15])
})

Deno.test('grantScans: the same payment is credited once; other database errors are not hidden', async () => {
  const client = (status: number, reply: unknown) =>
    createClient('http://db.test', 'service-key', {
      global: { fetch: (() => Promise.resolve(new Response(status === 201 ? null : JSON.stringify(reply), { status }))) as typeof fetch },
    })
  assertEquals(await grantScans(client(201, null), 'user-1', 5, 'order:1'), 5)
  assertEquals(await grantScans(client(409, { code: '23505', message: 'duplicate key' }), 'user-1', 5, 'order:1'), 0)
  await assertRejects(() => grantScans(client(403, { code: '42501', message: 'denied' }), 'user-1', 5, 'order:1'), Error, 'denied')
})

Deno.test('parser: lenient JSON fallback still works', () => {
  const out = parseJsonResponse("Here you go:\n```json\n[{name: 'Maths', code: 'ma201', days: ['Monday'], time: '10:00',},]\n```")
  assertEquals(out.map((s) => [s.name, s.code]), [['Maths', 'MA201']])
})

Deno.test('usage store: builds the query PostgREST expects', async () => {
  const urls: string[] = []
  const supabase = createClient('http://db.test', 'service-key', {
    global: {
      fetch: ((input: string | URL | Request) => {
        urls.push(decodeURIComponent(String(input)))
        return Promise.resolve(new Response('[]', { status: 200, headers: { 'content-range': '0-0/2' } }))
      }) as typeof fetch,
    },
  })
  const n = await supabaseUsageStore(supabase).count(
    'user-1',
    'parse',
    new Date('2027-01-09T10:00:00Z'),
    new Date('2027-01-10T09:50:00Z'),
  )
  assertEquals(n, 2)
  const url = urls[0]
  assertStringIncludes(url, '/rest/v1/ai_usage?')
  assertStringIncludes(url, 'user_id=eq.user-1')
  assertStringIncludes(url, 'kind=eq.parse')
  assertStringIncludes(url, 'created_at=gte.2027-01-09T10:00:00.000Z')
  assertStringIncludes(url, 'or=(status.eq.ok,created_at.gte."2027-01-10T09:50:00.000Z")')
})
