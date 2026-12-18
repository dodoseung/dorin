import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import vm from 'node:vm'
import { randomBytes } from 'node:crypto'

const docs = fileURLToPath(new URL('../docs/', import.meta.url))
const names = readdirSync(docs, { recursive: true })
const read = file => readFileSync(path.join(docs, file))
const text = file => read(file).toString('utf8')
const pages = 'https://dodoseung.github.io/dorin/'
const retired = 'https://dodoseung.github.io/doring/'
const api = 'https://doring-api.dodoseung.workers.dev/api/book'
const publicFiles = [
  'manifest.webmanifest','launch-1206x2622.png','icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png',
  '.nojekyll','index.html','favicon.svg','title.svg','boot.js','motion.js','sync.js','sw.js','journal.js','gallery.js',
  'editions.js','qr.js','air.js','frames.js','world.js','globals.css','gallery.css','editions.css',
  'note.ttf','story.ttf','gowunbatang-LICENSE.txt','nanumpenscript-LICENSE.txt','singleday-LICENSE.txt'
]

test('publish only the static app and encrypted artwork', () => {
  const folders = names.filter(n => /^[a-f0-9]{32}$/.test(n))
  assert.equal(folders.length, 1)
  const ivs = new Set()
  const found = []
  for (const name of names) {
    const info = lstatSync(path.join(docs, name))
    assert(!info.isSymbolicLink(), 'symlinks cannot be published')
    if (name === folders[0]) continue
    assert(info.isFile())
    if (name.startsWith(folders[0] + '/')) {
      assert.match(name, /^[a-f0-9]{32}\/[\w-]+\.bin$/)
      const bytes = read(name)
      assert(bytes.length > 28)
      assert(!/^(RIFF|GIF8|%PDF|PK\x03\x04|\x89PNG|\xff\xd8\xff)/.test(bytes.subarray(0,8).toString('latin1')))
      const iv = bytes.subarray(0,12).toString('hex')
      assert(!ivs.has(iv), 'repeated image nonce')
      ivs.add(iv)
      continue
    }
    assert(publicFiles.includes(name), 'unexpected file under docs')
    found.push(name)
    if (!name.endsWith('.ttf')) {
      const source = text(name)
      assert(!/#[\w-]{43}(?![\w-])/.test(source), 'possible private link')
      assert(!/window\.offlineAlbum\s*=/.test(source), 'offline data must stay local')
    }
  }
  assert.deepEqual(found.sort(), publicFiles.slice().sort())
  for (let i = 1; i <= 23; i++) {
    for (const kind of ['act', 'sm']) assert(names.includes(folders[0] + '/' + kind + i + '.bin'))
  }
  for (const art of [22, 23]) {
    for (const kind of ['act', 'sm']) assert(names.includes(folders[0] + '/' + kind + art + 'v2.bin'))
  }
  assert.equal(ivs.size, 105)
})

test('the installed app stays in the dorin subdirectory without URL credentials', () => {
  const html=text('index.html')
  const manifest=JSON.parse(text('manifest.webmanifest'))
  assert.match(html, /<title>dorin<\/title>/)
  assert.match(html, /<h1 class="entryBrand">dorin<\/h1>/)
  assert.match(text('gallery.js'), /<strong>dorin<\/strong>/)
  assert.match(text('gallery.js'), /<button type="button" class="bookName" aria-label="dorin 약속 갤러리로 돌아가기">dorin</)
  assert.doesNotMatch(text('gallery.js'), /currentRoom|backToArt/)
  assert.match(text('editions.js'), /class="bookTitle">dorin</)
  assert.match(text('qr.js'), /aria-label="dorin 웹페이지 QR 코드"/)
  assert.match(text('title.svg'), /<title>dorin<\/title>/)
  assert.match(html, /manifest-src 'self'/)
  assert.match(html, /apple-mobile-web-app-title" content="dorin"/)
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest\?v=album\d+"/)
  assert.equal(manifest.display,'standalone')
  for(const name of [manifest.name,manifest.short_name])assert.equal(name,'dorin')
  for(const field of ['id','scope','start_url'])assert.equal(new URL(manifest[field],pages).href,pages)
  for(const icon of [...manifest.icons,{src:'apple-touch-icon.png',sizes:'180x180'}]){
    const bytes=read(icon.src)
    assert.equal(bytes.toString('ascii',1,4),'PNG')
    assert.equal(bytes.readUInt8(25),2)
    assert.equal(bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20),icon.sizes)
  }
  assert(text('journal.js').includes('비밀번호를 입력하세요'))
  assert(!text('journal.js').includes('QR을 스캔하거나 링크를 붙여'))
})

test('the banner restores the responsive gallery and only resets columns on phones', () => {
  const js=text('gallery.js'),journal=text('journal.js')
  const home=journal.slice(journal.indexOf('function openHome()'),journal.indexOf('function draw(){'))
  const click=js.slice(js.indexOf("brand.querySelector('.bookName').onclick"),js.indexOf("const share=$('#share')"))
  for(const phone of [false,true]){
    const button={},viewport={hidden:true,scrollTop:800}
    const state={
      listView:true,archive:true,filter:2,query:'abc',columns:'3',
      $:selector=>selector==='#viewport'?viewport:{},
      brand:{querySelector:()=>button},phoneGrid:{},stopMotion(){},
      getComputedStyle:()=>({display:phone?'block':'none'}),
      setColumns:value=>state.columns=value,
      draw:()=>{viewport.hidden=state.listView;viewport.scrollTop=800}
    }
    vm.runInNewContext(home+'\nconst api={openHome};\n'+click,state)
    button.onclick()
    assert.deepEqual([viewport.hidden,viewport.scrollTop,state.archive,state.filter,state.query],[false,0,false,-1,''])
    assert.equal(state.columns,phone?'1':'3')
  }
})

test('client uses relative paths and a fixed API with no browser credentials', () => {
  const html = text('index.html'), js = text('journal.js')
  assert(html.includes('no-referrer') && html.includes('noindex'))
  assert(html.includes("connect-src 'self' " + api + " " + api.replace(/book$/,'unlock') + ";"))
  assert(js.includes("const bookURL='"+api+"'")&&js.includes("fetch(bookURL,") && js.includes("credentials:'omit'"))
  assert(js.includes("redirect:'error'"))
  assert(js.includes("const path='./'+album.folder") && js.includes('fetch(path,'))
  for (const file of publicFiles.filter(f => /\.(js|css|html)$/.test(f))) {
    assert(!text(file).includes('chatgpt.site'), 'previous site referenced in ' + file)
    assert(!/(?:\b(?:src|href)=["']|url\(["']?)\/(?!\/)/.test(text(file)), 'root-relative asset in ' + file)
    if(file.endsWith('.js')) new vm.Script(text(file), {filename:file})
  }
})

test('QR generation supports direct dorin links with a throwaway key', () => {
  const ctx = vm.createContext({TextEncoder, URL})
  new vm.Script(text('qr.js')).runInContext(ctx)
  for(const base of [pages,pages+'index.html']) {
    const link = base + '#' + randomBytes(32).toString('base64url')
    assert(ctx.CardQR.webAddress(link) === link)
    const matrix = ctx.CardQR.matrix(link)
    assert(matrix.length >= 21 && matrix.every(row => row.length === matrix.length))
    assert(ctx.CardQR.svg(link).startsWith('<svg'))
  }
})

test('the password form accepts only dorin links as a paste fallback', () => {
  const js = text('journal.js')
  const parser = js.slice(js.indexOf('const validKey='), js.indexOf('let shareURL='))
  const form = js.slice(js.indexOf('function locked('), js.indexOf('async function boot('))
  const root = {}, opened = []
  const attrs = new Map()
  const input = {
    select() {},
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: name => attrs.delete(name)
  }
  const fields = { '#connect button': {}, '#connect': {}, '#journalLink': input, '#linkNote': {} }
  const ctx = vm.createContext({
    root, $: id => fields[id], remembered: false, boot: key => opened.push(key),
    location: new URL(pages), URL, TextEncoder
  })
  vm.runInContext(text('qr.js'), ctx)
  vm.runInContext([parser, form, 'locked()'].join('\n'), ctx)
  assert.match(root.innerHTML, /\bid=["']linkNote["'][^>]*>\s*<\//)
  const submit = value => {
    fields['#connect button']={}
    vm.runInContext('locked()',ctx)
    input.value = value
    input.oninput()
    assert.equal(fields['#linkNote'].textContent, '')
    assert.equal(attrs.has('aria-invalid'), false)
    fields['#connect'].onsubmit({ preventDefault() {} })
  }
  const key = randomBytes(32).toString('base64url')
  for (const bad of [pages, retired + '#' + key, 'https://example.org/#' + key]) {
    submit(bad)
    assert.ok(fields['#linkNote'].textContent.trim())
    assert.equal(attrs.get('aria-invalid'), 'true')
    assert.equal(opened.length, 0)
  }
  for (const base of [pages, pages + 'index.html', pages.slice(0,-1)]) submit(base + '#' + key)
  assert.deepEqual(opened, [key, key, key])
})

test('password and QR entry have no storage choice and save only verified, encrypted connections', async () => {
  const js=text('journal.js')
  assert.doesNotMatch(js,/keepOpen|chooseStorage|storageChoice|항상 열기|이번만 열기/)
  assert(js.indexOf('await readBook(true)')<js.indexOf("await linkStore('put'"))
  const helpers=js.slice(js.indexOf('async function savedLink('),js.indexOf('function restart()'))
  const save=js.slice(js.indexOf('let storageWarning='),js.indexOf('if(preview)draft=state'))
  const secret=randomBytes(32).toString('base64url')
  let entry
  const ctx=vm.createContext({
    crypto,TextEncoder,TextDecoder,encoder:new TextEncoder(),secret,
    validKey:key=>key===secret,remembered:false,devices:null,local:false,
    history:{state:null,replaceState(state){this.state=state}},location:new URL(pages),
    linkStore:async(action,value)=>{
      if(action==='get')return entry
      assert.equal(action,'put')
      entry=value
    }
  })
  const persist=vm.runInContext(helpers+'\n(async()=>{'+save+'return storageWarning})',ctx)
  assert.equal(await persist(),'')
  assert.equal(ctx.remembered,true)
  assert.equal(entry.deviceKey.extractable,false)
  assert.equal(await vm.runInContext('savedLink()',ctx),secret)
  const previous=entry
  await persist()
  assert.equal(entry,previous)
  // Restoring a previously temporary tab promotes its verified connection.
  ctx.remembered=false
  ctx.history.state={doringOnce:previous}
  entry=undefined
  assert.equal(await vm.runInContext('savedLink(true)',ctx),secret)
  await persist()
  assert.equal(ctx.history.state,null)
  assert.equal(await vm.runInContext('savedLink()',ctx),secret)
  ctx.remembered=false
  ctx.linkStore=async()=>{throw new Error('Storage unavailable')}
  assert.match(await persist(),/다시 인증/)
  assert.equal(ctx.remembered,false)
})

test('one answer, two illustrations and automatic archiving after five seconds', async () => {
  const js = text('journal.js')
  const actions = js.slice(js.indexOf('const isProposal='), js.indexOf('let labelRule;'))
  const commits = [], archived = [], films = [], timers = []
  const letter = {textContent:'question'}
  const ctx = vm.createContext({
    icon: () => '', busy: false, today: () => '2026-01-01',
    performance: {now:()=>90},
    setTimeout: (fn,ms) => timers.push({fn,ms}),
    field: {film: (_,art)=>films.push(art)},
    $: id => id==='#storyCopy .letter'?letter:{}, close: () => {}, switchTab: done => archived.push(done),
    document: {querySelectorAll: () => []}, listView:false,
    commit: (prev,next,after) => {commits.push({prev,next});return after()}
  })
  const {isProposal, complete, proposalAction, proposalArt, quickRestore, displayBody, summary} = vm.runInContext(
    actions + '\n;({isProposal, complete, proposalAction, proposalArt, quickRestore, displayBody, summary})', ctx)
  const entry = {id:'o22', art:22, done:'', body:'question'}
  assert.equal(displayBody(entry),'question')
  assert(!isProposal({id:'o21',art:21}))
  assert(isProposal(entry))
  assert.equal(proposalArt(entry),22)
  const panel = proposalAction(entry)
  assert.equal(panel.match(/<button/g)?.length, 1)
  assert.match(panel, /승낙하기/)
  assert.doesNotMatch(panel, /disabled|수정|삭제|완료하기/)
  ctx.busy = true
  complete(entry)
  assert.equal(commits.length, 0)
  ctx.busy = false
  const pending = complete(entry)
  assert.equal(commits.length,1)
  const [{prev,next}] = commits
  assert.equal(prev, entry)
  assert.deepEqual({...next}, {...entry,done:'2026-01-01'})
  assert.match(proposalAction(next), /disabled[^>]*>승낙했어요/)
  assert.equal(proposalArt(next),23)
  assert.equal(letter.textContent,'고마워!!')
  assert.equal(displayBody(next),'고마워!!')
  assert.equal(summary(next),'고마워!!')
  assert.deepEqual(films,[23])
  assert.equal(archived.length,0)
  assert.equal(timers[0].ms,5000)
  timers[0].fn()
  await pending
  assert.deepEqual(archived,[true])
  complete(next)
  assert.equal(commits.length,1)
  quickRestore(next)
  assert.equal(commits[1].next.done,'')
  assert.equal(proposalArt(commits[1].next),22)
  assert.equal(displayBody(commits[1].next),'question')
  assert.deepEqual(archived,[true,false])
  const ordinary = complete({id:'o1',art:1,done:'',body:'body',memo:'test'})
  assert.equal(displayBody(commits[2].next),'body')
  assert.equal(summary(commits[2].next),'test')
  assert.equal(archived.length,2)
  assert.equal(timers[1].ms,5000)
  timers[1].fn()
  await ordinary
  assert.deepEqual(archived,[true,false,true])
  assert.deepEqual(films,[23])
  assert.equal(commits[2].next.memo,'test')
})

test('rapid taps restore an open card, separate taps or control clicks do not', () => {
  const js=text('journal.js')
  const source=js.slice(js.indexOf('function threeTaps('),js.indexOf('function proposalAction('))
  const threeTaps=vm.runInNewContext(source+'\nthreeTaps',{busy:false})
  let times=0
  const onClick=threeTaps(()=>times++)
  const tap=(timeStamp,button=false)=>onClick({timeStamp,target:{closest:()=>button}})
  tap(0);tap(550);tap(1100)
  tap(1500,true);tap(1600);tap(1770)
  assert.equal(times,0)
  tap(1910)
  assert.equal(times,1)
})

test('movie night keeps six painted reflections and dissolves back to the first pose', () => {
  const ctx = vm.createContext({window:{}})
  vm.runInContext(text('frames.js'), ctx)
  vm.runInContext(
    text('world.js').replace('window.StoryField={', 'window.StoryField={sample,cycles,frameNumber,lockBelow,'), ctx)
  const {sample, cycles, frameNumber, lockBelow, sheetAlpha} = ctx.window.StoryField
  const {steps, length} = cycles[18]
  const {frames, left, top} = ctx.window.StoryFrames[18]
  assert.equal(lockBelow[18], undefined)
  assert.equal(sheetAlpha(frames, 18), frames)
  assert.equal(frames.length, 6)
  assert.deepEqual([left,top], [0,0])
  assert.deepEqual(Array.from(steps, s => s.j), [0,1,2,3,4,5])
  assert.deepEqual(Array.from(steps, s => s.end - s.start), [975,255,255,255,255,1865])
  for (const {start, end, j} of steps) {
    assert.deepEqual({...frames[j]}, {x:j%3*512, y:Math.floor(j/3)*512, w:512, h:512, ax:0, ay:0})
    assert.equal(frameNumber(18, (start + 1) / 1000), j)
    if (j < 5) assert.equal(frameNumber(18, (end - 1) / 1000), j)
  }
  assert.equal(frameNumber(18, (length - 190) / 1000), 5)
  assert.equal(sample(18, (length - 95) / 1000).mix, .5)
  assert(sample(18, (length - 1) / 1000).mix > .999)
  assert.equal(frameNumber(18, length / 1000), 0)
})

test('the shared meal keeps the smaller portion through the dissolve and every later pickup', () => {
  // Trace a point on the pile between the chopsticks back to its source pose.
  for (const size of [512,280]) {
    const atlas = {width:3*size, height:2*size}
    const x = Math.round(236*size/512), y = Math.round(229*size/512)
    const document = {createElement() {
      const tile = {getContext:() => ({
        save(){}, restore(){}, clearRect(){}, scale(){}, clip(){}, fill(){}, resetTransform(){},
        drawImage(src,sx,sy,sw,sh,dx,dy,w,h) {
          if (src === atlas) tile.pose = tile.portion = sy/size*3 + sx/size
          else if (dx<=x && x<dx+w && dy<=y && y<dy+h) tile.portion = src.portion
        }
      })}
      return tile
    }}
    const ctx = vm.createContext({document,Path2D:class {}})
    ctx.window = ctx
    vm.runInContext(text('frames.js') + '\n' + text('world.js'),ctx)
    const {renderPair} = ctx.window.StoryField
    function layers(ms) {
      const result = []
      const output = {save(){},restore(){},drawImage(tile){result.push([tile.pose,tile.portion])}}
      renderPair(output,atlas,19,ms/1000,size/2,size,size,size)
      return result
    }
    for (const start of [0,2772,5544]) {
      const times = [0,822,1004,1186,1368,1550]
      times.forEach((ms,j) => assert.deepEqual(layers(start+ms+1),[[j,start===0 && j<2 ? j : 2]]))
      assert.deepEqual(layers(start+2712),[[5,2],[0,2]])
    }
    assert.deepEqual(layers(0),[[0,0]])
  }
})

for (const [art, pose] of [[22, 'offering the ring'], [23, 'raising both hands']]) {
  test('proposal shows six cels and rests on the pose of ' + pose, () => {
    const ctx = vm.createContext({window:{}})
    vm.runInContext(text('frames.js'), ctx)
    const {frames, width, height} = ctx.window.StoryFrames[art]
    assert.equal(frames.length, 6)
    assert.equal(new Set(frames.map(r => [r.x, r.y].join(','))).size, 6)
    for (const r of frames) {
      assert(r.x >= 0 && r.y >= 0 && r.x + r.w <= width && r.y + r.h <= height)
      assert(r.ax >= 0 && r.ay >= 0 && r.ax + r.w <= 512 && r.ay + r.h <= 512)
    }
    const world = text('world.js').replace('window.StoryField={', 'window.StoryField={sample,cycles,')
    vm.runInContext(world, ctx)
    const {sample,cycles,representative} = ctx.window.StoryField
    const {steps,length} = cycles[art]
    assert.deepEqual(Array.from(steps, s => s.j), [0,1,2,3,4,5,4,3,2,1])
    assert(steps.every(s => s.end > s.start))
    assert(steps[5].start < 3000 && steps[5].end - steps[5].start > 900)
    assert.equal(sample(art, representative(art)).j, 5)
    assert.equal(sample(art, (length + 1) / 1000).j, 0)
  })
}
