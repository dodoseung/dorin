// The browser keeps the encryption key. The Worker handles opaque ciphertext.
type Book = { revision: number; payload: string }
type Env = {
  JOURNAL_CHECK: string
  JOURNAL_READ_CHECK?: string
  JOURNAL_UNLOCK?: string
  DB: {
    prepare(query: string): {
      first<T>(): Promise<T | null>
      bind(...values: (string | number)[]): {
        run(): Promise<{ meta: { changes: number } }>
      }
    }
  }
}

const origin = 'https://dodoseung.github.io'
const hexDigest = /^[0-9a-f]{64}$/
const maxBody = 1_500_100

function preflight(request: Request, headers: Headers, unlock: boolean) {
  headers.set('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
  const method = request.headers.get('Access-Control-Request-Method')
  const names = (request.headers.get('Access-Control-Request-Headers') || '')
    .split(',').map(name => name.trim().toLowerCase()).filter(Boolean)
  if (request.headers.get('Origin') !== origin || (unlock ? method !== 'POST' : method !== 'GET' && method !== 'PUT') ||
      names.some(name => name !== 'content-type' && name !== 'x-journal')) {
    return new Response(null, { status: 403, headers })
  }
  headers.set('Access-Control-Allow-Origin', origin)
  headers.set('Access-Control-Allow-Methods', unlock ? 'POST' : 'GET, PUT')
  headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Journal')
  headers.set('Access-Control-Max-Age', '600')
  return new Response(null, { status: 204, headers })
}

function equalDigest(actual: string, check: string) {
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ check.charCodeAt(i)
  return diff === 0
}

async function proofDigest(proof: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof))
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

async function permitted(request: Request, env: Env) {
  const proof = request.headers.get('x-journal') || ''
  if (!hexDigest.test(proof)) return false
  const actual = await proofDigest(proof)
  if (equalDigest(actual, env.JOURNAL_CHECK)) return true
  // Scheduled backups can use a separate proof that cannot update the journal.
  const readCheck = env.JOURNAL_READ_CHECK || ''
  return request.method === 'GET' && hexDigest.test(readCheck) && equalDigest(actual, readCheck)
}

// Only the verifier and a password-wrapped journal key live in the Worker secret.
// Reserve attempts atomically before comparison, including concurrent requests.
async function unlock(request: Request, env: Env, reply: (status:number, data?:unknown) => Response) {
  const [check, box] = (env.JOURNAL_UNLOCK || '').split(':')
  if (!hexDigest.test(check) || !/^[a-zA-Z0-9+/]{80}$/.test(box) || !env.DB) return reply(503)
  const proof = request.headers.get('x-journal') || ''
  if (!hexDigest.test(proof)) return reply(403)
  const now = Math.floor(Date.now() / 1000)
  const cutoff = now - 900
  const slot = await env.DB.prepare(
    'INSERT INTO unlock_limit (id,attempts,started) VALUES (1,1,?) ' +
    'ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN started<=? THEN 1 ELSE attempts+1 END, ' +
    'started=CASE WHEN started<=? THEN excluded.started ELSE started END ' +
    'WHERE started<=? OR attempts<5'
  ).bind(now, cutoff, cutoff, cutoff).run()
  if (slot.meta.changes !== 1) return reply(429)
  if (!equalDigest(await proofDigest(proof), check)) return reply(403)
  await env.DB.prepare('UPDATE unlock_limit SET attempts=0, started=0 WHERE id=?').bind(1).run()
  return reply(200, {box})
}

function validBook(book: unknown): book is Book {
  if (!book || typeof book !== 'object') return false
  const { revision, payload } = book as Partial<Book>
  return typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0 &&
    typeof payload === 'string' && payload.length >= 64 && payload.length <= 1_500_000 &&
    payload.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(payload)
}

// Enforce the same limit on streamed requests without Content-Length.
async function readInput(request: Request): Promise<Book | 400 | 413> {
  if (Number(request.headers.get('Content-Length')) > maxBody) return 413
  if (!request.body) return 400
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let body = '', bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBody) {
        await reader.cancel()
        return 413
      }
      body += decoder.decode(value, { stream: true })
    }
    const data: unknown = JSON.parse(body + decoder.decode())
    return validBook(data) ? data : 400
  } catch {
    return 400
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = new Headers({
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'Vary': 'Origin'
    })
    const reply = (status: number, data: unknown = null) => Response.json(data, { status, headers })
    const path = new URL(request.url).pathname
    const unlocking = path === '/api/unlock'
    if (path !== '/api/book' && !unlocking) return reply(404)
    if (request.method === 'OPTIONS') return preflight(request, headers, unlocking)
    const caller = request.headers.get('Origin')
    if (caller !== null && caller !== origin) return reply(403)
    if (caller === origin) headers.set('Access-Control-Allow-Origin', origin)
    if (unlocking) {
      if (caller !== origin) return reply(403)
      if (request.method !== 'POST') {
        headers.set('Allow', 'POST, OPTIONS')
        return reply(405)
      }
      try { return await unlock(request, env, reply) } catch { return reply(503) }
    }
    if (request.method !== 'GET' && request.method !== 'PUT') {
      headers.set('Allow', 'GET, PUT, OPTIONS')
      return reply(405)
    }
    if (!hexDigest.test(env.JOURNAL_CHECK)) return reply(503)
    if (!await permitted(request, env)) return reply(403)
    if (!env.DB) return reply(503)
    try {
      if (request.method === 'GET') {
        const book = await env.DB.prepare('SELECT revision, payload FROM book WHERE id=1').first<Book>()
        return validBook(book) ? reply(200, book) : reply(503)
      }
      const input = await readInput(request)
      if (typeof input === 'number') return reply(input)
      if (input.revision === Number.MAX_SAFE_INTEGER) return reply(400)
      // A missing database or row is an outage. No browser can create a book,
      // even with a valid proof and a stale revision of zero.
      const result = await env.DB.prepare(
        'UPDATE book SET payload=?, revision=revision+1 WHERE id=1 AND revision=?'
      ).bind(input.payload, input.revision).run()
      if (result.meta.changes === 1) return reply(200, { revision: input.revision + 1 })
      const existing = await env.DB.prepare('SELECT revision FROM book WHERE id=1').first()
      return reply(existing ? 409 : 503)
    } catch {
      // Do not expose D1 errors or write sensitive request data to Worker logs.
      return reply(503)
    }
  }
}
