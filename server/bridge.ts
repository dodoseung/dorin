// Compatibility endpoint for the old site and previously opened Pages tabs.
// All reads and writes go to the same Worker. There is no local database binding.
export const dynamic = 'force-dynamic'

const endpoint = 'https://doring-api.dodoseung.workers.dev/api/book'
const pages = 'https://dodoseung.github.io'
const site = 'https://our21-journal.tastycalf2048.chatgpt.site'
const maxBytes = 1_500_100

function responseHeaders() {
  return new Headers({
    'Cache-Control': 'private, no-store',
    'Vary': 'Origin',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff'
  })
}

export async function OPTIONS(request: Request) {
  const headers = responseHeaders()
  headers.set('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
  const method = request.headers.get('Access-Control-Request-Method')
  const names = (request.headers.get('Access-Control-Request-Headers') || '')
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
  if (request.headers.get('Origin') !== pages || (method !== 'GET' && method !== 'PUT') ||
      names.some(name => name !== 'content-type' && name !== 'x-journal')) {
    return new Response(null, { status: 403, headers })
  }
  headers.set('Access-Control-Allow-Origin', pages)
  headers.set('Access-Control-Allow-Methods', 'GET, PUT')
  headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Journal')
  headers.set('Access-Control-Max-Age', '600')
  return new Response(null, { status: 204, headers })
}

type RecordData = { revision: number; payload?: string }

// Apply the byte limit even to streams without a declared length.
async function readData(message: Request | Response, requirePayload: boolean): Promise<RecordData | 400 | 413> {
  if (Number(message.headers.get('Content-Length')) > maxBytes) return 413
  if (!message.body) return 400
  const reader = message.body.getReader()
  const decoder = new TextDecoder()
  let text = '', size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        return 413
      }
      text += decoder.decode(value, { stream: true })
    }
    const { revision, payload } = JSON.parse(text + decoder.decode())
    if (!Number.isSafeInteger(revision) || revision < 0) return 400
    if (!requirePayload) return { revision }
    if (typeof payload !== 'string' || payload.length < 64 || payload.length > 1_500_000 ||
        payload.length % 4 !== 0 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(payload)) return 400
    return { revision, payload }
  } catch {
    return 400
  }
}

async function forward(request: Request, method: 'GET' | 'PUT') {
  const headers = responseHeaders()
  const reply = (status: number, data: RecordData | null = null) => Response.json(data, { status, headers })
  const origin = request.headers.get('Origin')
  if (origin === pages) headers.set('Access-Control-Allow-Origin', pages)
  else if (origin !== null && origin !== site && origin !== new URL(request.url).origin) return reply(403)
  const proof = request.headers.get('X-Journal') || ''
  if (!/^[a-f0-9]{64}$/.test(proof)) return reply(403)

  const input = method === 'PUT' ? await readData(request, true) : undefined
  if (typeof input === 'number') return reply(input)
  // Do not forward caller headers, cookies, query strings, or redirect targets.
  const outgoing = new Headers({ 'X-Journal': proof })
  if (input) outgoing.set('Content-Type', 'application/json')
  try {
    const response = await fetch(endpoint, {
      method, headers: outgoing, body: input && JSON.stringify(input),
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(12000)
    })
    if (response.status >= 400) return reply(response.status)
    if (response.status !== 200 || response.redirected) return reply(502)
    const result = await readData(response, method === 'GET')
    if (typeof result === 'number' || (input && result.revision !== input.revision + 1)) return reply(502)
    return reply(200, result)
  } catch {
    // The upstream may have committed the write. Never replay it in this route.
    return reply(503)
  }
}

export async function GET(request: Request) {
  return forward(request, 'GET')
}

export async function PUT(request: Request) {
  return forward(request, 'PUT')
}
