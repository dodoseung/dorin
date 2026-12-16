import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { GET, OPTIONS, PUT } from '../server/bridge.ts'

const api = 'https://our21-journal.tastycalf2048.chatgpt.site/api/book'
const pages = 'https://dodoseung.github.io'

test('retired endpoint never forwards an old proof, reads a body or acknowledges a save', async t => {
  const outbound = t.mock.method(globalThis,'fetch',()=>{ throw Error('Unexpected remote access') })
  const proof = randomBytes(32).toString('hex')
  for (const method of ['GET','PUT']) {
    const request = new Request(api,{method,headers:{Origin:pages,'X-Journal':proof},
      body:method === 'PUT'?'private data':undefined})
    const response = await (method === 'PUT'?PUT:GET)(request)
    assert.equal(response.status,410)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),pages)
    assert.match(response.headers.get('Cache-Control'),/no-store/)
    assert.equal(response.headers.has('Location'),false)
    assert.equal(request.bodyUsed,false)
    const data = await response.json()
    assert.equal(data.url,pages+'/doring/')
    assert(!JSON.stringify(data).includes(proof))
  }
  assert.equal(outbound.mock.callCount(),0)
})
test('only the Pages origin can read the retirement notice cross-origin', async () => {
  for (const origin of [pages, 'https://other.github.io']) {
    const response = await OPTIONS(new Request(api,{method:'OPTIONS',headers:{Origin:origin}}))
    assert.equal(response.status,origin===pages?204:403)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin===pages?pages:null)
  }
})
