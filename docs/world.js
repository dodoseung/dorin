
/* Pencil cels are registered to their feet or a fixed prop. Hold the camera
   steady during walks and drives. Gesture timing is independent for every pair. */
(function(){
  'use strict';
  const tau=2*Math.PI, {sin,cos,min,max}=Math, cl=(x,a=0,b=1)=>max(a,min(x,b));
  const $=s=>document.querySelector(s);
  const phase=id=>[...String(id)].reduce((v,c)=>((v*33)^c.charCodeAt(0))>>>0,5381)%4177/4177;

  const ease=x=>cl(x)**2*(3-2*cl(x));
  const renderScale=()=>cl(window.devicePixelRatio||1,1.5,2);
  // Each entry follows the order the action actually happens in the drawings.
  // Record short beats separately from the start and finish holds.
  const returnGesture=[0,1,2,3,4,5,4,3,2,1], forward=[0,1,2,3,4,5];
  const cues={
    1:[[0,5,1,4,3,2],206,0,0],
    2:[[0,0,1,2,3,4,5,5,4,3,2,1],220,0,0],
    3:[returnGesture,143,620,190],
    4:[returnGesture,183,510,880],
    5:[returnGesture,197,680,1000],
    6:[returnGesture,130,555,430],
    7:[forward,240,790,690,3],
    8:[forward,255,705,1530],
    9:[returnGesture,184,670,795],
    10:[returnGesture,185,470,800],
    11:[forward,190,660,1030],
    12:[[0,1,2,3,4,5,1],325,675,990],
    13:[forward,221,610,570,3],
    14:[[3,0,1,4,5,2],141,0,0],
    15:[returnGesture,165,640,670],
    16:[returnGesture,180,520,780],
    17:[forward,239,680,1450],
    18:[forward,255,720,1610],
    19:[forward,182,640,1040],
    20:[returnGesture,213,850,985],
    21:[returnGesture,185,660,810],
    // Look up, offer the ring, hold the pose and lower the box slowly.
    22:[returnGesture,[440,185,175,190,240,1710,295,230,220,260],0,0],
    // Raise both arms, linger on the cheer, then lower them more gently.
    23:[returnGesture,[320,175,145,145,185,1170,225,210,210,245],0,0]
  };
  const cycles=Object.fromEntries(Object.entries(cues).map(([id, [order,step,rest,accent,peak]])=>{
    let length=0;
    const steps=order.map((j,i)=>{
      const start=length;
      length+=(Array.isArray(step)?step[i]:step)+(j===0?rest:j===(peak??max(...order))?accent:0);
      return {j,start,end:length};
    });
    return [id,{steps,length}];
  }));
  function sample(n,time){
    const {steps,length}=cycles[n];
    const ms=time*1000%length;
    const step=steps.find(c=>ms<c.end)||steps[0];
    const j=step.j;
    // Both rims were drawn in every view. Index those same cels in the
    // order of their spoke angles, even while the passenger lowers her hat.
    const roll=n===2?steps.indexOf(step)%6:0;
    // Once the diners have lifted their bites, the pickup poses need a smaller serving.
    const repeatPickup=n===19&&j<2&&time*1000>=length;
    // A short cut between held poses, never replay the handoff, turn or bite backwards.
    const cut=({7:120,8:175,11:120,13:125,17:170,18:190,19:120})[n]||0;
    const mix=cut&&ms>length-cut?ease((ms-length+cut)/cut):0;
    return {j,mix,ms,variant:repeatPickup?1:roll};
  }
  function frameNumber(n,time){
    const {j,mix,variant}=sample(n,time);
    return j+mix+variant*6;
  }
  function bitmap(c,w,h,ratio=renderScale()){
    const cw=Math.max(1,Math.round(w*ratio)),ch=Math.max(1,Math.round(h*ratio));
    if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch}
    const ctx=c.getContext('2d');
    ctx.setTransform(cw/w,0,0,ch/h,0,0);
    ctx.clearRect(0,0,w,h);
    return ctx;
  }
  // Every drawing is placed in a 512-unit square. The atlas records the source
  // rectangle and its measured offset from the scene's stationary landmarks.
  const lockBelow={"3":253,"4":307,"5":205,"6":393,"10":376,"11":445,"12":200,"13":312,"15":296,"16":306,"19":248,"21":317,"22":328,"23":262};
  const strips=new WeakMap();
  function surface(w,h){
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;
  }
  // Register the sleeve at the waist. Trace the reach of the hand and egg
  // in each pose so the rest of the towel, face and collar stay in place.
  const saunaArms=[
    null,
    [0,0,'M10 138H131L137 199 119 220 126 261 142 245Q177 209 198 229L201 271 158 309 113 327 100 336H10Z'],
    [0,0,'M10 145H143L150 161 157 167 191 163 199 174 207 185 201 215 148 275 108 338H10Z'],
    [0,0,'M10 144H107L137 127 143 121 153 116 166 115 180 136 169 167 148 186 145 200 128 261 110 319H10Z'],
    [2,2,'M10 130L97 116 109 103 126 90Q158 53 164 86L167 100 157 112 148 122 138 150 139 163 125 224 116 277 105 313H10Z'],
    [6,2,'M10 0H191L185 38Q180 54 166 54L146 61 135 71 116 75 98 112 93 127 134 138 145 163 135 189 144 281 157 342 105 319H10Z']
  ];
  function saunaGesture(c,img,a,j,sx,sy){
    c.drawImage(cel(img,20,0),0,0);
    c.scale(sx,sy);
    // Clear the resting sleeve and forearm up to the edge of the knee.
    c.save();
    c.clip(new Path2D('M10 156H125L129 177 106 223 109 358 77 366 10 361Z'));
    c.clearRect(0,0,150,370);
    c.restore();
    function layer(pose,dx,dy,outline){
      const f=a.frames[pose];
      c.save();
      c.clip(new Path2D(outline));
      c.drawImage(img,f.x*sx,f.y*sy,f.w*sx,f.h*sy,f.ax-a.left+dx,f.ay-a.top+dy,f.w,f.h);
      c.restore();
    }
    // The fourth pose shows the empty lap and the shirt behind the resting hand.
    layer(3,0,0,'M10 300H108Q150 307 161 260L193 337 211 358 187 384 155 399 144 413 98 389 60 377 40 365H10Z');
    layer(j,...saunaArms[j]);
  }
  function weddingSun(c,img,a,j,sx,sy){
    // Use the fully open sky in every pose. Lift it just clear of the raised
    // hands, feathering only the clouds outside the old and new sun discs.
    const sky=a.frames[5],x=230,y=68,size=40;
    const patch=surface(Math.round(size*sx),Math.round(size*sy));
    const p=patch.getContext('2d');
    p.scale(patch.width/size,patch.height/size);
    p.drawImage(img,(sky.x-sky.ax+a.left+x+1)*sx,(sky.y-sky.ay+a.top+y+6)*sy,
      size*sx,size*sy,0,0,size,size);
    // The fourth pose needs a tighter halo to leave the fingers untouched.
    const fade=j===3?p.createRadialGradient(17.5,17,12,17.5,17,14)
                    :p.createRadialGradient(19,21,16,19,21,20);
    fade.addColorStop(0,'#000');fade.addColorStop(1,'transparent');
    p.globalCompositeOperation='destination-in';
    p.fillStyle=fade;p.fillRect(0,0,size,size);
    // Only the narrow opening between the doors is visible in pose two.
    const left=Math.round(x*sx),top=Math.round(y*sy);
    const l=j===1?Math.round(245*sx)-left:0;
    const r=j===1?Math.round(250*sx)-left:patch.width;
    c.drawImage(patch,l,0,r-l,patch.height,left+l,top,r-l,patch.height);
  }
  function cel(img,id,j,variant=0){
    let list=strips.get(img);
    if(!list){list=[];strips.set(img,list)}
    const key=j+6*variant;
    if(list[key])return list[key];
    const a=StoryFrames[id],r=a.frames[j],sx=img.width/a.width,sy=img.height/a.height;
    const W=Math.round(512*sx),H=Math.round(512*sy);
    const tile=surface(W,H),c=tile.getContext('2d');
    c.imageSmoothingQuality='high';
    if(id===20&&j!==0){
      saunaGesture(c,img,a,j,sx,sy);
      return list[key]=tile;
    }
    c.drawImage(img,r.x*sx,r.y*sy,r.w*sx,r.h*sy,(r.ax-a.left)*sx,(r.ay-a.top)*sy,r.w*sx,r.h*sy);
    if(id===8&&j!==0)weddingSun(c,img,a,j,sx,sy);
    if(id===8&&j===0){
      // Keep the closed doors and joined hands. Register the groom to the second pose.
      const stance=cel(img,id,1);
      const left=r.x-r.ax+a.left,top=r.y-r.ay+a.top;
      c.save();
      c.scale(sx,sy);
      c.save();
      c.clip(new Path2D('M101 71H226V147L211 157 204 210V222H227V319L211 390 205 440 201 452 227 470V490H101Z'));
      c.clearRect(0,0,512,512);
      c.drawImage(stance,0,0,512,512);
      // The newly visible strip of door beside his ankle ends at the hem.
      c.clip(new Path2D('M200 384H216V445L201 453 198 458 191.5 454 191 435Z'));
      c.clearRect(189,382,30,78);
      c.drawImage(img,(left+139)*sx,(top+384)*sy,5*sx,76*sy,190,384,22,76);
      c.restore();

      // Extend the door trim behind his arm, then angle the sleeve around the cuff.
      c.drawImage(img,(left+215)*sx,(top+139)*sy,18*sx,11*sy,215,147,18,94);
      const lean=10/(270-156);
      c.transform(1,0,lean,1,-270*lean,0);
      c.clip(new Path2D('M211 144L226 156 230 171 232 214 237 231 246 266 242 274 225 277 221 263 211 226 208 213 212 194Z'));
      c.drawImage(img,r.x*sx,r.y*sy,r.w*sx,r.h*sy,r.ax-a.left,r.ay-a.top,r.w,r.h);
      c.restore();
    }
    const anchor=0;
    const reducedPlate=id===19&&(j>2||variant===1);
    if(j!==anchor||reducedPlate){
      // Copy the static part from a single cel with pixel-aligned boundaries
      // even for the smaller, fractional-resolution mobile drawings.
      function still(x,y,right=512,bottom=512,source=anchor){
        const l=Math.round(x*sx),t=Math.round(y*sy);
        const w=Math.round(right*sx)-l,h=Math.round(bottom*sy)-t;
        c.clearRect(l,t,w,h);c.imageSmoothingEnabled=false;
        c.drawImage(cel(img,id,source),l,t,w,h,l,t,w,h);
      }
      if(lockBelow[id])still(0,lockBelow[id]);
      if(id===1){
        still(0,0,124);still(387,0);still(0,0,512,63);
      }else if(id===2){
        still(0,0,223,365);still(0,145,233,335);
        still(431,205,512,365);still(467,0,512,364);
        still(0,317,512,365);
      }else if(id===3){
        still(0,0,512,112);still(202,0);
      }else if(id===13){
        still(268,246,417,285);
      }else if(id===11){
        still(304,221);still(367,164);still(144,336);
      }else if(id===12){
        // The people are behind two empty front seats. Keep the windshield,
        // both seat backs, headrests and the wheel identical in every cel.
        still(0,0,512,112);still(0,112,194,200);still(320,112,512,200);
        still(194,112,257,119);still(194,166,200,200);
        still(200,169,205,200);still(205,173,209,200);
        still(209,178,213,200);still(213,185,216,200);still(216,193,220,200);
        still(315,166,320,200);still(309,169,315,200);
        still(305,172,309,200);still(299,177,305,200);
        still(258,181,320,200);
      }else if(id===19){
        still(312,229,381);
        if(reducedPlate){
          // The third pose is the first with both bites lifted. Keep its serving
          // under the moving chopsticks, tracing their tips on the return.
          c.save();
          if(j<2){
            const tips=j===0?'H255.5L250 235L253 237L258 230L254 239L257.5 240L267 221':
              'H244.5L241 232L243 233L247 221H249L244 235L247 236L254 221';
            c.scale(sx,sy);
            if(j===1){
              // The inner tip ended at the original food line.
              c.fillStyle='#90613b';
              c.fill(new Path2D('M245 221.5H246.5L243.3 231H241.5Z'));
            }
            c.clip(new Path2D('M210 221'+tips+'H292V251H210Z'));
            c.resetTransform();
          }
          still(215,221,264,248,2);
          still(264,230,275,248,2);
          still(275,235,290,248,2);
          c.restore();
        }
      }else if(id===21)still(401,0);
      else if(id===22)still(274,0,512,328);
      else if(id===23){
        // Keep the bouquet and bow still, following the slope of her forearm.
        still(285,166,335,170);still(282,170,344,189);
        still(274,189,354,206);still(255,206);
      }
    }
    if(id===2){
      const roll=variant;
      const base=a.frames[0],band=Math.round(365*sy);
      c.clearRect(0,band,W,H-band);c.imageSmoothingEnabled=false;
      const drawRegion=(f,l,t,w,h)=>{
        const tx=Math.round(l*sx),ty=Math.round(t*sy),tw=Math.round((l+w)*sx)-tx,th=Math.round((t+h)*sy)-ty;
        c.drawImage(img,(f.x-f.ax+a.left)*sx+tx,(f.y-f.ay+a.top)*sy+ty,tw,th,tx,ty,tw,th);
      };
      drawRegion(base,0,365,512,512-365);
      drawRegion(a.frames[[0,5,1,2,3,4][roll]],208,382,60,79);
      drawRegion(a.frames[[0,5,1,2,3,4][roll]],410,377,56,76);
    }
    return list[key]=tile;
  }
  // Ring finger anchors and angle of each finger in the registered 512px cels.
  const ringPoses=[
    [327,150,.51],[340,146,.31],[334,130,.68],
    [345,116,.96],[353,115,1.13],[365,108,1.27]
  ];
  function engagementRing(ctx,j,x,y,w,h){
    const [rx,ry,angle]=ringPoses[j];
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(w/512,h/512);
    ctx.translate(rx,ry);
    ctx.rotate(angle);
    ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-.5,-2.4);ctx.quadraticCurveTo(.48,0,-.5,2.4);
    ctx.strokeStyle='#97612f';ctx.lineWidth=2.6;ctx.stroke();
    ctx.strokeStyle='#ffdb82';ctx.lineWidth=1.35;ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,2.08,0,tau);
    ctx.strokeStyle='#b07943';ctx.lineWidth=.85;ctx.stroke();
    ctx.fillStyle='#fffdf5';ctx.fill();
    if(j>=4){
      ctx.rotate(-angle);
      gleam(ctx,0,0,365,j===5 ? .92 : .46);
    }
    ctx.restore();
  }
  // Each cel contains the complete illustration, including the setting.
  // Only the cut back to the start of a one-way action uses a brief dissolve.
  function renderPair(ctx,img,id,t,center,floor,W,H){
    if(!StoryFrames[id]||!img)return;
    const {j,mix,variant}=sample(id,t);
    const tile=cel(img,id,j,variant),x=center-W/2,y=floor-H;
    ctx.imageSmoothingQuality='high';
    if(!mix){
      ctx.drawImage(tile,x,y,W,H);
      // The stone catches the light as the open box reaches its highest point.
      if(id===22&&j>=4){
        const [rx,ry]=j===5?[240.5,149]:[229,157.5];
        gleam(ctx,x+rx*W/512,y+ry*H/512,W*.84,j===5 ? .96 : .45);
      }
      if(id===23)engagementRing(ctx,j,x,y,W,H);
    }else{
      ctx.save();ctx.globalAlpha=1-mix;ctx.drawImage(tile,x,y,W,H);
      ctx.globalCompositeOperation='lighter';ctx.globalAlpha=mix;
      ctx.drawImage(cel(img,id,0,id===19?1:0),x,y,W,H);ctx.restore();
    }
  }
  function sheetAlpha(image,number){
    // Movie night and the shared meal use the finished transparent drawings as-is.
    if(number===18||number===19)return image;
    // Treat the translucent paper in these cels as a matte at render time.
    const stops=({"1":[117,219],"2":[70,226]})[number]||[4,251];
    if(!stops)return image;
    const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
    const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,c.width,c.height),v=pixels.data;
    for(let i=3;i<v.length;i+=4){
      v[i]=(stops[2]?v[i]:255)*ease((v[i]-stops[0])/(stops[1]-stops[0]));
    }
    ctx.putImageData(pixels,0,0);return c;
  }
  // Average crown-to-chin distance of the two people in the first cel, in atlas pixels.
  // Keep the scale fixed through the sequence, even when someone bends down.
  const heads=[0,64,80,87,66.5,72,89,69,63,63,88,78,63,86,63,84,86,60,93,85,86,68,65,65];
  const representative=n=>({2:.84,3:1.22,7:1.60,8:2.21,9:1.77,12:2.65,17:2.03,18:2.45,20:1.96,22:1.7,23:1.4})[n]||0;
  // Unillustrated promises use stationery, with no image request or animation loop.
  const letter=`<svg xmlns="http://www.w3.org/2000/svg" class="promiseLetter" viewBox="0 0 260 220" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="131" cy="166" rx="63" ry="4" fill="#805a37" opacity=".07"/>
    <g transform="rotate(-8 130 116)" stroke="#58483b" stroke-width="1.9">
      <path d="M148 104q9-26 38-49m-21 21 4-13m5 6 12-2" stroke="#66785b"/>
      <g stroke="#66785b" fill="#9cad87" stroke-width="1.4">
        <path d="M160 83q-15-12-6-24 9 9 6 24ZM164 79q15-11 25-1-11 7-25 1ZM168 63q-5-12 4-17 5 11-4 17ZM182 68q11-8 20-2-7 8-20 2ZM181 59q1-11 14-15-2 11-14 15Z"/>
      </g>
      <path d="M67 79Q67 76 71 76L186 77Q190 77 190 81L191 150Q191 154 187 154L71 153Q66 153 66 149Z" fill="#f2debf"/>
      <path d="M68 151l50-39q10-8 20 0l51 40q-2 2-5 2l-113-1z" fill="#fff5df"/>
      <path d="M68 78q28 25 54 43 6 4 12-1l55-41" stroke="#d8b998" stroke-width="4"/>
      <path d="M68 78q31 24 54 39 6 4 12-1l55-37q-1-2-4-2L71 76q-2 0-3 2Z" fill="#fffaf0"/>
      <path d="M129 128c-8-6-15-11-12-17 2-5 9-5 12 1 3-6 10-7 12-1 3 6-5 12-12 17Z" fill="#ce6255" stroke="#84443d" stroke-width="1.65"/>
      <path d="M120 113q1-3 4-3" stroke="#ffe0c5" stroke-width="1.4"/>
      <path d="M71 89l-.5 16m3 43 13-10m79 10 16 .2" stroke="#b29574" stroke-width="1.2"/>
    </g>
    <g stroke="#ba844b" stroke-width="1.7">
      <path d="M65 56q1 9 7 9-6 1-7 8-1-7-7-8 6 0 7-9ZM202 94q0 6 5 7-5 1-5 6-1-5-6-6 5-1 6-7Z"/>
      <path d="M81 71v5m-2.5-2.5h5M48 86v5m-2.5-2.5h5"/>
    </g>
  </svg>`;
  function gleam(ctx,x,y,size,opacity){
    if(opacity<=0)return;
    ctx.save();
    ctx.translate(x,y);
    const radius=size*.03*(.35+.65*opacity);
    ctx.scale(radius,radius);
    ctx.fillStyle='#fffef5';
    ctx.globalAlpha=opacity;
    ctx.beginPath();
    ctx.moveTo(0,-1);
    for(let i=0;i<4;i++){
      ctx.bezierCurveTo(.12,-.16,.13,-.12,1,0);
      ctx.rotate(Math.PI/2);
    }
    ctx.closePath();ctx.fill();ctx.restore();
  }
  function create({source,open}){
    const shell=$('#viewport'),cast=$('#cast');
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    let paused=preference.matches,stageTime=0,last=0;
    let actors=[],movie=null,heroPaused=false,epoch=0,dirty=true;
    const images=new Map(),expanded=[];
    let observer;
    function take(name){
      if(images.has(name))return images.get(name);
      const p=(async()=>{
        const url=await source(name);
        const img=new Image();img.src=url;await img.decode();
        if(/^(act|sm)\d+$/.test(name))return sheetAlpha(img,Number(name.replace(/\D/g,'')));
        return img;
      })().catch(e=>{images.delete(name);throw e});
      images.set(name,p);
      if(/^(act|\d)/.test(name)){
        expanded.push(name);
        while(expanded.length>(shell.clientWidth>740?18:5))images.delete(expanded.shift());
      }
      return p;
    }
    function fit(){
      if(!actors.length||!shell.clientWidth||!shell.clientHeight)return;
      // Measure the drawing area independently of captions, tape and borders.
      const {clientWidth:bw,clientHeight:bh}=actors[0].canvas;
      if(!bw||!bh)return;
      const unit=min(bw/9.05,bh/9.45,41);
      // A small atlas carries the same frames at 280px per cel. Keep the
      // full-size atlas for larger drawings and the detail viewer.
      const small=bw<=160;
      for(const a of actors){
        const id=a.item.art;
        const artW=unit*512/heads[id],artH=unit*512/heads[id];

        const foot=bh*.5+artH*.5+(bh-artH)*.12;
        a.pos={id,bw,bh,top:a.button.offsetTop,artW,artH,foot,small};
        a.button.dataset.head=unit.toFixed(3);
      }
      dirty=true;
    }
    async function load(a,active){
      if(a.loading)return;
      const small=!!a.pos?.small;
      a.small=small;
      const name=(small?'sm':'act')+a.item.art;
      const fallback=(small?'act':'sm')+a.item.art;
      a.loading=true;
      for(let attempt=0;attempt<3 && a.near && active===epoch;attempt++){
        try{
          const img=await take(name).catch(()=>take(fallback));
          if(a.near&&active===epoch){
            a.img=img;a.button.classList.remove('missed');
            a.button.classList.add('ready');dirty=true;
          }
          break;
        }catch{
          if(attempt<2)await new Promise(r=>setTimeout(r,900));
          else if(!a.img&&a.near)a.button.classList.add('missed');
        }
      }
      a.loading=false;
    }
    function show(list,append=false){
      // A new final card should not restart all the visible drawings.
      const active=append?epoch:++epoch;
      observer?.disconnect();
      if(!append)cast.replaceChildren();
      const start=cast.childElementCount;
      const added=list.slice(start).map((item,offset)=>{
        const index=start+offset;
        const button=document.createElement('button'),canvas=document.createElement('canvas'),span=document.createElement('span');
        button.type='button';button.className='figure';
        button.dataset.id=item.id;
        button.setAttribute('aria-label',item.title+' 자세히 보기');
        span.className='captionTag';span.textContent=item.title;
        button.append(canvas,span);
        window.DoringEditions?.decorate(button,item);
        cast.append(button);
        button.onclick=()=>open(item);
        if(!item.art){
          canvas.outerHTML=letter;
          button.classList.add('paperPromise','ready');
          return null;
        }
        const seed=(phase(item.id)*122.37+index*.357)%1;
        const a={button,canvas,item,time:paused||item.art===12?representative(item.art):seed*4.5,speed:item.art===18?1:.91+seed*.2,pos:null,hold:false};
        button.onpointerdown=()=>a.hold=true;
        button.onpointerup=button.onpointercancel=button.onpointerleave=()=>a.hold=false;
        return a;
      }).filter(Boolean);
      actors=append?actors.concat(added):added;
      fit();
      // Decode cels near the viewport. The encrypted source stays
      // cached, but distant actors can release their sheets and canvas backing.
      const byButton=new Map(actors.map(a=>[a.button,a]));
      observer=new IntersectionObserver(entries=>{
        if(active!==epoch)return;
        for(const entry of entries){
          const a=byButton.get(entry.target);
          a.near=entry.isIntersecting;
          if(a.near){if(!a.img)load(a,active)}
          else if(a.img){
            a.img=null;a.frame=null;
            a.canvas.width=a.canvas.height=1;
            a.button.classList.remove('ready');
          }
        }
      },{root:shell,rootMargin:'450px 0px'});
      for(const a of actors)observer.observe(a.button);
    }
    function paintBoard(dt){
      const oy=shell.scrollTop-cast.offsetTop-cast.offsetParent.offsetTop,sh=shell.clientHeight;
      if(!sh)return;
      for(const a of actors){
        if(!a.hold)a.time+=dt*a.speed;
        if(!a.img||!a.pos)continue;
        const {id,bw,bh,top,artW,artH,foot}=a.pos;
        if(top+1.5*bh<oy||top-.5*bh>oy+sh)continue;
        // Only swap resolutions for drawings still on screen after reflow.
        if(a.small!==a.pos.small)load(a,epoch);
        const frame=frameNumber(id,a.time);
        if(!dirty&&a.frame===frame)continue;
        a.frame=frame;
        const ctx=bitmap(a.canvas,bw,bh);
        renderPair(ctx,a.img,id,a.time,bw*.5,foot,artW,artH);
      }
    }
    // Use the gallery pose until the large atlas arrives. One-way scenes
    // still start at the beginning, including the question and the answer.
    function firstPose(id){
      if(id===12||(!preference.matches&&[8,18,19,22,23].includes(id)))return 0;
      if(!preference.matches&&!shell.hidden)return actors.find(a=>a.item.art===id)?.time??representative(id);
      return representative(id);
    }
    function drawPose(canvas,img,id,time){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      const ctx=bitmap(canvas,w,h,cl(1440/w,1,2));
      const size=min(w/9,h/9.15)*512/heads[id];
      renderPair(ctx,img,id,time,w/2,h*.5+size*.5+(h-size)*.065,size,size);
      canvas.classList.add('shown');
    }
    // A neighbour can be dragged into view without starting a second film
    // or advancing the reader's progress.
    function poster(canvas,id){
      const paint=img=>{
        if(canvas.isConnected)drawPose(canvas,img,id,firstPose(id));
      };
      const small=actors.find(a=>a.item.art===id)?.img;
      if(small)paint(small);
      take('act'+id).then(paint).catch(()=>{});
    }
    function warm(id){
      if(id&&!actors.some(a=>a.item.art===id&&a.img))take('act'+id).catch(()=>{});
    }
    function matchCard(){
      if(!movie?.actor||shell.hidden)return;
      const a=actors.find(a=>a.item.art===movie.id);
      if(!a?.pos)return;
      heroPaused=true;
      a.time=stageTime;
      if(!a.img){a.img=movie.actor;a.button.classList.add('ready')}
      dirty=true;
      paintBoard(0);
    }
    function paintMovie(){
      const m=movie;
      if(!m||!m.c.isConnected)return;
      const w=m.c.clientWidth,h=m.c.clientHeight;
      if(w<1||h<1)return;
      const frame=frameNumber(m.id,stageTime);
      if(!dirty&&!m.still&&m.frame===frame)return;
      m.frame=frame;
      const id=m.id;
      if(m.still){
        if(m.art){
          const ctx=bitmap(m.c,w,h,cl(1440/w,1,2));
          ctx.drawImage(m.art,0,0,w,h);
          window.StoryAir?.painting(ctx,id,stageTime,w,h);
        }
      }else if(m.actor)drawPose(m.c,m.actor,id,stageTime);
      m.c.classList.toggle('shown',Boolean(m.still?m.art:m.actor));
    }
    function film(canvas,id,still=false,reset=true,preview=false){
      // The first cheer holds until the confirmation closes.
      // Opening the archived card plays the whole loop.
      const accepting=id===23&&movie?.id===22&&movie.c===canvas;
      if(reset){
        heroPaused=preference.matches;
        stageTime=firstPose(id);
      }
      movie={c:canvas,id,still,accepting,actor:null,art:null};
      canvas.closest('.theater')?.classList.toggle('original',still);
      const m=movie;
      if(!still&&!accepting){
        m.actor=actors.find(a=>a.item.art===id)?.img||null;
        if(m.actor)paintMovie();
      }
      const needed=still?[[String(id),'art']]:[[(preview?'sm':'act')+id,'actor']];
      for(const [name,field] of needed)take(name).then(img=>{
        if(m!==movie)return;
        m[field]=img;dirty=true;paintMovie();
      }).catch(()=>{if(m===movie&&!m[field])m.c.closest('.theater')?.classList.add('failed')});
      if(id===22&&!still)take('act23').catch(()=>{});
      dirty=true;
    }
    function loop(now){
      requestAnimationFrame(loop);
      if(document.hidden)return;
      const showMovie=movie?.c.isConnected&&$('#sheet').open;
      if(!dirty&&((showMovie?heroPaused:paused||shell.hidden)||now-last<(showMovie?32:49))){if(now-last>90)last=now;return;}
      const dt=min(.08,(now-last)/1000);last=now;
      if(showMovie){
        if(dirty&&!shell.hidden&&$('#sheet').hasAttribute('data-closing'))paintBoard(0);
        // Waiting for the sheet must not skip any part of the gesture.
        if((movie.id===18||movie.id===22||movie.id===23)&&!movie.still&&!movie.actor){dirty=false;return}
        if(!heroPaused)stageTime=movie.accepting?min(stageTime+dt,representative(23)):stageTime+dt;
        if(!heroPaused||dirty)paintMovie();
      }else if(!shell.hidden&&(!paused||dirty)){
        const delta=paused||$('#sheet').open?0:dt;
        if(delta||dirty){
          paintBoard(delta);
        }
      }
      dirty=false;
    }
    shell.addEventListener('scroll',()=>dirty=true,{passive:true});
    new ResizeObserver(fit).observe(cast);
    new ResizeObserver(()=>{dirty=true}).observe($('#sheet'));
    preference.addEventListener('change',()=>{paused=heroPaused=preference.matches;dirty=true});
    requestAnimationFrame(loop);
    return {show,film,poster,warm,matchCard,end(){movie=null;dirty=true},get stopped(){return heroPaused},toggle(){heroPaused=!heroPaused;dirty=true},fit};
  }
  window.StoryField={create,letter,heads,representative,renderPair,sheetAlpha};
})();
