// Decorations are drawn locally. Text is filled from the open journal only.
(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const names={book:'꽃갈피',post:'우편함',night:'별밤'};
  const selected=new URLSearchParams(location.search).get('design');
  let current=Object.hasOwn(names,selected)?selected:'book';
  document.body.dataset.design=current;
  const svg=(size,art,cls='')=>'<svg aria-hidden="true" viewBox="0 0 '+size+'" class="'+cls+'" fill="none" xmlns="http://www.w3.org/2000/svg">'+art+'</svg>';
  function span(cls,txt){
    const node=document.createElement('span');
    node.className=cls;
    if(txt)node.textContent=txt;
    return node;
  }
  const heart='<path d="M8 14C4 11 0 8 0 4 0-.5 6-1 8 3 10-1 16-.5 16 4 16 8 12 11 8 14" fill="currentColor"/>';
  const sparkle='<path d="M0-7Q.5-.6 5 0Q.4.5 0 7Q-.5.7-5 0Q-.6-.5 0-7Z" fill="currentColor"/>';
  function flower(x,y,r,tone){
    return '<g transform="translate('+x+' '+y+') scale('+r+')"><path fill="'+tone+'" d="M0-3C-6-13-11-3-4 0C-14 3-5 11-1 4C0 14 10 7 4 2C14 2 10-8 3-4C8-12-2-13 0-3Z"/><circle r="2.1" fill="#e8be60"/></g>';
  }
  const sprig=svg('84 52',`
    <g stroke="#688263" stroke-linecap="round" stroke-width="1.35"><path d="M82 37Q52 43 13 15M59 36Q45 23 48 12M31 26Q27 18 29 8M47 33Q34 34 21 42M71 38Q77 29 72 22"/></g>
    <path fill="#678266" d="M16 18Q4 19 1 9Q11 7 16 18M40 30Q22 33 17 24Q30 22 40 30M54 31Q41 26 39 18Q48 17 54 31M75 31Q75 21 83 19Q83 28 75 31M58 36Q67 31 67 24Q56 26 58 36M70 38Q59 39 54 50Q65 49 70 38"/>
    <path fill="#93a67b" d="M29 18Q18 11 22 4Q30 6 29 18M50 34Q45 43 34 42Q39 34 50 34M47 22Q47 14 58 12Q56 20 47 22M31 36Q21 37 12 31Q24 29 31 36M73 33Q65 30 70 23Q73 25 73 33"/>
    ${flower(14,15,.88,'#c65057')}${flower(47,11,1.04,'#ca5362')}${flower(70,20,.63,'#ba3745')}${flower(20,42,.76,'#dd8683')}
    <g fill="#c98e39"><circle cx="30" cy="7" r="2.8"/><circle cx="35" cy="13" r="2"/><circle cx="9" cy="35" r="2"/></g>`,'sprig');
  const plane=svg('88 50',`
    <path d="M2 37C20 16 36 53 39 33C43 16 8 26 22 41C29 48 50 43 62 21" stroke="#37699a" stroke-width="1.65" stroke-dasharray="3 4" stroke-linecap="round"/>
    <g stroke="#244884" stroke-linejoin="round" stroke-width="1.9"><path d="M42 11 84 3 68 31 59 22 50 27 53 18Z" fill="#fffbec"/><path d="m53 18 31-15-25 19-9 5Z" fill="#7baeca"/><path d="m59 22 25-19" /></g>`,'plane');
  const moon=svg('56 52',`
    <path d="M33 3C15 9 18 38 44 35C34 55 4 46 5 25Q6 4 33 3" fill="#f7cf86"/>
    <g color="#ffe5a8"><g transform="translate(40 12) scale(1.3)">${sparkle}</g><g transform="translate(31 23) scale(.63)">${sparkle}</g><g transform="translate(50 26) scale(.47)">${sparkle}</g></g>`,'moon');
  const sealIcons=[
    '<path d="M4 26 14 12 21 20 26 14 35 26ZM10 18 15 19 18 16M4 30H35"/><circle cx="23" cy="8" r="4" fill="currentColor" stroke="none"/>',
    '<path d="M5 12H28V18C28 34 5 34 5 18ZM28 13Q40 11 34 19Q33 21 28 21M4 31H32M13 8Q16 6 13 4M20 8Q23 6 20 4"/>',
    '<path d="m3 17 16-13 16 13M7 14V31H31V14M16 31V22H23V31"/><circle cx="19" cy="14" r="3"/>',
    '<g transform="translate(4 6) scale(1.9)">'+heart+'</g>',
    '<g transform="translate(19 18) scale(2.2)">'+sparkle+'</g>'
  ];
  function stamp(cat){
    return svg('92 62','<path stroke="#363d4b" opacity=".5" stroke-width="1.25" d="M2 25q8-4 20 1t22 0t19-1M2 30q8-4 20 1t22 0t19-1M2 35q8-4 20 1t22 0t19-1"/><g transform="translate(45 8) rotate(8 20 22)"><path fill="currentColor" stroke="#fffdf6" stroke-dasharray="2 3.65" stroke-width="4" d="M0 0h39v46H0z"/><path stroke="#fffdf6" stroke-width=".7" d="M4 4h31v38H4z"/><g color="#fffdf6" transform="translate(5 9) scale(.78)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+sealIcons[cat]+'</g></g>','postmark');
  }
  const sky=svg('320 294',`
    <g color="#fff6ca">
    <g transform="translate(86 62)">${sparkle}</g><g transform="translate(201 22) scale(.65)">${sparkle}</g>
    <g transform="translate(260 109) scale(.95)">${sparkle}</g><g transform="translate(49 129) scale(.62)">${sparkle}</g>
    <g transform="translate(118 23) scale(.5)">${sparkle}</g></g>
    <g fill="#fff6d9" opacity=".75">${Array.from({length:38},(_,i)=>'<circle cx="'+(13+i*97%290)+'" cy="'+(2+(i*i*73+i*13)%157)+'" r="'+(.5+i%3*.31)+'"/>').join('')}</g>
    <path class="crescent" d="M243 54a15 15 0 0 1-18-16 15 15 0 1 0 18 16" fill="#ffe7b0"/>
    <g fill="#fff3ec" fill-opacity=".32"><path d="M-6 176q7-16 18-12 15-20 33 2 12-4 19 5l34 5ZM221 154q12-10 28-6 16-24 32-11 22-12 34 8l21 11Z"/></g>
    <path d="M0 213Q30 184 99 224T204 218Q284 192 320 210V294H0Z" fill="var(--hill)" opacity=".44"/>
    <path d="M0 226Q52 192 155 247Q211 222 261 229T324 207V296H0Z" fill="var(--hill)" opacity=".74"/>
    <g fill="var(--field)"><path d="M0 233Q97 262 149 247Q243 229 320 234V296H0Z"/>
    <!--edge--></g>
    <g stroke="#f7da9a" opacity=".7" stroke-width="1.2"><path d="M19 261l-1-3m6 0 3-3m5 12-1-4m27 5-2-3m12 12 4-5m221-15-1-3m-11 6 3-3m-15 5-1-3m-28 9 3-2"/></g>`,'skyline');
  const edges=[
    // Shore, pines, western mesas, a village, and a hillside.
    '<path d="M0 199H320V249H0Z" opacity=".76" fill="var(--hill)"/><path stroke="#fff9d6" stroke-width="1.6" d="M13 207h43m-24 6h45m165-5h43m-16 6h44m-282 6h21m-44 9h45m194-5h55m-31 5h19"/><path d="M17 209h29l-5 5H23ZM34 181v26H17ZM36 188l9 19h-9Z" fill="var(--field)"/>',
    '<path fill="var(--field)" d="M0 235l14-25H7l13-24h-6l12-28 12 28h-6l13 24h-8l14 35H0ZM41 246l11-20h-5l10-18h-4l9-21 9 21h-4l10 18h-5l12 23Zm223-10 15-19h-7l13-22h-6l10-23 10 23h-5l13 22h-8l16 24Zm-14 4 12-18h-6l11-18h-5l8-19 8 19h-4l9 18h-4l12 19Z"/>',
    '<path fill="var(--hill)" d="M0 164h22l6 30h16l15 17h15l15 13H0ZM239 221l19-21h11l6-37h18l8-16h19v77Z"/><path fill="var(--field)" d="M31 245v-28q-12 0-12-10v-8a2 2 0 0 1 5 0v7q0 6 7 6v-22a3 3 0 1 1 7 0v15q6 0 6-6v-4a2 2 0 0 1 5 0v6q0 9-11 9v36ZM283 240v-26q-9 1-9-7v-8h4v8q0 3 5 3v-19a3 3 0 1 1 6 0v12q5 0 5-4v-8h4v8q0 8-9 8v31Z"/>',
    '<path fill="var(--field)" d="M0 216l19-14 21 14v8l12-11 19 13v21H0ZM245 239v-23l16-13 17 13v-20l14-11 19 11v39Z"/><path stroke="#ffdc83" stroke-width="4" d="M8 219v7m10-7v7m10-7v7m19 0v5m11-5v5m195-14v6m11-6v6m23-22v7m11-7v7m-11 6v6m11-6v6"/>',
    '<path d="M20 239q-11-15-1-51t10 50l13 4q-7-16 1-39t6 41M268 244q-5-47 7-57t4 52l15-2q-10-54 1-72t7 77" fill="var(--field)"/>'
  ];
  // Keep the desert on the western road trip and the coast in Positano.
  function scenery(art){
    return [0,1,2,3,4,0,1,0,3,4,1,1,3,4,4,0,3,1,4,0,3,4][Number(art)]??4;
  }
  function landscape(art){
    const tone=scenery(art);
    const view=sky.replace('<!--edge-->',edges[tone]);
    return [1,7,8,9,14,21].includes(art)?view.replace('class="crescent"','visibility="hidden"'):view;
  }
  function firstLine(text){
    return text.trim().split(/(?<=[.?!。！？])\s+|\n/)[0];
  }
  const cameo=svg('64 16','<path stroke="currentColor" stroke-width=".9" d="M1 8Q16 7 24 8M40 8Q53 7 63 8"/><g transform="translate(27 4) scale(.62)">'+heart+'</g>','cameo');
  let api;
  function decorate(button,item){
    const canvas=button.querySelector('canvas, .promiseLetter'),title=button.querySelector('.captionTag');
    const stage=span('stage'),note=span('note'),tag=span('topic');
    const c=Number(item.cat);
    const topic=api.categories[c]||api.categories[4];
    tag.textContent=item.done?api.dateText(item.done):topic;
    button.dataset.cat=String(c);
    button.dataset.tone=String(scenery(item.art));
    if(current==='post'){
      stage.innerHTML=stamp(sealIcons[c]?c:4);
      tag.insertAdjacentHTML('afterbegin',api.icon(['plane','food','day','heart','star'][c]||'star',15));
      note.append(title,tag);
    }else if(current==='night'){
      stage.innerHTML=landscape(Number(item.art));
      note.append(title,span('extract',firstLine((item.done&&item.memo)||item.body||topic)));
    }else{
      note.innerHTML=cameo;
      note.prepend(title);
    }
    stage.append(canvas);
    button.replaceChildren(stage,note);
    button._entry=item;
  }
  function brand(){
    const logo=$('.brand h1'),lovers=$('.lovers');
    logo.innerHTML=(current==='book'?sprig:current==='night'?moon:'')+
      '<span class="bookTitle">도링</span>'+(current==='book'?sprig:current==='post'?plane:'');
    lovers.replaceChildren(document.createTextNode(api.people[0]));
    lovers.insertAdjacentHTML('beforeend',svg('16 14',heart));
    lovers.append(document.createTextNode(api.people[1]));
  }
  function mount(options){
    api=options;
    brand();
    const bar=document.createElement('nav');
    bar.setAttribute('aria-label','디자인 시안 비교');
    bar.className='sampler';
    bar.innerHTML=Object.entries(names).map(([id,name],i)=>'<button type="button" data-look="'+id+'" aria-pressed="'+(current===id)+'"><b>'+('ABC'[i])+'</b>'+name+'</button>').join('')+
        '<button type="button" class="fold" aria-label="시안 메뉴 접기">'+options.icon('down',19)+'</button>';
    $('#book').append(bar);
    bar.addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.classList.contains('fold')){
        const small=bar.classList.toggle('folded');
        b.textContent=small?'시안':'';
        b.setAttribute('aria-label',small?'시안 메뉴 열기':'시안 메뉴 접기');
        if(!small)b.innerHTML=options.icon('down',19);
        return;
      }
      if(current===b.dataset.look)return;
      const shell=$('#viewport'),limit=shell.getBoundingClientRect().top;
      const buttons=[...document.querySelectorAll('#cast .figure')];
      const anchor=buttons.find(n=>n.getBoundingClientRect().bottom>limit+60);
      current=b.dataset.look;
      document.body.dataset.design=current;
      for(const key of bar.querySelectorAll('[data-look]'))key.setAttribute('aria-pressed',String(key===b));
      brand();
      for(const button of buttons)decorate(button,button._entry);
      api.field.fit();
      if(anchor && shell.scrollTop>0) shell.scrollTop=anchor.offsetTop;
      if(location.protocol!=='file:'){
        const next=new URL(location.href);
        next.searchParams.set('design',current);
        history.replaceState(history.state,'',next);
      }
    });
  }
  window.DoringEditions={decorate,mount};
})();
