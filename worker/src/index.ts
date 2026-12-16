// The browser keeps the encryption key. The Worker handles opaque ciphertext.
type Book = { revision: number; payload: string }
type Env = {
  JOURNAL_CHECK: string
  JOURNAL_READ_CHECK?: string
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

function preflight(request: Request, headers: Headers) {
  headers.set('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
  const method = request.headers.get('Access-Control-Request-Method')
  const names = (request.headers.get('Access-Control-Request-Headers') || '')
    .split(',').map(name => name.trim().toLowerCase()).filter(Boolean)
  if (request.headers.get('Origin') !== origin || (method !== 'GET' && method !== 'PUT') ||
      names.some(name => name !== 'content-type' && name !== 'x-journal')) {
    return new Response(null, { status: 403, headers })
  }
  headers.set('Access-Control-Allow-Origin', origin)
  headers.set('Access-Control-Allow-Methods', 'GET, PUT')
  headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Journal')
  headers.set('Access-Control-Max-Age', '600')
  return new Response(null, { status: 204, headers })
}

function equalDigest(actual: string, check: string) {
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ check.charCodeAt(i)
  return diff === 0
}

async function permitted(request: Request, env: Env) {
  const proof = request.headers.get('x-journal') || ''
  if (!hexDigest.test(proof)) return false
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof))
  const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  if (equalDigest(actual, env.JOURNAL_CHECK)) return true
  // Scheduled backups can use a separate proof that cannot update the journal.
  const readCheck = env.JOURNAL_READ_CHECK || ''
  return request.method === 'GET' && hexDigest.test(readCheck) && equalDigest(actual, readCheck)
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
    if (new URL(request.url).pathname !== '/api/book') return reply(404)
    if (request.method === 'OPTIONS') return preflight(request, headers)
    const caller = request.headers.get('Origin')
    if (caller !== null && caller !== origin) return reply(403)
    if (caller === origin) headers.set('Access-Control-Allow-Origin', origin)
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
