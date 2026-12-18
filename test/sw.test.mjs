import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'

const root='https://example.org/dorin/'
const docs=new URL('../docs/',import.meta.url)
const source=readFileSync(new URL('sw.js',docs),'utf8')
const folder='a'.repeat(32)
const urlOf=input=>typeof input==='string'?input:input.url

function harness(){
  const handlers={},stores=new Map(),requests=[]
  const unavailable=new Set()
  let offline=false
  async function fetch(request){
    const url=urlOf(request)
    requests.push(url)
    if(offline)throw new Error('Offline')
    if(unavailable.has(url))return new Response('No connection',{status:503})
    assert.equal(request.credentials,'omit')
    assert.equal(request.referrerPolicy,'no-referrer')
    assert.equal(request.redirect,'error')
    assert(url.startsWith(root))
    return new Response(new Uint8Array(128))
  }
  const caches={
    keys:async()=>Array.from(stores.keys()),
    delete:async name=>stores.delete(name),
    match:async (request,{cacheName})=>stores.get(cacheName)?.get(urlOf(request)),
    async open(name){
      if(!stores.has(name))stores.set(name,new Map())
      const store=stores.get(name)
      return {
        async addAll(requests){
          const responses=await Promise.all(requests.map(fetch))
          if(responses.some(res=>!res.ok))throw new Error('Incomplete shell')
          requests.forEach((r,i)=>store.set(r.url,responses[i]))
        },
        async keys(){return Array.from(store.keys(),url=>({url}))},
        async match(request){return store.get(urlOf(request))},
        async put(request,response){store.set(urlOf(request),response)}
      }
    }
  }
  function load(version){
    const self={
      registration:{scope:root},location:{href:root+'sw.js?v='+version},
      addEventListener:(name,fn)=>{handlers[name]=fn},
      skipWaiting:async()=>{},clients:{claim:async()=>{}}
    }
    vm.runInNewContext(source,{self,fetch,caches,URL,Request,Response,AbortSignal})
  }
  function run(name,event={}){
    let result
    const set=p=>{result=p}
    handlers[name]({...event,waitUntil:set,respondWith:set})
    return result
  }
  async function install(version='album39'){
    load(version)
    await run('install')
    await run('activate')
  }
  async function prepare(name=folder,from=root){
    const replies=[]
    const port={postMessage:message=>replies.push({...message,downloads:requests.length})}
    await run('message',{source:{url:from},ports:[port],data:{type:'prepare',folder:name}})
    return replies
  }
  function get(url,mode='same-origin',method='GET'){
    return run('fetch',{request:{url,mode,method,headers:new Headers()}})
  }
  return {install,prepare,get,stores,requests,unavailable,disconnect(){offline=true}}
}

test('the proposal is available before the rest of the encrypted artwork, including after an offline reload',async()=>{
  const app=harness()
  await app.install()
  app.requests.length=0
  const replies=await app.prepare()
  assert.deepEqual(replies[0],{type:'proposal-ready',downloads:4})
  assert.deepEqual(replies[1],{type:'prepared',proposal:true,ok:true,downloads:105})
  assert.deepEqual(app.requests.slice(0,4).sort(),['act22v2','act23v2','sm22v2','sm23v2'].map(n=>root+folder+'/'+n+'.bin'))
  const localFolder=readdirSync(docs).find(name=>/^[a-f0-9]{32}$/.test(name))
  const art=readdirSync(new URL(localFolder+'/',docs)).filter(name=>name.endsWith('.bin')&&name!=='snapshot.bin')
  assert.deepEqual(app.requests.map(path=>new URL(path).pathname.split('/').pop()).sort(),art.sort())
  assert(app.requests.includes(root+folder+'/act1.bin?v=hairE29'))
  for(const kind of ['sm','act']){
    assert(app.requests.includes(root+folder+'/'+kind+'3.bin?v=smileC1'))
    assert(app.requests.includes(root+folder+'/'+kind+'18.bin?v=classic3'))
    assert(app.requests.includes(root+folder+'/'+kind+'19.bin?v=agu1'))
  }
  app.disconnect()
  const files=app.requests.slice()
  app.requests.length=0
  assert((await app.get(root,'navigate')).ok)
  assert((await app.get(root+'index.html?design=night','navigate')).ok)
  for(const file of files)assert((await app.get(file)).ok)
  for(const file of ['manifest.webmanifest','favicon.svg','boot.js','motion.js','sync.js','world.js','journal.js'])assert((await app.get(root+file+'?v=album39')).ok)
  for(const asset of ['qr.js','apple-touch-icon.png','launch-1206x2622.png','icon-192.png','icon-512.png','icon-maskable.png'])assert((await app.get(root+asset)).ok)
  assert.equal(app.requests.length,2)
  assert.equal((await app.prepare()).at(-1).ok,true)
  assert.equal(app.requests.length,2)
})

test('other projects, journal data, unknown asset versions and non-GET requests bypass the worker',async()=>{
  const app=harness()
  await app.install()
  const count=app.requests.length
  assert.equal((await app.prepare('../other')).at(-1).ok,false)
  assert.deepEqual(await app.prepare(folder,'https://example.org/other/'),[])
  for(const path of ['api/book',folder+'/snapshot.bin',folder+'/act22v2.bin?token=bad','journal.js?v=old','sw.js']){
    assert.equal(app.get(root+path),undefined)
  }
  assert.equal(app.get(root+'api/book','navigate'),undefined)
  assert.equal(app.get('https://example.org/qr.js'),undefined)
  assert.equal(app.get('https://other.example.org/dorin/qr.js'),undefined)
  assert.equal(app.get(root+'qr.js','same-origin','PUT'),undefined)
  assert.equal(app.requests.length,count)
})

test('a failed proposal download stays unready, and the next prepare fetches only missing assets',async()=>{
  const app=harness()
  await app.install()
  const missing=root+folder+'/act23v2.bin'
  app.unavailable.add(missing)
  app.requests.length=0
  assert.deepEqual(await app.prepare(),[{type:'prepared',ok:false,proposal:false,downloads:105}])
  app.unavailable.clear()
  app.requests.length=0
  assert.equal((await app.prepare()).at(-1).ok,true)
  assert.deepEqual(app.requests,[missing])
})

test('a new release keeps encrypted artwork and other projects intact, and failed installs preserve the working shell',async()=>{
  const app=harness()
  app.stores.set('doring:/other/:ui:album39',new Map())
  await app.install()
  await app.prepare()
  app.unavailable.add(root+'journal.js?v=album40')
  await assert.rejects(app.install('album40'),/Incomplete shell/)
  assert(app.stores.has('doring:/dorin/:ui:album39'))
  app.unavailable.clear()
  await app.install('album40')
  assert(app.stores.has('doring:/other/:ui:album39'))
  assert(!app.stores.has('doring:/dorin/:ui:album39'))
  app.requests.length=0
  assert.equal((await app.prepare()).at(-1).ok,true)
  assert.equal(app.requests.length,0)
  assert.equal(app.get(root+'journal.js?v=album39'),undefined)
  assert((await app.get(root+'journal.js?v=album40')).ok)
})
