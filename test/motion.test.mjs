import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

const source=readFileSync(new URL('../docs/motion.js',import.meta.url),'utf8')
function motion(env={}){
  const window={}
  vm.runInNewContext(source,{window,...env})
  return window.DorinMotion
}

test('a deliberate drag or quick flick pages in either direction, small or reversed motions do not',()=>{
  const {destination}=motion()
  for(const sign of [-1,1]){
    assert.equal(destination(sign*140,0,360),-sign)
    assert.equal(destination(sign*33,sign*.9,360),-sign)
    assert.equal(destination(sign*33,0,360),0)
    assert.equal(destination(sign*120,-sign*1.4,360),0)
    assert.equal(destination(sign*8,sign*3,360),0)
    assert.equal(destination(sign*100,0,550),0)
  }
})

function harness(reduced=false){
  let raf,now=0,rendered=0,closed=0,busy=false
  const elements=new Map()
  class Element extends EventTarget{
    style={removeProperty(name){delete this[name]},setProperty(name,value){this[name]=value}}
    dataset={}
    clientWidth=354
    clientHeight=300
    setAttribute(){}
    setPointerCapture(){}
    append(){}
    remove(){}
    focus(){}
    closest(){return false}
    querySelector(s){
      if(!elements.has(s))elements.set(s,new Element())
      return elements.get(s)
    }
  }
  const sheet=new Element()
  sheet.open=true
  const stage=sheet.querySelector('.theater')
  const document={querySelector:()=>sheet,querySelectorAll:()=>[],createElement:()=>new Element()}
  const {bind}=motion({document,AbortController,navigator:{},matchMedia:()=>({matches:reduced}),
    requestAnimationFrame:cb=>{raf=cb;return 1},cancelAnimationFrame:()=>raf=null,performance:{now:()=>now}})
  const card={id:'a',art:1},second={id:'b',art:2}
  const model=bind({item:card,opening:false,field:{warm(){},poster(){}},neighbour:()=>second,
    copyHTML:()=>'',render:()=>rendered++,busy:()=>busy,close:()=>closed++})
  function pointer(type,x,y){
    const e=new Event(type)
    Object.defineProperty(e,'timeStamp',{value:now+=125})
    stage.dispatchEvent(Object.assign(e,{button:0,isPrimary:true,pointerId:2,clientX:x,clientY:y}))
  }
  function flush(){
    const callback=raf
    raf=null
    callback?.(now+=500)
  }
  function drag(dx,dy,event='pointerup'){
    pointer('pointerdown',0,0)
    pointer('pointermove',dx,dy)
    pointer(event,dx,dy)
  }
  return {sheet,drag,flush,model,lock(){busy=true},counts:()=>[rendered,closed]}
}

test('previews, cancelled gestures and downward rebounds neither visit nor close an entry',()=>{
  const h=harness()
  for(const [dx,dy,end] of [[-165,0,'pointercancel'],[-30,0],[5,42],[0,161,'lostpointercapture']]){
    h.drag(dx,dy,end)
    h.flush()
    assert.deepEqual(h.counts(),[0,0])
    assert.equal(h.sheet.style.transform,undefined)
    assert.equal(h.sheet.dataset.turning,undefined)
  }
  h.drag(-162,0)
  assert.deepEqual(h.counts(),[0,0])
  h.flush()
  assert.deepEqual(h.counts(),[1,0])
  h.model.dispose()
})

test('disposal cancels queued navigation and saving locks the viewer',()=>{
  const h=harness()
  h.drag(180,0)
  h.model.dispose()
  h.flush()
  assert.deepEqual(h.counts(),[0,0])
  const locked=harness()
  locked.lock()
  locked.drag(180,0)
  locked.model.dismiss()
  locked.flush()
  assert.deepEqual(locked.counts(),[0,0])
})

test('reduced motion still supports both axes without waiting for an animation frame',()=>{
  const h=harness(true)
  h.drag(182,0)
  assert.deepEqual(h.counts(),[1,0])
  h.drag(0,121)
  assert.deepEqual(h.counts(),[1,1])
})
