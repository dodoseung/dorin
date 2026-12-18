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
const pages = 'https://dodoseung.github.io/doring/'
const origin = 'https://our21-journal.tastycalf2048.chatgpt.site'
const api = 'https://doring-api.dodoseung.workers.dev/api/book'
const publicFiles = [
  'manifest.webmanifest','launch-1206x2622.png','icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png',
  '.nojekyll','index.html','favicon.svg','title.svg','boot.js','sync.js','sw.js','journal.js','gallery.js',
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

test('the installed app stays in the Doring subdirectory without URL credentials', () => {
  const html=text('index.html')
  const manifest=JSON.parse(text('manifest.webmanifest'))
  assert.match(html, /<title>Doring<\/title>/)
  assert.match(html, /manifest-src 'self'/)
  assert.match(html, /apple-mobile-web-app-title" content="Doring"/)
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest\?v=album\d+"/)
  assert.equal(manifest.display,'standalone')
  for(const name of [manifest.name,manifest.short_name])assert.equal(name,'Doring')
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

test('QR generation supports direct Doring links with a throwaway key', () => {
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

test('the password form accepts only Doring links as a paste fallback', () => {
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
  const fields = { '#connect button': {}, '#keepOpen': {checked:false}, '#connect': {}, '#journalLink': input, '#linkNote': {} }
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
  for (const bad of [pages, origin + '/#' + key, 'https://example.org/#' + key]) {
    submit(bad)
    assert.ok(fields['#linkNote'].textContent.trim())
    assert.equal(attrs.get('aria-invalid'), 'true')
    assert.equal(opened.length, 0)
  }
  for (const base of [pages, pages + 'index.html', pages.slice(0,-1)]) submit(base + '#' + key)
  assert.deepEqual(opened, [key, key, key])
})

test('the password screen remembers the checkbox before login without saving credentials', () => {
  const js = text('journal.js')
  const form = js.slice(js.indexOf('function locked('), js.indexOf('async function boot('))
  const stored = new Map()
  const storage = {getItem: key => stored.get(key), setItem: (key,value) => stored.set(key,value)}
  function open(localStorage) {
    const root = {}, box = {checked:true}
    const fields = {'#keepOpen':box, '#connect':{}, '#journalLink':{}, '#linkNote':{}, '#connect button':{}}
    vm.runInNewContext(form+'\nlocked()', {root, $: id => fields[id], remembered:false, localStorage})
    assert.match(root.innerHTML, /id="keepOpen" checked/)
    return box
  }
  const first=open(storage)
  assert.equal(first.checked,true)
  assert.equal(stored.size,0)
  for (const checked of [false,true]) {
    const box=open(storage)
    box.checked=checked
    box.onchange()
    assert.deepEqual([...stored],[['doring.keepOpen',String(checked)]])
    assert.equal(open(storage).checked,checked)
  }
  const blocked=open(undefined)
  blocked.checked=false
  assert.doesNotThrow(()=>blocked.onchange())
})

test('first QR visit keeps this tab separate from automatic reopening', async () => {
  const js = text('journal.js')
  const prompt = js.slice(js.indexOf('function chooseStorage()'), js.indexOf('function restart()'))
  const save = js.slice(js.indexOf('let storageWarning='), js.indexOf('if(preview)draft=state'))
  for (const [button, persistent] of [['#once', false], ['#remember', true]]) {
    const root = {}, buttons = { '#once': { focus() {} }, '#remember': {} }
    const writes = [], wrapped = {}
    // Run the app's own choice and storage branches with no browser or network access.
    const result = vm.runInNewContext(`${prompt}
      (async () => {
        let remembered=false
        ${save}
        return {remembered, storageWarning}
      })()`, {
      root, $: id => buttons[id], keep: undefined, secret: {}, temporary: null, devices: null, local: false,
      wrappedLink: async () => wrapped, location: new URL(pages),
      history: { replaceState: state => writes.push(['tab', state.doringOnce]) },
      linkStore: (action, value) => writes.push([action, value])
    })
    assert.match(root.innerHTML, /도링을 열어볼까요\?/)
    assert.match(root.innerHTML, /id="once"[^>]*>이번만 열기<\/button>/)
    assert.match(root.innerHTML, /id="remember"[^>]*>항상 열기<\/button>/)
    assert.equal(writes.length, 0)
    buttons[button].onclick()
    const outcome = await result
    assert.equal(outcome.remembered, persistent)
    assert.equal(outcome.storageWarning, '')
    assert.deepEqual(writes, [[persistent ? 'put' : 'tab', wrapped]])
  }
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
