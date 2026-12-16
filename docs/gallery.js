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
  // Original lettering, laid out as a single word so its rhythm is the same
  // across phone and desktop fonts.
  const type = `<svg aria-hidden="true" class="word" viewBox="0 0 146 45" fill="currentColor">
    <path fill-rule="evenodd" d="M21 0H28V34H21V31C19 33.5 15.8 34.8 12.5 34.8 5.2 34.8 0 29 0 21.2S5.2 7.6 12.5 7.6C16.4 7.6 19 9 21 11.2ZM14.1 14C10.1 14 7.2 17 7.2 21.2S10.1 28.5 14.1 28.5C18.4 28.5 21 25.2 21 21.2S18.4 14 14.1 14Z"/>
    <path fill-rule="evenodd" d="M44 7.5A13.9 13.6 0 1 0 44 34.7A13.9 13.6 0 1 0 44 7.5ZM44 13.8A6.8 7.3 0 1 1 44 28.4A6.8 7.3 0 1 1 44 13.8Z"/>
    <path d="M60 8H67V12.4Q69.5 7.1 76 7.7V14.7C70.2 14.5 67 17.1 67 22.3V34H60ZM78 8H85V34H78Z"/>
    <circle cx="81.5" cy="3" r="3.8"/><path d="M89 8H96V11.6Q99.1 7.5 104 7.5C110.3 7.5 113.5 11.9 113.5 18V34H106.5V19.4Q106.5 13.8 101.7 13.8Q96 13.8 96 20.4V34H89Z"/>
    <path fill-rule="evenodd" d="M136 8H143V31Q143 45 128.5 45Q121.5 45 116.5 41L119.9 36C122.5 37.9 125.6 39 128.7 39Q136 39 136 31V29.6Q132.5 33.6 127.4 33.6C120.5 33.6 115.5 28.1 115.5 20.6S120.5 7.5 127.4 7.5Q133 7.5 136 11.4ZM129.5 13.7A6.9 6.9 0 1 0 129.5 27.5A6.9 6.9 0 1 0 129.5 13.7Z"/>
  </svg>`;
  const lines='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="M2 8H22M2 16H22"/></svg>';
  function decorate(button,item){
    items.set(button,item);
    const canvas=button.querySelector('canvas, .promiseLetter'), title=button.querySelector('.captionTag');
    const art=add('span','exhibit'),caption=add('span','credit');
    const tone=[0,0,1,2,3,4,1,3,2,0,4,1,3,2,0,3,1,4,2,4,1,3,4,4][Number(item.art)]||0;
    button.dataset.tint=String(item.art?tone:(item.cat+1)%5);
    button.dataset.drawing=item.art?String(item.art):'letter';
    art.append(canvas);
    caption.append(title);
    if(active==='white'&&item.done)caption.append(add('span','when',api.dateText(item.done)));
    button.replaceChildren(art,caption);
  }
  function mount(options){
    api=options;
    const nav=$('.nav'),toolbar=$('.tools'),brand=$('.brand h1'),menu=add('button','menuIcon');
    brand.setAttribute('aria-label','도링');
    brand.innerHTML=type+'<span class="bookName" aria-hidden="true">Doring</span>';
    menu.setAttribute('aria-label','메뉴 열기');
    menu.setAttribute('aria-haspopup','dialog');
    menu.innerHTML=lines;
    nav.append(menu);
    const panel=add('dialog','galleryMenu');
    panel.setAttribute('aria-label','도링 메뉴');
    panel.innerHTML=`
      <div class="menuHead"><strong>Doring</strong><button class="closeMenu" aria-label="메뉴 닫기">${api.icon('close',23)}</button></div>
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
    const back=add('button','backToArt','그림 보기');
    back.setAttribute('aria-label','그림 보기');
    back.innerHTML=api.icon('grid',19)+'<span>그림 보기</span>';
    back.onclick=()=>index.click();
    toolbar.prepend(back);
    const state=add('button','currentRoom','이룬 약속');
    state.setAttribute('aria-label','약속으로 돌아가기');
    state.onclick=()=>$('#wish').click();
    nav.append(state);
    const syncGrid=()=>{
      const view=$('#viewport').hidden?'list':columns;
      for(const b of panel.querySelectorAll('.gridOptions button')){
        b.setAttribute('aria-pressed',String((b.dataset.columns||b.dataset.view)===view));
      }
    };
    menu.onclick=()=>{
      syncGrid();
      for(const b of panel.querySelectorAll('[data-open]')){
        const tab=$('#'+b.dataset.open);
        b.setAttribute('aria-pressed',tab.getAttribute('aria-pressed'));
        b.querySelector('span').textContent=tab.querySelector('b').textContent;
      }
      for(const b of panel.querySelectorAll('[data-look]'))b.setAttribute('aria-pressed',String(b.dataset.look===active));
      panel.showModal();
    };
    panel.onclick=e=>{
      if(e.target===panel){
        const box=panel.getBoundingClientRect();
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)panel.close();
        return;
      }
      const b=e.target.closest('button');
      if(!b)return;
      panel.close();
      if(b.dataset.open)$('#'+b.dataset.open).click();
      // A selected view is not a toggle. Keep an active search intact.
      if(b.dataset.view==='list'){
        if(!$('#viewport').hidden)index.click();
        return;
      }
      const choice=b.dataset.columns;
      if(!choice&&(!preview||!b.dataset.look||b.dataset.look===active))return;
      const shell=$('#viewport'),all=[...document.querySelectorAll('#cast .figure')];
      // Keep the first visible drawing in view when the number of rows changes.
      const stop=shell.getBoundingClientRect().top;
      const anchor=shell.scrollTop>0&&all.find(el=>el.getBoundingClientRect().bottom>stop+50);
      if(choice){
        if(choice!==columns){
          columns=choice;
          document.body.dataset.phoneColumns=columns;
          try{if(!preview)localStorage.setItem(columnsKey,columns)}catch{}
        }else if(!shell.hidden)return;
        if(shell.hidden){index.click();return}
      }else{
        active=b.dataset.look;
        document.body.dataset.design=active;
        all.forEach(el=>decorate(el,items.get(el)));
      }
      api.field.fit();
      if(anchor)shell.scrollTop=anchor.offsetTop;
      if(!choice&&location.protocol!=='file:'){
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
  window.DoringEditions={mount,decorate,place,live:!preview};
})();
