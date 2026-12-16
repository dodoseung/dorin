import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { chmod, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { backup, verify } from '../scripts/backup.mjs'

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'doring-backup-'))
  const directory = path.join(folder, 'backups')
  const file = path.join(folder, 'config.json')
  const proof = randomBytes(32).toString('hex')
  const state = { status: 200, revision: 1, payload: randomBytes(90).toString('base64'), calls: 0 }
  function respond(url, method, auth) {
    state.calls++
    if (url !== '/api/book' || method !== 'GET' || auth !== proof) return [403, {}]
    if (state.status === 302) return [302, { Location: '/forbidden' }]
    return [state.status, { 'Content-Type': 'application/json' },
      JSON.stringify({ revision: state.revision, payload: state.payload, extra: proof })]
  }
  const server = createServer((req, res) => {
    const [status, headers, body] = respond(req.url, req.method, req.headers['x-journal'])
    res.writeHead(status, headers).end(body)
  })
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await rm(folder, { recursive: true, force: true })
  })
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
  } catch (err) {
    if (err.code !== 'EPERM') throw err
    // Keep coverage in sandboxes that do not permit even a loopback socket.
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const req = new Request(url, options)
      const [status, headers, body] = respond(new URL(url).pathname, req.method, req.headers.get('x-journal'))
      if (status === 302 && req.redirect === 'error') throw new TypeError('redirect')
      return new Response(body, {status, headers})
    })
  }
  const endpoint = 'http://127.0.0.1:' + (server.address()?.port || 8080) + '/api/book'
  const changeConfig = fields => writeFile(file, JSON.stringify({ endpoint, proof, directory, ...fields }), { mode: 0o600 })
  await changeConfig()
  return { state, directory, file, changeConfig, run: () => backup(file, { localTest: true }) }
}

test('concurrent backups publish a single immutable snapshot with no header or extra data', async t => {
  const { state, directory, run } = await fixture(t)
  const runs = await Promise.all([run(), run(), run()])
  assert.deepEqual(runs.map(result => result.status).sort(), ['created', 'unchanged', 'unchanged'])
  const data = JSON.stringify({ revision: 1, payload: state.payload }) + '\n'
  const name = 'r000000000001-' + createHash('sha256').update(data).digest('hex')
  assert.deepEqual(await readdir(directory), [name])
  const saved = path.join(directory, name, 'book.json')
  assert.equal((await stat(saved)).mode & 0o777, 0o600)
  assert.equal(await readFile(saved, 'utf8'), data)
  assert.deepEqual(await verify(saved), { status: 'verified', revision: 1 })
  state.revision++
  state.payload = randomBytes(80).toString('base64')
  assert.deepEqual(await run(), { status: 'created', revision: 2 })
  assert.equal(await readFile(saved, 'utf8'), data)
  assert.equal((await readdir(directory)).length, 2)
})

test('a damaged existing snapshot is reported and never overwritten', async t => {
  const { directory, run } = await fixture(t)
  await run()
  const saved = path.join(directory, (await readdir(directory))[0], 'book.json')
  const changed = JSON.stringify({ revision: 1, payload: randomBytes(80).toString('base64') }) + '\n'
  await writeFile(saved, changed)
  await assert.rejects(verify(saved), /checksum/)
  await assert.rejects(run(), /checksum/)
  assert.equal(await readFile(saved, 'utf8'), changed)
})

test('offline, malformed and redirected responses never create a backup or follow redirects', async t => {
  const { state, directory, run } = await fixture(t)
  state.status = 503
  await assert.rejects(run(), /503/)
  state.status = 302
  await assert.rejects(run())
  assert.equal(state.calls, 2)
  state.status = 200
  state.payload = 'invalid'.repeat(101)
  await assert.rejects(run(), /Invalid encrypted record/)
  state.revision = -1
  await assert.rejects(run(), /Invalid encrypted record/)
  assert.deepEqual(await readdir(directory), [])
})

test('configuration rejects public files, unknown hosts, extra secrets and repository paths', async t => {
  const { state, file, run, changeConfig } = await fixture(t)
  await assert.rejects(backup(file), /Invalid backup configuration/)
  await chmod(file, 0o644)
  await assert.rejects(run(), /private file/)
  await chmod(file, 0o600)
  await changeConfig({endpoint: 'https://example.account.workers.dev.example.invalid/api/book'})
  await assert.rejects(backup(file), /Invalid backup configuration/)
  await changeConfig({key: 'must not be stored'})
  await assert.rejects(run(), /Invalid backup configuration/)
  await changeConfig({directory: import.meta.dirname})
  await assert.rejects(run(), /outside the repository/)
  assert.equal(state.calls, 0)
})

test('production backups send the proof only to the exact Doring Worker endpoint', async t => {
  const { state, file, changeConfig } = await fixture(t)
  const endpoint = 'https://doring-api.dodoseung.workers.dev/api/book'
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url)
    assert.equal(init.redirect, 'error')
    assert.match(init.headers['x-journal'], /^[a-f0-9]{64}$/)
    return Response.json({ revision: state.revision, payload: state.payload })
  })
  for (const address of [
    endpoint.replace('dodoseung', 'other'),
    endpoint.replace('doring-api', 'other'),
    endpoint.replace('https:', 'http:'),
    endpoint + '?extra=1',
    endpoint + '/other'
  ]) {
    await changeConfig({ endpoint: address })
    await assert.rejects(backup(file), /Invalid backup configuration/)
  }
  assert.deepEqual(calls, [])
  await changeConfig({ endpoint })
  assert.deepEqual(await backup(file), { status: 'created', revision: 1 })
  assert.deepEqual(calls, [endpoint])
})
