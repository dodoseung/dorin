import assert from 'node:assert/strict'
import {createHash, randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import worker from '../src/index.ts'

const origin = 'https://dodoseung.github.io'
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')
const proof = randomBytes(32).toString('hex')
const backup = randomBytes(32).toString('hex')
const digest = value => createHash('sha256').update(value).digest('hex')
const payload = () => randomBytes(64).toString('base64')
const initial = {revision: 27, payload: payload()}

function fixture(t, seed = initial) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(schema)
  if (seed) db.prepare('INSERT INTO book VALUES (1, ?, ?)').run(seed.revision, seed.payload)
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql)
      return {
        first: async () => statement.get() ?? null,
        bind: (...values) => ({run: async () => ({meta: statement.run(...values)})})
      }
    }
  }
  return {DB, JOURNAL_CHECK: digest(proof)}
}

async function call(env, status, {
  path = '/api/book', from = origin, key = proof, data,
  body = JSON.stringify(data), method = body === undefined ? 'GET' : 'PUT', headers = {}
} = {}) {
  const h = new Headers(headers)
  if (from !== null) h.set('Origin', from)
  if (key !== null) h.set('X-Journal', key)
  if (body !== undefined) h.set('Content-Type', 'application/json')
  const request = new Request('https://worker.invalid' + path, {headers: h, method, body})
  const result = await worker.fetch(request, env)
  assert.equal(result.status, status)
  assert.match(result.headers.get('cache-control'), /no-store/)
  assert.match(result.headers.get('vary'), /Origin/)
  assert.equal(result.headers.has('access-control-allow-credentials'), false)
  const allow = from === origin && status !== 404 && !(method === 'OPTIONS' && status !== 204)
  assert.equal(result.headers.get('access-control-allow-origin'), allow ? origin : null)
  if (method === 'OPTIONS') {
    if (status === 204) {
      assert.equal(result.headers.get('access-control-allow-methods'), 'GET, PUT')
      assert.equal(result.headers.get('access-control-allow-headers'), 'Content-Type, X-Journal')
    }
    assert.equal(await result.text(), '')
    return
  }
  const json = await result.json()
  if (status !== 200) assert.equal(json, null)
  return json
}

test('restrict path, CORS origins, methods and request headers', async t => {
  const env = fixture(t)
  const options = (method, names = 'X-Journal, Content-Type', from = origin) => ({
    method: 'OPTIONS', key: null, from,
    headers: {'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': names}
  })
  await call(env, 204, options('GET'))
  await call(env, 204, options('PUT'))
  await call(env, 403, options('GET', 'authorization'))
  await call(env, 403, options('POST'))
  for (const from of ['null', 'https://dodoseung.github.io.example.org', 'http://dodoseung.github.io']) {
    await call(env, 403, options('PUT', 'X-Journal', from))
    await call(env, 403, {from})
    await call(env, 403, {from, data: initial})
  }
  await call(env, 404, {path: '/other'})
  await call(env, 405, {method: 'DELETE'})
})

test('GET and PUT require proof. Optional read-only proof can only export ciphertext', async t => {
  const env = fixture(t)
  for (const key of [null, 'short', backup, digest(proof)]) {
    await call(env, 403, {key})
    await call(env, 403, {key, data: initial})
  }
  env.JOURNAL_READ_CHECK = digest(backup)
  assert.deepEqual(await call(env, 200, {key: backup, from: null}), initial)
  await call(env, 403, {key: backup, from: null, data: initial})
  assert.deepEqual(await call(env, 200), initial)
  for (const secret of [undefined, 'short', 'G'.repeat(64)]) {
    await call({...env, JOURNAL_CHECK: secret}, 503)
  }
})

test('an outage or empty D1 never initializes a new journal or acknowledges a write', async t => {
  const env = fixture(t, null)
  const empty = {revision: 0, payload: payload()}
  const broken = {prepare() { throw new Error('private database failure') }}
  for (const DB of [undefined, broken, env.DB]) {
    await call({...env, DB}, 503)
    await call({...env, DB}, 503, {data: empty})
    await call({...env, DB}, 503, {data: initial})
  }
  await call(env, 503)
})

test('preserve imported revision, serialize competing writes and reject stale retries', async t => {
  for (const seed of [initial, {...initial, revision: 0}]) {
    const env = fixture(t, seed)
    assert.deepEqual(await call(env, 200), seed)
    const next = {...seed, payload: payload()}
    const retry = {...seed, payload: payload()}
    const result = await call(env, 200, {data: next})
    assert.deepEqual(result, {revision: seed.revision + 1})
    await call(env, 409, {data: retry})
    await call(env, 409, {data: next})
    assert.deepEqual(await call(env, 200), {...result, payload: next.payload})
  }
})

test('reject malformed, oversized and invalid updates before touching the stored row', async t => {
  const env = fixture(t)
  for (const body of ['{', 'null', '[]', '{}']) await call(env, 400, {body})
  for (const revision of [-1, 1.5, '27', Number.MAX_SAFE_INTEGER]) {
    await call(env, 400, {data: {...initial, revision}})
  }
  for (const invalid of ['pass', 'A'.repeat(65), '!'.repeat(80), 'A'.repeat(1_500_004)]) {
    await call(env, 400, {data: {...initial, payload: invalid}})
  }
  await call(env, 413, {data: initial, headers: {'Content-Length': '1500101'}})
  await call(env, 413, {body: 'X'.repeat(1_500_101)})
  assert.deepEqual(await call(env, 200), initial)
})
