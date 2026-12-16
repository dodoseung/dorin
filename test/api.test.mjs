import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

// Use the real route with disposable fixtures in place of Worker bindings and
// production data. No other modules are intercepted once the route is loaded.
const proof=randomBytes(32).toString('hex')
const fixture={
  check:createHash('sha256').update(proof).digest('hex'),
  payload:randomBytes(60).toString('base64')
}
const moduleURL=code=>'data:text/javascript,'+encodeURIComponent(code)
const worker=moduleURL('export const env={}')
const { env }=await import(worker)
const route=new URL('../server/app/api/book/route.ts',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===route.href){
      if(specifier==='cloudflare:workers') return {shortCircuit:true,url:worker}
      if(specifier==='./initial.json') return {shortCircuit:true,url:moduleURL('export default '+JSON.stringify(fixture))}
    }
    return next(specifier,context)
  }
})
const { OPTIONS, GET, PUT }=await import(route.href)
hooks.deregister()

const site='https://our21-journal.tastycalf2048.chatgpt.site'
const pages='https://dodoseung.github.io'
const endpoint=site+'/api/book'
function request({origin=pages,pass=proof,data}={}){
  const headers=new Headers()
  if(origin!==null) headers.set('Origin',origin)
  if(pass!==null) headers.set('X-Journal',pass)
  if(!data) return new Request(endpoint,{headers})
  headers.set('Content-Type','application/json')
  return new Request(endpoint,{headers,method:'PUT',body:JSON.stringify(data)})
}

function check(response,status,allow=true){
  assert.equal(response.status,status)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),allow?pages:null)
  assert.equal(response.headers.has('Access-Control-Allow-Credentials'),false)
  assert.match(response.headers.get('Vary'),/Origin/i)
  assert.match(response.headers.get('Cache-Control'),/no-store/i)
}

test('preflight permits only the Pages origin and expected methods and headers',async()=>{
  function preflight(origin,method,names='X-Journal'){
    return OPTIONS(new Request(endpoint,{method:'OPTIONS',headers:{
      Origin:origin,'Access-Control-Request-Method':method,'Access-Control-Request-Headers':names
    }}))
  }
  for(const method of ['GET','PUT']){
    const response=await preflight(pages,method,'content-type, X-JOURNAL')
    check(response,204)
    assert.equal(response.headers.get('Access-Control-Allow-Methods'),'GET, PUT')
    assert.equal(response.headers.get('Access-Control-Allow-Headers'),'Content-Type, X-Journal')
  }
  check(await preflight('https://other.github.io','PUT'),403,false)
  check(await preflight(pages,'POST'),403,false)
  check(await preflight(pages,'PUT','x-journal, authorization'),403,false)
})

test('origin does not grant journal access and an unavailable DB returns 503',async()=>{
  for(const pass of [null,'incorrect',randomBytes(32).toString('hex')]){
    check(await GET(request({pass})),403)
    check(await PUT(request({pass,data:{revision:0,payload:fixture.payload}})),403)
  }
  for(const origin of ['null','https://dodoseung.github.io.example.org','http://dodoseung.github.io']){
    check(await GET(request({origin})),403,false)
    check(await PUT(request({origin,data:{revision:0,payload:fixture.payload}})),403,false)
  }
  check(await GET(request()),503)
})

test('same-origin and Pages clients share the same revision without stale overwrites',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>{delete env.DB;db.close()})
  db.exec('CREATE TABLE book(id INTEGER PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL)')
  env.DB={
    prepare(sql){
      const statement=db.prepare(sql)
      return {
        first:()=>statement.get(),
        bind:(...values)=>({run:()=>({meta:statement.run(...values)})})
      }
    }
  }
  const first=await GET(request({origin:null}))
  check(first,200,false)
  assert.deepEqual(await first.json(),{revision:0,payload:fixture.payload})
  const initialWrite={revision:0,payload:randomBytes(60).toString('base64')}
  const saved=await PUT(request({data:initialWrite}))
  check(saved,200)
  assert.deepEqual(await saved.json(),{revision:1})
  check(await PUT(request({data:initialWrite})),409)
  const update={revision:1,payload:randomBytes(60).toString('base64')}
  check(await PUT(request({origin:site,data:update})),200,false)
  check(await PUT(request({data:{...update,payload:initialWrite.payload}})),409)
  check(await PUT(request({data:{revision:2,payload:'invalid'}})),400)
  const current=await GET(request())
  check(current,200)
  assert.deepEqual(await current.json(),{revision:2,payload:update.payload})
})
