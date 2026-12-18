import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { randomBytes, subtle } from 'node:crypto'

const window = {}
vm.runInNewContext(readFileSync(new URL('../docs/sync.js', import.meta.url), 'utf8'), {
  window, URL, document: {currentScript:{src:'https://example.org/dorin/sync.js?v=album39'}}
})
const {create} = window.DoringSync
const answer = '2026-10-01'
const proposal = book => book.album.items.find(item => item.id === 'o22')
const queue = (client, from='', to=answer, revision=7) =>
  client.enqueue({id:'o22',done:from}, {id:'o22',done:to}, revision)

// All keys, records, storage and requests are local to each test.
async function fixture(){
  const key = await subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  async function encrypt(data){
    const iv=randomBytes(12)
    const blob=await subtle.encrypt({name:'AES-GCM',iv},key,Buffer.from(JSON.stringify(data)))
    return Buffer.concat([iv,Buffer.from(blob)]).toString('base64')
  }
  async function decrypt(payload){
    const bytes=Buffer.from(payload,'base64')
    const plain=await subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12))
    return JSON.parse(Buffer.from(plain).toString())
  }
  const records=new Map()
  const store={
    getItem:id=>records.get(id)??null,
    setItem:(id,value)=>records.set(id,value),
    removeItem:id=>records.delete(id)
  }
  const db={
    revision:7, offline:false, writes:0, reads:0, warnings:[], records, encrypt, decrypt,
    album:{folder:'demo', items:[
      {id:'o1',done:'',title:'Important note'},
      {id:'o22',done:'',title:'Question',art:null}
    ]}
  }
  async function api(input){
    if(db.offline)throw new Error('Unavailable')
    if(!input){
      db.reads++
      return {revision:db.revision,payload:await encrypt(db.album)}
    }
    db.writes++
    await db.beforePut?.()
    if(input.revision!==db.revision)throw Object.assign(new Error('Conflict'),{status:409})
    db.album=await decrypt(input.payload)
    db.revision++
    await db.afterPut?.()
    return {revision:db.revision}
  }
  db.client=(options={})=>create({
    id:'test', storage:()=>store, encrypt, decrypt, api,
    warn:note=>db.warnings.push(note), ...options
  })
  return db
}

test('an offline answer survives reload as a sealed change without modifying the confirmed snapshot',async()=>{
  const db=await fixture(), first=db.client()
  await assert.rejects(first.offline())
  await first.sync()
  assert(first.cached)
  db.offline=true
  await queue(first)
  assert(first.pending&&!first.volatile)
  for(const value of db.records.values())assert.doesNotMatch(value,/Important note|Question|2026-10-01/)
  const cached=JSON.parse(db.records.get('doring.book.test'))
  assert.deepEqual(await db.decrypt(cached.payload),db.album)
  const reloaded=db.client()
  await assert.rejects(reloaded.sync())
  assert.equal(proposal(await reloaded.offline()).done,answer)
  assert.equal(proposal(db).done,'')
  assert.equal(db.writes,0)
  assert.equal(db.client({id:'other'}).pending,false)
  await assert.rejects(db.client({id:'other'}).offline())
  db.offline=false
  db.album.items[0].title='New note from another phone'
  db.revision++
  const saved=await reloaded.sync()
  assert.equal(saved.revision,9)
  assert.equal(proposal(db).done,answer)
  assert.equal(db.album.items[0].title,'New note from another phone')
  assert.equal(db.writes,1)
  assert(!reloaded.pending)
  assert.deepEqual((await db.client().offline()).album,db.album)
})

test('a lost PUT acknowledgement is reconciled with one GET and no duplicate write',async()=>{
  const db=await fixture(), client=db.client()
  await queue(client)
  db.afterPut=()=>{throw new Error('Response lost')}
  const pending=client.sync()
  assert.equal(client.sync(),pending)
  await assert.rejects(pending,/Response lost/)
  assert(client.pending)
  assert.equal(proposal(await client.offline()).done,answer)
  const retry=db.client()
  assert.equal((await retry.sync()).revision,8)
  assert.equal(db.reads,2)
  assert.equal(db.writes,1)
  assert(!retry.pending)
})

test('a revision conflict retries only the answer, preserving concurrent edits and categories',async()=>{
  const db=await fixture(), client=db.client()
  db.beforePut=()=>{
    if(db.writes!==1)return
    db.album.customCategories=['other']
    db.album.items[0].done='2026-10-02'
    db.revision++
  }
  await queue(client)
  await client.sync()
  assert.equal(db.writes,2)
  assert.equal(proposal(db).done,answer)
  assert.deepEqual(db.album.customCategories,['other'])
  assert.equal(db.album.items[0].done,'2026-10-02')
  assert(!client.pending)
})

test('a different saved acceptance date wins over a pending answer',async()=>{
  const db=await fixture(), client=db.client()
  await queue(client)
  proposal(db).done='2026-09-30'
  db.revision++
  const result=await client.sync()
  assert.equal(proposal(result).done,'2026-09-30')
  assert.equal(db.writes,0)
  assert.equal(db.warnings.length,1)
  assert(!client.pending)
})

test('offline undo cancels an unsent answer, including after a reload',async()=>{
  const db=await fixture(), client=db.client()
  await client.sync()
  db.offline=true
  await queue(client)
  await queue(client,answer,'')
  const reloaded=db.client()
  assert.equal(proposal(await reloaded.offline()).done,'')
  db.offline=false
  await reloaded.sync()
  assert(!reloaded.pending)
  assert.equal(db.writes,0)
})

test('undo in another tab while saving an answer is applied after the first PUT',async()=>{
  const db=await fixture(), client=db.client()
  await queue(client)
  db.beforePut=async()=>{if(db.writes===1)await queue(db.client(),answer,'')}
  const result=await client.sync()
  assert.equal(proposal(result).done,'')
  assert.equal(proposal(db).done,'')
  assert.equal(db.writes,2)
  assert(!client.pending)
})

test('a stale server snapshot or repeated conflicts cannot roll back the local cache or lose the answer',async()=>{
  const db=await fixture(), client=db.client()
  await client.sync()
  await queue(client)
  db.revision--
  await assert.rejects(client.sync())
  assert.equal(db.writes,0)
  assert.equal((await client.offline()).revision,7)
  db.revision++
  db.beforePut=()=>{db.revision++}
  await assert.rejects(client.sync())
  assert.equal(db.writes,4)
  assert.equal(proposal(db).done,'')
  assert(client.pending)
  db.beforePut=null
  await client.sync()
  assert.equal(proposal(db).done,answer)
  assert(!client.pending)
})

test('storage failure explicitly marks the answer volatile until the same tab reconnects',async()=>{
  const db=await fixture(), client=db.client({storage:()=>{throw new Error('No storage')}})
  await client.sync()
  await queue(client)
  assert(!client.cached&&client.pending&&client.volatile)
  assert.equal(db.records.size,0)
  db.offline=true
  await assert.rejects(client.sync())
  assert(client.pending)
  db.offline=false
  await client.sync()
  assert.equal(proposal(db).done,answer)
  assert(!client.pending&&!client.volatile)
})

test('a volatile answer must not erase a newer undo from another tab',async()=>{
  const db=await fixture()
  const client=db.client({storage:()=>({
    getItem:id=>db.records.get(id)??null,
    setItem:(id,value)=>{
      if(id==='doring.answer.test')throw new Error('Storage full')
      db.records.set(id,value)
    },
    removeItem:id=>db.records.delete(id)
  })})
  await queue(client)
  assert(client.volatile)
  db.beforePut=async()=>{if(db.writes===1)await queue(db.client(),answer,'')}
  await client.sync()
  assert.equal(db.writes,2)
  assert.equal(proposal(db).done,'')
  assert(!client.volatile&&!client.pending)
  assert.equal(proposal(await db.client().offline()).done,'')
})

test('a damaged or invalid queued answer is quarantined without blocking the journal or writing to the server',async()=>{
  const db=await fixture(), client=db.client()
  await client.sync()
  const malformed=[
    {action:'other'},{to:'bad'},{to:'2026-99-99'},{to:'2026-02-29'},{from:'2026-09-30'},
    {to:''},{revision:-1},{revision:1.5},{revision:Number.MAX_SAFE_INTEGER+1}
  ]
  const values=['bad data',await db.encrypt(db.album)]
  for(const patch of malformed){
    values.push(await db.encrypt({action:'answer',from:'',to:answer,revision:7,...patch}))
  }
  for(const [i,bad] of values.entries()){
    db.records.set('doring.answer.test',bad)
    const current=await (i%2?client.sync():client.offline())
    assert.deepEqual(current.album,db.album)
    assert.equal(client.pending,false)
    assert.equal(db.warnings.length,i+1)
    assert(Array.from(db.records.entries()).some(([id,val])=>id.startsWith('doring.answer.test.damaged.')&&val===bad))
    assert.equal(db.writes,0)
    assert.equal(proposal(db).done,'')
  }
  await queue(client)
  assert.equal(proposal(await client.sync()).done,answer)
  assert.equal(db.writes,1)
})

test('oversized writes and invalid acknowledgements do not replace confirmed data',async()=>{
  const db=await fixture()
  await db.client().sync()
  const client=db.client({encrypt:async()=>'a'.repeat(1500001)})
  await assert.rejects(client.save(db.album,7),{status:413})
  assert.equal(db.writes,0)
  const invalid=db.client({api:async()=>({revision:10})})
  await assert.rejects(invalid.save({...db.album,items:[]},7))
  assert.deepEqual((await invalid.offline()).album,db.album)
})

test('retirement only unregisters the former Pages app and removes its assets', async () => {
  const source=readFileSync(new URL('../docs/sync.js',import.meta.url),'utf8')
  const scope='https://dodoseung.github.io/dorin/'
  const previous='https://dodoseung.github.io/doring/'
  const names=['doring:/doring/:ui:album58','doring:/doring/:art','doring:/dorin/:art','doring:/doring/:pending','other']
  for(const registered of [previous,'https://dodoseung.github.io/']){
    let removed=false
    const deleted=[]
    const serviceWorker={
      ready:Promise.resolve({scope}),register:async()=>({scope}),
      getRegistration:async path=>path===previous?{
        scope:registered,active:{scriptURL:registered+'sw.js?v=album58'},
        unregister:async()=>{removed=true}
      }:null
    }
    const navigator={serviceWorker}
    vm.runInNewContext(source,{URL,navigator,window:{navigator,location:{protocol:'https:'}},
      document:{currentScript:{src:scope+'sync.js?v=album60'}},
      caches:{keys:async()=>names,delete:async name=>deleted.push(name)}})
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(removed,registered===previous)
    assert.deepEqual(deleted,names.slice(0,2))
  }
})
