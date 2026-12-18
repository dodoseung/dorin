(function(){
'use strict';
const $=(q,p=document)=>p.querySelector(q);
const root=$('#book');
if(root.dataset.started) return;
root.dataset.started='1';
const local=window.offlineAlbum;
const layout=window.DoringEditions;
const preview=!!layout&&!layout.live;
// Design previews work on an in-memory copy, even on the hosted journal.
let draft;
const storageKey='our21.paper.v1';
const validKey=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(value);
const bookURL='https://doring-api.dodoseung.workers.dev/api/book';
const pages='https://dodoseung.github.io/doring/';
function linkKey(input){
  const url=new URL(CardQR.webAddress(input));
  const site=url.origin+url.pathname;
  const known=site===pages||site===pages.slice(0,-1)||site===pages+'index.html';
  if(!known||!validKey(url.hash.slice(1)))throw new Error();
  return url.hash.slice(1);
}
let shareURL=local?.link,remembered=false;
let devices;
if(!local&&window.BroadcastChannel){
  try{devices=new BroadcastChannel('doring-link')}catch{}
}
const encoder=new TextEncoder();
const fromB64=x=>Uint8Array.from(atob(x.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
function toB64(bytes){
  let str='';
  for(let i=0;i<bytes.length;i+=8192) str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(str);
}
let access,key,album,revision=-1,busy=false,reading=false,online=true;
let journal,offlineState='preparing',syncWarning='';
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
async function encrypt(data){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const result=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));
  const all=new Uint8Array(12+result.byteLength);
  all.set(iv);all.set(new Uint8Array(result),12);
  return toB64(all);
}
async function decrypt(text){
  const buffer=fromB64(text);
  const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:buffer.slice(0,12)},key,buffer.slice(12));
  return JSON.parse(new TextDecoder().decode(result));
}
const api=async data=>{
  const r=await fetch(bookURL,{method:data?'PUT':'GET',cache:'no-store',referrerPolicy:'no-referrer',
    credentials:'omit',redirect:'error',mode:'cors',
    headers:{'x-journal':access,...(data?{'Content-Type':'application/json'}:{})},
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(!data&&journal?.cached?4000:14000)});
  if(!r.ok) throw Object.assign(new Error(),{status:r.status});
  return r.json();
};
// A single answer and the same dated archive as other completed promises.
const isProposal=item=>item.id==='o22';
// The illustration follows the answer. The journal still contains one entry.
const proposalArt=item=>item.done?23:22;
// Keep the original question in the journal so undo can show it again.
const displayBody=item=>isProposal(item)&&item.done?'고마워!!':item.body;
const summary=item=>(item.done&&item.memo)||displayBody(item);
function showMovedItem(item){
  close();
  switchTab(!!item.done);
  const cards=document.querySelectorAll(listView?'#cards .peek':'#cast .figure');
  const card=Array.from(cards).find(el=>el.dataset.id===item.id);
  if(card){
    card.scrollIntoView({block:'nearest'});
    card.focus({preventScroll:true});
  }
}
function complete(item){
  if(item.done||busy)return;
  const until=performance.now()+5000;
  const next={...item,done:today()};
  return commit(item,next,async()=>{
    const button=$('#record');
    const special=isProposal(item);
    button.innerHTML=icon('check',19)+(special?'승낙했어요':'완료했어요');
    if(special){
      $('#storyCopy .letter').textContent=displayBody(next);
      field.film($('.theater canvas'),proposalArt(next));
    }
    // The answer has been saved on this device before the animation starts.
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,until-performance.now())));
    showMovedItem(next);
  });
}
function quickRestore(item){
  if(!item.done||busy)return;
  const next={...item,done:''};
  return commit(item,next,()=>showMovedItem(next));
}
// Use a single click stream for touch, pen and mouse. The counter belongs
// to one open completed entry. Controls, swipes and slow taps do not count.
function threeTaps(restoreItem){
  let taps=[];
  return event=>{
    if(busy||event.target.closest('button,a,form,input,textarea,select')){
      taps=[];return;
    }
    const now=event.timeStamp;
    if(taps.length&&now-taps.at(-1)>450)taps=[];
    taps=taps.filter(t=>now-t<=800);
    taps.push(now);
    if(taps.length===3){taps=[];restoreItem()}
  };
}
function proposalAction(item){
  const label=item.done?'승낙했어요':'승낙하기';
  return `<div class="actions"><button class="primary" id="record" type="button" data-answer ${item.done?'disabled':''}>${icon('check',19)}${label}</button></div>`;
}
// Keep custom titles and all existing records intact. Apply the default label
// once when reading a legacy album. The next normal save retains the change.
let labelRule;
async function readBook(opening=false){
  let book;
  try{
    book=await storedBook();
  }catch(error){
    // A rejected link must never grant access through an offline fallback.
    if(!opening||!journal||error.status===403||error.status===401)throw error;
    book=await journal.offline();
    online=false;
  }
  if(!book.album.picnicTitle){
    const rule=labelRule||=(await decrypt("piBBIfy56PDJ7Q1VRACIJAawDHZtqAvMVwONTd01xa4QbVRHJ7+AAtkUctcsPmM4ptpRJQRCwoc6jpL2g+LKPfSfeFDBQK63Kf8g8fTjl5Zi0n5/WM/+PzA="));
    const item=book.album.items.find(i=>i.id===rule.id);
    if(item?.title===rule.from)item.title=rule.to;
    book.album.picnicTitle=true;
  }
  const proposal=book.album.items.find(isProposal);
  if(proposal)proposal.art=proposalArt(proposal);
  return book;
}
async function storedBook(){
  if(draft)return draft;
  if(local&&preview)return {revision:0,album:local.seed};
  if(local) {
    const saved=localStorage.getItem(storageKey);
    return saved?JSON.parse(saved):{revision:0,album:local.seed};
  }
  if(journal)return journal.sync();
  const data=await api();
  return {revision:data.revision,album:await decrypt(data.payload)};
}
async function writeBook(next,rev){
  if(preview){
    draft={revision:rev+1,album:next};
    return draft.revision;
  }
  if(local){
    if((await readBook()).revision!==rev) throw Object.assign(new Error(),{status:409});
    localStorage.setItem(storageKey,JSON.stringify({revision:rev+1,album:next}));
    return rev+1;
  }
  // Older open tabs only know the first 21 drawings. They can show a letter
  // until reload without trying to animate a missing frame.
  const items=next.items.map(i=>isProposal(i)?{...i,art:null}:i);
  if(journal)return journal.save({...next,items},rev);
  const payload=await encrypt({...next,items});
  if(payload.length>1500000) throw Object.assign(new Error(),{status:413});
  return (await api({revision:rev,payload})).revision;
}
function connection(isOnline){
  const wasWaiting=!online||!$('#status')?.hidden;
  online=isOnline;
  const banner=$('#status');
  if(!banner)return;
  const pending=journal?.pending;
  const notice=journal?.volatile?'저장 공간이 부족해요. 동기화될 때까지 창을 열어 두세요.':
    pending?'이 기기에 저장했어요. 동기화를 기다리고 있어요.':
    '서버에 연결할 수 없어 마지막 기록을 표시해요.';
  $('#connectionNote').textContent=notice;
  const sending=$('#sending');
  if(sending){
    sending.hidden=!pending;
    sending.textContent=pending?notice:'';
  }
  banner.hidden=isOnline&&!pending;
  if(banner.hidden&&wasWaiting)toast('기록을 동기화했어요.');
  if(syncWarning){toast(syncWarning);syncWarning=''}
}
function offlineNote(){
  if(!journal?.cached||offlineState==='unavailable')return '오프라인 준비에 실패했어요. 연결과 저장 공간을 확인해 주세요.';
  if(offlineState==='ready')return '이 기기에서 오프라인으로 열 수 있어요.';
  if(offlineState==='partial')return '주요 그림을 저장했어요. 나머지 그림은 연결이 필요할 수 있어요.';
  return '오프라인에서 쓸 그림을 준비하고 있어요.';
}
function prepareOffline(){
  if(!journal)return;
  DoringSync.prepare(album.folder,state=>{
    offlineState=state;
    if($('#offlineNote'))$('#offlineNote').textContent=offlineNote();
  });
}
async function refresh(){
  if(preview||!album||busy||reading||document.hidden) return;
  reading=true;
  try{
    const current=await readBook();
    const answer=items=>items.find(isProposal)?.done;
    if(!busy&&!journal?.pending&&(current.revision>revision||
        current.revision===revision&&answer(current.album.items)!==answer(album.items))){
      album=current.album;revision=current.revision;
      const active=$('#sheet[open].detail');
      const item=active&&album.items.find(i=>i.id===active.dataset.item);
      if(item&&!!item.done!==archive)showMovedItem(item);
      else draw();
    }
    connection(true);
  }catch{connection(false)}
  finally{reading=false}
}
function errorNote(text){
  if($('#sheet')?.open){$('#issue').hidden=false;$('#issue').textContent=text}
  else toast(text);
}
// Reapply distinct changes to the latest version. Never overwrite an edit to the same entry.
async function commit(original,next,after,{categoryName,restoreAt}={}){
  if(busy) return;
  busy=true;
  if(next&&isProposal(next))next={...next,art:proposalArt(next)};
  const controls=[...document.querySelectorAll('#sheet button,#sheet input,#sheet textarea,#sheet select')].filter(el=>!el.disabled);
  for(const node of controls)node.disabled=true;
  $('#issue').hidden=true;
  try{
    if(journal&&original&&isProposal(original)&&next){
      await journal.enqueue(original,next,revision);
      album={...album,items:album.items.map(i=>i.id===next.id?next:i)};
      if(!online||journal.volatile)connection(online);
      else setTimeout(()=>{if(journal.pending)connection(online)},900);
      // Start network I/O in parallel. A timeout never delays the celebration.
      journal.sync().then(()=>connection(true),()=>connection(false));
      await after();
      return;
    }
    for(let retry=0;retry<4;retry++){
      const current=await readBook();
      let data=current.album;
      if(categoryName){
        const resolved=withCategory(data,categoryName);
        data=resolved.data;
        next={...next,cat:resolved.index};
      }
      const index=data.items.findIndex(i=>i.id===(original||next).id);
      const actual=data.items[index];
      if(JSON.stringify(actual)!==JSON.stringify(original||undefined)){
        album=current.album;revision=current.revision;draw();
        if(JSON.stringify(actual)===JSON.stringify(next||undefined)){await after();return}
        errorNote('다른 기기에서 이 약속을 먼저 바꿨어요. 창을 닫고 최신 내용을 확인해 주세요.');
        return;
      }
      const items=data.items.slice();
      if(original){
        if(next)items[index]=next;
        else items.splice(index,1);
      }else if(restoreAt!=null){
        items.splice(restoreAt,0,next);
      }else{
        items.push(next);
      }
      const update={...data,items};
      try{
        revision=await writeBook(update,current.revision);
        album=update;connection(true);await after(index);return;
      }catch(err){if(err.status!==409) throw err}
    }
    errorNote('변경이 겹쳤어요. 잠시 후 다시 저장해 주세요.');
  }catch(err){
    errorNote(err.status===413?'기록장 용량이 가득 찼어요.':local?'이 브라우저에 저장할 수 없어요. 저장 공간을 확인해 주세요.':'저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    if(!local) connection(false);
  }finally{
    busy=false;
    for(const node of controls)node.disabled=false;
    if(journal&&original&&isProposal(original))refresh();
  }
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const today=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateText=s=>s.split('-').map(Number).join('. ')+'.';
const icons={
  plus:'M12 4v16M4 12h16', close:'M6 6l12 12M6 18 18 6',check:'M4 12l5 5L20 6',
  search:'<circle cx="10.5" cy="10.5" r="7.3"/><path d="m16 16 5 5"/>',
  list:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  grid:'<rect width="7" height="7" x="3" y="3" rx="1.2"/><rect width="7" height="7" x="14" y="3" rx="1.2"/><rect width="7" height="7" x="14" y="14" rx="1.2"/><rect width="7" height="7" x="3" y="14" rx="1.2"/>',
  qr:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 15v3M15 21h3M21 21h.05',
  book:'M12 6c-2-2-6-3-10-2v15c4-1 8 0 10 2 2-2 6-3 10-2V4c-4-1-8 0-10 2v15',
  heart:'M12 20.4C-2 11.7 1.4 3.7 7.3 3.7c1.9 0 3.7 1.2 4.7 3 1-1.8 2.8-3 4.7-3 5.9 0 9.3 8-4.7 16.7Z',
  day:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
  down:'m6 9 6 6 6-6',
  plane:'M2 12l8 2 2 8 2-1 1-8 6-6c3-3 0-6-3-3l-6 6-9 0z',
  food:'M3 2v6c0 4 8 4 8 0V2M7 2v20M20 22V2c-4 1-5 8-5 12h5',
  star:'M12 2c.8 7 3 9.3 10 10-7 .7-9.2 3-10 10-.8-7-3-9.3-10-10 7-.7 9.2-3 10-10Z',
  trash:'M3.5 6h17M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5.5 6l.95 13.1A2 2 0 0 0 8.44 21h7.12a2 2 0 0 0 1.99-1.9L18.5 6M10 10v7m4-7v7',
  pen:'M15 5l4 4M3 21l5-1L21 7Q23 5 19 2q-1-1-3 1L4 15Z',
  picture:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 18 5-4 3 2 5-5 5 5"/>',
  cal:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4M17 3v4M3 10h18',
  share:'M9 15l6-6M7 12l-2 2a4 4 0 0 0 6 6l3-3M10 7l3-3a4 4 0 0 1 6 6l-2 2'
};
function icon(name,w=21){const path=icons[name];return `<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${path.startsWith('<')?path:`<path d="${path}"/>`}</svg>`}
const wordmark='<span class="bookTitle">Doring</span>';
const defaults=['여행','맛집','일상','특별한 날','기타'];
const categories=[...defaults];
const categoryKey=name=>name.trim().normalize('NFC').toLowerCase();
const categoryOptions=()=>categories.map((name,i)=>`<option value="${i}">${esc(name)}</option>`).join('');
const catLabel=c=>`<span class="tag cat${Number(c)}">${esc(categories[c]||defaults[4])}</span>`;
// Resolve against the latest revision on every retry. Other devices may have
// just added a category of the same name, or taken the next available index.
function withCategory(data,name){
  const names=[...defaults,...(data.customCategories||[])];
  const match=names.findIndex(n=>categoryKey(n)===categoryKey(name));
  if(match>=0)return {data,index:match};
  const customCategories=[...(data.customCategories||[]),name];
  return {data:{...data,customCategories},index:names.length};
}
const media=new Map();
async function sourceURL(name){
  if(local)return local.assets[name]||local.art[Number(name)];
  // Older releases still read the single-pose files at the original URLs.
  if(/^(?:act|sm)(?:22|23)$/.test(name))name+='v2';
  if(!media.has(name))media.set(name,(async()=>{
    if(!/^[a-zA-Z0-9_-]+$/.test(album.folder)||!/^[a-zA-Z0-9_-]+$/.test(name))throw new Error();
    const motion=/^(?:act|sm)(\d+)$/.exec(name);
    const revision=motion&&({3:'smileC1',18:'classic3',19:'agu1'}[motion[1]]||'hairE29');
    const path='./'+album.folder+'/'+name+'.bin'+(revision?'?v='+revision:'');
    async function decode(response){
      if(!response?.ok)throw new Error();
      const bytes=new Uint8Array(await response.arrayBuffer());
      const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
      return URL.createObjectURL(new Blob([data],{type:'image/webp'}));
    }
    // A restored tab may have the files but no controlling worker yet.
    if(journal&&'caches' in window){
      try{
        const cache=await caches.open('doring:'+new URL('./',location.href).pathname+':art');
        const hit=await cache.match(path);
        if(hit){
          try{return await decode(hit)}catch(error){
            if(error.name==='OperationError')await cache.delete(path);
          }
        }
      }catch{}
    }
    return decode(await fetch(path,{
      credentials:'omit',redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer'
    }));
  })());
  try{return await media.get(name)}
  catch(e){media.delete(name);throw e}
}
async function loadImage(el){
  const name=el.dataset.pic;
  if(!name||el.hasAttribute('src'))return;
  try{el.src=await sourceURL(name)}
  catch{
    media.delete(name);
    if(el.isConnected && !el.dataset.tried){
      el.dataset.tried='1';setTimeout(()=>loadImage(el),1400);
    }else if(el.isConnected)el.alt='연결 후 다시 열어 주세요.';
  }
}
const nearby=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting){
    nearby.unobserve(target);
    loadImage(target);
  }
},{rootMargin:'440px'});
function hydratePictures(){
  drawSketches();if(local)return;
  nearby.disconnect();
  for(const img of document.querySelectorAll('img[data-pic]:not([src])')){
    if(img.loading!=='lazy'||media.has(img.dataset.pic))loadImage(img);
    else nearby.observe(img);
  }
}

let archive=false,listView=false,filter=-1,query='',toastId;
function toast(message,action='',handler){
  clearTimeout(toastId);
  const t=$('#snack');
  t.innerHTML=esc(message)+(action?`<button>${esc(action)}</button>`:'');
  if(handler)$('button',t).onclick=()=>{t.hidden=true;handler()};
  t.hidden=false;toastId=setTimeout(()=>t.hidden=true,4700);
}

Object.assign(icons,{
  pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  play:'<path fill="currentColor" d="M7 4.5v15L19 12Z"/>',
  full:'M3 9V4h5M16 4h5v5m0 6v5h-5M8 20H3v-5',
  left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',
  less:'M5 12h14',
  landscape:'<path d="M3 19h18L14 7l-4.3 7.2L7 11z"/><circle cx="6" cy="6" r="2.3"/>',
  label:'<path d="M3 3h9l9 9-9 9-9-9Z"/><circle cx="8" cy="8" r="1.5"/>'
});
// Only store original card IDs on this device. The shared album stays intact.
function readingProgress(key){
  const original=id=>/^o([1-9]|1[0-9]|2[01])$/.test(id);
  const seen=new Set();
  let revealed=false;
  function merge(){
    if(!key)return;
    try{
      const saved=JSON.parse(localStorage.getItem(key));
      if(saved==='revealed')revealed=true;
      if(Array.isArray(saved))for(const id of saved)if(original(id))seen.add(id);
    }catch{} // Reading still works in memory when site storage is disabled.
  }
  function save(){
    if(!key)return;
    try{localStorage.setItem(key,JSON.stringify(revealed?'revealed':[...seen]))}catch{}
  }
  merge();
  return {
    visit(item){
      if(revealed||!original(item.id)||seen.has(item.id))return;
      merge();
      seen.add(item.id);
      save();
    },
    ready(items){
      // Include originals in the archive. New entries and deleted originals cannot block the reveal.
      return !revealed&&items.some(isProposal)&&items.every(i=>!original(i.id)||seen.has(i.id));
    },
    reveal(){
      revealed=true;
      save();
    },
    visible(items){
      // Keep the question last without changing the order in shared storage.
      const cards=items.filter(i=>!isProposal(i));
      const proposal=items.find(isProposal);
      if(revealed&&proposal)cards.push(proposal);
      return cards;
    },
    merge
  };
}

let field,shown=[],progress;
function presentProposal(){
  const pane=$(listView?'#catalog':'#viewport');
  const button=$((listView?'#cards .peek':'#cast .figure')+'[data-id="o22"]');
  if(!button)return;
  const card=listView?button.closest('.tile'):button;
  // Leave enough room below the final row to center it.
  if(card===card.parentElement.lastElementChild){
    const section=card.parentElement.parentElement;
    const padding=parseFloat(getComputedStyle(section).paddingBottom);
    const space=(pane.clientHeight-card.offsetHeight)/2-padding;
    if(space>0)card.parentElement.style.paddingBottom=space+'px';
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  if(reduce.matches){
    button.focus({preventScroll:true});
    card.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    return;
  }
  const start=pane.scrollTop;
  const offset=card.getBoundingClientRect().top-pane.getBoundingClientRect().top
    +(card.offsetHeight-pane.clientHeight)/2;
  const target=Math.max(0,Math.min(start+offset,pane.scrollHeight-pane.clientHeight));
  const distance=target-start;
  const duration=Math.abs(distance)<2?0:Math.min(7000,2500+Math.abs(distance)*.6);
  const controls=new AbortController();
  card.classList.add('arrivalWaiting');
  function arrive(){
    if(!card.classList.replace('arrivalWaiting','arrival'))return;
    card.addEventListener('animationend',()=>card.classList.remove('arrival'),{once:true});
  }
  // Give control back immediately if the reader scrolls or opens another card.
  function interrupt(){
    controls.abort();
    arrive();
  }
  for(const type of ['pointerdown','touchstart','wheel','keydown']){
    window.addEventListener(type,interrupt,{passive:true,signal:controls.signal});
  }
  const began=performance.now();
  function move(now){
    if(controls.signal.aborted)return;
    if(!card.isConnected||pane.hidden||$('#sheet').open)return interrupt();
    const elapsed=Math.max(0,now-began);
    const t=duration&&!reduce.matches?Math.min(1,elapsed/duration):1;
    pane.scrollTop=start+distance*(1-Math.cos(Math.PI*t))/2;
    // Begin the fade during the gentle stop, never while crossing earlier rows.
    if(t===1||duration-elapsed<=600)arrive();
    if(t<1)requestAnimationFrame(move);
    else{
      controls.abort();
      button.focus({preventScroll:true});
    }
  }
  requestAnimationFrame(move);
}

const posters=new Map();
function illustration(n){
  if(!n)return StoryField.letter;
  return '<img alt="" data-sketch="'+Number(n)+'" decoding="async">';
}
async function sketch(n){
  const image=new Image();
  image.src=await sourceURL('sm'+n);
  await image.decode();
  const c=document.createElement('canvas');
  c.width=300;c.height=240;
  const h=26*512/StoryField.heads[n];
  StoryField.renderPair(c.getContext('2d'),StoryField.sheetAlpha(image,n),n,StoryField.representative(n),150,120+h/2,h,h);
  return c.toDataURL();
}
function drawSketches(){
  for(const el of root.querySelectorAll('[data-sketch]:not([src])')){
    const n=Number(el.dataset.sketch);
    if(!posters.has(n))posters.set(n,sketch(n));
    posters.get(n).then(url=>el.src=url).catch(()=>posters.delete(n));
  }
}

function start(){
  root.innerHTML=`
  <header><div class="nav">
    <div class="brand"><h1>${wordmark}</h1><span class="lovers">${esc(album.people[0])}<em>&amp;</em>${esc(album.people[1])}</span></div>
    <div class="tabs">
      <button id="wish">약속 <b></b></button>
      <button id="done">이룬 약속 <b></b></button>
    </div>
    <div class="tools">
      <button class="link" id="list" title="목록" aria-label="목록">${icon('list',20)}<span>목록</span></button>
      <button class="link" id="share" title="QR 코드" aria-label="QR 코드">${icon('qr',19)}</button>
      <button class="primary" id="new" aria-label="약속 추가">${icon('plus',17)}<span>약속 추가</span></button>
    </div>
  </div></header>
  <div id="status" role="status" hidden><span id="connectionNote"></span> <button id="retry">다시 연결</button></div>
  <section id="viewport" aria-label="약속 갤러리">
    <div id="meadow"><div id="cast"></div></div>
  </section>
  <section id="catalog" hidden>
    <div class="shelf">
      <div class="bar">
        <div class="find">${icon('search',19)}<input type="search" id="query" aria-label="약속 검색" placeholder="약속 검색"><button class="square" id="clear" aria-label="검색어 지우기" hidden>${icon('close',20)}</button></div>
        <label class="select"><span id="chosen">전체</span>${icon('down',16)}<select id="filter" aria-label="분류 선택"></select></label>
      </div>
      ${preview?'<p class="local">시안에서 바꾼 내용은 창을 닫으면 사라져요.</p>':local?'<p class="local">오프라인 사본의 변경 내용은 이 브라우저에만 저장돼요.</p>':''}
      <div id="cards" class="list"></div>
    </div>
  </section>
  <div id="blank" hidden></div>
  <div id="snack" role="status" hidden></div>
  <dialog id="sheet" aria-labelledby="heading"><div id="dialogInner"></div><p role="alert" id="issue" hidden></p></dialog>`;
  field=StoryField.create({source:sourceURL,open:detail});
  layout?.mount({field,icon,people:album.people,categories,dateText,summary});
  $('#new').onclick=()=>edit();
  $('#share').onclick=preview?previewCode:share;
  if(preview){
    $('#share').title='시안 QR 코드';
    $('#share').setAttribute('aria-label','시안 QR 코드');
  }
  $('#retry').onclick=refresh;
  $('#wish').onclick=()=>switchTab(false);
  $('#done').onclick=()=>switchTab(true);
  $('#list').onclick=()=>{listView=!listView;switchTab(archive)};
  $('#filter').onchange=e=>{filter=+e.target.value;draw()};
  $('#query').oninput=e=>{query=e.target.value.trim().toLowerCase();draw()};
  $('#clear').onclick=()=>{query='';$('#query').value='';draw();$('#query').focus()};
  $('#query').onkeydown=e=>{if(e.key==='Escape')$('#clear').click()};
  $('#sheet').oncancel=e=>{if(busy)e.preventDefault()};
  $('#sheet').onclick=e=>{if(e.target===$('#sheet')&&!busy)close()};
  $('#sheet').onclose=()=>{
    if($('#sheet').open)return;
    copyObserver.disconnect();field.end();document.body.classList.remove('modal');
    $('#dialogInner').replaceChildren();
    if(progress.ready(album.items))draw();
  };
  document.addEventListener('keydown',e=>{
    if(busy||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.target.matches('input,textarea,select'))return;
    if($('#sheet').open){
      if($('#sheet').classList.contains('detail')){
        if(e.key==='ArrowLeft')$('#prev')?.click();
        if(e.key==='ArrowRight')$('#next')?.click();
      }
    }else if(e.key==='Escape'&&listView)$('#list').click();
  });
  const handleClick=e=>{
    const b=e.target.closest('button');if(!b||busy)return;
    if(b.dataset.action==='reset'){switchTab(archive);return}
    if(b.dataset.action==='new'){edit();return}
    if(b.dataset.action==='back'){switchTab(false);return}
    const item=shown.find(i=>i.id===b.dataset.id);if(!item)return;
    if(b.dataset.action==='check'&&!isProposal(item)){
      if(item.done)restore(item);
      else{detail(item);complete(item)}
    }else detail(item);
  };
  $('#cards').onclick=$('#blank').onclick=handleClick;
  draw();
}
function switchTab(next){
  if(archive!==next)$('#viewport').scrollTop=0;
  archive=next;filter=-1;query='';
  $('#query').value='';$('#catalog').scrollTop=0;
  draw();
}
function draw(){
  categories.splice(defaults.length,Infinity,...(album.customCategories||[]));
  $('#filter').innerHTML=`<option value="-1">전체</option>${categoryOptions()}`;
  const reveal=!$('#sheet').open&&progress.ready(album.items);
  if(reveal){
    progress.reveal();
    archive=!!album.items.find(isProposal).done;
    filter=-1;query='';$('#query').value='';
  }
  const all=progress.visible(album.items);
  const group=all.filter(i=>!!i.done===archive);
  if(filter>=0&&!group.some(i=>i.cat===filter))filter=-1;
  document.body.classList.toggle('reading',listView);

  const count=all.filter(i=>i.done).length;
  $('#wish b').textContent=all.length-count;
  $('#done b').textContent=count;
  $('#chosen').textContent=categories[filter]||'전체';
  $('#filter').value=String(filter);
  $('#clear').hidden=!query;
  for(const [id,value] of Object.entries({list:listView,wish:!archive,done:archive})){
    $('#'+id).setAttribute('aria-pressed',String(value));
  }
  $('#list').innerHTML=listView?`${icon('grid',19)}<span>그림</span>`:`${icon('list',19)}<span>목록</span>`;
  $('#list').title=listView?'움직이는 그림':'목록';
  $('#list').setAttribute('aria-label',$('#list').title);
  const list=all.filter(i=>!!i.done===archive&&(filter<0||i.cat===filter)&&[i.title,displayBody(i),i.memo,i.done,categories[i.cat]].join(' ').toLowerCase().includes(query));
  if(archive)list.sort((a,b)=>b.done.localeCompare(a.done));
  const append=reveal&&!listView&&list.length===shown.length+1&&
    isProposal(list.at(-1))&&shown.every((item,index)=>item===list[index]);
  shown=list;
  const cards=$('#cards');
  cards.style.removeProperty('padding-bottom');
  $('#cast').style.removeProperty('padding-bottom');
  $('#viewport').hidden=listView;
  $('#catalog').hidden=!listView;
  $('#blank').hidden=listView||!!list.length;
  cards.innerHTML='';
  if(!listView){
    field.show(list,append);
  }
  if(!list.length){
    const searching=!!query||filter>=0;
    (listView?cards:$('#blank')).innerHTML=`<section class="empty">${icon(searching?'search':archive?'book':'heart',36)}
      <h2>${searching?'조건에 맞는 약속이 없어요':archive?'첫 번째 추억을 기다리고 있어요':'우리, 다음엔 뭘 할까?'}</h2>
      <p>${searching?'다른 분류나 검색어로 찾아보세요.':archive?'약속을 열고 완료하면 여기에 모여요.':'새로운 약속을 하나 더 적어 봐요.'}</p>
      <button class="ghost" data-action="${searching?'reset':archive?'back':'new'}">${searching?'전체 보기':archive?'약속 보기':'약속 추가'}</button></section>`;
    return;
  }
  if(!listView){
    if(reveal)presentProposal();
    return;
  }
  cards.innerHTML=list.map((i,idx)=>`<article class="tile">
    <button data-id="${esc(i.id)}" class="peek" aria-label="${esc(i.title)} 자세히 보기">
      <span class="art">${illustration(i.art)}</span>
      <span class="caption"><span class="meta">${catLabel(i.cat)}${i.done?`<time datetime="${i.done}">${dateText(i.done)}</time>`:''}</span>
      <strong>${esc(i.title)}</strong>${summary(i)?`<span class="summary">${esc(summary(i))}</span>`:''}</span>
    </button>
    ${isProposal(i)?'':`<button class="mark ${i.done?'marked':''}" data-id="${esc(i.id)}" data-action="check" aria-label="${esc(i.title)} ${i.done?'완료 취소':'완료'}" title="${i.done?'완료 취소':'완료'}"><span>${icon('check',17)}</span></button>`}
  </article>`).join('');
  hydratePictures();
  if(reveal)presentProposal();
}
const trashButton=`<button type="button" id="trash" aria-label="약속 삭제" title="약속 삭제">${icon('trash',18)}</button>`;
const xbtn=`<button class="dismiss square" aria-label="닫기" type="button">${icon('close',23)}</button>`;
function modal(html,cls=''){
  copyObserver.disconnect();
  const d=$('#sheet');
  d.className=cls;
  delete d.dataset.item;
  $('#dialogInner').onclick=null;
  $('#dialogInner').innerHTML=xbtn+html;
  $('#issue').hidden=true;
  if(preview&&d.querySelector('form, #remove, #restore')){
    const note=document.createElement('p');
    note.className='draftNote';
    note.textContent='시안에서 바꾼 내용은 실제 기록장에 저장되지 않아요.';
    d.querySelector('.inside')?.append(note);
  }
  $('.dismiss',d).onclick=close;
  if(!d.open)d.showModal();
  d.scrollTop=0;
  hydratePictures();
  document.body.classList.add('modal');
}
function close(){ $('#sheet').close() }

// Keep longer entries and completed memories readable in the same frame.
function syncReading(){
  const copy=$('#storyCopy'),more=$('#readMore');
  if(!copy||!more)return;
  const overflow=copy.scrollHeight>copy.clientHeight+1;
  more.hidden=!overflow;
  if(!overflow){copy.removeAttribute('tabindex');return}
  copy.tabIndex=0;
  const end=copy.scrollTop+copy.clientHeight>=copy.scrollHeight-1;
  more.classList.toggle('atEnd',end);
  more.setAttribute('aria-label',end?'글 처음으로':'아래 내용 읽기');
}
const copyObserver=new ResizeObserver(syncReading);
function detail(item){
  const canMove=shown.length>1;
  modal(`<div class="theater">
    ${item.art?`<div class="big">
     <canvas role="img" aria-label="${esc(item.title)}"></canvas>
     <span class="wait">그림을 펼치는 중</span><span class="failure">그림을 불러오지 못했어요. 다시 열어 주세요.</span>
    </div>`:`<div class="stationery">${StoryField.letter}</div>`}
    ${canMove?`<button id="prev" aria-label="이전 약속">${icon('left',22)}</button><button id="next" aria-label="다음 약속">${icon('right',22)}</button>`:''}
  </div>
  <div class="inside">
    <div class="meta">${catLabel(item.cat)}${item.done?`<time>${dateText(item.done)}</time>`:''}</div>
    <div class="storyPanel">
      <div id="storyCopy">
        <h2 id="heading">${esc(item.title)}</h2>
        <p class="letter"${isProposal(item)?' aria-live="polite"':''}>${esc(displayBody(item))}</p>
        ${item.done&&item.memo?`<div class="memory"><b>이날의 기록</b><p>${esc(item.memo)}</p></div>`:''}
      </div>
      <button id="readMore" type="button" aria-controls="storyCopy" aria-label="아래 내용 읽기" hidden>${icon('down',17)}</button>
    </div>
    ${isProposal(item)?proposalAction(item)+'<p id="sending" role="status" hidden></p>':`<div class="actions"><button class="ghost" id="edit">${icon('pen',17)}수정</button>
    ${item.done?`<button class="primary" id="record">기록 수정</button>`:`<button class="primary" id="record">${icon('check',19)}완료하기</button>`}
    ${trashButton}
    </div>${item.done?'<button class="sub" id="undo">약속으로 되돌리기</button>':''}`}
  </div>`,'detail');
  $('#sheet').dataset.item=item.id;
  progress.visit(item);
  if(journal?.pending&&isProposal(item))connection(online);
  if(item.done)$('#dialogInner').onclick=threeTaps(()=>quickRestore(item));
  layout?.place?.(shown.indexOf(item)+1,shown.length);
  if(item.art)field.film($('.theater canvas'),item.art);
  else field.end();
  const copy=$('#storyCopy'),more=$('#readMore');
  copy.onscroll=syncReading;
  more.onclick=()=>{
    if(more.classList.contains('atEnd'))copy.scrollTop=0;
    else copy.scrollTop+=Math.max(1,copy.clientHeight-parseFloat(getComputedStyle($('.letter',copy)).lineHeight));
  };
  copyObserver.observe(copy);
  copyObserver.observe($('#heading'));
  copyObserver.observe($('.letter',copy));
  syncReading();
  $('#record').setAttribute('aria-live','polite');
  $('#record').onclick=()=>item.done?finish(item):complete(item);
  if(!isProposal(item)){
    $('#trash').onclick=()=>removeItem(item,()=>{
      detail(item);
      $('#trash').focus();
    });
    $('#edit').onclick=()=>edit(item);
    if(item.done)$('#undo').onclick=()=>restore(item);
  }
  if(canMove){
    const shift=dir=>{const i=shown.findIndex(e=>e.id===item.id);detail(shown[(i+dir+shown.length)%shown.length])};
    $('#prev').onclick=()=>shift(-1);$('#next').onclick=()=>shift(1);
    let first;
    const swipe=$('.theater .big, .theater .stationery');
    swipe.ontouchstart=e=>first=e.touches.length===1?e.touches[0]:null;
    swipe.ontouchend=e=>{
      if(busy||!first||!e.changedTouches.length)return;
      const dx=e.changedTouches[0].clientX-first.clientX,dy=e.changedTouches[0].clientY-first.clientY;
      if(Math.abs(dx)>48&&Math.abs(dx)>2*Math.abs(dy)){e.preventDefault();shift(dx<0?1:-1)}
    };
  }
}
function edit(item){
  const initial=item||{title:'',body:'',cat:4,art:null};
  field.end();
  modal(`<form id="editForm" class="inside">
  <h2 id="heading">${item?'약속 수정':'새로운 약속'}</h2>
  <label class="field">약속<input id="title" name="title" maxlength="75" required value="${esc(initial.title)}"></label>
  <label class="field">한마디 <small>선택</small><textarea id="body" name="body" rows="3" maxlength="900">${esc(initial.body)}</textarea></label>
  <label class="field">분류<span class="pick"><select id="category" name="cat">${categoryOptions()}<option value="add">분류 추가하기</option></select>${icon('down',18)}</span></label>
  <label class="field" id="categoryField" hidden>새 분류 이름<input id="newCategory" maxlength="24" disabled></label>
  <div class="actions">
    <button class="primary" type="submit">${item?'저장하기':'추가하기'}</button>
    ${item?trashButton:''}
  </div>
  </form>`);
  const title=$('#title'),category=$('#category'),name=$('#newCategory');
  title.oninput=()=>title.setCustomValidity('');
  name.oninput=()=>name.setCustomValidity('');
  category.value=String(initial.cat);
  category.onchange=()=>{
    const adding=category.value==='add';
    $('#categoryField').hidden=name.disabled=!adding;
    name.required=adding;
    if(adding)name.focus();
  };
  if(!item)title.focus({preventScroll:true});
  const form=$('#editForm');
  if(item)$('#trash').onclick=()=>{
    // Restore the same form on cancellation, including unsaved fields.
    const scroll=$('#sheet').scrollTop;
    removeItem(item,()=>{
      modal('');
      $('#dialogInner').append(form);
      $('#sheet').scrollTop=scroll;
      $('#trash').focus({preventScroll:true});
    });
  };
  form.onsubmit=e=>{
    e.preventDefault();
    if(!title.value.trim()){title.setCustomValidity('약속을 적어 주세요.');title.reportValidity();return}
    const categoryName=category.value==='add'?name.value.trim().normalize('NFC'):null;
    if(categoryName===''){name.setCustomValidity('분류 이름을 적어 주세요.');name.reportValidity();return}
    const next={...(item||{id:crypto.randomUUID(),done:'',memo:''}),title:title.value.trim(),body:$('#body').value.trim(),
      cat:categoryName?initial.cat:Number(category.value),art:initial.art};
    commit(item,next,()=>{
      close();switchTab(!!next.done);toast(item?'약속을 수정했어요.':'새 약속을 추가했어요.');
      if(!item){
        const card=$((listView?'#cards .peek':'#cast .figure')+'[data-id="'+next.id+'"]');
        const added=listView?card?.closest('.tile'):card;
        added?.scrollIntoView({block:'nearest'});
        added?.classList.add('highlight');
        setTimeout(()=>added?.classList.remove('highlight'),3300);
      }
    },{categoryName});
  };
}
function removeItem(item,onCancel){
  modal(`<div class="inside"><h2 id="heading">이 약속을 삭제할까요?</h2><p class="desc">${esc(item.title)}${item.done?'의 기록도 함께 삭제돼요.':''}</p><div class="actions"><button class="ghost" id="cancel">취소</button><button class="primary red" id="remove">삭제하기</button></div></div>`);
  $('#cancel').onclick=onCancel;
  $('#cancel').focus();
  $('#remove').onclick=()=>commit(item,null,restoreAt=>{
    close();draw();
    toast('약속을 삭제했어요.','되돌리기',()=>commit(null,item,()=>{
      draw();toast('약속을 복원했어요.');
    },{restoreAt}));
  });
}
function finish(item){
  if(isProposal(item))return;
  modal(`<form id="finish" class="inside">
    <h2 id="heading">${item.done?'추억 수정':'이룬 약속으로 옮기기'}</h2>
    <div class="snippet">${illustration(item.art)}<strong>${esc(item.title)}</strong></div>
    <label class="field">함께한 날짜<input id="day" type="date" min="1900-01-01" max="${today()}" required value="${item.done||today()}"></label>
    <label class="field">그날의 이야기 <small>선택</small><textarea id="memo" placeholder="어떤 순간이 제일 기억에 남아?" maxlength="1500" rows="4">${esc(item.memo)}</textarea></label>
    <div class="actions"><button type="submit" class="primary">${icon('check',20)}${item.done?'저장하기':'완료하고 보관'}</button></div>
  </form>`);
  $('#finish').onsubmit=e=>{
    e.preventDefault();
    const next={...item,done:$('#day').value,memo:$('#memo').value.trim()};
    commit(item,next,()=>{
      close();
      if(item.done){draw();toast('그날의 기록을 수정했어요.');return}
      draw();toast('이룬 약속으로 옮겼어요.','보러 가기',()=>{switchTab(true);if(listView)$('#catalog').scrollTop=0});
    });
  };
}
function restore(item){
  modal(`<div class="inside"><h2 id="heading">약속으로 되돌릴까요?</h2><p class="desc">${esc(item.title)}</p><p class="help">완료 날짜가 지워져요. 그날의 이야기는 다시 완료할 때 볼 수 있어요.</p><div class="actions"><button class="ghost" id="cancel">취소</button><button class="primary" id="restore">되돌리기</button></div></div>`);
  $('#cancel').onclick=close;
  $('#restore').onclick=()=>commit(item,{...item,done:''},()=>{close();draw();toast('약속으로 되돌렸어요.','보러 가기',()=>switchTab(false))});
}
function previewCode(){
  const addr=new URL(local?local.link:location.href);
  addr.hash='';
  addr.search='?design='+document.body.dataset.design;
  modal(`<section class="inside centered"><h2 id="heading">휴대폰에서 시안 열기</h2>
    <div class="qr">${CardQR.svg(addr.href)}</div>
    <p class="help">연결을 저장하지 않았다면 시안을 열고 비밀번호를 입력해 주세요. 시안에서 바꾼 내용은 실제 기록장에 저장되지 않아요.</p>
    <a class="primary" href="${esc(addr.href)}" target="_blank" rel="noreferrer">웹 시안 열기</a>
    ${disconnectButton()}</section>`,'share');
  if(!local)$('#disconnect').onclick=disconnect;
}
function share(){
  const svg=CardQR.svg(shareURL);
  modal(`<section class="inside centered"><h2 id="heading">QR 코드</h2>
    ${local?`<a href="${esc(shareURL)}" class="live" target="_blank" rel="noreferrer">웹 기록장 열기</a><p class="local">이 파일에서 바꾼 내용은 현재 브라우저에만 저장돼요. QR은 웹 기록장으로 연결돼요.</p>`:''}

    <div class="qr">${svg}</div>
    ${journal?`<p class="help" id="offlineNote" role="status">${offlineNote()}</p>`:''}
    <div class="actions"><button id="copy" class="ghost">${icon('share',18)}링크 복사</button><button id="saveqr" class="primary">QR 저장</button></div>
    ${disconnectButton()}
  </section>`,'share');
  if(!local)$('#disconnect').onclick=disconnect;
  $('#saveqr').onclick=()=>{
    const matrix=CardQR.matrix(shareURL),c=document.createElement('canvas');
    c.width=c.height=(matrix.length+8)*20;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#000';
    matrix.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*20,(y+4)*20,20,20)}));
    const a=document.createElement('a');a.href=c.toDataURL();a.download='도링_QR.png';a.click();
  };
  $('#copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(shareURL);$('#copy').textContent='복사했어요'}
    catch{
      if(!$('#fallback')) $('.qr').insertAdjacentHTML('afterend',`<input id="fallback" aria-label="전체 링크" readonly value="${esc(shareURL)}">`);
      $('#fallback').select();
    }
  };
}
function disconnectButton(){
  if(local)return '';
  return `<button class="sub" id="disconnect">${remembered?'이 브라우저에서 연결 해제':'이 탭에서 기록장 닫기'}</button>`;
}
function disconnect(){
  if(journal?.pending){errorNote('대기 중인 기록을 동기화한 뒤 연결을 해제해 주세요.');return}
  modal(`<section class="inside"><h2 id="heading">${remembered?'연결을 해제할까요?':'기록장을 닫을까요?'}</h2>
    <p class="help">기록과 기존 QR 코드는 그대로 남아요. 비밀번호나 기존 QR 코드로 다시 열 수 있어요.</p>
    <div class="actions"><button class="ghost" id="cancel">취소</button>
    <button class="primary" id="confirmDisconnect">${remembered?'연결 해제':'닫기'}</button></div></section>`);
  $('#cancel').onclick=close;
  $('#confirmDisconnect').onclick=async()=>{
    if(remembered){
      try{await linkStore('delete')}
      catch{return errorNote('연결 해제에 실패했어요. 이 사이트의 브라우저 데이터를 지워 주세요.')}
      devices?.postMessage('disconnected');
    }
    restart();
  };
}
// Store a verified link only on this origin. The fragment never goes to the server.
// A non-exportable browser key wraps the value needed to rebuild the original QR.
function linkStore(action,value){
  return new Promise((resolve,reject)=>{
    const opening=indexedDB.open('doring-links',1);
    opening.onupgradeneeded=()=>opening.result.createObjectStore('links');
    opening.onerror=opening.onblocked=()=>reject(new Error('Storage unavailable'));
    opening.onsuccess=()=>{
      const db=opening.result;
      try{
        const tx=db.transaction('links',action==='get'?'readonly':'readwrite');
        const store=tx.objectStore('links');
        const request=action==='put'?store.put(value,'journal'):store[action]('journal');
        tx.oncomplete=()=>resolve(request.result);
        tx.onabort=()=>reject(tx.error);
      }catch(error){reject(error)}
      finally{db.close()}
    };
  });
}
async function savedLink(temporary=false){
  try{
    const entry=temporary?history.state?.doringOnce:await linkStore('get');
    if(!entry)return '';
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:entry.iv},entry.deviceKey,entry.box);
    const value=new TextDecoder().decode(bytes);
    return validKey(value)?value:'';
  }catch{return ''}
}
async function wrappedLink(value){
  const deviceKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const box=await crypto.subtle.encrypt({name:'AES-GCM',iv},deviceKey,encoder.encode(value));
  return {deviceKey,iv,box};
}
function chooseStorage(){
  return new Promise(resolve=>{
    root.innerHTML=`<h1 class="entryBrand">Doring</h1><section class="locked" id="storageChoice" aria-labelledby="openQuestion">
      <h2 id="openQuestion">도링을 열어볼까요?</h2>
      <button class="primary" id="once" aria-description="이 탭에서만 열어요. 탭을 복원하면 다시 열릴 수 있어요.">이번만 열기</button>
      <button class="ghost" id="remember" aria-description="이 브라우저에 연결을 저장해요. 함께 쓰는 사람과 같은 도메인의 다른 페이지에서도 열 수 있어요.">항상 열기</button>
    </section>`;
    $('#once').onclick=()=>resolve(false);
    $('#remember').onclick=()=>resolve(true);
    $('#once').focus({preventScroll:true});
  });
}
function restart(){
  history.replaceState(null,'',location.pathname+location.search);
  location.reload();
}
// Only send a verifier over HTTPS. The browser unwraps the existing 32-byte key.
async function unlockWithPassword(pin){
  const material=await crypto.subtle.importKey('raw',encoder.encode(pin),'PBKDF2',false,['deriveBits']);
  const bytes=await crypto.subtle.deriveBits({
    name:'PBKDF2',hash:'SHA-256',iterations:600000,
    salt:encoder.encode('Doring:unlock:v1:6ec75726712d467b9d61e3d44c65d0b2')
  },material,256);
  const proof=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const response=await fetch(new URL('unlock',bookURL),{
    method:'POST',cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',redirect:'error',
    mode:'cors',headers:{'x-journal':proof},signal:AbortSignal.timeout(12000)
  });
  if(!response.ok)throw Object.assign(new Error(),{status:response.status});
  const box=fromB64((await response.json()).box);
  const wrappingKey=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
  const value=await crypto.subtle.decrypt({name:'AES-GCM',iv:box.slice(0,12)},wrappingKey,box.slice(12));
  return toB64(new Uint8Array(value)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function locked(network=false,invalid=false,retryKey,retryKeep){
  root.innerHTML=`<h1 class="entryBrand">Doring</h1><section class="locked">
    ${network?'<p>기록장을 불러오지 못했어요.<br>인터넷 연결을 확인해 주세요.</p><button class="primary" id="again">다시 열기</button>':`
    <p id="connectHint">비밀번호를 입력하세요</p>
    <form id="connect" autocomplete="off">
      <input id="journalLink" type="password" aria-label="비밀번호" inputmode="numeric" aria-describedby="connectHint linkNote" placeholder="비밀번호" required autocomplete="off" spellcheck="false" enterkeyhint="go">
      <button type="submit" class="primary">열기</button>
    </form>
    <label class="keepOpen"><input type="checkbox" id="keepOpen" checked autocomplete="off">항상 열기</label>
    <p id="linkNote" role="status">${invalid?'링크를 확인해 주세요.':''}</p>
    ${remembered?'<button class="sub" id="resume">기존 기록장 열기</button>':''}`}
  </section>`;
  if(network){$('#again').onclick=()=>boot(retryKey,retryKeep);return}
  if(remembered)$('#resume').onclick=restart;
  const keepOpen=$('#keepOpen'),preference='doring.keepOpen';
  // Store the checkbox choice separately from the verified journal connection.
  try{keepOpen.checked=localStorage.getItem(preference)!=='false'}catch{}
  keepOpen.onchange=()=>{
    try{localStorage.setItem(preference,String(keepOpen.checked))}catch{}
  };
  const input=$('#journalLink'),note=$('#linkNote');
  input.oninput=()=>{
    note.textContent='';
    input.removeAttribute('aria-invalid');
  };
  const submit=$('#connect button');
  $('#connect').onsubmit=async e=>{
    e.preventDefault();
    if(submit.disabled)return;
    const value=input.value.trim();
    // Continue accepting an existing private link pasted from the share menu.
    const link=value.startsWith('https://');
    try{
      if(!link&&!/^\d{6}$/.test(value))throw {status:400};
      submit.disabled=input.readOnly=true;
      submit.textContent='확인 중';
      const secret=link?linkKey(value):await unlockWithPassword(value);
      input.value='';
      boot(secret,keepOpen.checked);
    }catch(error){
      submit.disabled=input.readOnly=false;
      submit.textContent='열기';
      note.textContent=link?'링크를 확인해 주세요.':
        error.status===400?'숫자 6자리를 입력해 주세요.':
        error.status===403?'비밀번호가 맞지 않아요.':
        error.status===429?'시도 횟수를 초과했어요. 15분 후 다시 시도해 주세요.':
        '비밀번호를 확인할 수 없어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
      input.setAttribute('aria-invalid','true');
      input.select();
    }
  };
}
async function boot(supplied,keep){
  let secret=supplied;
  try{
    let temporary;
    if(!local){
      root.innerHTML='<h1 class="entryBrand">Doring</h1>';
      if(location.hash){
        secret=location.hash.slice(1);
        history.replaceState(null,'',location.pathname+location.search);
      }
      const saved=await savedLink();
      temporary=await savedLink(true);
      remembered=!!saved;
      secret=secret||saved||temporary;
      if(!validKey(secret))return locked(false,!!secret);
      access=await digest('edit:'+secret);
      key=await crypto.subtle.importKey('raw',fromB64(secret),'AES-GCM',false,['encrypt','decrypt']);
      shareURL=pages+'#'+secret;
      remembered=secret===saved;
      if(!preview)journal=DoringSync.create({
        id:await digest('local-cache:'+secret),encrypt,decrypt,api,storage:()=>localStorage,
        warn:message=>{syncWarning=message}
      });
    }
    online=true;
    const state=await readBook(true);revision=state.revision;album=state.album;
    let storageWarning='';
    if(!local&&!remembered&&secret!==temporary){
      const persistent=keep??await chooseStorage();
      try{
        const wrapped=await wrappedLink(secret);
        if(persistent){
          await linkStore('put',wrapped);
          remembered=true;
          devices?.postMessage('connected');
        }else{
          // Survive reload in this history entry without saving a link in origin-wide IndexedDB.
          history.replaceState({doringOnce:wrapped},'',location.pathname+location.search);
        }
      }catch{
        storageWarning=persistent?'연결을 저장하지 못했어요. 다음에도 전체 링크로 열어 주세요.':'새로고침하면 전체 링크가 다시 필요해요.';
      }
    }
    if(preview)draft=state;
    // A new reading round, independent of app upgrades, journal data and sign-in.
    const readingKey=preview?null:'doring.read.v2.'+(local?'offline':await digest('reading:'+secret));
    progress=readingProgress(readingKey);
    start();
    if(readingKey)addEventListener('storage',event=>{
      if(event.key!==readingKey||event.newValue!==JSON.stringify('revealed'))return;
      const update=()=>{progress.merge();draw()};
      if($('#sheet').open)$('#sheet').addEventListener('close',update,{once:true});
      else update();
    });
    connection(online);
    prepareOffline();
    if(storageWarning)toast(storageWarning);
    addEventListener("online",hydratePictures);
    addEventListener('focus',refresh);
    addEventListener('online',refresh);
    addEventListener('online',prepareOffline);
    if(journal)addEventListener('offline',()=>connection(false));
    document.addEventListener('visibilitychange',refresh);
    if(preview)return;
    if(local) addEventListener('storage',refresh);
    else setInterval(refresh,12000);
  }catch(error){
    if(error.status===403){
      remembered=!!(await savedLink());
      locked(false,true);
    }else locked(true,false,secret,keep);
  }
}
if(!local){
  addEventListener('hashchange',()=>location.reload());
  if(devices)devices.onmessage=e=>{
    if(e.data==='disconnected')restart();
    if(e.data==='connected'&&!location.hash&&$('#connect'))location.reload();
  };
}
boot();
})();
