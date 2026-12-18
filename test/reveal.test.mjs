import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const source=readFileSync(new URL('../docs/journal.js',import.meta.url),'utf8')
const part=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)))
const progressCode=part('const isProposal=', '// The illustration')+part('function readingProgress(', 'let field,shown=')
const originals=Array.from({length:21},(_,i)=>({id:'o'+(i+1),title:'Story '+(i+1),cat:0}))
const question={id:'o22',title:'Surprise',cat:0}
const items=[...originals,question]
function makeStore(){
  const storage=new Map()
  return {getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}
}
function reader(store,key='journal'){
  const make=vm.runInNewContext(progressCode+'\nreadingProgress',{localStorage:store})
  return make(key)
}

test('read unique originals in any order across launches, reveal only once on this device',()=>{
  const storage=makeStore()
  const first=reader(storage)
  for(const card of originals.slice(1).reverse()){
    first.visit(card)
    first.visit(card)
  }
  first.visit({id:'custom'})
  first.visit(question)
  assert.equal(first.ready(items),false)
  assert.equal(first.visible(items).length,21)
  const next=reader(storage)
  next.visit(originals[0])
  assert(next.ready(items))
  assert(!next.visible(items).includes(question))
  next.reveal()
  assert(!reader(storage).ready(items))
  assert.equal(reader(storage).visible(items).at(-1),question)
  assert(!reader(makeStore()).visible(items).includes(question))
  assert(!reader(storage,'another').visible(items).includes(question))
  assert(!reader(storage,null).visible(items).includes(question))
})

test('completed originals count, added or removed cards cannot block progress, and the shared album is unchanged',()=>{
  const progress=reader(undefined)
  const changed=[...items.slice(0,20),{...originals[20],done:'2026-12-17'},question,{id:'new'}]
  const snapshot=JSON.stringify(changed)
  originals.slice(0,20).forEach(progress.visit)
  assert(!progress.ready(changed))
  assert(progress.ready(changed.filter(i=>i.id!=='o21')))
  progress.visit(changed[20])
  assert(progress.ready(changed))
  progress.reveal()
  assert.equal(progress.visible(changed).at(-1),question)
  assert.equal(JSON.stringify(changed),snapshot)
})

test('gallery, count, search and navigation hide the question until final close, then present it once',()=>{
  const progress=reader(makeStore())
  const elements=new Map()
  const $=id=>{
    if(!elements.has(id))elements.set(id,{style:{removeProperty(){}},setAttribute(){}})
    return elements.get(id)
  }
  const presentations=[],renders=[]
  const context=vm.createContext({
    $,progress,archive:false,query:'',filter:-1,shown:[],listView:false,album:{items},
    document:{body:{classList:{toggle(){}}}},categories:['story'],defaults:['story'],
    categoryOptions:()=>'',icon:()=>'',displayBody:()=>'',field:{show:(list,append)=>renders.push([list.length,append])},
    presentProposal:()=>presentations.push(true)
  })
  vm.runInContext(progressCode+part('function draw(){','const trashButton=')+'\ndraw()',context)
  assert.equal($('#wish b').textContent,21)
  assert.equal(context.shown.length,21)
  context.query='surprise'
  vm.runInContext('draw()',context)
  assert.equal(context.shown.length,0)
  context.query=''
  $('#sheet').open=true
  originals.forEach(progress.visit)
  vm.runInContext('draw()',context)
  assert.equal(context.shown.length,21)
  assert.equal(presentations.length,0)
  $('#sheet').open=false
  vm.runInContext('draw()',context)
  assert.equal($('#wish b').textContent,22)
  assert.equal(context.shown.at(-1),question)
  assert.deepEqual(renders.at(-1),[22,true])
  vm.runInContext('draw()',context)
  assert.equal(presentations.length,1)
})

test('the card stays hidden on the way down and fades in as the scroll slows to a stop',()=>{
  const classes=new Set()
  const control=new EventTarget()
  const pane={clientHeight:800,scrollHeight:9000,scrollTop:0, getBoundingClientRect:()=>({top:0})}
  const card={
    parentElement:{lastElementChild:null},offsetHeight:400,isConnected:true,
    getBoundingClientRect:()=>({top:8200}),focus(){},addEventListener(){},
    classList:{
      add:name=>classes.add(name),
      replace(from,to){if(!classes.delete(from))return false;classes.add(to);return true}
    }
  }
  let frame
  const show=vm.runInNewContext(part('function presentProposal()', 'const posters=')+'\npresentProposal',{
    $:selector=>selector==='#viewport'?pane:selector==='#sheet'?{open:false}:card,
    window:control,listView:false,performance:{now:()=>0},matchMedia:()=>({matches:false}),
    AbortController,requestAnimationFrame:callback=>{frame=callback}
  })
  show()
  frame(3500)
  assert(Math.abs(pane.scrollTop-4000)<1)
  assert(classes.has('arrivalWaiting'))
  frame(6500)
  assert(pane.scrollTop>7800&&pane.scrollTop<8000)
  assert(classes.has('arrival'))
  frame(7000)
  assert.equal(pane.scrollTop,8000)

  classes.clear()
  pane.scrollTop=0
  show()
  frame(1100)
  control.dispatchEvent(new Event('pointerdown'))
  const stopped=pane.scrollTop
  frame(3500)
  assert.equal(pane.scrollTop,stopped)
  assert(classes.has('arrival'))
})
