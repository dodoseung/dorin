'use strict';

// The page registers this script with the same version as boot.js.
const scope=new URL(self.registration.scope);
const version=new URL(self.location.href).searchParams.get('v');
if(!/^album\d+$/.test(version))throw new Error('Missing app version');
const prefix='doring:'+scope.pathname+':';
const shellName=prefix+'ui:'+version;
const artName=prefix+'art';
const absolute=path=>new URL(path,scope).href;
const shell=new Set([
  'index.html','title.svg','note.ttf','story.ttf','air.js','qr.js',
  'apple-touch-icon.png','launch-1206x2622.png','icon-192.png','icon-512.png','icon-maskable.png',
  ...['manifest.webmanifest','favicon.svg','boot.js','globals.css','frames.js','world.js','gallery.css','gallery.js',
    'editions.css','editions.js','motion.js','sync.js','journal.js'].map(name=>name+'?v='+version)
]);
const proposal=['act22v2.bin','act23v2.bin','sm22v2.bin','sm23v2.bin'];
const sequence=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1));
const artRevision={3:'smileC1',18:'classic3',19:'agu1'};
const otherArt=[
  ...sequence(23,i=>['sm','act'].map(kind=>kind+i+'.bin?v='+(artRevision[i]||'hairE29'))).flat(),
  ...sequence(21,i=>[i+'.bin',i+'s.bin']).flat(),
  ...sequence(7,i=>'bg'+(i-1)+'.bin'),
  'cover.bin','park.bin','tall.bin','vista2.bin','vista7.bin','vista8.bin'
];
const artwork=new Set([...proposal,...otherArt]);
const folderPattern=/^[a-f0-9]{32}$/;
const localRequest=(path,cache='default')=>new Request(absolute(path),{
  cache,credentials:'omit',mode:'same-origin',redirect:'error',referrerPolicy:'no-referrer'
});

async function installShell(){
  const cache=await caches.open(shellName);
  // Atomic insertion. An incomplete release must not replace the working shell.
  await cache.addAll(Array.from(shell,path=>localRequest(path,'reload')));
}
self.addEventListener('install',event=>event.waitUntil(installShell().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith(prefix+'ui:')&&name!==shellName)await caches.delete(name);
  }
  await self.clients.claim();
})()));

async function navigation(request){
  // Load a fresh release online. Never store a navigation URL or its fragment.
  let response;
  try{
    response=await fetch(request,{signal:AbortSignal.timeout(3500)});
    if(response.ok)return response;
  }catch{}
  return await caches.match(absolute('index.html'),{cacheName:shellName})||response||Response.error();
}
async function cached(request,name){
  try{
    const hit=await caches.match(request.url,{cacheName:name});
    if(hit)return hit;
  }catch{}
  return fetch(request);
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.headers.has('range'))return;
  const url=new URL(request.url);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const path=url.pathname.slice(scope.pathname.length);
  if(request.mode==='navigate'&&(path===''||path==='index.html')){
    event.respondWith(navigation(request));
    return;
  }
  if(shell.has(path+url.search)){
    event.respondWith(cached(request,shellName));
    return;
  }
  const parts=path.split('/');
  if(parts.length===2&&folderPattern.test(parts[0])&&artwork.has(parts[1]+url.search)){
    event.respondWith(cached(request,artName));
  }
});

// Only fixed public asset URLs are written to CacheStorage. In particular,
// neither API requests nor a journal snapshot are eligible for this cache.
const inFlight=new Map();
async function warm(cache,path){
  const request=localRequest(path);
  if(await cache.match(request))return;
  if(!inFlight.has(path))inFlight.set(path,(async()=>{
    const response=await fetch(request,{signal:AbortSignal.timeout(15000)});
    if(response.status!==200||response.headers.get('Content-Type')?.startsWith('text/')){
      throw new Error('Artwork unavailable');
    }
    // Finish downloading each encrypted file before reporting it as ready.
    // Offline reads must not depend on a live HTTP response or its Vary headers.
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<=28)throw new Error('Incomplete artwork');
    await cache.put(request,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));
  })().finally(()=>inFlight.delete(path)));
  await inFlight.get(path);
}
async function fill(cache,folder,files){
  const queue=files.slice();
  let complete=true;
  async function run(){
    while(queue.length){
      try{await warm(cache,folder+'/'+queue.shift())}catch{complete=false}
    }
  }
  await Promise.all([run(),run(),run()]);
  return complete;
}
async function prepare(folder,reply){
  let ready=false,ok=false;
  try{
    if(typeof folder!=='string'||!folderPattern.test(folder))return;
    const ui=await caches.open(shellName);
    const stored=new Set((await ui.keys()).map(request=>request.url));
    if(Array.from(shell).some(path=>!stored.has(absolute(path))))await installShell();
    const cache=await caches.open(artName);
    ready=await fill(cache,folder,proposal);
    if(ready)reply({type:'proposal-ready'});
    ok=await fill(cache,folder,otherArt)&&ready;
  }catch{
    // Storage may have been cleared or disabled while preparing.
  }finally{
    reply({type:'prepared',ok,proposal:ready});
  }
}
self.addEventListener('message',event=>{
  if(event.data?.type!=='prepare'||!event.source?.url?.startsWith(scope.href))return;
  const recipient=event.ports[0]||event.source;
  event.waitUntil(prepare(event.data.folder,data=>recipient.postMessage(data)));
});
