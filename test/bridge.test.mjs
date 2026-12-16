import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { GET, OPTIONS, PUT } from '../server/bridge.ts'

const site = 'https://our21-journal.tastycalf2048.chatgpt.site'
const pages = 'https://dodoseung.github.io'
const worker = 'https://doring-api.dodoseung.workers.dev/api/book'
const proof = randomBytes(32).toString('hex')
const book = { revision: 15, payload: randomBytes(64).toString('base64') }

function request({ origin = pages, key = proof, data, body = JSON.stringify(data), length } = {}) {
  const headers = new Headers({ Cookie: 'ignored', Authorization: 'ignored', Referer: site })
  if (origin !== null) headers.set('Origin', origin)
  if (key !== null) headers.set('X-Journal', key)
  if (length) headers.set('Content-Length', String(length))
  if (body) headers.set('Content-Type', 'application/json')
  return new Request(site + '/api/book?ignored=1', { method: body ? 'PUT' : 'GET', headers, body })
}

function check(response, status, allowed = true) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('Cache-Control'), /no-store/)
  assert.match(response.headers.get('Vary'), /Origin/)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), allowed ? pages : null)
  for (const name of ['Access-Control-Allow-Credentials', 'Set-Cookie', 'Location']) {
    assert.equal(response.headers.get(name), null)
  }
}

test('validate preflight locally and reject invalid proof, origins and oversized requests', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected request') })
  const options = (origin, method, names) => OPTIONS(new Request(site + '/api/book', {
    method: 'OPTIONS', headers: {
      Origin: origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': names
    }
  }))
  for (const method of ['GET', 'PUT']) {
    const result = await options(pages, method, 'content-type, X-JOURNAL')
    check(result, 204)
    assert.equal(result.headers.get('Access-Control-Allow-Methods'), 'GET, PUT')
    assert.equal(result.headers.get('Access-Control-Allow-Headers'), 'Content-Type, X-Journal')
  }
  check(await options(pages, 'DELETE', 'X-Journal'), 403, false)
  check(await options(pages, 'GET', 'Authorization'), 403, false)
  check(await options(site, 'GET', 'X-Journal'), 403, false)
  for (const key of [null, 'bad', 'z'.repeat(64)]) check(await GET(request({key})), 403)
  for (const origin of ['null', pages + '.invalid', 'http://dodoseung.github.io']) {
    check(await PUT(request({origin, data: book})), 403, false)
  }
  check(await PUT(request({data: book, length: 1_500_101})), 413)
  check(await PUT(request({body: 'x'.repeat(1_500_101)})), 413)
  check(await PUT(request({body: '{'})), 400)
  check(await PUT(request({data: {...book, revision: -1}})), 400)
  check(await PUT(request({data: {...book, payload: 'invalid'}})), 400)
  assert.equal(fetch.mock.callCount(), 0)
})

test('one fixed server receives only proof and encrypted data from both old clients', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', (_, {method}) => Response.json({
    ...(method === 'PUT' ? { revision: book.revision + 1 } : book), private: 'excluded'
  }, { headers: { 'Set-Cookie': 'ignored', 'Access-Control-Allow-Origin': '*' } }))
  for (const origin of [site, pages, null]) {
    const result = await GET(request({origin}))
    check(result, 200, origin === pages)
    assert.deepEqual(await result.json(), book)
    const saved = await PUT(request({origin, data: {...book, extra: 'ignored'}}))
    check(saved, 200, origin === pages)
    assert.deepEqual(await saved.json(), {revision: 16})
  }
  assert.equal(fetch.mock.callCount(), 6)
  for (const {arguments: [url, init]} of fetch.mock.calls) {
    assert.equal(url, worker)
    const put = init.method === 'PUT'
    assert.deepEqual(Object.fromEntries(init.headers), {
      'x-journal': proof, ...(put ? {'content-type': 'application/json'} : {})
    })
    assert.equal(init.body, put ? JSON.stringify(book) : undefined)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.ok(init.signal instanceof AbortSignal)
  }
})

test('pass conflict and outage status without exposing errors, retrying, or falling back', async t => {
  let reply
  const fetch = t.mock.method(globalThis, 'fetch', () => reply())
  const cases = [
    ...[400,403,409,413,429,500,503].map(status => [status, () => new Response('private', {status})]),
    [502, () => Response.redirect('https://other.invalid')],
    [502, () => Response.json({revision: 15})],
    [502, () => new Response('bad body')],
    [503, () => { throw Error('network outage') }]
  ]
  for (const [status, fn] of cases) {
    reply = fn
    const response = await PUT(request({data: book}))
    check(response, status)
    assert.equal(await response.json(), null)
  }
  assert.equal(fetch.mock.callCount(), cases.length)
})
