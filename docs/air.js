/* Transparent effects for the two drawing scales. The clock belongs to the
   reader so that pausing, seeking and resuming affect every layer together. */
(function () {
  'use strict';
  const {sin,cos,PI,min,max,abs}=Math, TAU=2*PI;
  const mod=x=>x-Math.floor(x);
  const pulse=x=>.5-.5*cos(TAU*mod(x));
  const shimmer=(t,phase=0)=>.54+.21*sin(6*t+phase)+.16*sin(9.5*t+2*phase)+.09*sin(15.4*t-phase);
  // Stable positions and velocities. A particle doesn't jump on a slow frame.
  const random=Array.from({length:257},(_,i)=>mod(32791.114*sin((i+7)*139.997)));
  const R=n=>random[n%257];
  // Both the wide map and the detail view use the same actor renderer.
  // In a full scene the weather belongs behind the actor or beyond a window.
  const backdrops=new WeakMap();
  const PEACH='#ffbb85', GOLD='#ffdd86', WHITE='#fffceb', HONEY='#ffb344';
  const SPRING=['#ffd1d2','#f6a0b6','#ffe4de','#fff6ec'];
  const SUMMER=['#dce98a','#cfda64','#f8d36a','#ffdf9e'];
  const AUTUMN=['#ffb536','#ffcc3b','#e88821','#ffda77'];
  const BRIDE=['#fffdf2','#fff5de','#f9e5b5','#fffdfb'];
  function dot(c,x,y,r,color,alpha){
    if(alpha<.002||r<=0)return;
    const a=c.globalAlpha;
    c.globalAlpha=a*alpha;c.fillStyle=color;
    c.beginPath();c.arc(x,y,r,0,TAU);c.fill();c.globalAlpha=a;
  }
  function glow(c,x,y,r,color,alpha){
    if(alpha<.003||r<=0)return;
    const grad=c.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);
    grad.addColorStop(.32,color+'a6');
    grad.addColorStop(1,color+'00');
    const a=c.globalAlpha;c.globalAlpha=a*alpha;
    c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r);c.globalAlpha=a;
  }
  function lamp(c,x,y,r,t,i=0){
    const s=shimmer(t*.7,i);
    glow(c,x,y,r*(.86+.22*s),HONEY,.18+.32*s);
    glow(c,x,y,r*.43,WHITE,.16+.45*s);
  }
  function sparkle(c,x,y,size,a,color=WHITE,angle=0){
    if(a<.025||size<=0)return;
    c.save();c.translate(x,y);c.rotate(angle);
    c.globalAlpha*=a;c.fillStyle=color;c.beginPath();
    const r=size*(.35+.65*a), k=r*.12;
    c.moveTo(0,-r);
    c.quadraticCurveTo(k,-k,r*.79,0);
    c.quadraticCurveTo(k,k,0,r);
    c.quadraticCurveTo(-k,k,-r*.79,0);
    c.quadraticCurveTo(-k,-k,0,-r);c.fill();c.restore();
  }
  function glint(c,x,y,size,t,offset=0,color=WHITE){
    const n=pulse(t/3.75+offset)**7;
    if(n>.02){glow(c,x,y,size*1.8,color,n*.34);sparkle(c,x,y,size,n,color,.15*sin(t));}
  }
  function drift(c,t,x,y,w,h,count,scale=1,color=WHITE){
    for(let i=0;i<count;i++){
      const u=mod(t*(.045+.085*R(i+4))+R(i+70)),p=TAU*R(i+82);
      const dx=x+w*R(i+45)+6*scale*sin(.86*t+p)+4*scale*sin(t*1.24+i);
      const dy=y+h*(1-u);
      const a=pulse(u)*(.45+.36*sin(1.3*t+i*4.7));
      const r=scale*(.45+1.16*R(i+27));
      if(i%4===0)glow(c,dx,dy,5*r,color,.37*a);
      dot(c,dx,dy,r,color,a);
    }
  }

  // A twisting petal catches light on alternating sides as it falls.
  function petal(c,x,y,angle,size,tilt,color,a,leaf){
    if(a<.03)return;
    c.save();c.translate(x,y);c.rotate(angle);
    c.scale(size,size*(.14+.86*abs(tilt)));c.globalAlpha*=a;
    c.beginPath();c.moveTo(-1,0);
    if(leaf){
      c.bezierCurveTo(-.18,-.25,.25,-1.13,1,-.58);
      c.quadraticCurveTo(1.04,-.28,.9,-.08);
      c.quadraticCurveTo(1.15,.15,.93,.55);
      c.bezierCurveTo(.35,.86,-.1,.36,-1,0);
    }else{
      c.bezierCurveTo(-.25,-.65,.72,-.89,1,-.2);
      c.lineTo(.77,-.02);c.lineTo(.98,.12);
      c.bezierCurveTo(.6,.78,-.24,.5,-1,0);
    }
    c.fillStyle=color;c.fill();
    c.fillStyle=tilt>0?'#fff9d986':'#c468542e';
    c.beginPath();c.moveTo(-.95,0);c.quadraticCurveTo(.18,-.1,.87,.04);
    c.quadraticCurveTo(.5,.75,-.95,0);c.fill();
    if(leaf){
      c.strokeStyle='#af6d31ab';c.lineWidth=.075;
      c.beginPath();c.moveTo(-1.47,.04);c.quadraticCurveTo(-.9,-.11,-.21,.1);c.stroke();
    }
    c.restore();
  }
  function petals(c,t,x,y,w,h,count,colors,size,wind=0,leaf=false){
    for(let i=0;i<count;i++){
      const f=R(i+87),p=R(i+13)*TAU;
      const u=mod(R(i+15)+t*(.1+.1*f)), a=min(1,10*u,7-7*u);
      const flutter=2.2*u*TAU+p;
      const dx=x+w*R(i+28)+wind*u+size*(1.8*sin(flutter)+1.7*cos(8*u+i));
      const dy=y+h*u+size*1.1*sin(flutter*2);
      petal(c,dx,dy,p+7.7*u+.72*sin(flutter),size*(.55+.64*f),cos(17*u+i),colors[i%colors.length],a*(.5+.48*f),leaf);
    }
  }
  function snow(c,t,x,y,w,h,n,size){
    for(let i=0;i<n;i++){
      const z=R(i+32),u=mod(t*(.065+.16*z)+R(i+3));
      const dx=x+R(i+74)*w+size*4*sin(9*u+i)+size*1.3*sin(t*1.4+i);
      const r=size*(.42+.84*z),a=min(1,10*u,9*(1-u))*(.45+.45*z);
      dot(c,dx,y+u*h,r,'#fffdfa',a);
      if(z>.89)glow(c,dx,y+u*h,r*2.4,'#e5f3ff',a*.29);
    }
  }

  // Heat plumes start at a fixed rim. The upper ribbon widens and trails
  // behind the lower one as buoyancy carries a curl upwards.
  function steam(c,x,y,h,t,phase=0,weight=1,color='#fff9e9'){
    const span=h*.115, dx=span*sin(1.1*t+phase);
    const a=c.globalAlpha;
    const grad=c.createLinearGradient(x,y,x,y-h);
    grad.addColorStop(0,color+'00');grad.addColorStop(.19,color+'be');
    grad.addColorStop(.46,color+'de');grad.addColorStop(1,color+'00');
    c.strokeStyle=grad;
    for(let i=0;i<2;i++){
      const f=t*(1.95+i*.13)+phase+i*1.75;
      const sx=x+(i-.5)*span*.59;
      const a1=sx+span*.62*sin(f),a2=sx+span*sin(f-2)+dx;
      const a3=sx+span*sin(f-4.5)+1.2*dx, top=y-h*(.88+.1*cos(.6*f));
      c.beginPath();c.moveTo(sx,y);
      c.bezierCurveTo(sx,y-h*.17,a1,y-h*.24,a1,y-h*.36);
      c.bezierCurveTo(a1,y-h*.51,a2,y-h*.51,a2,y-h*.61);
      c.bezierCurveTo(a2,y-h*.75,a3,y-h*.74,a3,top);
      const fog=weight*a*(.76+.22*cos(f*.85));
      c.lineWidth=h*.166;c.globalAlpha=.075*fog;c.stroke();
      c.lineWidth=h*.087;c.globalAlpha=.11*fog;c.stroke();
      c.lineWidth=h*.035;c.globalAlpha=.16*fog;c.stroke();
    }
    c.globalAlpha=a;
  }
  function birds(c,t,x,y,range,size,count,color='#625f60',speed=9){
    const u=mod(t/speed), fade=min(1,10*u,10*(1-u));
    for(let j=0;j<count;j++){
      const r=size*(1-j*.165), wing=sin(t*6-j*1.9);
      const bx=x+u*range-1.2*j*size,by=y+.8*j*size+1.4*size*sin(3.9*u+.8*j);
      c.save();c.translate(bx,by);c.strokeStyle=color;c.lineWidth=.18*r;
      c.globalAlpha*=.75*fade;c.beginPath();c.moveTo(-r,r*wing*.54);
      c.quadraticCurveTo(-.4*r,r*(-.37+wing*.26),0,0);
      c.quadraticCurveTo(.38*r,r*(-.41+wing*.25),r,r*wing*.44);
      c.stroke();c.restore();
    }
  }
  function water(c,t,x,y,w,h,n,scale=1,color='#ffeed0'){
    const a=c.globalAlpha;
    for(let i=0;i<n;i++){
      const u=mod(t*(.17+.25*R(i+5))+R(i+53));
      const ripple=pulse(u),b=ripple**2;
      const px=x+w*R(2*i+91)+scale*4*sin(TAU*u+i);
      const py=y+h*R(i+32)+scale*.78*sin(5.5*t+i);
      const r=scale*(1.8+R(i+3)*6.3)*(.36+.64*ripple);
      c.globalAlpha=a*b*(.32+.57*R(i+41));
      c.fillStyle=color;c.beginPath();c.ellipse(px,py,r,r*.12,-.03,0,TAU);c.fill();
      c.globalAlpha=a;
      if(i%6===0)sparkle(c,px,py,4.8*scale,b**4,color);
    }
  }
  function ember(c,t,x,y,w,h,count,scale,color=HONEY){
    for(let i=0;i<count;i++){
      const u=mod(R(i)+t*(.3+.39*R(i+46))),p=R(i+84);
      const f=TAU*u+i*5.3;
      const dx=x+w*(R(i+8)-.5)+scale*u*(9*sin(f)+8*cos(2.2*f)+12*u);
      const dy=y-h*(.56+.44*p)*(1-(1-u)**2)+scale*2*sin(f);
      const a=min(1,9*u,2-2*u)*(.65+.35*sin(i+12*t));
      glow(c,dx,dy,scale*4,color,a*.65);dot(c,dx,dy,scale*(.52+p*.86),color,a);
    }
  }
  function fire(c,t){
    const a=c.globalAlpha;
    glow(c,443,307,115,'#ff8023',.12+.2*shimmer(t));
    glow(c,372,275,176,'#ffc052',.048+.064*shimmer(t));
    for(let j=0;j<5;j++){
      const x=388+j*21,y=333-19*sin(j*.71);
      const k=10*t+j*1.7,r=10+2*sin(k*.5);
      const h=(31+9*j)*(1+.27*sin(k*.71)+.16*cos(k*1.6));
      const bend=r*(sin(7*t+j*1.9)+.33*cos(k));
      const fill=c.createLinearGradient(x,y,x,y-h);
      fill.addColorStop(0,'#fff08c68');fill.addColorStop(.48,'#ffad27e3');
      fill.addColorStop(1,'#ff663614');
      c.beginPath();c.moveTo(x-r,y);
      c.bezierCurveTo(x-r*1.1,y-.56*h,x+bend,y-.5*h,x-bend*.45,y-h);
      c.bezierCurveTo(x+.4*r,y-.54*h,x+r+.5*bend,y-.5*h,x+r,y);
      c.fillStyle=fill;c.globalAlpha=a*(.44+.27*sin(k*.74));c.fill();
    }
    c.globalAlpha=a;ember(c,t,447,300,97,121,17,.91,'#ffda8a');
  }
  function rain(c,t,x,y,w,h,n,scale,alpha){
    const a=c.globalAlpha;
    for(let i=0;i<n;i++){
      const seed=i+Math.round(x),u=mod(t*(.74+1.8*R(seed+42))+R(seed+7));
      const dx=x+R(seed+15)*w-10*scale*u,dy=y+u*h;
      const len=scale*(4+R(seed+61)*10),fade=min(1,6*u,7*(1-u));
      c.globalAlpha=a*alpha*fade*(.36+.57*R(seed+21));
      c.strokeStyle='#d6edff';c.lineWidth=(.46+.52*R(seed))*scale;
      c.beginPath();c.moveTo(dx+len*.09,dy-len);c.lineTo(dx,dy);c.stroke();
    }
    c.globalAlpha=a;
  }
  function glassRain(c,t){
    rain(c,t,0,5,512,285,77,.94,.38);
    rain(c,t,6,2,500,79,40,.84,.47);
    rain(c,t,7,269,501,78,39,.77,.47);
    // On the windshield gravity briefly overcomes surface tension.
    for(let i=0;i<17;i++){
      const u=mod(t*(.095+R(i+6)*.16)+R(i+23));
      const fall=2*max(0,u-.5);
      const x=21+474*R(i+4),dx=2.3*sin(fall*TAU+i)*fall;
      const y=41+95*R(i+36)+fall**2*104;
      const a=min(1,u*12,9*(1-u))*.82;
      dot(c,x+dx,y,1.1,'#e7f3ff',a);
      dot(c,x+dx+.38,y-1.1,.8,'#6d7388',.6*a);
      if(fall>.1){
        c.save();c.strokeStyle='#ebf4ff';c.globalAlpha*=.32*a;
        c.lineWidth=.86;c.beginPath();c.moveTo(x+dx,y);
        c.quadraticCurveTo(x-dx,y-fall*8,x+dx*.65,y-17*fall);c.stroke();c.restore();
      }
    }
    lamp(c,44,308,36,t,3);glow(c,449,306,33,'#91e8fa',.26+.2*sin(2*t));
    glow(c,234,136,19,'#ffe5ac',.29+.17*sin(t*1.8));
  }
  function note(c,t,x,y,size,phase,color){
    const u=mod(t/3.8+phase),r=size*(.8+.2*sin(u*PI));
    c.save();c.translate(x+size*1.6*sin(5.2*u+phase*4),y-u*size*6.3);
    c.scale(r,r);c.rotate(.14+.21*sin(TAU*u));c.globalAlpha*=.88*pulse(u);
    c.fillStyle=color;c.beginPath();c.ellipse(-.46,0,.56,.36,-.4,0,TAU);c.fill();
    c.strokeStyle=color;c.lineWidth=.18;c.beginPath();c.moveTo(0,-.08);c.lineTo(0,-1.92);
    c.bezierCurveTo(.26,-1.53,.97,-1.58,.82,-.76);c.stroke();c.restore();
  }
  function toast(c,x,y,t,color,size){
    const u=mod(t/2.65),a=pulse(u*3.3);
    if(u>.3)return;
    c.save();c.globalAlpha*=a;c.translate(x,y);c.scale(size,size);
    c.lineWidth=.24;c.strokeStyle=color;c.beginPath();
    for(let i=-1;i<2;i++){
      const theta=i*.8-.15,r=1+4*u;
      c.moveTo(r*sin(theta),-r*cos(theta));
      c.lineTo((r+a)*sin(theta),-(r+a)*cos(theta));
    }
    c.stroke();c.restore();
  }
  function nodes(c,t,x,y,scale,color1,color2){
    const a=sin(t*1.9),b=cos(t*2.3);
    c.save();c.translate(x,y);c.scale(scale,scale);
    c.strokeStyle='#79a3a994';c.lineWidth=.91;c.beginPath();
    c.moveTo(-3.8,a);c.lineTo(1,-4.5);c.lineTo(5,1+.8*b);c.lineTo(-3.8,a);c.stroke();
    dot(c,-3.8,a,1.58,color1,.89);dot(c,1,-4.5,1.56,color2,.91);
    dot(c,5,1+.8*b,1.56,'#599db1',.9);
    dot(c,-3.8+4.8*pulse(t*.5),a-(4.5+a)*pulse(t*.5),.92,'#ffed8d',1);
    c.restore();
  }
  function neon(c,t){
    const graph=[[467,208],[477,204],[489,190],[479,165],[491,173],[501,156],[502,201]];
    for(let i=0;i<graph.length;i++){
      const [x,y]=graph[i],u=mod(t*.24-i*.137);
      const b=pulse(u)**5,color=i%2?'#c0f2ff':'#fff8bc';
      glow(c,x,y,11,color,b*.72);dot(c,x,y,2.3,color,b);
    }
    const model=[[200,286],[221,289],[231,276],[243,305],[248,282],[269,262],[273,290],[305,274],[306,301],[321,282]];
    for(let i=0;i<model.length;i++){
      const [x,y]=model[i],b=pulse(t*.26-i*.077)**5;
      glow(c,x-1,y-2,6,'#fffad2',.68*b);
    }
    lamp(c,39,119,42,t*.27);
    steam(c,100,254,54,t,1.3,.8);
  }
  function candle(c,t,x,y,size){
    const h=(1.1+shimmer(t*1.8))*size;
    lamp(c,x,y,4*size,t*1.6);
    c.save();c.translate(x,y);c.rotate(.12*sin(9*t)+.09*cos(19*t));
    c.fillStyle='#fffedab0';c.beginPath();c.moveTo(-.48*size,0);
    c.quadraticCurveTo(-.45*size,-h*.3,0,-h);
    c.quadraticCurveTo(.55*size,-h*.34,.43*size,.1*size);c.fill();c.restore();
  }
  function tree(c,t){
    const lights=[[414,54],[409,90],[421,121],[452,121],[499,90],[395,149],[400,184],[428,175],[461,178],[493,150],[385,212],[410,209],[472,205],[419,249],[370,257],[412,289],[337,304],[58,267],[83,303],[10,279],[28,282],[76,271]];
    for(let i=0;i<lights.length;i++){
      const [x,y]=lights[i],v=.22+.78*pulse(t*(.35+.28*R(i))+R(i+4));
      glow(c,x,y,9+6*v,GOLD,.8*v);dot(c,x,y,1.86,WHITE,v);
      if(i%3===0)sparkle(c,x,y,7,v**4);
    }
    glow(c,461,16,34,GOLD,.4+.16*sin(2*t));glint(c,461,16,16,t,.31);
    glint(c,377,101,7,t,.69);
    glint(c,484,221,7,t,.95);
    snow(c,t,216,2,130,57,26,.97);
  }
  function fair(c,t){
    // Lamps chase along exposed portions of the rim; don't paint on either face.
    for(let i=0;i<38;i++){
      const p=TAU*i/38,x=276+82*cos(p),y=64+83*sin(p);
      if(y<2||(x>282&&y>66))continue;
      const a=pulse(i/9.5-.39*t)**4;
      glow(c,x,y,6.2,'#fff2af',a);dot(c,x,y,1.45,WHITE,a);
    }
    for(let i=0;i<14;i++){
      const a=.24+.76*pulse(t*.7-i*.086),x=420+7*i,y=131-19*sin(i*.151);
      dot(c,x,y,1.74,WHITE,a);glow(c,x,y,6,GOLD,.7*a);
    }
    petals(c,t,13,32,38,237,6,SUMMER,4.5,5,true);
    glint(c,489,25,9,t,.31);
  }
  function projector(c,t){
    const beam=.48+.34*sin(t*1.43)+.16*sin(t*4.94);
    glow(c,271+11*sin(t*.76),0,125,'#8dcfff',.17+.2*beam);
    glow(c,277,281,198,'#ffdcc3',.023+.053*(1-beam));
    lamp(c,36,19,30,t*.23);lamp(c,469,37,29,t*.21,2);
    drift(c,t,230,1,83,65,24,.59,'#d3ecff');
  }
  function windowSun(c,t,x,y,w,h){
    c.save();c.translate(x+w*.5,y+h*.35);c.rotate(.22);c.scale(w*.52,h*.69);
    glow(c,0,0,1,'#fff5c9',.061+.102*pulse(.137*t+.07));
    c.restore();
  }
  function pool(c,t){
    water(c,t,380,164,125,72,39,1.1,'#fdffff');
    water(c,t,449,232,61,26,12,.9,'#e0fbff');
    glint(c,238,132,8,t,.43);glint(c,209,182,6,t,.41);
    toast(c,234,121,t,'#ffeb95',5.2);
    petals(c,t,16,0,68,110,3,SUMMER,4.4,13,true);
  }
  function onsen(c,t){
    c.save();c.beginPath();
    c.rect(320,1,45,99);c.rect(371,1,80,97);c.rect(457,0,29,101);
    c.rect(358,93,127,70);c.clip();
    snow(c,t,319,0,169,142,52,1.45);
    steam(c,393,153,89,t,1.1,1.5);steam(c,411,151,97,t,2.5,1.9);steam(c,428,147,80,t,3.5,1.6);
    water(c,t,373,139,99,22,19,.63,'#f8f5e4');c.restore();
    steam(c,158,151,38,t,1.3);steam(c,241,174,35,t,.2);
    lamp(c,60,114,42,t*.6);lamp(c,343,116,26,t*.83);
    candle(c,t,103,302,4.9);
  }

  function painting(c,id,t,w,h){
    if(!(w>0&&h>0&&Number.isFinite(t)))return;
    c.save();
    try{
      c.scale(w/512,h/341.333333333);
      c.beginPath();c.rect(0,0,512,341.333333333);c.clip();
      c.lineWidth=1;c.lineCap='round';c.lineJoin='round';
      switch(+id){
        case 1:
          petals(c,t,1,0,80,319,12,SPRING,6.1,83);
          petals(c,t+.9,246,-19,223,351,11,SPRING,5.2,106);
          petals(c,t,17,4,288,63,7,SPRING,4.5,52);
          glint(c,312,138,5.7,t,.14);break;
        case 2:
          glow(c,412,45,64,'#ffad45',.15+.125*sin(1.56*t));
          glow(c,412,45,23,'#fff3aa',.44+.22*sin(1.86*t));
          birds(c,t,294,31,194,5.8,3,'#6f4932',13);
          glint(c,49,247,11,t,.15);glint(c,383,284,8,t,.69);
          glint(c,201,313,8,t,.49,'#ffd28b');break;
        case 3:
          steam(c,143,250,59,t,1.5,1.7);steam(c,345,252,63,t,2.1,1.7);
          steam(c,41,280,56,t,.4,1.5);steam(c,459,279,46,t,2.4,1.8);
          glint(c,265,133,7,t,.37);lamp(c,64,26,46,t*.51);
          drift(c,t,420,80,82,119,13,.78);break;
        case 4:neon(c,t);break;
        case 5:
          glint(c,181,77,9,t,.6);glint(c,193,114,7,t,.43);
          glint(c,29,186,9,t,.26);glint(c,223,165,6,t,.04);
          windowSun(c,t,134+6*sin(.76*t),0,86,196);
          drift(c,t,83,0,93,182,21,.84,GOLD);break;
        case 6:
          water(c,t,443,132,66,78,34,1.02);water(c,t,400,126,42,43,14,.7);
          water(c,t,23,130,27,47,9,.57);
          for(let i=0;i<9;i++)lamp(c,399+i*13,118,5.7,t*.46,i);
          toast(c,242,131,t,'#fffad1',4.3);
          glint(c,470,72,4.9,t,.38);break;
        case 7:
          steam(c,167,125,36,t,.84,.91);steam(c,235,155,45,t,2.1);
          birds(c,t,314,45,173,4.6,2,'#47606d',10);
          petals(c,t,0,0,65,300,7,SPRING,3.9,25);
          petals(c,t,445,179,56,160,5,SPRING,4.1,-40);
          glint(c,130,266,6,t,.5);break;
        case 8:
          glow(c,360,84,82,'#ffcc75',.24+.12*sin(1.3*t));
          glow(c,360,84,32,'#fffcdd',.38+.2*sin(1.38*t));
          petals(c,t,6,0,115,333,14,BRIDE,5.1,31);
          petals(c,t+1,365,0,134,333,14,BRIDE,4.7,-34);
          drift(c,t,298,1,141,151,31,.93,WHITE);
          note(c,t,473,151,7.7,.34,'#835838');note(c,t,464,147,6.3,.82,'#a47035');
          glint(c,293,216,6.4,t,.48);
          lamp(c,28,294,24,t*.5);lamp(c,484,285,23,t*.52);break;
        case 9:pool(c,t);break;
        case 10:onsen(c,t);break;
        case 11:
          fire(c,t);lamp(c,475,134,37,t*.63);
          water(c,t,17,103,75,52,25,.82);
          for(let i=0;i<11;i++){
            const x=54+R(i+58)*109,y=6+R(i+4)*56;
            sparkle(c,x,y,3.8,pulse(t*.34+R(i))**3);
          }
          glow(c,87,34,18,'#ffe4a2',.28+.11*sin(t));break;
        case 12:glassRain(c,t);break;
        case 13:
          candle(c,t,74,318,7.5);lamp(c,48,69,33,t*.47);lamp(c,99,35,39,t*.4,2);
          glint(c,78,189,8,t,.16);glint(c,462,176,6,t,.57);
          steam(c,234,257,60,t,.7,.82);steam(c,282,279,60,t,2,.91);
          water(c,t,396,102,110,17,16,.72);break;
        case 14:fair(c,t);break;
        case 15:
          water(c,t,417,119,90,58,21,.79,'#bee4ff');
          water(c,t,475,117,18,47,9,.75);
          lamp(c,115,25,48,t*.42);
          glow(c,487,76,16,'#ffeea1',pulse(t*.41)**5*.8);
          steam(c,222,137,32,t,.4,.75);steam(c,270,142,33,t,2.1,.75);break;
        case 16:
          steam(c,171,225,69,t,2.6,1.85);steam(c,204,230,65,t,.33,1.2);
          steam(c,333,228,63,t,2,1.86);steam(c,352,227,62,t,.54,1.3);
          petals(c,t,428,0,81,183,7,AUTUMN,5.1,2,true);
          petals(c,t,241,2,45,77,4,AUTUMN,3.6,4,true);break;
        case 17:tree(c,t);break;
        case 18:projector(c,t);break;
        case 19:
          steam(c,179,252,64,t,.84,1.54);steam(c,241,240,69,t,2.4,1.42);
          water(c,t,412,142,79,30,18,.77,'#fcffff');
          birds(c,t,323,32,159,4.9,3,'#586e77',10);break;
        case 20:
          lamp(c,460,87,48,t*.36);lamp(c,265,23,28,t*.47);
          steam(c,481,269,110,t,1,1);steam(c,30,220,89,t,2.7,1.1);
          glint(c,173,250,6,t,.63);glint(c,290,253,6,t,.18);
          drift(c,t,425,114,82,147,18,.94,GOLD);break;
        case 21:
          windowSun(c,t,321+13*sin(t*.51),0,67,272);
          drift(c,t,260,32,96,237,37,1.12);
          glow(c,451,49,31,'#ffcd7d',.18+.16*sin(t*.93));
          water(c,t,459,108,49,23,13,.65);
          glint(c,436,234,5.8,t,.47);break;
      }
    }finally{c.restore();}
  }
  function balloon(c,x,y,t,r,color,phase){
    c.save();
    c.translate(x+2.6*sin(1.9*t+phase),y+2.4*cos(1.46*t+phase));
    c.rotate(.2*sin(1.7*t+phase));c.scale(r,r);
    c.strokeStyle='#98704c9e';c.lineWidth=.135;
    c.beginPath();c.moveTo(0,1.32);c.quadraticCurveTo(-.5,2.61,sin(2*t+phase)*.41,3.76);c.stroke();
    c.beginPath();c.moveTo(0,1.23);
    c.bezierCurveTo(-1.45,.32,-1.19,-1.29,0,-1.29);c.bezierCurveTo(1.18,-1.29,1.45,.32,0,1.23);
    c.lineTo(.23,1.45);c.lineTo(-.23,1.45);c.closePath();c.fillStyle=color;c.fill();
    c.beginPath();c.moveTo(-.65,-.15);c.quadraticCurveTo(-.6,-.63,-.34,-.76);
    c.strokeStyle='#fff9deac';c.lineWidth=.19;c.stroke();c.restore();
  }
  function bubble(c,t,x,y,r,p){
    const u=mod(t*.29+p),a=min(1,7*u,5-5*u);
    c.save();c.translate(x+1.95*sin(TAU*u+p*3),y-24*u);c.globalAlpha*=a;
    c.lineWidth=.79;c.strokeStyle='#70a2afbf';c.fillStyle='#f0feff6b';
    c.beginPath();c.arc(0,0,r,0,TAU);c.fill();c.stroke();
    c.beginPath();c.arc(0,0,r*.61,3.3,4.4);c.lineWidth=1;c.strokeStyle='#fffdf0';c.stroke();c.restore();
  }
  function kernel(c,t,x,y,r,p){
    const u=mod(t*.29+p);
    if(u>.41)return;
    const k=u/.41;
    c.save();c.translate(x+6*(k-.5),y-4*k*(1-k)*14);c.rotate(-k*3.9);
    c.scale(r,r);c.globalAlpha*=min(1,9*k,6*(1-k));
    c.beginPath();c.moveTo(.72,0);c.bezierCurveTo(1.51,.4,.61,1.44,.21,.85);
    c.bezierCurveTo(-.75,1.46,-1.18,.31,-.8,.12);
    c.bezierCurveTo(-1.39,-.69,-.44,-1.17,-.06,-.68);
    c.bezierCurveTo(.47,-1.31,1.31,-.57,.72,0);
    c.fillStyle='#fff2bf';c.strokeStyle='#c77a34';c.lineWidth=.25;c.fill();c.stroke();
    dot(c,.13,.06,.29,'#e49e39',.83);c.restore();
  }
  // Treat the short side as 100 units. Round objects remain round whether
  // the pair is standing, sharing a table or sitting in a wide car.
  function miniature(c,id,t,w,h){
    if(!(w>0&&h>0&&Number.isFinite(t)))return;
    const bg=backdrops.get(c);
    const inScene=bg?.id===+id&&bg.t===t;
    if(inScene)backdrops.delete(c);
    c.save();
    try{
      const k=min(w,h)/100,W=w/k,H=h/k;
      c.scale(k,k);c.lineCap='round';c.lineJoin='round';
      c.beginPath();c.rect(0,0,W,H);c.clip();
      const elapsed=t;
      t+=R(+id*4)*6;
      switch(+id){
        case 1:
          if(inScene)break;
          petals(c,t,4,3,.15*W,.64*H,4,SPRING,3.8,8);
          petals(c,t+1,.83*W,4,.12*W,.58*H,3,SPRING,3.25,-3);break;
        case 2:
          glint(c,.17*W,.69*H,7.65,t,.36);
          glint(c,.72*W,.62*H,6.7,t,.78);
          if(!inScene)drift(c,t,.87*W,.62*H,.12*W,.3*H,5,.77,'#ca9554');break;
        case 3:
          steam(c,.315*W,.5*H,17,t,.52,1.55);steam(c,.7*W,.5*H,19,t,2.6,1.59);
          if(!inScene)toast(c,.824*W,.11*H,t+.34,'#d96230',3.55);break;
        case 4:
          if(!inScene)nodes(c,t,W*.103,H*.145,1.34,'#dd915e','#739f86');break;
        case 5:
          glint(c,W*.21,H*.286,7.3,t,.2,GOLD);glint(c,W*.163,H*.32,5.2,t,.33,WHITE);
          if(!inScene)drift(c,t,.059*W,.13*H,.12*W,.18*H,6,.87,'#b37530');break;
        case 6:
          if(inScene)break;
          toast(c,.506*W,.205*H,t,PEACH,3.24);
          drift(c,t,W*.06,H*.11,W*.1,H*.45,6,1.15,'#daa128');
          drift(c,t+1.5,W*.86,H*.13,W*.09,H*.31,5,1.15,'#daa128');break;
        case 7:{
          // Saucers stay on the table while the cups are raised.
          const steamWeight=1.35*(1-pulse((elapsed-.31)/2.89));
          steam(c,W*.41,H*.436,14,t,.43,steamWeight);
          steam(c,W*.61,H*.422,13,t,2.1,steamWeight);
          if(!inScene)petals(c,t,W*.84,H*.03,W*.1,H*.47,3,SPRING,2.78,4);
          break;
        }
        case 8:
          if(inScene)break;
          petals(c,t,4,0,.08*W,H*.78,4,BRIDE,3.29,5);
          note(c,t,W*.862,H*.325,3.46,.8,'#ac6641');
          note(c,t,W*.903,H*.39,3.02,.36,'#c38a47');break;
        case 9:
          if(inScene){glint(c,W*.51,H*.27,5,t,.25);break;}
          bubble(c,t,W*.89,H*.43,3.9,.36);bubble(c,t,W*.92,H*.39,1.9,.62);
          bubble(c,t,W*.07,H*.36,2.8,.87);glint(c,W*.51,H*.31,6,t,.25);break;
        case 10:
          if(!inScene)snow(c,t,W*.012,0,W*.94,H*.48,11,1.37);
          steam(c,W*.29,H*.664,21,t,.3,1.8);
          steam(c,W*.71,H*.66,18,t,.5,1.65);break;
        case 11:
          glow(c,W*.50,H*.85,17,'#ff9f18',.35+.27*shimmer(t));
          ember(c,t,W*.5,H*.85,8,H*.27,7,.56,'#ffac35');
          if(!inScene)glint(c,W*.86,H*.1,5.3,t,.29);break;
        case 12:
          rain(c,t,3,0,W-2,H*.8,14,.77,.87);
          for(const x of [.106,.89]){
            glow(c,x*W,.688*H,11,PEACH,.23+.1*sin(1.84*t));
            glint(c,x*W,.688*H,6.5,t,.32,'#fff2ac');
          }
          break;
        case 13:
          glow(c,.26*W,.534*H,10,'#ffca69',.15+.27*shimmer(t));
          glint(c,.18*W,.413*H,6.8,t,.24);glint(c,.79*W,.42*H,5.8,t,.58);
          steam(c,.53*W,.49*H,15,t,.26,1.31);break;
        case 14:
          if(inScene)break;
          balloon(c,W*.928,H*.099,t,5.2,'#ed8665',.4);
          balloon(c,W*.841,H*.071,t,4.6,'#87b9b0',1.83);break;
        case 15:
          glint(c,W*.472,H*.515,6.4,t,.35);glint(c,W*.603,H*.538,4.98,t,.48);
          if(!inScene)toast(c,W*.889,H*.134,t+.29,'#d8a667',2.75);break;
        case 16:
          steam(c,W*.363,H*.43,21,t,.55,1.74);
          steam(c,W*.669,H*.43,20,t,2.45,1.82);
          if(!inScene)petals(c,t,.83*W,0,.11*W,H*.38,3,AUTUMN,3.45,4,true);break;
        case 17:
          if(!inScene)snow(c,t,4,0,W*.94,H*.76,11,1.25);
          glint(c,W*.765,H*.137,7.24,t,.16,GOLD);
          for(let i=0;i<6;i++){
            const x=(.75+sin(i*3.84)*(.05+.018*i))*W,y=(.25+i*.108)*H;
            sparkle(c,x,y,5.8,pulse(t*.53+R(i+90))**3,'#fff1b5');
          }
          break;
        case 18:
          if(inScene)break;
          kernel(c,t,.293*W,H*.443,2.4,.31);kernel(c,t,.352*W,H*.444,1.9,.24);
          glint(c,.124*W,.149*H,5,t,.47);break;
        case 19:
          steam(c,W*.43,H*.459,21,t,.86,1.79);
          steam(c,W*.57,H*.448,17,t,2.6,1.63);
          if(!inScene)toast(c,W*.906,H*.145,t+.61,'#cf7234',2.97);break;
        case 20:
          if(inScene){glint(c,W*.425,H*.84,4.88,t,.84);break;}
          bubble(c,t,.077*W,.39*H,4.6,.44);bubble(c,t,.13*W,.42*H,2.7,.78);
          bubble(c,t,.91*W,.34*H,3.45,.12);break;
        case 21:
          glint(c,.889*W,.14*H,6.9,t,.6,'#ffe0a1');
          if(!inScene)drift(c,t,W*.77,H*.04,W*.17,H*.29,6,.83,'#e1ac60');break;
      }
    }finally{c.restore();}
  }
  // Scenery is drawn between a full-bleed background and its actors. The
  // coordinates below refer to a single 3:2 picture from each triptych.
  function reflected(c,x,y,width,height,a,color){
    c.save();c.translate(x,y);c.scale(width,height);
    glow(c,0,0,1,color,a);c.restore();
  }
  function pinlights(c,t,positions,size,period=4){
    for(let i=0;i<positions.length;i+=2){
      const x=positions[i],y=positions[i+1];
      const s=.16+.84*pulse(t/period+R(i+17))**1.45;
      glow(c,x,y,size*(.66+.36*s),GOLD,.48*s);dot(c,x,y,size*.135,WHITE,.81*s);
    }
  }
  function rooftop(c,t){
    rain(c,t,0,5,530,322,124,1.05,.53);
    rain(c,t,9,4,524,119,29,.68,.42);
    // Ripples shorten as the eye approaches the horizon.
    const a=c.globalAlpha;
    for(let i=0;i<32;i++){
      const u=mod(t*(.49+.64*R(i+41))+R(i+12)),rel=R(i+30);
      const x=13+R(i+58)*486,y=164+rel*174;
      const radius=(5+15*rel)*u;
      c.globalAlpha=a*.52*min(1,8*u)*(1-u);
      c.lineWidth=.32+.52*rel;c.strokeStyle=i%2?'#e5f4fe':'#ffefd2';
      c.beginPath();c.ellipse(x,y,radius,radius*(.1+.09*rel),0,0,TAU);
      if(u>.39){
        c.moveTo(x+radius*.59,y);c.ellipse(x,y,radius*.59,radius*.09,0,0,TAU);
      }
      c.stroke();
    }
    c.globalAlpha=a;
    pinlights(c,t,[38,98,81,130,148,124,258,124,391,124,475,54],14,5);
    for(const x of [42,151,260,392,477]){
      reflected(c,x,213,16,86,.06+.105*shimmer(t*.5,x),GOLD);
      water(c,t+x,x-11,151,22,130,7,.79,'#fff2c1');
    }
    glow(c,341,36,8,'#ff7363',.76*pulse(.55*t)**5);
  }
  function lake(c,t){
    glow(c,88,42,23,'#fff5bd',.11+.08*sin(t));
    for(let i=0;i<13;i++){
      const x=56+R(i+25)*199,y=7+R(i+14)*56;
      sparkle(c,x,y,4,pulse(t*(.26+R(i+7)*.1)+R(i))**4,'#f5f7ff');
    }
    water(c,t,41,114,164,26,23,.77,'#d7ecff');
    water(c,t+.4,83,113,28,50,18,.94,'#fff2c1');
    pinlights(c,t,[354,109,369,100,385,85,401,71,417,56,433,34,446,56,458,70,477,82,498,88],9,4.3);
    lamp(c,463,136,27,t*.62);
    reflected(c,442,177,78,15,.08+.083*shimmer(t*.72),HONEY);
  }
  function fireplace(c,t){
    pinlights(c,t,[8,58,25,62,39,73,64,68,87,76,127,76,156,96],7.9,3.2);
    lamp(c,100,56,21,t);lamp(c,116,53,17,t*.8);lamp(c,142,135,14,t*.97);
    glow(c,59,171,51,'#ff9233',.17+.3*shimmer(t*1.49));
    glow(c,58,176,17,WHITE,.24+.38*shimmer(t*1.5,1));
    ember(c,t*.6,60,176,38,34,6,.47,'#ffcd64');
    reflected(c,51,221,53,21,.1+.19*shimmer(t*1.2),HONEY);
    c.save();c.beginPath();
    c.moveTo(254,0);c.lineTo(453,0);c.lineTo(481,151);c.lineTo(238,151);c.closePath();c.clip();
    snow(c,t,238,0,242,153,53,1.45);
    c.restore();
  }
  function film(c,t){
    const flicker=.46+.23*sin(7.72*t)+.11*sin(16.3*t)+.19*cos(3.9*t);
    const pool=.08+.04*cos(t*1.31);
    c.save();c.translate(256,30);
    for(let j=-2;j<=2;j++){
      c.save();c.rotate(j*.45+.014*sin(.93*t+j));
      const g=c.createLinearGradient(0,0,0,215);
      g.addColorStop(0,'#edf7ffab');g.addColorStop(.24,'#a7ccffa6');
      g.addColorStop(1,'#6597fa00');
      c.fillStyle=g;c.globalAlpha*=pool+flicker*.05;
      c.beginPath();c.moveTo(-4,0);c.lineTo(-54,215);c.lineTo(54,215);c.lineTo(4,0);c.fill();c.restore();
    }
    c.restore();
    glow(c,257,31,73,'#80baff',.26+.23*flicker);
    glow(c,257,31,16,'#ffffff',.26+.47*flicker);
    for(const x of [38,93,418,474])lamp(c,x,x===38||x===474?37:47,26,t*.21,x);
    drift(c,t,132,31,249,115,38,.69,'#daeeff');
  }
  function scenery(c,id,t,w,h){
    if(!(w>0&&h>0&&Number.isFinite(t)))return;
    backdrops.set(c,{id:+id,t});
    c.save();
    try{
      c.scale(w/512,h/341.333333333);
      c.beginPath();c.rect(0,0,512,341.333333333);c.clip();
      c.lineCap='round';c.lineJoin='round';
      switch(+id){
        case 1:
          petals(c,t,4,-14,86,335,16,SPRING,5.77,95);
          petals(c,t+.68,150,-10,234,332,11,SPRING,5.23,128);
          windowSun(c,t,63,0,121,281);
          break;
        case 2:
          glow(c,406,67,71,'#ffd67c',.2+.081*sin(.96*t));
          glow(c,406,67,19,'#fff6c8',.25+.13*sin(1.1*t));
          birds(c,t,246,35,216,5.78,3,'#764939',13.25);
          petals(c,t,6,0,55,181,4,AUTUMN,4.1,66,true);
          break;
        case 3:
          lamp(c,34,35,27,t*.39);lamp(c,103,41,23,t*.45,3);
          windowSun(c,t,129+9*sin(.61*t),18,80,248);
          reflected(c,390,216,139,24,.107+.068*sin(.74*t),WHITE);
          drift(c,t,72,33,82,184,14,.83);
          drift(c,t+1,378,43,101,164,12,.83);
          break;
        case 4:
          lamp(c,60,124,35,t*.42);
          reflected(c,65,223,48,11,.11+.09*shimmer(t*.29),GOLD);
          for(const left of [359,462]){
            for(let j=0;j<6;j++){
              const x=left+j*5.6,y=145+5*sin(j*4.47),a=pulse(t*.42-.116*j)**4;
              glow(c,x,y,6,'#aeecff',a*.77);dot(c,x,y,1.4,'#e7ffff',a);
            }
          }
          pinlights(c,t,[455,69,446,89,435,92,474,90,299,92,279,91],4.9,4.5);
          break;
        case 5:
          lamp(c,108,32,29,t*.39);glint(c,98,102,8,t,.28);
          glint(c,53,74,6.54,t,.65);glint(c,408,144,6.21,t,.84);
          windowSun(c,t,161,0,80,231);
          drift(c,t,61,25,99,186,17,.82,WHITE);
          break;
        case 6:
          water(c,t,43,150,459,44,37,.95,'#fff4dc');
          water(c,t+.5,387,149,110,60,22,.74,'#ffe4b6');
          pinlights(c,t,[43,140,66,139,87,139,110,138,336,137,360,137,396,135,424,135,454,135,482,136],6.1);
          drift(c,t,23,183,76,95,7,.99,GOLD);
          drift(c,t+2,415,189,75,69,7,1.01,GOLD);
          break;
        case 7:
          birds(c,t,262,44,206,4.64,3,'#5c6769',10.5);
          petals(c,t,11,0,104,276,9,SPRING,4.78,41);
          petals(c,t+1,440,147,54,168,6,SPRING,4.4,-40);
          windowSun(c,t,82+7*sin(t*.83),11,108,225);
          break;
        case 8:
          glow(c,273,113,78,'#ffda7f',.2+.12*sin(t));
          glow(c,273,113,19,'#fff9d6',.38+.18*sin(1.3*t));
          for(let j=0;j<5;j++){
            const x=[10,55,68,101,131][j],y=[206,199,197,190,182][j];
            lamp(c,x,y,17,t*.67,j);lamp(c,512-x,y,17,t*.69,3*j);
          }
          petals(c,t,22,0,107,301,12,BRIDE,4.7,38);
          petals(c,t+1,377,0,109,306,12,BRIDE,4.78,-44);
          drift(c,t,167,21,173,175,15,1);
          break;
        case 9:
          c.save();c.beginPath();c.moveTo(168,157);c.lineTo(512,163);
          c.lineTo(512,272);c.lineTo(170,170);c.closePath();c.clip();
          water(c,t,189,160,321,89,64,1,'#effeff');
          water(c,t+.71,395,172,112,86,34,.98,'#ffffff');
          c.restore();
          petals(c,t,0,4,75,150,4,SUMMER,4.26,24,true);
          break;
        case 10:
          c.save();c.beginPath();c.rect(271,0,40,161);c.rect(318,0,134,165);
          c.rect(458,0,30,163);c.clip();
          snow(c,t,268,0,227,145,63,1.32);
          steam(c,391,151,64,t,1.31,1.74);steam(c,412,149,88,t,2.22,2.24);
          steam(c,425,152,84,t,3.9,1.82);
          water(c,t,376,141,100,22,17,.7,'#e8f6ff');c.restore();
          lamp(c,62,120,40,t*.76);lamp(c,345,113,23,t*.83);lamp(c,478,113,21,t*.93);
          break;
        case 11:lake(c,t);break;
        case 12:rooftop(c,t);break;
        case 13:
          water(c,t,117,139,296,23,44,.78,'#ffefca');
          lamp(c,42,69,35,t*.34);lamp(c,88,38,33,t*.34,2);
          lamp(c,67,95,22,t*.45);lamp(c,474,149,16,t*.89);
          pinlights(c,t,[63,111,69,108,75,111,466,111,473,107,480,112],9,1.49);
          reflected(c,62,254,14,66,.13+.085*sin(1.37*t),GOLD);
          reflected(c,469,272,14,66,.13+.085*sin(1.4*t),GOLD);
          glow(c,376,72,6.3,'#ffb9ae',.8*pulse(.52*t)**5);
          break;
        case 14:
          for(let j=0;j<41;j++){
            const a=TAU*j/41,x=272+73*cos(a),y=77+73*sin(a);
            const l=pulse(4*j/41-.41*t)**4;
            glow(c,x,y,6,'#fff5b6',l*.88);dot(c,x,y,1.29,WHITE,l);
          }
          pinlights(c,t,[403,115,414,113,424,112,433,111,446,111,463,110,475,111,485,110,497,110,508,110],6,2.3);
          petals(c,t,9,11,47,216,5,SUMMER,4.65,31,true);
          glint(c,477,30,8,t,.17);
          break;
        case 15:
          lamp(c,119,47,49,t*.31);lamp(c,165,68,29,t*.27);
          lamp(c,47,164,24,t*.68);lamp(c,9,166,19,t*.63);
          glow(c,454,96,17,'#ffe7a7',pulse(.38*t)**4*.92);
          glow(c,456,30,25,'#fff6c5',.19+.113*sin(t*1.7));
          water(c,t,295,119,188,32,23,.82,'#bce7ff');
          water(c,t,445,133,19,25,11,.85);
          reflected(c,101,234,31,57,.18+.075*shimmer(.36*t),GOLD);
          break;
        case 16:
          c.save();c.beginPath();c.rect(144,0,117,163);c.rect(278,0,234,164);c.clip();
          petals(c,t,145,0,348,165,25,AUTUMN,4.56,44,true);c.restore();
          windowSun(c,t,141+9*sin(.6*t),38,78,218);
          reflected(c,416,255,94,36,.1+.062*sin(.81*t),WHITE);
          break;
        case 17:fireplace(c,t);break;
        case 18:film(c,t);break;
        case 19:
          water(c,t,313,105,91,46,23,.84,'#ffffff');
          water(c,t,410,136,94,23,15,.79,'#fffaf2');
          birds(c,t,331,33,115,4.59,2,'#435b65',8.21);
          lamp(c,51,33,22,t*.45);lamp(c,202,35,18,t*.34);
          windowSun(c,t,384+11*sin(.58*t),88,93,233);
          reflected(c,441,253,65,19,.08+.064*cos(.93*t),WHITE);
          break;
        case 20:
          pinlights(c,t,[88,64,117,70,137,52,168,38,197,54,263,31,337,31,442,86,482,76],12,3.54);
          glow(c,456,106,55,GOLD,.15+.079*sin(1.38*t));
          reflected(c,444,230,17,93,.11+.085*sin(1.38*t),GOLD);
          reflected(c,120,189,13,58,.13+.084*cos(1.17*t),GOLD);
          steam(c,448,177,83,t,.34,.92);steam(c,474,179,69,t,2.4,1.14);
          petals(c,t,7,8,71,158,6,SPRING,3.81,21);
          break;
        case 21:
          windowSun(c,t,130+9*sin(.72*t),0,123,283);
          drift(c,t,45,47,135,176,21,.89);
          drift(c,t+.42,296,42,57,182,16,.86);
          glint(c,355,70,6.45,t,.55);glint(c,414,227,6.75,t,.31);
          reflected(c,85,235,46,21,.13+.085*sin(t*.82),WHITE);
          break;
      }
    }finally{c.restore();}
  }
  window.StoryAir={painting,miniature,scenery};
})();
