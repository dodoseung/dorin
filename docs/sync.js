(() => {
  'use strict';
  const version = new URL(document.currentScript.src).searchParams.get('v');

  // Only encrypted records and encrypted proposal changes persist. The cache
  // namespace is a separate digest, never the key or the API authorization.
  function create({id, encrypt, decrypt, api, storage, warn}) {
    const snapshot = 'doring.book.' + id;
    const pending = 'doring.answer.' + id;
    const get = name => {
      try { return storage().getItem(name) } catch { return null }
    };
    let memory = null, prior = null, inFlight = null;
    let cached = !!get(snapshot);
    const job = () => memory || get(pending);

    function last() {
      try {
        const data = JSON.parse(get(snapshot));
        if (data && Number.isSafeInteger(data.revision) && typeof data.payload === 'string') return data;
      } catch {}
      return null;
    }

    function remember(record) {
      if (last()?.revision > record.revision) return;
      try {
        storage().setItem(snapshot, JSON.stringify({revision:record.revision, payload:record.payload}));
        cached = true;
      } catch { cached = false }
    }

    async function unpack(record) {
      if (!record || !Number.isSafeInteger(record.revision) || record.revision < 0) throw new Error('Missing book');
      const album = await decrypt(record.payload);
      if (!Array.isArray(album?.items) || !album.folder) throw new Error('Invalid book');
      return {revision:record.revision, album};
    }

    async function read() {
      const data = await api();
      const book = await unpack(data);
      if (book.revision < last()?.revision) throw new Error('Older book');
      remember(data);
      return book;
    }

    async function save(album, revision) {
      const payload = await encrypt(album);
      if (payload.length > 1500000) throw Object.assign(new Error(), {status:413});
      const result = await api({revision, payload});
      if (result.revision !== revision + 1) throw new Error('Unconfirmed write');
      remember({revision:result.revision, payload});
      return result.revision;
    }

    async function enqueue(item, next, revision) {
      const sealed = await encrypt({action:'answer', from:item.done, to:next.done, revision});
      prior = get(pending);
      try {
        storage().setItem(pending, sealed);
        memory = null;
      } catch { memory = sealed }
    }

    function clear(sealed) {
      if (memory === sealed) {
        memory = null;
        if (prior && get(pending) === prior) storage().removeItem(pending);
      } else if (get(pending) === sealed) storage().removeItem(pending);
    }

    async function change(sealed) {
      try {
        const intent = await decrypt(sealed);
        const valid = s => s === '' || (typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s)
          && new Date(s).toISOString().slice(0,10) === s);
        if (intent?.action !== 'answer' || !valid(intent.from) || !valid(intent.to) ||
            Boolean(intent.from) === Boolean(intent.to) || !Number.isSafeInteger(intent.revision)
            || intent.revision < 0) throw new Error('Invalid answer');
        return intent;
      } catch {
        // Do not block the journal or silently replace a damaged pending answer.
        try {
          storage().setItem(pending+'.damaged.'+Date.now(), sealed);
          clear(sealed);
        } catch {}
        warn('기기의 대기 기록을 읽지 못했어요. 승낙 상태를 확인해 주세요.');
        return null;
      }
    }

    async function offline() {
      const book = await unpack(last());
      const sealed = job();
      if (sealed) {
        const item = book.album.items.find(i => i.id === 'o22');
        const intent = await change(sealed);
        if (item && intent) item.done = intent.to;
      }
      return book;
    }

    // Merge only the answer into a freshly read album. An interrupted PUT may
    // already have succeeded. A retry must never replay a whole stale album.
    async function exchange() {
      for (let n = 0; n < 4; n++) {
        const sealed = job();
        const current = await read();
        if (job() !== sealed) continue;
        if (!sealed) return current;
        const intent = await change(sealed);
        if (!intent) return current;
        if (current.revision < intent.revision) throw new Error('Older book');
        const item = current.album.items.find(i => i.id === 'o22');
        if (!item) throw new Error('Missing proposal');
        if (item.done !== intent.to && item.done === intent.from) {
          item.done = intent.to;
          item.art = null;
          try {
            current.revision = await save(current.album, current.revision);
          } catch (error) {
            if (error.status === 409) continue;
            throw error;
          }
        } else if (item.done !== intent.to) {
          warn('다른 기기에 먼저 저장된 승낙 날짜를 유지했어요.');
        }
        // An undo or a newer answer queued while the network was busy wins.
        if (job() !== sealed) continue;
        clear(sealed);
        if (job()) continue;
        return current;
      }
      throw new Error('Concurrent edit');
    }

    function sync() {
      if (!inFlight) inFlight = exchange().finally(() => { inFlight = null });
      return inFlight;
    }

    return {sync, offline, save, enqueue, get pending(){return !!job()},
      get cached(){return cached}, get volatile(){return !!memory}};
  }

  // Remove only the retired Pages app, after the new worker is ready.
  // Its encrypted journal, queued edits and sign-in are shared with dorin.
  async function retireOldApp(){
    const current=await navigator.serviceWorker.ready;
    if(current.scope!=='https://dodoseung.github.io/dorin/')return;
    const oldScope=new URL('../doring/',current.scope).href;
    const old=await navigator.serviceWorker.getRegistration(oldScope);
    if(old?.scope===oldScope){
      const script=old.active?.scriptURL||old.waiting?.scriptURL||old.installing?.scriptURL;
      if(!script||script.split('?')[0]!==oldScope+'sw.js')return;
      await old.unregister();
    }
    for(const name of await caches.keys()){
      if(/^doring:\/doring\/:(art|ui:album[0-9]+)$/.test(name))await caches.delete(name);
    }
  }

  // Cache the public app shell even when installed from the password screen.
  let registration;
  async function install() {
    if (!window.navigator?.serviceWorker || !version) return false;
    try {
      registration ||= navigator.serviceWorker.register('./sw.js?v='+version, {scope:'./', updateViaCache:'none'});
      await registration;
      return true;
    } catch {
      registration = null;
      return false;
    }
  }
  if (window.location?.protocol !== 'file:') {
    install().then(ok=>{if(ok)return retireOldApp()}).catch(()=>{});
  }

  async function prepare(folder, report) {
    if (!await install()) return report('unavailable');
    try {
      const reg = await navigator.serviceWorker.ready;
      const channel = new MessageChannel();
      channel.port1.onmessage = ({data}) => {
        if (data.type === 'proposal-ready') report('partial');
        if (data.type === 'prepared') {
          report(data.ok ? 'ready' : data.proposal ? 'partial' : 'unavailable');
          channel.port1.close();
        }
      };
      reg.active.postMessage({type:'prepare',folder}, [channel.port2]);
    } catch { report('unavailable') }
  }
  window.DoringSync = {create, prepare};
})();
