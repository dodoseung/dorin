(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const choices = {white:'화이트 갤러리', print:'아트북'};
  const initial = new URLSearchParams(location.search).get('design');
  // The normal URL opens the persistent journal. Explicit comparison links
  // keep their original in-memory editing behaviour.
  const preview = Object.hasOwn(choices, initial);
  let active = preview ? initial : 'print';
  const columnsKey='doring.phoneColumns';
  let columns='1';
  try{
    if(!preview&&localStorage.getItem(columnsKey)==='3')columns='3';
  }catch{} // Storage may be unavailable in a private browser.
  document.body.dataset.phoneColumns=columns;
  let api;
  const items = new WeakMap();
  document.body.dataset.design = active;
  const add = (tag,cls,text='') => {
    const el=document.createElement(tag);
    el.className=cls;
    if(text)el.textContent=text;
    return el;
  };
  const lines='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="M2 8H22M2 16H22"/></svg>';
  // Use the same mount for a drawing in the grid, search and detail viewer.
  const tones=[0,0,1,2,3,4,1,3,2,0,4,1,3,2,0,3,1,4,2,4,1,3,4,4];
  function tint(item){
    return String(item.art?(tones[Number(item.art)]||0):(item.cat+1)%5);
  }
  function decorate(button,item){
    items.set(button,item);
    const canvas=button.querySelector('canvas, .promiseLetter'), title=button.querySelector('.captionTag');
    const art=add('span','exhibit'),caption=add('span','credit');
    button.dataset.tint=tint(item);
    button.dataset.drawing=item.art?String(item.art):'letter';
    art.append(canvas);
    caption.append(title);
    if(active==='white'&&item.done)caption.append(add('span','when',api.dateText(item.done)));
    button.replaceChildren(art,caption);
  }
  function mount(options){
    api=options;
    const nav=$('.nav'),toolbar=$('.tools'),brand=$('.brand h1'),menu=add('button','menuIcon');
    const shell=$('#viewport'),cast=$('#cast'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const moving=new Set();
    let focused;
    function stopMotion(){
      for(const animation of moving)animation.cancel();
      moving.clear();
    }
    function animate(el,frames,duration){
      if(reduce.matches||!el.animate)return;
      const animation=el.animate(frames,{duration,easing:'cubic-bezier(.23,.72,.27,1)'});
      moving.add(animation);
      animation.onfinish=animation.oncancel=()=>moving.delete(animation);
    }
    reduce.addEventListener('change',stopMotion);
    window.addEventListener('resize',stopMotion);
    cast.addEventListener('focusin',e=>focused=e.target.closest('.figure'));
    cast.addEventListener('click',stopMotion,true);

    function changeGrid(cards,choice){
      const bounds=shell.getBoundingClientRect();
      const before=cards.map(card=>card.getBoundingClientRect());
      // Prefer the card just closed. If the reader scrolled away, anchor the
      // first drawing that's at least half visible, not a clipped caption.
      const visible=r=>r.top+r.width/2>=bounds.top&&r.top+r.width/2<=bounds.bottom;
      let pivot=cards.indexOf(focused);
      if(pivot<0||!visible(before[pivot]))pivot=before.findIndex(visible);
      if(pivot<0)pivot=Math.max(0,before.findIndex(r=>r.top+r.width>bounds.top));
      const atTop=shell.scrollTop<1&&pivot===0;
      setColumns(choice);
      if(shell.hidden||!cards.length)return;
      api.field.fit();
      const anchor=cards[pivot].getBoundingClientRect();
      const y=before[pivot].top+(before[pivot].width-anchor.width)/2;
      const top=Math.max(bounds.top+10,Math.min(y,bounds.bottom-anchor.height-10));
      shell.scrollTop=atTop?0:shell.scrollTop+anchor.top-top;
      if(reduce.matches)return;

      const after=cards.map(card=>card.getBoundingClientRect());
      const compact=choice==='3'?after:before;
      const spacing=compact.reduce((height,r)=>Math.max(height,r.height),0)+10;
      const outside=r=>r.bottom<=bounds.top||r.top>=bounds.bottom;
      // Separate neighbouring pieces vertically before widening them. Reverse
      // the same route on the way back to the contact sheet.
      cards.forEach((card,i)=>{
        const from=before[i],to=after[i],small=compact[i];
        if(!to.width||(outside(from)&&outside(to)))return;
        const frame=({left,top,width})=>({
          transformOrigin:'0 0',
          transform:`translate(${left-to.left}px,${top-to.top}px) scale(${width/to.width})`
        });
        const lane={left:small.left,width:small.width,top:compact[pivot].top+(i-pivot)*spacing};
        animate(card,[frame(from),{...frame(lane),offset:choice==='3' ? .67 : .33},frame(to)],420);
        animate(card.querySelector('.credit'),[{opacity:0},{opacity:0,offset:.67},{opacity:1}],420);
      });
    }
    brand.setAttribute('aria-label','dorin');
    brand.innerHTML='<button type="button" class="bookName" aria-label="dorin 약속 갤러리로 돌아가기">dorin</button>';
    function setColumns(choice){
      columns=choice;
      document.body.dataset.phoneColumns=choice;
      try{if(!preview)localStorage.setItem(columnsKey,choice)}catch{}
    }
    menu.setAttribute('aria-label','메뉴 열기');
    menu.setAttribute('aria-haspopup','dialog');
    menu.innerHTML=lines;
    nav.append(menu);
    const panel=add('dialog','galleryMenu');
    panel.setAttribute('aria-label','dorin 메뉴');
    panel.innerHTML=`
      <div class="menuHead"><strong>dorin</strong><button class="closeMenu" aria-label="메뉴 닫기">${api.icon('close',23)}</button></div>
      <div class="sets"><button data-open="wish">약속 <span></span></button><button data-open="done">이룬 약속 <span></span></button></div>
      <div class="phoneGrid" role="group" aria-label="보기 방식">
        <div class="gridOptions">
          <button type="button" data-columns="1" aria-controls="cast">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><rect x="1.8" y="1.8" width="14.4" height="14.4" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>1열
          </button>
          <button type="button" data-columns="3" aria-controls="cast">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><path d="M1 1h4v4H1zM7 1h4v4H7zM13 1h4v4h-4zM1 7h4v4H1zM7 7h4v4H7zM13 7h4v4h-4zM1 13h4v4H1zM7 13h4v4H7zM13 13h4v4h-4z"/></svg>3열
          </button>
          <button type="button" data-view="list" aria-controls="catalog">${api.icon('list',18)}목록</button>
        </div>
      </div>
      <div class="utilities"></div>`;
    if(preview)panel.insertAdjacentHTML('beforeend',`
      <div class="compare"><p>디자인 시안</p>
        <button data-look="white">화이트 갤러리</button><button data-look="print">아트북</button>
        <small>시안에서 바꾼 약속은 저장되지 않아요.</small>
      </div>`);
    $('#book').append(panel);
    const phoneGrid=panel.querySelector('.phoneGrid');
    brand.querySelector('.bookName').onclick=()=>{
      stopMotion();
      focused=null;
      // Use the menu's responsive breakpoint without changing phone preferences on desktop.
      if(getComputedStyle(phoneGrid).display!=='none')setColumns('1');
      api.openHome();
    };
    const share=$('#share'),index=$('#list'),create=$('#new');
    share.append(add('span','',preview?'휴대폰에서 시안 열기':'QR 코드'));
    panel.querySelector('.utilities').append(index,share);
    for(const button of [share,index])button.addEventListener('click',()=>panel.close(),true);
    const search=add('button','searchGallery');
    search.setAttribute('aria-label','약속 검색');
    search.innerHTML=api.icon('search',23);
    toolbar.prepend(search);
    create.innerHTML=api.icon('plus',25)+'<span>약속 추가</span>';
    search.onclick=()=>{
      if(!document.body.classList.contains('reading'))index.click();
      $('#query').focus();
    };
    const syncGrid=()=>{
      const view=$('#viewport').hidden?'list':columns;
      for(const b of panel.querySelectorAll('.gridOptions button')){
        b.setAttribute('aria-pressed',String((b.dataset.columns||b.dataset.view)===view));
      }
    };
    menu.onclick=()=>{
      stopMotion();
      syncGrid();
      for(const b of panel.querySelectorAll('[data-open]')){
        const tab=$('#'+b.dataset.open);
        b.setAttribute('aria-pressed',tab.getAttribute('aria-pressed'));
        b.querySelector('span').textContent=tab.querySelector('b').textContent;
      }
      for(const b of panel.querySelectorAll('[data-look]'))b.setAttribute('aria-pressed',String(b.dataset.look===active));
      panel.showModal();
      animate(panel,[{opacity:0,transform:'translateY(6px) scale(.965)'},{opacity:1,transform:'none'}],210);
    };
    panel.onclick=e=>{
      if(e.target===panel){
        const box=panel.getBoundingClientRect();
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)panel.close();
        return;
      }
      const b=e.target.closest('button');
      if(!b)return;
      stopMotion();
      panel.close();
      if(b.dataset.open)$('#'+b.dataset.open).click();
      // A selected view is not a toggle. Keep an active search intact.
      if(b.dataset.view==='list'){
        if(!$('#viewport').hidden)index.click();
        return;
      }
      const choice=b.dataset.columns;
      if(!choice&&(!preview||!b.dataset.look||b.dataset.look===active))return;
      const all=[...cast.querySelectorAll('.figure')];
      if(choice){
        if(choice!==columns)changeGrid(all,choice);
        if(shell.hidden)index.click();
        return;
      }
      // Keep the first visible drawing when switching preview designs.
      const stop=shell.getBoundingClientRect().top;
      const anchor=shell.scrollTop>0&&all.find(el=>el.getBoundingClientRect().bottom>stop+50);
      active=b.dataset.look;
      document.body.dataset.design=active;
      all.forEach(el=>decorate(el,items.get(el)));
      api.field.fit();
      if(anchor)shell.scrollTop=anchor.offsetTop;
      if(location.protocol!=='file:'){
        const next=new URL(location.href);
        next.searchParams.set('design',active);
        history.replaceState(history.state,'',next);
      }
    };
  }
  function place(position,total){
    if(active!=='white')return;
    const box=$('#dialogInner');
    const line=add('div','position');
    line.setAttribute('aria-label',total+'개 중 '+position+'번째 약속');
    line.append(add('span','index',String(position)),add('span','slash','/'),add('span','total',String(total)));
    const top=add('div','roomNav');
    if($('#prev'))top.append($('#prev'));
    top.append(line);
    if($('#next'))top.append($('#next'));
    box.prepend(top);
  }
  window.DoringEditions={mount,decorate,place,tint,live:!preview};
})();
