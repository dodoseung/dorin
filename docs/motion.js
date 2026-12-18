// Only the visible card owns a film and the journal controls. The two
// neighbours are visual previews and never count as reading a promise.
(() => {
  'use strict';
  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  const mix=(a,b,t)=>a+(b-a)*t;

  function destination(distance,speed,span){
    // Project the last part of a flick, allowing the reader to reverse it.
    const projected=distance+clamp(speed,-2.5,2.5)*125;
    if(Math.abs(distance)<18||Math.sign(projected)!==Math.sign(distance))return 0;
    return Math.abs(projected)>.26*span?-Math.sign(distance):0;
  }

  function bind({item,field,neighbour,render,copyHTML,busy,close,opening,tint}){
    const sheet=document.querySelector('#sheet');
    const $=q=>sheet.querySelector(q);
    const stage=$('.theater'),surface=$('.big,.stationery');
    // A single stationary backdrop blends behind both moving illustrations.
    // Its opacity follows the slide itself, including reversals and snap-back.
    stage.dataset.tint=tint(item);
    const wash=document.createElement('div');
    wash.className='motionTint';
    wash.setAttribute('aria-hidden','true');
    stage.prepend(wash);
    const panel=$('.storyPanel'),copy=$('#storyCopy'),inside=$('.inside'),meta=$('.meta');
    const controls=[$('.dismiss'),$('#prev'),$('#next')].filter(Boolean);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const events=new AbortController(),options={signal:events.signal};
    const listen=(el,type,handler)=>el.addEventListener(type,handler,options);
    let frame=0,phase='idle',gesture=null,drag=0,drop=0,drift=0,progress=1,suppressTap=false;
    let base=null,origin=null,adjacent=null,span=0,queued=0;
    let settleTurn;
    const inGallery=()=>!document.querySelector('#viewport').hidden;
    const currentCard=()=>Array.from(document.querySelectorAll(inGallery()?'#cast .figure':'#cards .peek'))
      .find(b=>b.dataset.id===item.id);
    const unavailable=()=>busy()||phase==='close'||!sheet.open||events.signal.aborted;
    function animate(name,ms,draw,finish,velocity=0){
      cancelAnimationFrame(frame);
      phase=name;
      const start=performance.now();
      function step(now){
        const t=reduced.matches||!ms?1:clamp((now-start)/ms);
        const eased=1-(1-t)**3*(1+(3-clamp(velocity,0,3))*t);
        draw(eased);
        if(t<1)frame=requestAnimationFrame(step);
        else{phase='idle';finish()}
      }
      step(start);
    }
    function resetZoom(){
      if(origin)origin.classList.remove('motionOrigin');
      origin=null;
      sheet.style.removeProperty('transform');
      sheet.style.removeProperty('clip-path');
      sheet.style.removeProperty('--veil');
      sheet.style.removeProperty('border-radius');
      sheet.style.removeProperty('opacity');
      surface.style.removeProperty('transform');
      for(const el of [...controls,inside])el.style.removeProperty('opacity');
      progress=1;drop=drift=0;
    }
    function measure(button){
      const box=sheet.getBoundingClientRect(),art=stage.getBoundingClientRect();
      const thumb=button?.querySelector('.exhibit');
      // In landscape the text is beside the artwork, not underneath it.
      if(!thumb||art.width<box.width-2||art.height<1)return null;
      const rect=thumb.getBoundingClientRect();
      if(!rect.width||!rect.height)return null;
      origin=thumb;
      origin.classList.add('motionOrigin');
      const sx=rect.width/art.width,sy=rect.height/art.height;
      let ratio=Math.min(sx,sy);
      const canvas=thumb.querySelector('canvas');
      if(canvas?.clientWidth){
        const small=Math.min(canvas.clientWidth/9.05,canvas.clientHeight/9.45,41);
        const large=Math.min(art.width/9,art.height/9.15);
        ratio=small/large*canvas.getBoundingClientRect().width/canvas.clientWidth;
      }
      return {x:rect.left-box.left,y:rect.top-box.top,sx,sy,ratio,cut:box.height-art.height};
    }
    function zoom(p){
      progress=p;
      if(!base){
        sheet.style.opacity=String(p);
        sheet.style.transform='translateY('+(12*(1-p))+'px) scale('+mix(.96,1,p)+')';
      }else{
        const x=mix(base.x,0,p),y=mix(base.y,0,p);
        const sx=mix(base.sx,1,p),sy=mix(base.sy,1,p);
        const size=mix(base.ratio,1,p);
        sheet.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+sx+','+sy+')';
        sheet.style.clipPath='inset(0 0 '+(base.cut*(1-p))+'px 0 round '+(5*p)+'px)';
        surface.style.transform='scale('+(size/sx)+','+(size/sy)+')';
        inside.style.opacity=String(clamp((p-.38)/.62));
        for(const el of controls)el.style.opacity=String(clamp((p-.62)/.38));
      }
      sheet.style.setProperty('--veil',p);
    }
    function finishOpen(){
      if(phase!=='open')return;
      cancelAnimationFrame(frame);phase='idle';resetZoom();
    }
    function restoreCard(){
      const b=currentCard();
      if(b){
        const pane=document.querySelector(inGallery()?'#viewport':'#catalog');
        const bounds=pane.getBoundingClientRect(),rect=b.getBoundingClientRect();
        if(rect.top<bounds.top-1||rect.bottom>bounds.bottom+1){
          pane.scrollTop+=rect.top-bounds.top-Math.max(0,(bounds.height-rect.height)/2);
        }
        field.matchCard();
      }
      return b;
    }
    function dismiss(){
      if(unavailable())return;
      // A close just after a flick belongs to the destination, even when
      // the last part of the slide is still settling.
      if(phase==='turn'){
        const current=interruptTurn();
        if(current){current.dismiss();return}
      }
      gesture=null;queued=0;
      resetSlide();
      const button=restoreCard();
      const finish=()=>{
        close();
        if(button?.isConnected)button.focus({preventScroll:true});
      };
      if(reduced.matches){finish();return}
      const from=progress;
      const start=sheet.style.transform,fade=sheet.style.getPropertyValue('--veil');
      if(phase!=='open'){
        sheet.style.removeProperty('transform');
        base=measure(button);
      }
      sheet.dataset.closing='';
      const pulling=drop!==0||drift!==0;
      // Interpolate the live drag transform directly into the return path.
      const before=pulling?new DOMMatrix(start):null;
      animate('close',320*Math.max(from,.35),q=>{
        zoom(from*(1-q));
        if(before){
          const end=base||{x:0,y:12,sx:.96,sy:.96};
          sheet.style.transform='matrix('+[mix(before.a,end.sx,q),0,0,mix(before.d,end.sy,q),mix(before.e,end.x,q),mix(before.f,end.y,q)]+')';
          sheet.style.setProperty('--veil',mix(Number(fade),0,q));
        }
      },finish);
    }

    function resetSlide(){
      wash.style.opacity='0';
      adjacent?.picture.remove();adjacent?.words.remove();adjacent=null;
      surface.style.removeProperty('translate');
      copy.style.removeProperty('translate');
      copy.style.removeProperty('opacity');
      meta.style.removeProperty('opacity');
      delete sheet.dataset.turning;drag=0;
    }
    function preview(dir){
      const next=neighbour(dir);
      if(!next)return null;
      if(adjacent?.item===next)return adjacent;
      wash.dataset.tint=tint(next);
      adjacent?.picture.remove();adjacent?.words.remove();
      const picture=document.createElement('div');
      picture.className='motionPicture '+(next.art?'':'stationery');
      picture.setAttribute('aria-hidden','true');
      stage.append(picture);
      if(next.art){
        const canvas=document.createElement('canvas');
        picture.append(canvas);
        field.poster(canvas,next.art);
      }else picture.innerHTML=StoryField.letter;
      const words=document.createElement('div');
      words.className='motionCopy';words.setAttribute('aria-hidden','true');
      words.innerHTML=copyHTML(next);
      panel.append(words);
      return adjacent={item:next,picture,words};
    }
    function slide(px){
      const dir=px<0?1:-1;
      if(!px&&!adjacent)return;
      const next=px?preview(dir):adjacent;
      if(!next)return;
      drag=px;
      sheet.dataset.turning='';
      const t=px/span,other=t+(px?dir:next.dir);
      wash.style.opacity=String(Math.abs(t));
      if(px)next.dir=dir;
      surface.style.translate=px+'px 0';
      next.picture.style.translate=(other*span)+'px 0';
      copy.style.translate=(t*108)+'% 0';
      next.words.style.translate=(other*108)+'% 0';
      copy.style.opacity=String(1-.68*Math.abs(t));
      next.words.style.opacity=String(1-.68*Math.abs(other));
      meta.style.opacity=String(1-Math.abs(t));
    }
    function interruptTurn(){
      cancelAnimationFrame(frame);
      phase='idle';queued=0;
      return settleTurn();
    }
    function turn(dir,speed=0){
      if(unavailable()||gesture)return;
      finishOpen();
      if(phase==='turn'){queued=dir;return}
      if(phase==='back'){cancelAnimationFrame(frame);phase='idle';resetZoom()}
      const next=dir&&neighbour(dir);
      const focus=document.activeElement;
      const focused=focus?.id==='next'||focus?.id==='prev'?'#'+focus.id:'.dismiss';
      const finish=()=>{
        resetSlide();
        if(unavailable())return;
        if(!next||neighbour(dir)?.id!==next.id){
          const again=queued;queued=0;
          if(again)turn(again);
          return;
        }
        const again=queued;
        const current=render(next);
        $(focused)?.focus({preventScroll:true});
        if(again)$(again>0?'#next':'#prev')?.click();
        return current;
      };
      if(reduced.matches){finish();return}
      span=stage.clientWidth+6;
      const start=drag,end=next?-dir*span:0;
      const duration=330*clamp(.58+.42*Math.abs(end-start)/span,.58,1);
      if(start===end){finish();return}
      settleTurn=finish;
      animate('turn',duration,q=>slide(mix(start,end,q)),finish,speed*duration/(end-start));
    }
    function pull(y,x){
      drop=y;drift=x;
      const fraction=clamp(y/(stage.clientHeight*.85));
      const shrink=1-.16*fraction;
      sheet.style.transform='translate3d('+(x+(1-shrink)*sheet.clientWidth/2)+'px,'+y+'px,0) scale('+shrink+')';
      sheet.style.borderRadius=(5+13*fraction)+'px';
      sheet.style.setProperty('--veil',1-.95*fraction);
      for(const el of controls)el.style.opacity=String(1-fraction);
    }
    const control='button,a,form,input,textarea,select';
    function start(e,fromText=e.currentTarget===inside){
      if(unavailable()||!e.isPrimary||e.button!==0||gesture||e.target.closest(control))return;
      if(phase==='turn'){
        const current=interruptTurn();
        // The new viewer owns the next gesture. Keep the original pointer
        // id so capture continues without waiting for another touch.
        if(current){current.start(e,fromText);return}
      }
      if(phase==='back'){cancelAnimationFrame(frame);phase='idle';resetZoom()}
      suppressTap=false;
      const area=fromText?inside:stage;
      area.setPointerCapture(e.pointerId);
      gesture={fromText,id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,offset:0,speed:0};
      span=stage.clientWidth+6;
    }
    function move(e){
      const g=gesture;
      if(!g||e.pointerId!==g.id||unavailable())return;
      const dx=e.clientX-g.x,dy=e.clientY-g.y;
      if(!g.axis){
        if(Math.max(Math.abs(dx),Math.abs(dy))<6)return;
        suppressTap=true;
        // Leave vertical and ambiguous text drags to the native scroller.
        // Only a drag that started on the illustration can dismiss a card.
        if(g.fromText&&Math.abs(dx)<=1.2*Math.abs(dy)){gesture=null;return}
        finishOpen();
        g.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';
        sheet.dataset.dragging='';
      }
      const x=g.axis==='x',dist=x?dx:dy,dt=e.timeStamp-g.t;
      if(dt>=4){
        g.speed=mix(g.speed,(dist-g.offset)/dt,dt>75?1:.68);
        g.t=e.timeStamp;g.offset=dist;
      }
      if(reduced.matches)return;
      if(x)slide(clamp(dx,-span,span));
      else pull(dy>0?dy/(1+dy/(stage.clientHeight*2)):dy*.08,dx*.35);
    }
    function release(e){
      const g=gesture;
      if(!g||e.pointerId!==g.id)return;
      gesture=null;
      delete sheet.dataset.dragging;
      if(!g.axis)return;
      const cancel=e.type!=='pointerup'||unavailable();
      const speed=e.timeStamp-g.t<90?g.speed:0;
      if(g.axis==='x'){
        const dir=cancel?0:destination(e.clientX-g.x,speed,span);
        if(!unavailable())turn(dir,speed);else resetSlide();
      }else{
        const dy=e.clientY-g.y;
        if(!cancel&&dy>18&&dy+speed*110>Math.max(78,stage.clientHeight*.32)){
          dismiss();return;
        }
        const y=drop,x=drift;
        if(!reduced.matches)animate('back',280,q=>pull(y*(1-q),x*(1-q)),resetZoom);
      }
    }
    for(const area of [stage,inside]){
      listen(area,'pointerdown',start);
      listen(area,'pointermove',move);
      for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(area,type,release);
      // A click generated by a drag must not count toward triple-tap restore.
      listen(area,'click',e=>{
        if(suppressTap&&!e.target.closest(control))e.stopPropagation();
      });
    }
    sheet.addEventListener('click',e=>{
      // Never submit an edit or a confirmation for the previous page while
      // it is sliding away. Navigation may be queued, and close stays live.
      if(phase==='close'||((gesture||phase==='turn'||phase==='back')&&
          !e.target.closest('.dismiss,#prev,#next'))){
        e.preventDefault();e.stopImmediatePropagation();
      }
    },{...options,capture:true});
    if($('#next')){
      $('#prev').onclick=()=>turn(-1);
      $('#next').onclick=()=>turn(1);
      if(!navigator.connection?.saveData){
        for(const dir of [-1,1])field.warm(neighbour(dir)?.art);
      }
    }
    if(opening&&!reduced.matches){
      base=measure(currentCard());
      animate('open',base?380:200,zoom,resetZoom);
    }
    return {
      start,dismiss,
      dispose(){
        cancelAnimationFrame(frame);events.abort();
        delete sheet.dataset.closing;delete sheet.dataset.dragging;
        resetSlide();resetZoom();wash.remove();
      }
    };
  }
  window.DorinMotion={bind,destination};
})();
