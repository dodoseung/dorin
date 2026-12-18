import assert from 'node:assert/strict'
import {createHash, randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import vm from 'node:vm'
import {seal} from '../../scripts/unlock.mjs'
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
  db.exec(readFileSync(new URL('../unlock.sql',import.meta.url),'utf8'))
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
      assert.equal(result.headers.get('access-control-allow-methods'), path === '/api/unlock' ? 'POST' : 'GET, PUT')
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

test('password recovery returns only a sealed key, with an independent shared limit and no book writes', async t => {
  const env=fixture(t)
  const path='/api/unlock'
  const post={path, method:'POST'}
  const pin=String(randomBytes(4).readUInt32BE() % 1000000).padStart(6,'0')
  const link=randomBytes(32).toString('base64url')
  await call(env,503,post)
  env.JOURNAL_UNLOCK=seal(pin,origin+'/doring/#'+link)
  await call(env,204,{path,method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'X-Journal'}})
  await call(env,403,{...post,from:null})
  await call(env,403,{...post,from:'https://example.org'})
  await call(env,405,{path})
  await call(env,403,{...post,key:pin})
  const source=readFileSync(new URL('../../docs/journal.js',import.meta.url),'utf8')
  const codec=source.slice(source.indexOf('const encoder='),source.indexOf('let access,key'))
  const unlock=source.slice(source.indexOf('async function unlockWithPassword'),source.indexOf('function locked('))
  let expected=403
  const fetch=async (url,options)=>{
    assert.equal(url.href,'https://doring-api.dodoseung.workers.dev/api/unlock')
    assert.equal(options.method,'POST')
    assert.equal(options.cache,'no-store')
    const key=options.headers['x-journal']
    assert.match(key,/^[0-9a-f]{64}$/)
    const data=await call(env,expected,{...post,key})
    return Response.json(data,{status:expected})
  }
  const enter=vm.runInNewContext(codec+unlock+'\nunlockWithPassword',{
    URL,bookURL:'https://doring-api.dodoseung.workers.dev/api/book',TextEncoder,crypto,atob,btoa,AbortSignal,fetch
  })
  await assert.rejects(enter(pin==='000000'?'000001':'000000'),{status:403})
  expected=200
  assert.equal(await enter(pin),link)
  for(let i=0;i<5;i++)await call(env,403,post)
  expected=429
  await assert.rejects(enter(pin),{status:429})
  assert.deepEqual(await call(env,200),initial)
  await env.DB.prepare('UPDATE unlock_limit SET started=?').bind(1).run()
  expected=200
  assert.equal(await enter(pin),link)
  assert.deepEqual(await call(env,200),initial)
})
