// PingPongLight cosmetics: the single source of truth for every cosmetic item, plus the canvas drawing code for them.
// Runs in the browser (window.PPLC) and in node via vm (globalThis.PPLC): nothing here touches the DOM at load time.
// Drawing code comes from docs/design/cosmetics-catalog.html (v15), kept as close to the original as possible.
(typeof window!=='undefined'?window:globalThis).PPLC=(()=>{'use strict';
// language helpers: in the browser they are the globals of i18n.js; in node (vm) there is no translation, the Chinese is returned as is
const GL=typeof window!=='undefined'?window:globalThis,I18=GL.PPLI18N||null;
const TX=GL.TX||((s,p)=>{s=String(s);const a=s.lastIndexOf('@@');if(a>=0)s=s.slice(0,a);return p?s.replace(/\{(\w+)\}/g,(m,k)=>k in p?p[k]:m):s});
const TXA=GL.TXA||(a=>a.map(s=>TX(s))),TXO=GL.TXO||(o=>{const r={};for(const k in o)r[k]=TX(o[k]);return r});
const FF=I18?I18.font:'"Noto Sans TC",sans-serif';   // canvas font family (Japanese needs Japanese glyph shapes)
if(typeof CanvasRenderingContext2D!=='undefined'&&!CanvasRenderingContext2D.prototype.roundRect)CanvasRenderingContext2D.prototype.roundRect=function(x,y,w,h,r){r=Math.min(r||0,w/2,h/2);this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath()};
const TAU=Math.PI*2,rnd=(a,b)=>a+Math.random()*(b-a);
const hexA=(h,a)=>{const n=parseInt(h.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`};
// ---------- backgrounds ----------
const STARS=Array.from({length:70},()=>[Math.random(),Math.random(),Math.random()]);
const SR=(seed,n)=>{let s=seed;const R=()=>(s=(s*16807)%2147483647)/2147483647;return Array.from({length:n},()=>[R(),R(),R(),R()])};
const RS={a:SR(11,90),b:SR(23,60),c:SR(37,40),d:SR(53,30)};
const vg=(x,w,h,stops)=>{const g=x.createLinearGradient(0,0,0,h);stops.forEach(([o,c])=>g.addColorStop(o,c));x.fillStyle=g;x.fillRect(0,0,w,h)};
const twinkle=(x,w,h,t,list,yMax,col)=>{for(const[a,b,c,d]of list){const al=.25+.55*Math.abs(Math.sin(t*(.6+d*1.5)+c*9));x.fillStyle=hexA(col||'#dfe8ff',al);x.beginPath();x.arc(a*w,b*h*(yMax||1),.4+c*1.1,0,TAU);x.fill();
 if(c>.93){x.strokeStyle=hexA(col||'#dfe8ff',al*.7);x.lineWidth=.5;x.beginPath();x.moveTo(a*w-4,b*h*(yMax||1));x.lineTo(a*w+4,b*h*(yMax||1));x.moveTo(a*w,b*h*(yMax||1)-4);x.lineTo(a*w,b*h*(yMax||1)+4);x.stroke()}}};
const ridge=(x,w,h,base,amp,f,ph,col)=>{x.fillStyle=col;x.beginPath();x.moveTo(0,h);for(let i=0;i<=60;i++){const u=i/60;x.lineTo(u*w,h*(base-amp*(.55*Math.sin(u*f+ph)+.3*Math.sin(u*f*2.3+ph*1.7)+.15*Math.sin(u*f*5.1))))}x.lineTo(w,h);x.fill()};
const pine=(x,px,py,s,col)=>{x.fillStyle=col;for(let k=0;k<3;k++){x.beginPath();x.moveTo(px,py-s*(1-k*.28)-s*.3);x.lineTo(px-s*(.32+k*.1),py-s*(.45-k*.28));x.lineTo(px+s*(.32+k*.1),py-s*(.45-k*.28));x.fill()}x.fillRect(px-s*.05,py-s*.2,s*.1,s*.2)};
const BG={
 // same as the game's paintBG: deep radial base + fixed stars (the song-hue tint is added for every background in step())
 stars(x,w,h,t){const g=x.createRadialGradient(w/2,h*.5,0,w/2,h*.5,Math.max(w,h)*.8);g.addColorStop(0,'#10173a');g.addColorStop(1,'#04050d');x.fillStyle=g;x.fillRect(0,0,w,h);
  x.fillStyle='#cfe0ff';for(const[a,b,c]of STARS){x.globalAlpha=.3+.3*((c*7)%1);x.beginPath();x.arc(a*w,b*h,c*1.4+.3,0,TAU);x.fill()}x.globalAlpha=1},
 // aurora: curtains made of vertical rays, snowy ridge, a still lake mirroring the light
 aurora(x,w,h,t){vg(x,w,h,[[0,'#01040c'],[.6,'#04122a'],[1,'#061a2e']]);twinkle(x,w,h,t,RS.a,.6);
  x.save();x.globalCompositeOperation='lighter';[['#5dffb0',.2,0],['#3fd8ff',.27,2],['#b48cff',.33,4]].forEach(([c,y0,k])=>{for(let i=0;i<70;i++){const u=i/70,px=u*w,py=h*(y0+.07*Math.sin(u*5+t*.5+k)+.03*Math.sin(u*13-t*.9)),len=h*(.16+.1*Math.sin(u*9+t*.7+k)),al=.1+.14*Math.max(0,Math.sin(u*17+t*1.3+k));
   const g=x.createLinearGradient(0,py-len,0,py+h*.05);g.addColorStop(0,hexA(c,0));g.addColorStop(.8,hexA(c,al));g.addColorStop(1,hexA(c,0));x.fillStyle=g;x.fillRect(px,py-len,w/70+.6,len+h*.05)}});x.restore();
  ridge(x,w,h,.8,.12,6,1,'#0a1426');ridge(x,w,h,.84,.06,11,3,'#050b16');
  x.fillStyle='rgba(8,20,40,.9)';x.fillRect(0,h*.86,w,h*.14);x.save();x.globalCompositeOperation='lighter';
  for(let i=0;i<10;i++){const yy=h*(.875+i*.012),c=['#5dffb0','#3fd8ff','#b48cff'][i%3];x.strokeStyle=hexA(c,.12-.008*i);x.lineWidth=1;x.beginPath();x.moveTo(w*(.1+.05*Math.sin(t+i)),yy);x.lineTo(w*(.9-.05*Math.cos(t*.8+i)),yy);x.stroke()}x.restore()},
 // neon city: retro striped sun, two skyline layers, blinking neon signs, scrolling perspective floor
 city(x,w,h,t){vg(x,w,h,[[0,'#0d0322'],[.55,'#3a0b4a'],[.75,'#5a1450']]);twinkle(x,w,h,t,RS.c,.4,'#ffd1f0');
  const sy=h*.6,sr=h*.3,g=x.createLinearGradient(0,sy-sr,0,sy);g.addColorStop(0,'#ffd36b');g.addColorStop(1,'#ff4f8f');x.save();x.beginPath();x.arc(w*.5,sy,sr,Math.PI,0);x.clip();x.fillStyle=g;x.fillRect(w*.5-sr,sy-sr,sr*2,sr);
  // stripes drift slowly downward in a seamless loop: each one is born at zero thickness near the top of the sun,
  // thickens and spreads out as it falls, then slides past the horizon clip before its phase wraps back to the top
  x.fillStyle='#3a0b4a';{const N=7,SP=.035;for(let k=0;k<N;k++){const u=(((k/N-t*SP)%1)+1)%1,th=sr*.075*Math.pow(1-u,1.6),yy=sy+sr*.08-sr*.66*Math.pow(u,1.25);if(th>.25)x.fillRect(w*.5-sr,yy,sr*2,th)}}x.restore();
  const sky=(seed,base,col,win)=>{let bx=0,s=seed;while(bx<w){s=(s*9301+49297)%233280;const bw=w*(.035+s/233280*.05),bh=h*(.08+((s*7)%100)/100*base);x.fillStyle=col;x.fillRect(bx,h*.74-bh,bw,bh);
   if(win)for(let yy=h*.74-bh+4;yy<h*.72;yy+=5)for(let xx=bx+2;xx<bx+bw-2;xx+=4)if(((xx*13+yy*7)|0)%9<2){x.fillStyle=`rgba(255,200,240,${.35+.3*Math.sin(t*2+xx)})`;x.fillRect(xx,yy,1.6,1.6)}
   if(win&&s%5===0){const on=Math.sin(t*3+s)>-.3;x.fillStyle=on?['#ff4f8f','#3fd8ff','#ffd36b'][s%3]:'#2a0b3a';x.shadowColor=x.fillStyle;x.shadowBlur=on?8:0;x.fillRect(bx+bw*.2,h*.74-bh-6,bw*.6,3);x.shadowBlur=0}bx+=bw+1}};
  sky(3,.3,'#2a0a3e',0);sky(7,.42,'#12031f',1);
  x.fillStyle='#0b0216';x.fillRect(0,h*.74,w,h*.26);x.strokeStyle='rgba(255,79,143,.55)';x.lineWidth=1;
  for(let i=0;i<9;i++){const f=((i+(t*1.2)%1)/9),yy=h*.74+f*f*h*.26;x.globalAlpha=.3+.7*f;x.beginPath();x.moveTo(0,yy);x.lineTo(w,yy);x.stroke()}x.globalAlpha=1;
  for(let i=-12;i<=12;i++){x.beginPath();x.moveTo(w/2+i*6,h*.74);x.lineTo(w/2+i*55,h);x.stroke()}},
 // ink night: dark paper, layered pale mountains, pines, a moored boat, mist, birds, a red seal
 paper(x,w,h,t){vg(x,w,h,[[0,'#0d1016'],[1,'#1a1e27']]);x.fillStyle='rgba(235,228,210,.035)';for(const[a,b,c]of STARS)x.fillRect(a*w,b*h,4*c+1,.6);
  x.fillStyle='rgba(240,232,210,.75)';x.beginPath();x.arc(w*.78,h*.22,h*.075,0,TAU);x.fill();const mg=x.createRadialGradient(w*.78,h*.22,0,w*.78,h*.22,h*.25);mg.addColorStop(0,'rgba(240,232,210,.15)');mg.addColorStop(1,'rgba(240,232,210,0)');x.fillStyle=mg;x.fillRect(0,0,w,h);
  ridge(x,w,h,.52,.18,5,.4,'rgba(150,160,180,.12)');ridge(x,w,h,.64,.14,8,1.1,'rgba(120,130,150,.17)');
  x.fillStyle='rgba(220,225,235,.05)';for(let i=0;i<4;i++){x.beginPath();x.ellipse(((t*5+i*110)%(w+200))-100,h*(.6+i*.05),80,5,0,0,TAU);x.fill()}
  ridge(x,w,h,.76,.08,13,2.2,'rgba(55,62,78,.7)');for(let i=0;i<7;i++)pine(x,w*(.04+i*.035),h*(.78+(i%2)*.02),h*(.11+(i%3)*.02),'rgba(30,34,44,.95)');
  x.strokeStyle='rgba(232,224,204,.15)';x.lineWidth=.6;for(let i=0;i<4;i++){x.beginPath();x.moveTo(w*.35,h*(.86+i*.03));x.lineTo(w*.95,h*(.86+i*.03));x.stroke()}
  const bx=w*.62+Math.sin(t*.6)*3,by=h*.87;x.fillStyle='rgba(30,34,44,.95)';x.beginPath();x.moveTo(bx-18,by);x.quadraticCurveTo(bx,by+6,bx+18,by);x.lineTo(bx+12,by+3);x.lineTo(bx-12,by+3);x.fill();x.fillRect(bx-.5,by-16,1,16);
  x.strokeStyle='rgba(30,34,44,.7)';x.lineWidth=.9;for(let i=0;i<3;i++){const px=((t*14+i*24)%(w+60))-30,py=h*(.3+i*.04)+Math.sin(t*3+i)*2,wg=Math.sin(t*9+i)*2.5;x.beginPath();x.moveTo(px-4,py-wg);x.lineTo(px,py);x.lineTo(px+4,py-wg);x.stroke()}
  x.fillStyle='rgba(190,40,40,.75)';x.fillRect(w-22,h-30,9,12)},
 // sakura night: haloed moon, far hills, a blossoming branch, petals falling and resting
 sakura(x,w,h,t){vg(x,w,h,[[0,'#120822'],[.7,'#2e1236'],[1,'#3b1838']]);twinkle(x,w,h,t,RS.c,.5,'#ffe0f0');
  const mg=x.createRadialGradient(w*.82,h*.24,0,w*.82,h*.24,h*.35);mg.addColorStop(0,'rgba(255,230,240,.25)');mg.addColorStop(1,'rgba(255,230,240,0)');x.fillStyle=mg;x.fillRect(0,0,w,h);x.fillStyle='rgba(255,244,230,.9)';x.beginPath();x.arc(w*.82,h*.24,h*.1,0,TAU);x.fill();
  ridge(x,w,h,.8,.08,6,2,'#22102c');ridge(x,w,h,.88,.05,10,4,'#160a1e');
  x.strokeStyle='#0e0612';x.lineCap='round';[[0,h*.14,w*.18,h*.2,w*.36,h*.1,5],[w*.12,h*.18,w*.18,h*.3,w*.26,h*.34,3],[w*.24,h*.15,w*.3,h*.05,w*.34,h*.02,2.5]].forEach(([a,b,c,d,e,f,lw])=>{x.lineWidth=lw;x.beginPath();x.moveTo(a,b);x.quadraticCurveTo(c,d,e,f);x.stroke()});
  for(const[a,b,c]of RS.d){const px=w*(.04+a*.34),py=h*(.04+b*.3);x.fillStyle=`rgba(255,${160+c*60|0},${200+c*30|0},.85)`;x.beginPath();x.arc(px,py,1.8+c*2.2,0,TAU);x.fill()}
  for(let i=0;i<18;i++){const px=(i*53+t*(12+i%3*4))%w,py=(i*37+t*(12+i%4*5))%h;petal(x,px,py,2.6,t*2+i,'rgba(255,170,210,.75)')}
  for(let i=0;i<10;i++)petal(x,(i*41)%w,h*.94+(i%3)*2,2.2,i,'rgba(255,170,210,.35)')},
 // deep sea: rippling bright surface, light shafts, reef silhouettes, branching corals, a gliding manta, a school of fish, glowing jellyfish, kelp, marine snow
 sea(x,w,h,t){vg(x,w,h,[[0,'#0a5a78'],[.12,'#05405a'],[.55,'#03203a'],[1,'#010a16']]);x.save();x.globalCompositeOperation='lighter';
  x.strokeStyle='rgba(190,250,255,.35)';x.lineWidth=1.2;x.beginPath();for(let i=0;i<=40;i++){const u=i/40;x.lineTo(u*w,h*.035+Math.sin(u*22+t*2)*1.5+Math.sin(u*9-t)*1.5)}x.stroke();
  for(let i=0;i<6;i++){const sx=w*(.05+i*.17)+Math.sin(t*.5+i)*12;const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(140,230,255,.13)');g.addColorStop(1,'rgba(140,230,255,0)');x.fillStyle=g;x.beginPath();x.moveTo(sx,0);x.lineTo(sx+22,0);x.lineTo(sx+75,h);x.lineTo(sx+20,h);x.fill()}
  x.strokeStyle='rgba(160,240,255,.08)';x.lineWidth=1;for(let k=0;k<5;k++){x.beginPath();for(let i=0;i<=40;i++){const u=i/40;x.lineTo(u*w,h*(.06+k*.035)+Math.sin(u*18+t*1.5+k*2)*3)}x.stroke()}x.restore();
  ridge(x,w,h,.78,.1,6,1.3,'rgba(3,30,46,.85)');
  {const mx=((t*14)%(w+160))-80,my=h*.4+Math.sin(t*.7)*8,fl=Math.sin(t*2.2)*6;x.fillStyle='rgba(3,22,38,.9)';x.beginPath();x.moveTo(mx+22,my);x.quadraticCurveTo(mx+6,my-4,mx-4,my-20-fl);x.quadraticCurveTo(mx-6,my-6,mx-18,my);x.quadraticCurveTo(mx-6,my+6,mx-4,my+20+fl);x.quadraticCurveTo(mx+6,my+4,mx+22,my);x.fill();
   x.strokeStyle='rgba(3,22,38,.9)';x.lineWidth=1;x.beginPath();x.moveTo(mx-18,my);x.lineTo(mx-40,my+Math.sin(t*3)*3);x.stroke();x.fillStyle='rgba(140,220,255,.25)';[[-4,-10],[-4,10]].forEach(([a,b])=>{x.beginPath();x.arc(mx+a,my+b*.6,1,0,TAU);x.fill()})}
  {const cx=((t*20)%(w+220))-60,cy=h*.62;for(let i=0;i<22;i++){const u=i/22,fx=cx-u*110+Math.sin(i*2.3)*6,fy=cy+Math.sin(u*7+t*2)*10+((i*7)%5-2)*3;x.fillStyle=`rgba(150,230,255,${.35+.3*Math.abs(Math.sin(t*3+i))})`;x.beginPath();x.ellipse(fx,fy,3.2,1.2,0,0,TAU);x.fill();x.beginPath();x.moveTo(fx-2.6,fy);x.lineTo(fx-5,fy-1.6);x.lineTo(fx-5,fy+1.6);x.fill()}}
  [[.8,.26,'#ff8fd1'],[.2,.22,'#c9b6ff'],[.55,.18,'#7cf0ff']].forEach(([a,c,col],k)=>{const pu=Math.sin(t*2.4+k*2),jx=w*a+Math.sin(t*.4+k)*10,jy=h*c+Math.sin(t*.6+k)*6-pu*2,bw=6+pu*1.1,bh=5-pu*.7;glow(x,jx,jy,6,col);
   x.fillStyle=hexA(col,.55);x.beginPath();x.ellipse(jx,jy,bw,bh,0,Math.PI,0);x.fill();x.strokeStyle=hexA(col,.5);x.lineWidth=.8;for(let m=0;m<4;m++){const sx=jx-bw*.7+m*bw*.47;x.beginPath();x.moveTo(sx,jy);for(let q=1;q<=6;q++)x.lineTo(sx+Math.sin(t*3+q+m)*1.5,jy+q*2.2);x.stroke()}});
  ridge(x,w,h,.88,.05,11,.4,'rgba(2,18,30,.95)');
  x.lineCap='round';const br=(px,py,a,L,d,c)=>{const ex=px+Math.cos(a)*L,ey=py+Math.sin(a)*L;x.strokeStyle=c;x.lineWidth=d*.8+.6;x.beginPath();x.moveTo(px,py);x.lineTo(ex,ey);x.stroke();if(d>0){br(ex,ey,a-.45+Math.sin(t*.8+d)*.06,L*.72,d-1,c);br(ex,ey,a+.4+Math.sin(t*.8+d+1)*.06,L*.72,d-1,c)}};
  br(w*.3,h*.95,-Math.PI/2,h*.08,3,'rgba(255,111,149,.6)');br(w*.66,h*.95,-Math.PI/2-.2,h*.065,3,'rgba(255,184,107,.55)');br(w*.74,h*.96,-Math.PI/2+.3,h*.05,2,'rgba(201,182,255,.5)');
  x.fillStyle='rgba(130,90,150,.6)';x.beginPath();x.ellipse(w*.47,h*.95,14,8,0,Math.PI,0);x.fill();x.strokeStyle='rgba(200,160,220,.4)';x.lineWidth=.7;for(let i=0;i<3;i++){x.beginPath();x.ellipse(w*.47,h*.95,11-i*3.5,6-i*2,0,Math.PI,0);x.stroke()}
  x.fillStyle='#0a1a22';x.beginPath();x.moveTo(0,h);for(let i=0;i<=20;i++)x.lineTo(i/20*w,h*(.94+.02*Math.sin(i*1.3)));x.lineTo(w,h);x.fill();
  for(let i=0;i<9;i++){const bx=w*(i<5?.02+i*.035:.84+(i-5)*.04),L=h*(.2+(i%3)*.08);x.strokeStyle=i%2?'rgba(30,110,90,.75)':'rgba(20,80,70,.85)';x.lineWidth=2.4;x.beginPath();x.moveTo(bx,h*.95);for(let k=1;k<=8;k++){const f=k/8;x.lineTo(bx+Math.sin(t*1.4+i+f*3)*6*f,h*.95-L*f)}x.stroke()}
  for(let i=0;i<14;i++){const py=h-((t*20+i*41)%h),px=(i*67)%w+Math.sin(t*2+i)*4;x.strokeStyle='rgba(180,240,255,.4)';x.lineWidth=.8;x.beginPath();x.arc(px,py,1.2+i%3,0,TAU);x.stroke()}
  for(const[a,b,c]of RS.b.slice(0,30)){x.fillStyle=`rgba(210,240,255,${.15+c*.25})`;x.fillRect(a*w+Math.sin(t+c*9)*3,(b*h+t*(3+c*4))%h,1,1)}},
 // volcano: ash clouds lit from below, a smoking main cone with glowing rivulets and flying lava bombs, a cracked glowing field, a lava river, embers
 lava(x,w,h,t){vg(x,w,h,[[0,'#100303'],[.55,'#2e0905'],[.78,'#521407'],[1,'#120202']]);
  for(let i=0;i<7;i++){const cx=((t*4+i*85)%(w+160))-80,cy=h*(.08+(i%3)*.07),g=x.createRadialGradient(cx,cy+10,0,cx,cy,70);g.addColorStop(0,'rgba(140,45,20,.35)');g.addColorStop(1,'rgba(40,10,8,0)');x.fillStyle=g;x.beginPath();x.ellipse(cx,cy,75,18,0,0,TAU);x.fill()}
  const cone=(cx,top,sz,col)=>{x.fillStyle=col;x.beginPath();x.moveTo(w*(cx-sz*1.7),h*.82);x.quadraticCurveTo(w*(cx-sz*.5),h*(top+.12),w*(cx-sz*.16),h*top);x.lineTo(w*(cx+sz*.16),h*top);x.quadraticCurveTo(w*(cx+sz*.5),h*(top+.12),w*(cx+sz*1.7),h*.82);x.fill()};
  cone(.16,.52,.12,'#220605');const X=w*.6,Y=h*.34,sz=.2;
  for(let i=0;i<9;i++){const f=(t*.12+i/9)%1,px=X+Math.sin(f*5+i)*8+f*40,py=Y-f*h*.4,R=5+f*28;x.fillStyle=`rgba(95,60,55,${.6*(1-f)})`;x.beginPath();x.arc(px,py,R,0,TAU);x.fill()}
  const cg=x.createRadialGradient(X,Y,0,X,Y,h*.3);cg.addColorStop(0,`rgba(255,120,30,${.45+.1*Math.sin(t*3)})`);cg.addColorStop(1,'rgba(255,110,30,0)');x.fillStyle=cg;x.fillRect(0,0,w,h);
  cone(.6,.34,sz,'#170403');{const sg=x.createLinearGradient(0,Y,0,h*.82);sg.addColorStop(0,'rgba(255,110,40,.35)');sg.addColorStop(.35,'rgba(120,30,10,.12)');sg.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=sg;x.beginPath();x.moveTo(X-w*sz*1.7,h*.82);x.quadraticCurveTo(X-w*sz*.5,h*.46,X-w*sz*.16,Y);x.lineTo(X+w*sz*.16,Y);x.quadraticCurveTo(X+w*sz*.5,h*.46,X+w*sz*1.7,h*.82);x.fill();x.strokeStyle='rgba(255,140,60,.18)';x.lineWidth=1;for(let i=0;i<6;i++){const u=(i+.5)/6-.5;x.beginPath();x.moveTo(X+u*w*sz*.3,Y+3);x.quadraticCurveTo(X+u*w*sz*1.4,h*.6,X+u*w*sz*3,h*.82);x.stroke()}x.fillStyle='#0f0302';[[-.9,.8],[-.4,.78],[.5,.79],[1.1,.8]].forEach(([a,b])=>{x.beginPath();x.ellipse(X+a*w*sz,h*b,9,4,0,Math.PI,0);x.fill()})}x.save();x.globalCompositeOperation='lighter';
  [-.08,.05,.12].forEach(dx=>{x.beginPath();x.moveTo(X+w*dx*.3,Y);x.quadraticCurveTo(X+w*dx*1.6,h*.54,X+w*dx*3,h*.82);x.strokeStyle='rgba(255,80,20,.55)';x.lineWidth=2.4;x.stroke();x.setLineDash([3,6]);x.lineDashOffset=-t*18;x.strokeStyle='rgba(255,210,90,.8)';x.lineWidth=1.2;x.stroke();x.setLineDash([])});
  x.strokeStyle=`rgba(255,${150+60*Math.sin(t*4)|0},60,.9)`;x.lineWidth=2;x.beginPath();x.moveTo(X-w*sz*.16,Y);x.lineTo(X+w*sz*.16,Y);x.stroke();
  for(let i=0;i<5;i++){const f=(t*.7+i*.21)%1,px=X+(i-2)*56*f,py=Y-Math.sin(Math.PI*f)*h*.28*(1-i%2*.3)+f*f*h*.12;glow(x,px,py,1.6,'#ff8a3d');x.fillStyle='#ffd36b';x.beginPath();x.arc(px,py,1.4,0,TAU);x.fill()}
  x.restore();x.fillStyle='#0d0202';x.fillRect(0,h*.82,w,h*.18);x.save();x.globalCompositeOperation='lighter';
  for(const[a,b,c,d]of RS.d.slice(0,14)){let px=a*w,py=h*(.84+b*.1);x.strokeStyle=`rgba(255,${100+c*80|0},30,${.35+.3*Math.sin(t*2+d*9)})`;x.lineWidth=1;x.beginPath();x.moveTo(px,py);for(let k=0;k<4;k++){px+=(c-.5)*30+((k*37+d*99)%11)-5;py+=((k*53+a*77)%7)-3;x.lineTo(px,py)}x.stroke()}
  for(let k=0;k<4;k++){x.strokeStyle=`rgba(255,${90+k*30},30,${.5-k*.09})`;x.lineWidth=2.2-k*.4;x.beginPath();for(let i=0;i<=40;i++){const u=i/40;x.lineTo(u*w,h*(.9+k*.022)+Math.sin(u*12+k-t*2)*2)}x.stroke()}
  for(let i=0;i<20;i++){const py=h-((t*(20+i%4*6)+i*31)%h),px=(i*59)%w+Math.sin(t*2+i)*5;x.fillStyle=`rgba(255,${120+i*6},40,${.7*(py/h)})`;x.fillRect(px,py,1.6,1.6)}x.restore()},
 // winter night: moon, faint aurora, snow-capped peaks lit on one side, snow-dusted pines, a frozen lake, a cabin with chimney smoke, two depths of snow and wind gusts
 snow(x,w,h,t){vg(x,w,h,[[0,'#040b1e'],[.65,'#142a4c'],[1,'#22385a']]);twinkle(x,w,h,t,RS.a,.5);
  {const mx=w*.18,my=h*.16,mg=x.createRadialGradient(mx,my,0,mx,my,h*.3);mg.addColorStop(0,'rgba(220,235,255,.25)');mg.addColorStop(1,'rgba(220,235,255,0)');x.fillStyle=mg;x.fillRect(0,0,w,h);x.fillStyle='#eef4ff';x.beginPath();x.arc(mx,my,h*.06,0,TAU);x.fill()}
  x.save();x.globalCompositeOperation='lighter';x.strokeStyle='rgba(110,255,180,.07)';x.lineWidth=14;x.beginPath();for(let i=0;i<=30;i++){const u=i/30;x.lineTo(u*w,h*(.2+.05*Math.sin(u*4+t*.4)))}x.stroke();x.restore();
  [[.62,.24,.24],[.38,.3,.2],[.88,.34,.17],[.12,.42,.15]].forEach(([pc,pt,ps])=>{const X=w*pc,Y=h*pt,B=h*.74,W=w*ps,cy=Y+(B-Y)*.32;x.fillStyle='#22365a';x.beginPath();x.moveTo(X-W,B);x.lineTo(X,Y);x.lineTo(X+W,B);x.fill();
   x.fillStyle='#16243f';x.beginPath();x.moveTo(X,Y);x.lineTo(X+W,B);x.lineTo(X+W*.12,B);x.fill();
   x.fillStyle='rgba(235,244,255,.92)';x.beginPath();x.moveTo(X,Y);x.lineTo(X-W*.32,cy);for(let k=0;k<5;k++)x.lineTo(X-W*.32+W*.64*(k+.5)/5,cy+(k%2?-3:4));x.lineTo(X+W*.32,cy);x.fill();
   x.fillStyle='rgba(160,185,230,.95)';x.beginPath();x.moveTo(X,Y);x.lineTo(X+W*.32,cy);x.lineTo(X+W*.04,cy+2);x.fill()});
  ridge(x,w,h,.8,.05,9,2,'#1c2c48');
  x.fillStyle='rgba(150,185,230,.22)';x.beginPath();x.ellipse(w*.5,h*.89,w*.24,h*.03,0,0,TAU);x.fill();x.strokeStyle='rgba(220,240,255,.3)';x.lineWidth=.7;for(let i=0;i<3;i++){x.beginPath();x.moveTo(w*(.36+i*.08)+Math.sin(t+i)*4,h*(.88+i*.007));x.lineTo(w*(.42+i*.08)+Math.sin(t+i)*4,h*(.88+i*.007));x.stroke()}
  for(let i=0;i<14;i++){if(i>4&&i<9)continue;const px=w*(i/13),s=h*(.12+((i*7)%5)*.025),py=h*(.86+(i%2)*.02);pine(x,px,py,s,'#0b1426');x.fillStyle='rgba(235,244,255,.85)';for(let k=0;k<3;k++){const ty=py-s*(1-k*.28)-s*.3;x.beginPath();x.moveTo(px,ty);x.lineTo(px-s*.13,ty+s*.17);x.lineTo(px+s*.13,ty+s*.17);x.fill()}}
  {const cx=w*.72,cy=h*.8;x.fillStyle='#0b1426';x.fillRect(cx,cy,22,12);x.fillRect(cx+15,cy-9,4,7);x.beginPath();x.moveTo(cx-3,cy);x.lineTo(cx+11,cy-6);x.lineTo(cx+25,cy);x.fill();x.fillStyle='rgba(235,244,255,.85)';x.beginPath();x.moveTo(cx-3,cy);x.lineTo(cx+11,cy-6);x.lineTo(cx+25,cy);x.lineTo(cx+22,cy+1.5);x.lineTo(cx+11,cy-4);x.lineTo(cx,cy+1.5);x.fill();
   x.fillStyle=`rgba(255,200,110,${.8+.15*Math.sin(t*5)})`;x.fillRect(cx+5,cy+3,5,4);const wg=x.createRadialGradient(cx+8,cy+5,0,cx+8,cy+5,22);wg.addColorStop(0,'rgba(255,190,100,.25)');wg.addColorStop(1,'rgba(255,190,100,0)');x.fillStyle=wg;x.fillRect(0,0,w,h);
   for(let i=0;i<5;i++){const f=(t*.3+i/5)%1;x.fillStyle=`rgba(200,210,230,${.3*(1-f)})`;x.beginPath();x.arc(cx+17+f*12+Math.sin(f*6)*3,cy-10-f*h*.2,2+f*6,0,TAU);x.fill()}}
  x.fillStyle='rgba(225,236,255,.55)';x.fillRect(0,h*.93,w,h*.07);
  for(let i=0;i<40;i++){const near=i%3===0,px=(i*47+Math.sin(t+i)*8)%w,py=(i*29+t*(near?22:9))%h;x.fillStyle=`rgba(255,255,255,${near?.85:.45})`;x.beginPath();x.arc(px,py,near?1.5:.8,0,TAU);x.fill()}
  {const g=(t*.25)%1;if(g<.45){x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=.8;for(let i=0;i<14;i++){const px=(g/.45)*w*1.4-w*.3+(i%5)*14,py=h*(.4+(i*.037)%.3)+Math.sin(i*2+t*3)*4;x.beginPath();x.moveTo(px,py);x.lineTo(px+8+(i%3)*4,py+1);x.stroke()}}}},
 // arcade: pixel starfield, scrolling pixel mountains, horizon glow, pixel floor and scanlines
 grid(x,w,h,t){x.fillStyle='#06040f';x.fillRect(0,0,w,h);for(const[a,b,c,d]of RS.a){if(Math.sin(t*2+d*20)>.2){x.fillStyle=c>.8?'#ffd36b':'#cfe0ff';x.fillRect(a*w|0,b*h*.6|0,c>.9?3:2,c>.9?3:2)}}
  const hz=h*.62;const g=x.createLinearGradient(0,hz-30,0,hz);g.addColorStop(0,'rgba(255,79,143,0)');g.addColorStop(1,'rgba(255,79,143,.35)');x.fillStyle=g;x.fillRect(0,hz-30,w,30);
  const px=4,off=(t*10)%(px*40);x.fillStyle='#1b1040';for(let i=-2;i<w/px+2;i++){const u=i*px+off,hh=((Math.sin(i*.37)*.5+.5)*8+(Math.sin(i*.13)*.5+.5)*6|0)*px;x.fillRect(u-px*40,hz-hh,px,hh);x.fillRect(u,hz-hh,px,hh)}
  x.fillStyle='#8fe388';x.fillRect(0,hz,w,1.5);x.strokeStyle='rgba(143,227,136,.35)';x.lineWidth=1;for(let i=0;i<8;i++){const f=((i+(t*1.5)%1)/8),yy=hz+f*f*(h-hz);x.beginPath();x.moveTo(0,yy|0);x.lineTo(w,yy|0);x.stroke()}
  for(let i=-10;i<=10;i++){x.beginPath();x.moveTo(w/2+i*8,hz);x.lineTo(w/2+i*48,h);x.stroke()}x.fillStyle='rgba(0,0,0,.18)';for(let yy=0;yy<h;yy+=2)x.fillRect(0,yy,w,1)},
 // candy night: a sprinkled donut moon, marshmallow clouds, hills with dripping icing, candy canes, gumdrops, lollipops, falling sprinkles
 candy(x,w,h,t){vg(x,w,h,[[0,'#170a26'],[.7,'#3a1446'],[1,'#5a1e52']]);twinkle(x,w,h,t,RS.c,.5,'#ffd1f0');
  {const X=w*.78,Y=h*.22,R=h*.1;glow(x,X,Y,R*.8,'#ffb3d9');x.fillStyle='#e8b070';x.beginPath();x.arc(X,Y,R,0,TAU);x.moveTo(X+R*.38,Y);x.arc(X,Y,R*.38,0,TAU,true);x.fill('evenodd');
   x.fillStyle='#ff8fd1';x.beginPath();for(let i=0;i<=24;i++){const a=i/24*TAU,rr=R*(.9+.08*Math.sin(i*2.7));x.lineTo(X+Math.cos(a)*rr,Y+Math.sin(a)*rr)}x.closePath();x.moveTo(X+R*.46,Y);x.arc(X,Y,R*.46,0,TAU,true);x.fill('evenodd');
   x.save();x.translate(X,Y);x.rotate(t*.15);for(let i=0;i<14;i++){const a=i/14*TAU+i,rr=R*(.56+(i%3)*.11);x.save();x.translate(Math.cos(a)*rr,Math.sin(a)*rr);x.rotate(i);x.fillStyle=['#ffd36b','#7cf0ff','#8fe388','#ffffff'][i%4];x.fillRect(-2,-.6,4,1.2);x.restore()}x.restore();
   x.fillStyle='rgba(255,255,255,.35)';x.beginPath();x.ellipse(X-R*.45,Y-R*.55,R*.25,R*.09,-.6,0,TAU);x.fill()}
  for(let i=0;i<3;i++){const cx=((t*5+i*150)%(w+120))-60,cy=h*(.12+i*.1);x.fillStyle='rgba(255,230,245,.17)';[[0,0,14],[12,-4,11],[-12,-2,10],[22,2,8],[-22,3,7]].forEach(([dx,dy,r])=>{x.beginPath();x.arc(cx+dx,cy+dy,r,0,TAU);x.fill()})}
  [[.18,'#4a1e56','#ffb3d9',.26],[.82,'#3a1846','#bff3ff',.3],[.5,'#2a1238','#fff0c2',.22]].forEach(([cx,c,ic,hh],k)=>{const X=w*cx,Rw=w*.3,Rh=h*hh,Y=h*1.02;x.fillStyle=c;x.beginPath();x.ellipse(X,Y,Rw,Rh,0,Math.PI,0);x.fill();
   x.fillStyle=hexA(ic,.8);x.beginPath();x.ellipse(X,Y,Rw,Rh,0,Math.PI,0);x.lineTo(X+Rw*.97,Y);x.ellipse(X,Y,Rw*.97,Rh*.82,0,0,Math.PI,true);x.fill();
   for(let i=2;i<23;i+=3){const a=Math.PI+i/24*Math.PI,ex=X+Math.cos(a)*Rw*.97,ey=Y+Math.sin(a)*Rh*.82,L=3+((i*7+k*3)%5)*1.6;x.fillRect(ex-1.6,ey-1,3.2,L);x.beginPath();x.arc(ex,ey+L,1.7,0,TAU);x.fill()}
   for(let i=0;i<8;i++){const a=Math.PI*(1.15+i*.09),ex=X+Math.cos(a)*Rw*.7,ey=Y+Math.sin(a)*Rh*.55;x.save();x.translate(ex,ey);x.rotate(i*1.3);x.fillStyle=['#ffd36b','#7cf0ff','#8fe388','#ff8fd1'][(i+k)%4];x.fillRect(-1.8,-.5,3.6,1);x.restore()}});
  [[.33,.76],[.93,.66]].forEach(([cx,cy])=>{const X=w*cx,Y=h*cy,H2=h*.22;x.lineCap='butt';x.lineWidth=4;x.strokeStyle='#ffffff';x.beginPath();x.moveTo(X,Y+H2);x.lineTo(X,Y);x.arc(X+6,Y,6,Math.PI,0);x.stroke();x.strokeStyle='#ff4f6f';x.setLineDash([3,4]);x.stroke();x.setLineDash([])});
  [[.42,'#8fe388'],[.6,'#ffd36b'],[.7,'#ff8fd1']].forEach(([cx,c])=>{const X=w*cx,Y=h*.92;glow(x,X,Y-5,5,c);x.fillStyle=hexA(c,.85);x.beginPath();x.moveTo(X-8,Y);x.quadraticCurveTo(X-8,Y-12,X,Y-12);x.quadraticCurveTo(X+8,Y-12,X+8,Y);x.fill();x.fillStyle='rgba(255,255,255,.65)';for(let k=0;k<5;k++)x.fillRect(X-5+k*2.4,Y-8+(k%2)*3,1,1)});
  [[.06,.48,'#ff8fd1'],[.86,.42,'#7cf0ff']].forEach(([cx,cy,c],i)=>{const X=w*cx,Y=h*cy,R=h*.07;x.strokeStyle='rgba(255,255,255,.25)';x.lineWidth=2;x.beginPath();x.moveTo(X,Y+R);x.lineTo(X,h*.95);x.stroke();
   glow(x,X,Y,R*.6,c);x.save();x.translate(X,Y);x.rotate(t*.6*(i%2?1:-1));for(let k=0;k<4;k++){x.strokeStyle=k%2?hexA(c,.85):'rgba(255,255,255,.7)';x.lineWidth=2.2;x.beginPath();for(let a=0;a<TAU*2;a+=.2){const rr=R*a/(TAU*2);x.lineTo(Math.cos(a+k*Math.PI/2)*rr,Math.sin(a+k*Math.PI/2)*rr)}x.stroke()}x.restore()});
  for(let i=0;i<24;i++){const px=(i*37+Math.sin(t+i)*6)%w,py=(i*53+t*(10+i%3*5))%h,c=['#ffd36b','#ff8fd1','#8fe388','#7cf0ff'][i%4];x.save();x.translate(px,py);x.rotate(i+t);x.fillStyle=hexA(c,.7);x.fillRect(-2.5,-.8,5,1.6);x.restore()}},
 // nebula: layered glowing gas round a bright core, dark dust pillars with lit rims and newborn stars at their tips, wispy filaments, a dense cluster, spiked stars
 nebula(x,w,h,t){vg(x,w,h,[[0,'#05030f'],[1,'#0a0418']]);twinkle(x,w,h,t,RS.a,1);x.save();x.globalCompositeOperation='lighter';
  for(const[a,b,c,d]of RS.b.slice(0,40)){const cx=w*(.15+a*.8)+Math.sin(t*.15+d*6)*8,cy=h*(.12+b*.65)+Math.cos(t*.12+c*6)*5,R=w*(.05+c*.12),col=['#8f6bff','#ff6f95','#3fd8ff','#ffb86b'][(d*4)|0];
   const g=x.createRadialGradient(cx,cy,0,cx,cy,R);g.addColorStop(0,hexA(col,.15));g.addColorStop(1,hexA(col,0));x.fillStyle=g;x.fillRect(cx-R,cy-R,R*2,R*2)}
  {const X=w*.62,Y=h*.36,g=x.createRadialGradient(X,Y,0,X,Y,w*.3);g.addColorStop(0,'rgba(255,215,235,.35)');g.addColorStop(.3,'rgba(255,120,190,.14)');g.addColorStop(1,'rgba(80,40,160,0)');x.fillStyle=g;x.fillRect(0,0,w,h);
   x.lineCap='round';for(let k=0;k<7;k++){const a=k/7*TAU+t*.03;x.strokeStyle=k%2?'rgba(255,150,200,.09)':'rgba(120,220,255,.08)';x.lineWidth=3+k%3*2;x.beginPath();x.moveTo(X+Math.cos(a)*w*.05,Y+Math.sin(a)*h*.08);x.bezierCurveTo(X+Math.cos(a+.6)*w*.2,Y+Math.sin(a+.6)*h*.35,X+Math.cos(a-.3)*w*.3,Y+Math.sin(a-.3)*h*.45,X+Math.cos(a+.2)*w*.42,Y+Math.sin(a+.2)*h*.6);x.stroke()}
   for(const[a,b,c,d]of RS.a.slice(0,45)){const r=Math.pow(c,1.6)*w*.09,an=a*TAU,px=X+Math.cos(an)*r,py=Y+Math.sin(an)*r*.8;x.fillStyle=`rgba(255,245,255,${.4+.5*Math.abs(Math.sin(t*2+d*20))})`;x.fillRect(px,py,1.1,1.1)}}
  x.restore();
  x.strokeStyle='rgba(3,2,10,.5)';x.lineWidth=12;x.beginPath();for(let i=0;i<=30;i++){const u=i/30;x.lineTo(u*w,h*(.62+.1*Math.sin(u*4+.5)))}x.stroke();
  [[.1,.46,.05],[.2,.58,.04],[.3,.7,.03]].forEach(([cx,top,hw],k)=>{const X=w*cx,Tp=h*top,W=w*hw;x.beginPath();x.moveTo(X-W*1.5,h+2);for(let i=0;i<=8;i++){const f=i/8;x.lineTo(X-W*(1.5-.95*f)+Math.sin(f*9+k)*W*.25,h-(h-Tp-W*.4)*f)}
   [[-.3,W*.25],[-.12,W*.05],[0,-W*.35],[.18,W*.12],[.4,W*.4]].forEach(([u,dy])=>x.lineTo(X+u*W*2,Tp+dy));for(let i=8;i>=0;i--){const f=i/8;x.lineTo(X+W*(1.4-.75*f)+Math.sin(f*7+k*2)*W*.3,h-(h-Tp-W*.5)*f)}x.lineTo(X+W*1.4,h+2);
   x.fillStyle='rgba(12,6,20,.86)';x.fill();x.strokeStyle='rgba(255,170,130,.5)';x.lineWidth=1;x.stroke();
   const sx=X,sy=Tp-W*.35-3;glow(x,sx,sy,2,'#ffd8a8');x.fillStyle=`rgba(255,240,220,${.6+.4*Math.sin(t*2+k)})`;x.beginPath();x.arc(sx,sy,1.1,0,TAU);x.fill()});
  [[.45,.22],[.78,.62],[.9,.2]].forEach(([a,b],i)=>{const X=w*a,Y=h*b,al=.6+.4*Math.sin(t*1.5+i);x.strokeStyle=`rgba(255,255,255,${al*.6})`;x.lineWidth=.7;x.beginPath();x.moveTo(X-9,Y);x.lineTo(X+9,Y);x.moveTo(X,Y-9);x.lineTo(X,Y+9);x.stroke();glow(x,X,Y,2,'#ffffff');x.fillStyle='#fff';x.beginPath();x.arc(X,Y,1.4,0,TAU);x.fill()})},
 // gold constellation: slowly turning zodiac ring with ticks, gold dust, a linked constellation
 gold(x,w,h,t){x.fillStyle='#0a0710';x.fillRect(0,0,w,h);const g=x.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.6);g.addColorStop(0,'rgba(255,211,107,.14)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h);
  x.save();x.translate(w/2,h*1.25);x.rotate(t*.05);[h*1.0,h*1.12].forEach((R,k)=>{x.strokeStyle=`rgba(255,211,107,${.18-k*.06})`;x.lineWidth=1;x.beginPath();x.arc(0,0,R,0,TAU);x.stroke()});
  for(let i=0;i<72;i++){const a=i/72*TAU,L=i%6?3:7;x.strokeStyle='rgba(255,211,107,.25)';x.beginPath();x.moveTo(Math.cos(a)*h*1.0,Math.sin(a)*h*1.0);x.lineTo(Math.cos(a)*(h*1.0+L),Math.sin(a)*(h*1.0+L));x.stroke()}
  for(let i=0;i<12;i++){const a=i/12*TAU;star(x,Math.cos(a)*h*1.06,Math.sin(a)*h*1.06,2.4,0);x.fillStyle='rgba(255,220,140,.6)';x.fill()}x.restore();
  const pts=[[.12,.3],[.22,.18],[.31,.33],[.43,.22],[.53,.38],[.66,.2],[.78,.33],[.88,.16]];x.strokeStyle='rgba(255,211,107,.38)';x.lineWidth=1;x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a*w,b*h):x.moveTo(a*w,b*h));x.stroke();
  pts.forEach(([a,b],i)=>{glow(x,a*w,b*h,2,'#ffd36b');x.fillStyle=`rgba(255,230,160,${.6+.4*Math.sin(t*2+i)})`;star(x,a*w,b*h,3,0);x.fill()});
  for(const[a,b,c,d]of RS.b){const py=(b*h+t*(3+c*4))%h;x.fillStyle=`rgba(255,215,120,${.15+.35*Math.abs(Math.sin(t*2+d*9))})`;x.fillRect(a*w,py,1.2,1.2)}},
 // achievement: "my star map" — every song the player cleared becomes a star, coloured by best difficulty, linked per constellation
 mysky(x,w,h,t){vg(x,w,h,[[0,'#02030c'],[1,'#071030']]);twinkle(x,w,h,t,RS.a,1,'#8a93c0');const DC=['#7ee89a','#5fa8ff','#b07cff','#ff8a3d','#ff4d5e','#ffe36b'];
  for(let c=0;c<10;c++){const cx=w*(.08+(c%5)*.21),cy=h*(c<5?.25:.68),n=5+c%4;let s=c*131+7;const R=()=>(s=(s*16807)%2147483647)/2147483647;const pts=[];for(let i=0;i<n;i++)pts.push([cx+(R()-.5)*w*.15,cy+(R()-.5)*h*.3,(R()*6)|0]);
   const prog=Math.min(1,Math.max(0,(t*.25+c*.13)%1.6));x.strokeStyle=hexA(DC[c%6],.35);x.lineWidth=.8;x.beginPath();pts.forEach(([p,q],i)=>{if(i/n<=prog)i?x.lineTo(p,q):x.moveTo(p,q)});x.stroke();
   pts.forEach(([p,q,d],i)=>{const on=i/n<=prog,col=on?DC[d]:'#ffffff';if(on)glow(x,p,q,1.6+d*.3,col);x.fillStyle=on?col:'rgba(255,255,255,.35)';star(x,p,q,on?1.8+d*.35:1.2,0);x.fill()})}
  const sp=(t*.4)%3;if(sp<1){const sx=w*(.1+sp*.8),sy=h*(.08+sp*.3);const g=x.createLinearGradient(sx-40,sy-15,sx,sy);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(255,255,255,.8)');x.strokeStyle=g;x.lineWidth=1.2;x.beginPath();x.moveTo(sx-40,sy-15);x.lineTo(sx,sy);x.stroke()}},
 deep(x,w,h,t){BG.stars(x,w,h,t)},
};
// ---------- level-reward backgrounds: concert hall pieces shared by the two hall backgrounds ----------
// velvet curtains down both sides (folds shaded in turn) with a scalloped valance across the top; c = [r,g,b,fold brightness]
const hcurt=(x,w,h,t,c)=>{const cw=w*.14,N=16;
 for(let s=0;s<2;s++)for(let i=0;i<N;i++){const u=i/(N-1),px=s?w-cw+u*cw:u*cw,sh=.5+.5*Math.sin(i*1.9+s*2+t*.3),L=h*(.8+.04*Math.sin(i*.8+s));x.fillStyle=`rgb(${c[0]+sh*c[3]|0},${c[1]+sh*c[3]*.25|0},${c[2]+sh*c[3]*.3|0})`;x.fillRect(px,0,cw/N+.7,L)}
 x.fillStyle=`rgb(${c[0]+8},${c[1]+2},${c[2]+4})`;x.fillRect(0,0,w,h*.07);for(let i=0;i<10;i++){x.beginPath();x.arc((i+.5)*w/10,h*.07,w/20,0,Math.PI);x.fill()}
 x.strokeStyle='rgba(255,211,107,.45)';x.lineWidth=1;x.beginPath();for(let i=0;i<10;i++)x.arc((i+.5)*w/10,h*.07,w/20,0,Math.PI);x.stroke()};
// wooden stage floor in perspective with a pool of light; warm = colour of the spotlight
const hstage=(x,w,h,t,warm)=>{const y0=h*.78,g=x.createLinearGradient(0,y0,0,h);g.addColorStop(0,'#5a3a1e');g.addColorStop(1,'#1a0e08');x.fillStyle=g;x.fillRect(0,y0,w,h-y0);
 x.strokeStyle='rgba(255,210,140,.16)';x.lineWidth=.8;x.beginPath();x.moveTo(0,y0);x.lineTo(w,y0);for(let i=-8;i<=8;i++){x.moveTo(w/2+i*8,y0);x.lineTo(w/2+i*w*.09,h)}x.stroke();
 const sg=x.createRadialGradient(w/2,h*.9,0,w/2,h*.9,w*.3);sg.addColorStop(0,warm);sg.addColorStop(1,'rgba(0,0,0,0)');x.save();x.globalCompositeOperation='lighter';x.fillStyle=sg;x.beginPath();x.ellipse(w/2,h*.9,w*.3,h*.1,0,0,TAU);x.fill();x.restore()};
// two rows of seat backs in silhouette along the bottom
const hseats=(x,w,h)=>{x.fillStyle='#07040a';for(let r=0;r<2;r++)for(let i=0;i<14;i++){const px=(i+.5+r*.5)*w/14,py=h*(.955+r*.03);x.beginPath();x.roundRect(px-w*.026,py-h*.045,w*.052,h*.09,5);x.fill()}};
// Lv45: a concert hall: gold proscenium arches, a chandelier, spotlight beams crossing on the stage, dust in the light, velvet curtains, a lit stage
BG.hall=(x,w,h,t)=>{vg(x,w,h,[[0,'#140910'],[.6,'#2c1320'],[1,'#3a1a16']]);
 x.strokeStyle='rgba(255,211,107,.3)';x.lineWidth=1.2;for(let k=0;k<3;k++){x.beginPath();x.ellipse(w/2,h*.8,w*(.4-k*.03),h*(.72-k*.05),0,Math.PI,0);x.stroke()}
 x.save();x.globalCompositeOperation='lighter';[.3,.5,.7].forEach((a,i)=>{const sx=w*a,ex=w*(.5+(a-.5)*.4),g=x.createLinearGradient(0,0,0,h*.85);g.addColorStop(0,`rgba(255,225,170,${.2+.06*Math.sin(t*.8+i*2)})`);g.addColorStop(1,'rgba(255,225,170,0)');x.fillStyle=g;x.beginPath();x.moveTo(sx-3,0);x.lineTo(sx+3,0);x.lineTo(ex+w*.07,h*.8);x.lineTo(ex-w*.07,h*.8);x.fill()});
 for(let i=0;i<16;i++){const a=RS.c[i%40],px=w*(.25+a[0]*.5)+Math.sin(t*.5+i)*6,py=h*(.15+((a[1]+t*.02*(1+a[2]))%1)*.65);x.fillStyle=`rgba(255,235,200,${.2+.3*Math.abs(Math.sin(t*1.5+i))})`;x.fillRect(px,py,1.2,1.2)}x.restore();
 x.strokeStyle='rgba(255,211,107,.5)';x.lineWidth=.8;x.beginPath();x.moveTo(w/2,0);x.lineTo(w/2,h*.07);x.stroke();glow(x,w/2,h*.1,9,'#ffd9a0');
 for(let i=0;i<9;i++){x.fillStyle=`rgba(255,238,200,${.75+.25*Math.sin(t*3+i)})`;x.beginPath();x.arc(w/2+(i-4)*7,h*.1+Math.abs(i-4)*1.3,1.6,0,TAU);x.fill()}
 hcurt(x,w,h,t,[92,14,30,34]);hstage(x,w,h,t,'rgba(255,214,150,.45)');hseats(x,w,h)};
// Lv85: the hall opens onto the night sky: stars overhead, a gold arch, notes drifting up from the stage, a shooting star
BG.starhall=(x,w,h,t)=>{vg(x,w,h,[[0,'#04061a'],[.6,'#0e1240'],[1,'#1a1850']]);twinkle(x,w,h,t,RS.a,.7,'#dfe8ff');
 x.strokeStyle='rgba(255,211,107,.35)';x.lineWidth=1.2;for(let k=0;k<3;k++){x.beginPath();x.ellipse(w/2,h*.8,w*(.4-k*.03),h*(.72-k*.05),0,Math.PI,0);x.stroke()}
 x.save();x.globalCompositeOperation='lighter';const mg=x.createRadialGradient(w*.5,h*.3,0,w*.5,h*.3,h*.5);mg.addColorStop(0,'rgba(160,170,255,.18)');mg.addColorStop(1,'rgba(160,170,255,0)');x.fillStyle=mg;x.fillRect(0,0,w,h);x.restore();
 for(let i=0;i<9;i++){const u=(t*.05+i*.11)%1,px=w*(.3+(i%5)*.1)+Math.sin(t*1.2+i*2)*8,py=h*(.82-u*.7);x.globalAlpha=Math.sin(u*Math.PI)*.85;note(x,px,py,3.4,i%2?'#ffe9a8':'#c9d4ff')}x.globalAlpha=1;
 {const sp=(t*.35)%3;if(sp<1){const sx=w*(.1+sp*.8),sy=h*(.06+sp*.28),g=x.createLinearGradient(sx-40,sy-14,sx,sy);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(255,255,255,.85)');x.strokeStyle=g;x.lineWidth=1.2;x.beginPath();x.moveTo(sx-40,sy-14);x.lineTo(sx,sy);x.stroke()}}
 hcurt(x,w,h,t,[24,20,74,40]);hstage(x,w,h,t,'rgba(170,190,255,.45)');hseats(x,w,h)};
// Lv100 set: golden five-line staves sweeping across a violet night, a note lighting up on the lines, a halo overhead, gold dust
BG.lv100=(x,w,h,t)=>{vg(x,w,h,[[0,'#05030f'],[.6,'#150b34'],[1,'#22104a']]);twinkle(x,w,h,t,RS.a,.6,'#e8dcff');
 const hg=x.createRadialGradient(w*.5,h*.18,0,w*.5,h*.18,h*.6);hg.addColorStop(0,'rgba(255,211,107,.22)');hg.addColorStop(1,'rgba(255,211,107,0)');x.fillStyle=hg;x.fillRect(0,0,w,h);
 const yy=(k,u)=>h*(.42+k*.032)+Math.sin(u*5+t*.5)*h*.09*(1-Math.abs(u-.5)*.6)+Math.sin(u*11-t*.8)*h*.012;
 x.save();x.globalCompositeOperation='lighter';x.lineCap='round';for(let k=0;k<5;k++){x.strokeStyle=`rgba(255,211,107,${.42-.04*k})`;x.lineWidth=1;x.beginPath();for(let i=0;i<=60;i++){const u=i/60;i?x.lineTo(u*w,yy(k,u)):x.moveTo(0,yy(k,u))}x.stroke()}x.restore();
 [[.14,1],[.27,3],[.4,0],[.52,2],[.66,4],[.79,1],[.9,3]].forEach(([u,k],i)=>{const px=u*w,py=yy(k,u),pu=.55+.45*Math.sin(t*2+i*1.3);glow(x,px,py,3+pu*2,'#ffd36b');note(x,px,py,4.2,`rgba(255,240,200,${.6+.4*pu})`)});
 for(const[a,b,c,d]of RS.b){const py=(b*h+t*(3+c*4))%h;x.fillStyle=`rgba(255,215,120,${.12+.3*Math.abs(Math.sin(t*2+d*9))})`;x.fillRect(a*w,py,1.2,1.2)}};
// ---------- shapes ----------
function star(x,cx,cy,r,rot=0){x.beginPath();for(let i=0;i<10;i++){const a=rot+i*Math.PI/5-Math.PI/2,rr=i%2?r*.45:r;x.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr)}x.closePath()}
function heart(x,cx,cy,r){x.beginPath();x.moveTo(cx,cy+r*.9);x.bezierCurveTo(cx-r*1.5,cy-r*.2,cx-r*.6,cy-r*1.3,cx,cy-r*.4);x.bezierCurveTo(cx+r*.6,cy-r*1.3,cx+r*1.5,cy-r*.2,cx,cy+r*.9);x.closePath()}
function petal(x,cx,cy,r,rot,c){x.save();x.translate(cx,cy);x.rotate(rot);x.fillStyle=c;x.beginPath();x.ellipse(0,0,r,r*.55,0,0,TAU);x.fill();x.restore()}
function note(x,cx,cy,r,c){x.fillStyle=c;x.strokeStyle=c;x.lineWidth=Math.max(1,r*.22);x.beginPath();x.ellipse(cx-r*.2,cy+r*.5,r*.55,r*.4,-.4,0,TAU);x.fill();x.beginPath();x.moveTo(cx+r*.3,cy+r*.45);x.lineTo(cx+r*.3,cy-r);x.quadraticCurveTo(cx+r*.9,cy-r*.6,cx+r*.8,cy-r*.1);x.stroke()}
function glow(x,cx,cy,r,c){const g=x.createRadialGradient(cx,cy,0,cx,cy,r*2.6);g.addColorStop(0,hexA(c,.55));g.addColorStop(1,hexA(c,0));x.fillStyle=g;x.beginPath();x.arc(cx,cy,r*2.6,0,TAU);x.fill()}
const ORB={
 circle(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const g=x.createRadialGradient(b.x-r*.3,b.y-r*.3,0,b.x,b.y,r);g.addColorStop(0,'#fff');g.addColorStop(.5,T.c1);g.addColorStop(1,T.c2);x.fillStyle=g;x.beginPath();x.arc(b.x,b.y,r,0,TAU);x.fill()},
 ink(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);x.fillStyle='#101218';x.beginPath();for(let i=0;i<=16;i++){const a=i/16*TAU,rr=r*(1.02+.08*Math.sin(a*3+t*2));x.lineTo(b.x+Math.cos(a)*rr,b.y+Math.sin(a)*rr)}x.fill();
  x.strokeStyle=hexA(T.c1,.9);x.lineWidth=1.6;x.stroke();x.fillStyle='rgba(255,255,255,.75)';x.beginPath();x.arc(b.x-r*.35,b.y-r*.35,r*.18,0,TAU);x.fill()},
 // faceted star: light and dark half of every point, white heart, a twinkle on one tip
 star(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const R=r*1.45,ri=R*.42,rot=b.ang!==undefined?b.ang:t*1.6;
  for(let i=0;i<5;i++){const a=rot+i*TAU/5-Math.PI/2,al=a-TAU/10,ar=a+TAU/10,tip=[b.x+Math.cos(a)*R,b.y+Math.sin(a)*R];
   [[al,T.c1],[ar,T.c2]].forEach(([q,c])=>{x.fillStyle=c;x.beginPath();x.moveTo(b.x,b.y);x.lineTo(tip[0],tip[1]);x.lineTo(b.x+Math.cos(q)*ri,b.y+Math.sin(q)*ri);x.fill()})}
  star(x,b.x,b.y,R*.36,rot);x.fillStyle='#fff';x.fill();
  const tw=Math.max(0,Math.sin(t*5)),a=rot-Math.PI/2,sx=b.x+Math.cos(a)*R,sy=b.y+Math.sin(a)*R;x.strokeStyle=`rgba(255,255,255,${tw})`;x.lineWidth=1;x.beginPath();x.moveTo(sx-r*.6*tw,sy);x.lineTo(sx+r*.6*tw,sy);x.moveTo(sx,sy-r*.6*tw);x.lineTo(sx,sy+r*.6*tw);x.stroke()},
 // heartbeat: double thump, glossy, two tiny hearts circling
 heart(x,b,r,T,t){const ph=(t*1.6)%1,bt=Math.max(Math.exp(-((ph-.05)**2)/.002),.7*Math.exp(-((ph-.22)**2)/.002)),s=1+.18*bt;glow(x,b.x,b.y,r*s,T.c1);
  heart(x,b.x,b.y,r*1.15*s);const g=x.createLinearGradient(b.x,b.y-r,b.x,b.y+r);g.addColorStop(0,T.c2);g.addColorStop(1,T.c1);x.fillStyle=g;x.fill();x.strokeStyle='rgba(255,255,255,.6)';x.lineWidth=1;x.stroke();
  x.fillStyle='rgba(255,255,255,.8)';x.beginPath();x.ellipse(b.x-r*.45*s,b.y-r*.25*s,r*.22,r*.14,-.6,0,TAU);x.fill();
  for(let i=0;i<2;i++){const a=t*2.5+i*Math.PI;heart(x,b.x+Math.cos(a)*r*1.9,b.y+Math.sin(a)*r*.9,r*.28);x.fillStyle=hexA(T.c2,.9);x.fill()}},
 // bold beamed sixteenth pair that dances on the beat: heads bob in turn, dark outline keeps the silhouette readable, sound arcs pulse out both sides
 note(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const bt=(t*2)%1,pu=Math.exp(-bt*7);x.save();x.translate(b.x,b.y);x.rotate(Math.sin(t*2)*.12);x.scale(1+pu*.1,1-pu*.08);
  const hL=[-r*.6,r*.62+Math.sin(t*4)*r*.1],hR=[r*.62,r*.42-Math.sin(t*4)*r*.1],sL=hL[0]+r*.34,sR=hR[0]+r*.34,tL=-r*.95,tR=-r*1.15,bw=r*.24;
  const shapes=[()=>x.ellipse(hL[0],hL[1],r*.44,r*.31,-.45,0,TAU),()=>x.ellipse(hR[0],hR[1],r*.44,r*.31,-.45,0,TAU),()=>x.rect(sL-r*.08,tL,r*.16,hL[1]-tL),()=>x.rect(sR-r*.08,tR,r*.16,hR[1]-tR)];
  [0,r*.4].forEach(o=>shapes.push(()=>{x.moveTo(sL-r*.08,tL+o);x.lineTo(sR+r*.08,tR+o);x.lineTo(sR+r*.08,tR+o+bw);x.lineTo(sL-r*.08,tL+o+bw);x.closePath()}));
  x.strokeStyle='rgba(10,12,30,.9)';x.lineWidth=r*.22;x.lineJoin='round';shapes.forEach(f=>{x.beginPath();f();x.stroke()});
  const g=x.createLinearGradient(0,-r*1.2,0,r);g.addColorStop(0,T.c2);g.addColorStop(1,T.c1);x.fillStyle=g;shapes.forEach(f=>{x.beginPath();f();x.fill()});
  x.fillStyle='rgba(255,255,255,.85)';[hL,hR].forEach(([p,q])=>{x.beginPath();x.ellipse(p-r*.14,q-r*.1,r*.14,r*.07,-.45,0,TAU);x.fill()});x.restore();
  x.strokeStyle=hexA(T.c1,.8*(1-bt));x.lineWidth=1.2;for(let k=0;k<2;k++){const rr=r*(1.35+bt*.8+k*.35);x.beginPath();x.arc(b.x,b.y,rr,-.6,.6);x.stroke();x.beginPath();x.arc(b.x,b.y,rr,Math.PI-.6,Math.PI+.6);x.stroke()}},
 // rotating 3D octahedron with lit facets
 gem(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const V=[[0,-1.35,0],[0,1.35,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]],ca=Math.cos(b.ang!==undefined?b.ang*.8:t*1.4),sa=Math.sin(b.ang!==undefined?b.ang*.8:t*1.4),tl=.35;
  const P=V.map(([a,c,e])=>{let X=a*ca-e*sa,Z=a*sa+e*ca,Y=c*Math.cos(tl)-Z*Math.sin(tl);Z=c*Math.sin(tl)+Z*Math.cos(tl);return[b.x+X*r,b.y+Y*r,Z]});
  const F=[[0,2,4],[0,4,3],[0,3,5],[0,5,2],[1,4,2],[1,3,4],[1,5,3],[1,2,5]].map(f=>{const[A,B,C]=f.map(i=>P[i]);const n=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);return{f,z:(A[2]+B[2]+C[2])/3,n,l:(A[1]+B[1]+C[1])/3<b.y}}).filter(o=>o.n<0).sort((p,q)=>p.z-q.z);
  for(const o of F){const[A,B,C]=o.f.map(i=>P[i]);x.fillStyle=o.l?(o.z>0?'#ffffff':T.c2):(o.z>0?T.c1:hexA(T.c1,.6));x.beginPath();x.moveTo(A[0],A[1]);x.lineTo(B[0],B[1]);x.lineTo(C[0],C[1]);x.closePath();x.fill();x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=.6;x.stroke()}},
 // 8-bit sprite orb, two animation frames, pixel glow
 pixel(x,b,r,T,t){const G=['..####..','.######.','###++###','##+#####','########','########','.######.','..####..'],s=Math.max(2,r*2.2/8),o=4*s,f=Math.floor(t*4)%2;
  x.fillStyle=hexA(T.c1,.25);for(let i=0;i<4;i++){const a=i*Math.PI/2+(f?Math.PI/4:0);x.fillRect(b.x+Math.cos(a)*o*1.5-s/2|0,b.y+Math.sin(a)*o*1.5-s/2|0,s,s)}
  G.forEach((row,j)=>[...row].forEach((ch,i)=>{if(ch==='.')return;x.fillStyle=ch==='+'?'#fff':(j>5||i>5)?T.c2:T.c1;x.fillRect(b.x-o+i*s|0,b.y-o+j*s|0,Math.ceil(s)-.4,Math.ceil(s)-.4)}));
  if(f){x.fillStyle='#fff';x.fillRect(b.x-o+5*s|0,b.y-o+5*s|0,s,s)}},
 // moon whose terminator moves (crescent -> half -> crescent), faint earthshine on the dark side, craters, a star swinging on a thread
 moon(x,b,r,T,t){const R=r*1.15;glow(x,b.x,b.y,r,T.c1);x.save();x.translate(b.x,b.y);x.rotate(-.5+Math.sin(t*1.3)*.18);
  x.fillStyle='#1a2046';x.beginPath();x.arc(0,0,R,0,TAU);x.fill();x.strokeStyle='rgba(160,180,255,.22)';x.lineWidth=.8;x.stroke();
  const ph=.3+.5*Math.sin(t*.8);x.save();x.beginPath();x.moveTo(0,-R);x.arc(0,0,R,-Math.PI/2,Math.PI/2,true);x.ellipse(0,0,Math.max(.01,Math.abs(ph))*R,R,0,Math.PI/2,-Math.PI/2,ph<0);x.closePath();
  const g=x.createLinearGradient(-R,0,R,0);g.addColorStop(0,'#ffffff');g.addColorStop(.4,T.c1);g.addColorStop(1,T.c2);x.fillStyle=g;x.fill();x.clip();
  x.fillStyle='rgba(120,90,40,.22)';[[-.6,.15,.2],[-.3,.55,.13],[-.7,-.4,.12],[-.15,-.6,.09],[.1,.2,.16]].forEach(([p,q,z])=>{x.beginPath();x.arc(p*R,q*R,z*R,0,TAU);x.fill()});x.restore();
  const sw=Math.sin(t*2.2)*.5,ex=Math.sin(sw)*r*.9,ey=R+Math.cos(sw)*r*.9;x.strokeStyle='rgba(255,255,255,.6)';x.lineWidth=.6;x.beginPath();x.moveTo(0,R*.98);x.lineTo(ex,ey);x.stroke();
  star(x,ex,ey+r*.25,r*.34,sw);x.fillStyle='#fff';x.fill();x.restore()},
 // ringed giant: wide two-band ring with a gap, bands that drift (it turns), a storm spot crossing, ring shadow, a moon that goes behind
 ring(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const k=.3,ma=t*1.6,mx=Math.cos(ma)*r*2.4,my=Math.sin(ma)*r*.75,moon=()=>{x.fillStyle='#fff';x.beginPath();x.arc(mx,my,r*.17,0,TAU);x.fill()};
  x.save();x.translate(b.x,b.y);x.rotate(-.4+Math.sin(t*.5)*.08);
  const band=(o,i,c,al,front)=>{x.fillStyle=hexA(c,al);x.beginPath();x.ellipse(0,0,r*o,r*o*k,0,front?0:Math.PI,front?Math.PI:TAU);x.ellipse(0,0,r*i,r*i*k,0,front?Math.PI:TAU,front?0:Math.PI,true);x.closePath();x.fill()};
  const RA=b.ang!==undefined?b.ang:t*2,deco=front=>{[[1.97,.58,'#ffffff',16],[1.5,.8,T.c2,12]].forEach(([R,w,c,N],bi)=>{x.lineCap='round';x.strokeStyle=hexA(c,front?.6:.35);x.lineWidth=r*.11;for(let j=0;j<5;j++){const a0=RA*w+j*TAU/5+bi;x.beginPath();let on=false;for(let m=0;m<=7;m++){const a=a0+m*.07,ok=(Math.sin(a)>=0)===!!front,px=Math.cos(a)*R*r,py=Math.sin(a)*R*r*k;if(ok){on?x.lineTo(px,py):x.moveTo(px,py);on=true}else on=false}x.stroke()}
   x.fillStyle=hexA('#ffffff',front?.95:.5);for(let i=0;i<N;i++){const a=RA*w+i*TAU/N+(i%3)*.13;if((Math.sin(a)>=0)!==!!front)continue;const rr=R*r*(1+((i*37)%7-3)*.025);x.beginPath();x.arc(Math.cos(a)*rr,Math.sin(a)*rr*k,r*(i%4?.05:.08),0,TAU);x.fill()}})};
  if(my<0)moon();band(2.15,1.8,T.c2,.85,0);band(1.7,1.3,T.c1,.65,0);deco(0);
  x.save();x.beginPath();x.arc(0,0,r,0,TAU);x.clip();x.fillStyle=T.c1;x.fillRect(-r,-r,r*2,r*2);
  for(let i=-4;i<=4;i++){x.fillStyle=i%2?hexA(T.c2,.75):'rgba(255,255,255,.18)';x.beginPath();for(let j=0;j<=12;j++){const u=-r+j*r/6;x.lineTo(u,i*r*.24+Math.sin(u/r*2+t*1.5+i)*r*.05)}for(let j=12;j>=0;j--){const u=-r+j*r/6;x.lineTo(u,i*r*.24+r*.1+Math.sin(u/r*2+t*1.5+i)*r*.05)}x.fill()}
  const sx=((t*.35)%1)*r*2.6-r*1.3;x.fillStyle=hexA(T.c2,.95);x.beginPath();x.ellipse(sx,r*.32,r*.26,r*.13,0,0,TAU);x.fill();x.strokeStyle='rgba(255,255,255,.6)';x.lineWidth=.7;x.stroke();
  x.strokeStyle='rgba(0,0,20,.35)';x.lineWidth=r*.18;x.beginPath();x.ellipse(0,-r*.08,r*1.55,r*1.55*k,0,0,Math.PI);x.stroke();
  const g=x.createRadialGradient(-r*.4,-r*.45,0,0,0,r*1.05);g.addColorStop(0,'rgba(255,255,255,.5)');g.addColorStop(.55,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,20,.55)');x.fillStyle=g;x.fillRect(-r,-r,r*2,r*2);x.restore();
  band(2.15,1.8,T.c2,.95,1);band(1.7,1.3,T.c1,.8,1);
  deco(1);if(my>=0)moon();x.restore()},
 // two petal layers turning opposite ways, stamen dots
 petal(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const A=b.ang!==undefined?b.ang*.6:t*1.2;for(let i=0;i<6;i++){const a=A+i*TAU/6;petal(x,b.x+Math.cos(a)*r*.62,b.y+Math.sin(a)*r*.62,r*.78,a,T.c1)}
  for(let i=0;i<5;i++){const a=-A*1.3+i*TAU/5;petal(x,b.x+Math.cos(a)*r*.36,b.y+Math.sin(a)*r*.36,r*.48,a,T.c2)}
  x.fillStyle='#ffe3a0';for(let i=0;i<6;i++){const a=i*TAU/6+t;x.beginPath();x.arc(b.x+Math.cos(a)*r*.2,b.y+Math.sin(a)*r*.2,r*.09,0,TAU);x.fill()}},
 // iridescent soap bubble that wobbles
 bubble(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const sx=1+.07*Math.sin(t*7),sy=1-.07*Math.sin(t*7);x.save();x.translate(b.x,b.y);x.scale(sx,sy);
  const cg=x.createConicGradient?x.createConicGradient(t,0,0):null;if(cg){[T.c1,'#ff9fe0','#fff2a8',T.c2,T.c1].forEach((c,i)=>cg.addColorStop(i/4,hexA(c,.45)))}
  x.fillStyle=hexA(T.c1,.12);x.beginPath();x.arc(0,0,r*1.15,0,TAU);x.fill();x.strokeStyle=cg||T.c1;x.lineWidth=r*.22;x.beginPath();x.arc(0,0,r*1.05,0,TAU);x.stroke();
  x.strokeStyle='rgba(255,255,255,.8)';x.lineWidth=1;x.beginPath();x.arc(0,0,r*1.15,0,TAU);x.stroke();
  x.fillStyle='#fff';x.beginPath();x.ellipse(-r*.45,-r*.5,r*.3,r*.15,-.7,0,TAU);x.fill();x.beginPath();x.arc(r*.5,r*.45,r*.09,0,TAU);x.fill();x.restore()},
 // spinning vinyl record: grooves, coloured label, moving sheen
 vinyl(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);const R=r*1.2;x.fillStyle='#0b0b10';x.beginPath();x.arc(b.x,b.y,R,0,TAU);x.fill();
  x.strokeStyle='rgba(255,255,255,.09)';x.lineWidth=.6;for(let k=.5;k<1;k+=.1){x.beginPath();x.arc(b.x,b.y,R*k,0,TAU);x.stroke()}
  const a=b.ang!==undefined?b.ang*2.5:t*5;x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=R*.18;x.beginPath();x.arc(b.x,b.y,R*.78,a,a+.5);x.stroke();x.beginPath();x.arc(b.x,b.y,R*.78,a+Math.PI,a+Math.PI+.5);x.stroke();
  const g=x.createLinearGradient(b.x-R*.4,b.y,b.x+R*.4,b.y);g.addColorStop(0,T.c1);g.addColorStop(1,T.c2);x.fillStyle=g;x.beginPath();x.arc(b.x,b.y,R*.4,0,TAU);x.fill();
  x.fillStyle='#fff';x.beginPath();x.arc(b.x+Math.cos(a)*R*.24,b.y+Math.sin(a)*R*.24,R*.05,0,TAU);x.fill();x.fillStyle='#0b0b10';x.beginPath();x.arc(b.x,b.y,R*.07,0,TAU);x.fill();
  x.strokeStyle=hexA(T.c1,.9);x.lineWidth=1.2;x.beginPath();x.arc(b.x,b.y,R,0,TAU);x.stroke()},
 // mirror ball: flickering tiles and light spikes
 disco(x,b,r,T,t){glow(x,b.x,b.y,r,T.c1);x.save();x.beginPath();x.arc(b.x,b.y,r*1.1,0,TAU);x.clip();const n=7,s=r*2.2/n;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=.5+.5*Math.sin(i*1.7+j*2.3+t*6),c=v>.85?'#ffffff':v>.5?T.c1:v>.25?T.c2:'#1a1f3a';x.fillStyle=c;const sh=Math.cos((j-n/2+.5)/n*Math.PI);x.fillRect(b.x-r*1.1+i*s+(1-sh)*s*.3,b.y-r*1.1+j*s,s*.9*sh,s*.9)}
  const g=x.createRadialGradient(b.x-r*.4,b.y-r*.4,0,b.x,b.y,r*1.2);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,20,.5)');x.fillStyle=g;x.fillRect(b.x-r*1.2,b.y-r*1.2,r*2.4,r*2.4);x.restore();
  for(let i=0;i<3;i++){const a=t*1.3+i*2.1,L=r*(1.8+.6*Math.sin(t*4+i));x.strokeStyle=hexA(i%2?T.c2:'#ffffff',.6);x.lineWidth=1;x.beginPath();x.moveTo(b.x+Math.cos(a)*r*1.1,b.y+Math.sin(a)*r*1.1);x.lineTo(b.x+Math.cos(a)*L,b.y+Math.sin(a)*L);x.stroke()}},
};
// ---------- spinning silhouette orbs: b.ang = current angle, b.sp = spin speed (jumps on every hit, then eases back) ----------
// fast spin draws two fading copies behind the shape (motion blur), so the speed-up is easy to see
function spinDraw(x,b,r,T,draw){glow(x,b.x,b.y,r,T.c1);const sp=Math.min(1,Math.max(0,(b.sp-2)/20));
 for(let k=2;k>=0;k--){if(k&&sp<.05)continue;x.save();x.globalAlpha=k?sp*(.35/k):1;x.translate(b.x,b.y);x.rotate(b.ang-k*.22*sp*2);draw(x,r*1.45,T);x.restore()}x.globalAlpha=1;
 if(sp>.15){x.strokeStyle=hexA(T.c1,sp*.6);x.lineWidth=1.2;for(let i=0;i<2;i++){const a=b.ang+i*Math.PI;x.beginPath();x.arc(b.x,b.y,r*1.75,a,a+.9*sp);x.stroke()}}}
const SPIN={
 pinwheel(x,R,T){for(let i=0;i<4;i++){x.save();x.rotate(i*Math.PI/2);x.fillStyle=i%2?T.c1:T.c2;x.beginPath();x.moveTo(0,0);x.lineTo(R,0);x.quadraticCurveTo(R*.9,-R*.75,0,-R*.02);x.fill();
  x.fillStyle='rgba(255,255,255,.35)';x.beginPath();x.moveTo(0,0);x.lineTo(R*.95,-R*.05);x.quadraticCurveTo(R*.6,-R*.45,0,-R*.02);x.fill();x.restore()}x.fillStyle='#fff';x.beginPath();x.arc(0,0,R*.14,0,TAU);x.fill()},
 gear(x,R,T){const n=10;x.fillStyle=T.c1;x.beginPath();for(let i=0;i<n*2;i++){const a0=i/(n*2)*TAU,a1=(i+1)/(n*2)*TAU,rr=i%2?R*.78:R;x.arc(0,0,rr,a0,a1)}x.closePath();
  x.arc(0,0,R*.32,0,TAU,true);x.fill('evenodd');x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=1;x.stroke();x.fillStyle=T.c2;for(let i=0;i<5;i++){x.save();x.rotate(i*TAU/5);x.fillRect(R*.3,-R*.07,R*.42,R*.14);x.restore()}
  x.fillStyle='#fff';x.beginPath();x.arc(0,0,R*.16,0,TAU);x.fill()},
 shuriken(x,R,T){const g=x.createLinearGradient(-R,-R,R,R);g.addColorStop(0,'#ffffff');g.addColorStop(.4,T.c1);g.addColorStop(1,T.c2);x.fillStyle=g;x.beginPath();
  for(let i=0;i<4;i++){const a=i*Math.PI/2;x.lineTo(Math.cos(a)*R,Math.sin(a)*R);x.lineTo(Math.cos(a+Math.PI/4)*R*.3,Math.sin(a+Math.PI/4)*R*.3)}x.closePath();x.arc(0,0,R*.14,0,TAU,true);x.fill('evenodd');
  x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=1;for(let i=0;i<4;i++){const a=i*Math.PI/2;x.beginPath();x.moveTo(Math.cos(a)*R,Math.sin(a)*R);x.lineTo(Math.cos(a+Math.PI/4)*R*.3,Math.sin(a+Math.PI/4)*R*.3);x.stroke()}},
 propeller(x,R,T){for(let i=0;i<3;i++){x.save();x.rotate(i*TAU/3);const g=x.createLinearGradient(0,0,R,0);g.addColorStop(0,hexA(T.c2,.95));g.addColorStop(1,hexA(T.c1,.85));x.fillStyle=g;x.beginPath();x.moveTo(R*.16,-R*.1);x.bezierCurveTo(R*.45,-R*.78,R*1.02,-R*.62,R*.96,-R*.08);x.bezierCurveTo(R*.92,R*.28,R*.5,R*.3,R*.16,R*.1);x.closePath();x.fill();x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=.8;x.stroke();x.restore()}
  x.fillStyle=T.c2;x.beginPath();x.arc(0,0,R*.2,0,TAU);x.fill()},
 galaxy(x,R,T){for(let arm=0;arm<2;arm++)for(let i=0;i<22;i++){const f=i/22,a=arm*Math.PI+f*3.6,rr=R*(.12+.9*f);x.fillStyle=hexA(i%3?T.c1:'#ffffff',1-f*.6);x.beginPath();x.arc(Math.cos(a)*rr,Math.sin(a)*rr*.8,R*(.13-.08*f),0,TAU);x.fill()}
  const g=x.createRadialGradient(0,0,0,0,0,R*.35);g.addColorStop(0,'#fff');g.addColorStop(1,hexA(T.c2,0));x.fillStyle=g;x.beginPath();x.arc(0,0,R*.35,0,TAU);x.fill()},
 snowstar(x,R,T){x.strokeStyle=T.c1;x.lineCap='round';for(let i=0;i<6;i++){x.save();x.rotate(i*Math.PI/3);x.lineWidth=R*.16;x.beginPath();x.moveTo(0,0);x.lineTo(R,0);x.stroke();x.lineWidth=R*.1;x.strokeStyle=T.c2;
  [[.45,.28],[.72,.2]].forEach(([p,l])=>{x.beginPath();x.moveTo(R*p,0);x.lineTo(R*(p+l*.7),-R*l);x.moveTo(R*p,0);x.lineTo(R*(p+l*.7),R*l);x.stroke()});x.strokeStyle=T.c1;x.restore()}
  x.fillStyle='#fff';x.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3;x.lineTo(Math.cos(a)*R*.2,Math.sin(a)*R*.2)}x.fill()},
 boomerang(x,R,T){const g=x.createLinearGradient(-R,0,R,0);g.addColorStop(0,T.c2);g.addColorStop(.5,T.c1);g.addColorStop(1,T.c2);x.fillStyle=g;x.beginPath();x.moveTo(-R,-R*.55);x.quadraticCurveTo(-R*.2,-R*.35,0,R*.35);x.quadraticCurveTo(R*.2,-R*.35,R,-R*.55);
  x.quadraticCurveTo(R*1.05,-R*.25,R*.85,-R*.2);x.quadraticCurveTo(R*.15,-R*.05,0,R*.75);x.quadraticCurveTo(-R*.15,-R*.05,-R*.85,-R*.2);x.quadraticCurveTo(-R*1.05,-R*.25,-R,-R*.55);x.fill();
  x.strokeStyle='rgba(255,255,255,.75)';x.lineWidth=1;x.stroke();x.fillStyle='#fff';[[-R*.62,-R*.32],[R*.62,-R*.32],[0,R*.42]].forEach(([p,q])=>{x.beginPath();x.arc(p,q,R*.07,0,TAU);x.fill()})},
 clover(x,R,T){for(let i=0;i<4;i++){x.save();x.rotate(i*Math.PI/2+Math.PI/4);x.fillStyle=i%2?T.c1:T.c2;x.beginPath();x.moveTo(0,0);x.bezierCurveTo(-R*.15,-R*.5,-R*.75,-R*.6,-R*.5,-R*.95);x.quadraticCurveTo(-R*.2,-R*1.05,0,-R*.7);
  x.quadraticCurveTo(R*.2,-R*1.05,R*.5,-R*.95);x.bezierCurveTo(R*.75,-R*.6,R*.15,-R*.5,0,0);x.fill();x.strokeStyle='rgba(255,255,255,.55)';x.lineWidth=.8;x.beginPath();x.moveTo(0,-R*.05);x.lineTo(0,-R*.65);x.stroke();x.restore()}
  x.fillStyle='#fff';x.beginPath();x.arc(0,0,R*.1,0,TAU);x.fill()},
};
for(const k in SPIN)ORB[k]=(x,b,r,T)=>spinDraw(x,b,r,T,SPIN[k]);
// desk fan: the blades spin inside a wire guard that stays still; when it spins fast, wind lines blow out of it
ORB.propeller=(x,b,r,T,t)=>{spinDraw(x,b,r,T,SPIN.propeller);const R=r*1.45,sp=Math.min(1,Math.max(0,(b.sp-2)/20));x.save();x.translate(b.x,b.y);
 x.strokeStyle='rgba(235,245,255,.55)';x.lineWidth=.6;for(let i=0;i<16;i++){const a=i/16*TAU;x.beginPath();x.moveTo(Math.cos(a)*R*.32,Math.sin(a)*R*.32);x.lineTo(Math.cos(a)*R*1.08,Math.sin(a)*R*1.08);x.stroke()}
 x.lineWidth=.8;[.62,.85].forEach(k=>{x.beginPath();x.arc(0,0,R*k,0,TAU);x.stroke()});x.strokeStyle='rgba(255,255,255,.9)';x.lineWidth=1.8;x.beginPath();x.arc(0,0,R*1.1,0,TAU);x.stroke();
 const g=x.createRadialGradient(-R*.08,-R*.08,0,0,0,R*.3);g.addColorStop(0,'#fff');g.addColorStop(1,T.c1);x.fillStyle=g;x.beginPath();x.arc(0,0,R*.28,0,TAU);x.fill();x.strokeStyle='rgba(255,255,255,.9)';x.lineWidth=.8;x.stroke();
 star(x,0,0,R*.12,0);x.fillStyle=T.c2;x.fill();
 if(sp>.1){x.strokeStyle='#ffffff';x.lineWidth=1;x.lineCap='round';for(let i=0;i<3;i++){const y0=(i-1)*R*.55,ph=(t*3+i*.33)%1,x0=R*(1.3+ph*1.2);x.globalAlpha=sp*.8*(1-ph);x.beginPath();x.moveTo(x0,y0);x.quadraticCurveTo(x0+R*.4,y0-R*.25,x0+R*.8,y0);x.stroke();x.beginPath();x.moveTo(-x0,y0);x.quadraticCurveTo(-x0-R*.4,y0-R*.25,-x0-R*.8,y0);x.stroke()}x.globalAlpha=1}
 x.restore()};
// ---------- level-reward orbs ----------
// big eighth note (head, stem, flag) centred on 0,0; f = fill/stroke style
function bnote(x,r,f){x.fillStyle=f;x.strokeStyle=f;x.lineWidth=r*.17;x.lineCap='round';x.beginPath();x.ellipse(-r*.22,r*.42,r*.34,r*.25,-.45,0,TAU);x.fill();x.beginPath();x.moveTo(r*.08,r*.34);x.lineTo(r*.08,-r*.62);x.bezierCurveTo(r*.1,-r*.4,r*.62,-r*.35,r*.5,r*.02);x.stroke()}
// Lv15: a bold eighth note inside a dark disc, bouncing on the beat with sound arcs on both sides
ORB.solonote=(x,b,r,T,t)=>{glow(x,b.x,b.y,r,T.c1);const bt=(t*2)%1,pu=Math.exp(-bt*7);x.save();x.translate(b.x,b.y);x.scale(1+pu*.1,1+pu*.1);
 x.fillStyle='#0c1030';x.beginPath();x.arc(0,0,r*1.15,0,TAU);x.fill();x.strokeStyle=hexA(T.c1,.95);x.lineWidth=r*.16;x.stroke();
 const g=x.createLinearGradient(0,-r,0,r);g.addColorStop(0,'#ffffff');g.addColorStop(1,T.c1);bnote(x,r,g);
 x.fillStyle='rgba(255,255,255,.5)';x.beginPath();x.ellipse(-r*.5,-r*.62,r*.28,r*.1,-.6,0,TAU);x.fill();x.restore();
 x.strokeStyle=hexA(T.c2,.75*(1-bt));x.lineWidth=1.2;const rr=r*(1.35+bt*.7);x.beginPath();x.arc(b.x,b.y,rr,-.5,.5);x.stroke();x.beginPath();x.arc(b.x,b.y,rr,Math.PI-.5,Math.PI+.5);x.stroke()};
// Lv50: a metronome in a dark disc, the pendulum swings with the beat and a tick flashes at each end of the swing
ORB.metronome=(x,b,r,T,t)=>{glow(x,b.x,b.y,r,T.c1);const ph=t*TAU*.9,a=Math.sin(ph)*.55,cs=Math.abs(Math.cos(ph)),tk=cs<.12?1-cs/.12:0;x.save();x.translate(b.x,b.y);
 x.fillStyle='#0c1030';x.beginPath();x.arc(0,0,r*1.15,0,TAU);x.fill();x.strokeStyle=hexA(T.c1,.95);x.lineWidth=r*.16;x.stroke();
 x.save();x.beginPath();x.arc(0,0,r*1.1,0,TAU);x.clip();
 const g=x.createLinearGradient(-r*.6,0,r*.6,0);g.addColorStop(0,T.c1);g.addColorStop(1,T.c2);
 x.fillStyle=g;x.beginPath();x.moveTo(-r*.62,r*.85);x.lineTo(-r*.24,-r*.78);x.lineTo(r*.24,-r*.78);x.lineTo(r*.62,r*.85);x.closePath();x.fill();
 x.fillStyle='rgba(8,10,30,.85)';x.beginPath();x.moveTo(-r*.09,r*.62);x.lineTo(-r*.06,-r*.6);x.lineTo(r*.06,-r*.6);x.lineTo(r*.09,r*.62);x.closePath();x.fill();
 const py=r*.6,L=r*1.2,ex=Math.sin(a)*L,ey=py-Math.cos(a)*L;x.lineCap='round';x.strokeStyle='#0c1030';x.lineWidth=r*.2;x.beginPath();x.moveTo(0,py);x.lineTo(ex,ey);x.stroke();x.strokeStyle='#ffffff';x.lineWidth=r*.1;x.stroke();
 x.save();x.translate(Math.sin(a)*L*.62,py-Math.cos(a)*L*.62);x.rotate(a);x.fillStyle='#ffd36b';x.fillRect(-r*.15,-r*.1,r*.3,r*.2);x.restore();x.restore();
 if(tk>0){const sg=Math.sign(a)||1;x.strokeStyle=hexA('#ffffff',tk*.85);x.lineWidth=1.2;for(let k=0;k<2;k++){x.beginPath();x.arc(0,0,r*(1.35+k*.28),sg>0?-.5:Math.PI-.5,sg>0?.5:Math.PI+.5);x.stroke()}}
 x.restore()};
// Lv100 set: a golden disc with a dark note cut into it, three small notes circling, a twinkle on the rim
ORB.lv100=(x,b,r,T,t)=>{glow(x,b.x,b.y,r*1.2,T.c1);
 for(let i=0;i<3;i++){const a=t*1.8+i*TAU/3;note(x,b.x+Math.cos(a)*r*1.85,b.y+Math.sin(a)*r*1.5,r*.42,hexA(T.c2,.9))}
 const g=x.createRadialGradient(b.x-r*.35,b.y-r*.4,0,b.x,b.y,r*1.15);g.addColorStop(0,'#ffffff');g.addColorStop(.45,T.c1);g.addColorStop(1,T.c2);x.fillStyle=g;x.beginPath();x.arc(b.x,b.y,r*1.12,0,TAU);x.fill();
 x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=1;x.stroke();
 x.save();x.translate(b.x,b.y+r*.03);bnote(x,r*.95,'rgba(26,12,58,.88)');x.restore();
 const tw=Math.max(0,Math.sin(t*4)),sx=b.x+Math.cos(-.8)*r*1.12,sy=b.y+Math.sin(-.8)*r*1.12;x.strokeStyle=`rgba(255,255,255,${tw})`;x.lineWidth=1;x.beginPath();x.moveTo(sx-r*.5*tw,sy);x.lineTo(sx+r*.5*tw,sy);x.moveTo(sx,sy-r*.5*tw);x.lineTo(sx,sy+r*.5*tw);x.stroke()};
// ---------- trails: (ctx, history H newest last, radius, colours, time, scene, ball) ----------
const nrm=(H,i)=>{const a=H[Math.max(0,i-1)],c=H[Math.min(H.length-1,i+1)];let dx=c.x-a.x,dy=c.y-a.y;const l=Math.hypot(dx,dy)||1;return[-dy/l,dx/l]};
const emit=(s,o)=>s.P.push(Object.assign({l:.6,m:.6},o));
// smooth-curve helpers for the organic trails: a path through midpoints, smoothstep, a stable random seed and birth time per history point
const spth=(x,P,cont)=>{cont?x.lineTo(P[0][0],P[0][1]):x.moveTo(P[0][0],P[0][1]);for(let i=1;i<P.length-1;i++)x.quadraticCurveTo(P[i][0],P[i][1],(P[i][0]+P[i+1][0])/2,(P[i][1]+P[i+1][1])/2);const L=P[P.length-1];x.lineTo(L[0],L[1])};
const sstep=u=>u<=0?0:u>=1?1:u*u*(3-2*u);
const pseed=(p,t)=>{if(p.q===undefined){p.q=Math.random();p.q2=Math.random();p.bt=t}return p};
const ribbonP=(x,P,W)=>{const Lf=[],Rt=[];P.forEach((p,i)=>{const a=P[Math.max(0,i-1)],c=P[Math.min(P.length-1,i+1)];let dx=c[0]-a[0],dy=c[1]-a[1];const l=Math.hypot(dx,dy)||1,w=W(i);Lf.push([p[0]-dy/l*w,p[1]+dx/l*w]);Rt.push([p[0]+dy/l*w,p[1]-dx/l*w])});x.beginPath();spth(x,Lf);spth(x,Rt.reverse(),true);x.closePath()};
const TRAIL={
 ribbon(x,H,r,T){for(let i=1;i<H.length;i++){const k=i/H.length;x.strokeStyle=hexA(T.c1,k*.7);x.lineWidth=r*1.6*k;x.lineCap='round';x.beginPath();x.moveTo(H[i-1].x,H[i-1].y);x.lineTo(H[i].x,H[i].y);x.stroke()}},
 // three thin strands twisting around the path
 braid(x,H,r,T,t){[T.c1,T.c2,'#ffffff'].forEach((c,k)=>{x.strokeStyle=c;x.lineCap='round';for(let i=1;i<H.length;i++){const f=i/H.length,[nx,ny]=nrm(H,i),o=Math.sin(i*.55-t*9+k*2.09)*r*.75*f,[px,py]=nrm(H,i-1),o2=Math.sin((i-1)*.55-t*9+k*2.09)*r*.75*f;
   x.globalAlpha=f*.9;x.lineWidth=r*.28*f+.4;x.beginPath();x.moveTo(H[i-1].x+px*o2,H[i-1].y+py*o2);x.lineTo(H[i].x+nx*o,H[i].y+ny*o);x.stroke()}});x.globalAlpha=1},
 // sparks flung off with gravity, drawn as short streaks; only a hairline behind the ball
 spark(x,H,r,T,t,s,b){for(let i=0;i<2;i++)emit(s,{x:b.x,y:b.y,vx:rnd(-50,50),vy:rnd(-60,10),ay:140,k:'streak',c:Math.random()<.4?'#ffffff':T.c1,s:rnd(.8,1.6),l:.45,m:.45});
  x.strokeStyle=hexA(T.c1,.35);x.lineWidth=.8;x.beginPath();H.forEach((p,i)=>i?x.lineTo(p.x,p.y):x.moveTo(p.x,p.y));x.stroke()},
 // a flickering tongue of flame plus rising embers
 flame(x,H,r,T,t,s,b){const n=H.length;if(n<3)return;const Lp=[],Rp=[];for(let i=0;i<n;i++){const f=i/n,[nx,ny]=nrm(H,i),w=r*1.25*f*(1+.3*Math.sin(i*1.4+t*22)),lift=(1-f)*r*1.2;Lp.push([H[i].x+nx*w,H[i].y+ny*w-lift]);Rp.push([H[i].x-nx*w,H[i].y-ny*w-lift])}
  [[1,T.c1,.75],[.55,T.c2,.85],[.25,'#ffffff',.9]].forEach(([sc,c,al])=>{x.fillStyle=hexA(c,al);x.beginPath();x.moveTo(H[0].x,H[0].y-r);for(let i=0;i<n;i++){const p=Lp[i];x.lineTo(H[i].x+(p[0]-H[i].x)*sc,H[i].y+(p[1]-H[i].y)*sc)}for(let i=n-1;i>=0;i--){const p=Rp[i];x.lineTo(H[i].x+(p[0]-H[i].x)*sc,H[i].y+(p[1]-H[i].y)*sc)}x.fill()});
  if(Math.random()<.5)emit(s,{x:b.x+rnd(-4,4),y:b.y,vx:rnd(-8,8),vy:rnd(-40,-20),k:'dot',c:T.c2,s:rnd(.8,1.5),l:.6,m:.6})},
 // bubbles only: they wobble and rise
 bubble(x,H,r,T,t,s,b){if(Math.random()<.6)emit(s,{x:b.x+rnd(-3,3),y:b.y,vx:rnd(-4,4),vy:rnd(-28,-10),k:'bub',wb:rnd(0,6),c:Math.random()<.3?'#ffffff':T.c1,s:rnd(1.5,4),l:1.1,m:1.1})},
 // a flowering vine: a smooth tapering stem that sways, leaves and blossoms placed irregularly and anchored where they grew,
 // buds that ease open into soft gradient blossoms as they age, gentle sway, falling petals and pollen; drawn solid (not additive)
 petal(x,H,r,T,t,s,b){const n=H.length;if(n<4)return;x.save();x.globalCompositeOperation='source-over';
  const P=H.map((p,i)=>{pseed(p,t);if(p.fl===undefined){let near=false;for(let k=1;k<=3;k++)if(H[i-k]&&H[i-k].fl)near=true;p.fl=p.q<.2&&!near}const f=(n-1-i)/n,[nx,ny]=nrm(H,i),o=Math.sin(p.bt*9)*r*.7*sstep(f*2)+Math.sin(t*2+p.bt*5)*r*.12*f;return[p.x+nx*o,p.y+ny*o,nx,ny,f,p]});
  const fade=f=>1-sstep((f-.72)/.28);
  ribbonP(x,P,i=>r*(.05+.16*sstep(P[i][4]*1.6))*fade(P[i][4]));x.fillStyle='#4f9f58';x.fill();
  x.beginPath();spth(x,P.map(p=>[p[0]-p[3]*r*.04,p[1]+p[2]*r*.04]));x.strokeStyle='rgba(190,245,170,.5)';x.lineWidth=r*.05;x.lineCap='round';x.stroke();
  const leaf=(L,c1,c2)=>{const g=x.createLinearGradient(0,0,L,0);g.addColorStop(0,c1);g.addColorStop(1,c2);x.fillStyle=g;x.beginPath();x.moveTo(0,0);x.bezierCurveTo(L*.3,-L*.42,L*.75,-L*.36,L,0);x.bezierCurveTo(L*.75,L*.3,L*.3,L*.36,0,0);x.fill();
   x.strokeStyle='rgba(225,255,210,.45)';x.lineWidth=.5;x.beginPath();x.moveTo(L*.05,0);x.quadraticCurveTo(L*.5,-L*.04,L*.9,0);x.stroke()};
  const pet=(L,W,c0,c1)=>{const g=x.createRadialGradient(0,0,0,0,0,L);g.addColorStop(0,c0);g.addColorStop(1,c1);x.fillStyle=g;x.beginPath();x.moveTo(0,0);x.bezierCurveTo(L*.25,-W*1.1,L*.85,-W*1.05,L,-W*.22);x.quadraticCurveTo(L*.9,0,L,W*.22);x.bezierCurveTo(L*.85,W*1.05,L*.25,W*1.1,0,0);x.fill()};
  // leaves and tendrils first, flowers on top
  P.forEach(([px,py,nx,ny,f,p])=>{if(p.q<.2||p.q>.52)return;const al=fade(f);if(al<=0)return;const sd=p.q2<.5?1:-1,g=sstep(f*3.2);x.globalAlpha=al;
   if(p.q>.47){x.strokeStyle='#8fd486';x.lineWidth=.8;x.beginPath();x.moveTo(px,py);const a0=Math.atan2(ny*sd,nx*sd);let cx=px,cy=py;for(let k=1;k<=16;k++){const q=k/16,an=a0+sd*q*q*5.5,st=r*.11*g*(1-q*.6);cx+=Math.cos(an)*st;cy+=Math.sin(an)*st;x.lineTo(cx,cy)}x.stroke();return}
   x.save();x.translate(px,py);x.rotate(Math.atan2(ny*sd,nx*sd)-.6*sd+Math.sin(t*2.2+p.q*20)*.18);x.strokeStyle='#4f9f58';x.lineWidth=.8;x.beginPath();x.moveTo(0,0);x.lineTo(r*.2*g,0);x.stroke();x.translate(r*.18*g,0);leaf(r*(.5+.7*g)*(.8+.4*p.q2),'#3f8f48','#a6e690');x.restore()});
  P.forEach(([px,py,nx,ny,f,p])=>{if(!p.fl)return;const al=fade(f);if(al<=0)return;const sd=p.q<.1?1:-1,o=sstep((f-.04)/.5),sz=.8+.45*p.q2,sw=Math.sin(t*1.8+p.q2*30)*.12;
   const ang=Math.atan2(ny*sd,nx*sd)+sw,fx=px+Math.cos(ang)*r*.58,fy=py+Math.sin(ang)*r*.58;x.globalAlpha=Math.min(1,al*1.6);
   x.strokeStyle='#4f9f58';x.lineWidth=.9;x.beginPath();x.moveTo(px,py);x.quadraticCurveTo(px+nx*sd*r*.5+Math.cos(ang+1)*r*.2,py+ny*sd*r*.5+Math.sin(ang+1)*r*.2,fx,fy);x.stroke();
   x.save();x.translate(fx,fy);x.rotate(p.q2*6+sw*2);
   if(o<.25){const bs=r*(.24+.38*o)*sz;x.fillStyle='#5aa860';x.beginPath();x.ellipse(-bs*.3,0,bs*.45,bs*.55,0,0,TAU);x.fill();const bg=x.createRadialGradient(bs*.2,0,0,bs*.2,0,bs);bg.addColorStop(0,T.c2||'#fff');bg.addColorStop(1,T.c1);x.fillStyle=bg;x.beginPath();x.ellipse(bs*.25,0,bs*.7,bs*.5,0,0,TAU);x.fill();x.restore();return}
   const R=r*(.4+.42*o)*sz*(.4+.6*al),op=sstep((o-.2)/.8);for(let k=0;k<5;k++){x.save();x.rotate(k*TAU/5);x.scale(.45+.55*op,1);pet(R,R*.42,T.c2||'#ffffff',T.c1);x.restore()}
   x.fillStyle=hexA('#ffffff',.5);for(let k=0;k<5;k++){const q=k*TAU/5+TAU/10;x.beginPath();x.ellipse(Math.cos(q)*R*.3,Math.sin(q)*R*.3,R*.16,R*.07,q,0,TAU);x.fill()}
   const cg=x.createRadialGradient(0,0,0,0,0,R*.22);cg.addColorStop(0,'#fff6c0');cg.addColorStop(1,'#ffc85a');x.fillStyle=cg;x.beginPath();x.arc(0,0,R*.2,0,TAU);x.fill();
   x.fillStyle='#ffe9a0';for(let k=0;k<7;k++){const q=k*TAU/7+.3,d=R*(.3+.06*(k%2))*op;x.beginPath();x.arc(Math.cos(q)*d,Math.sin(q)*d,.7,0,TAU);x.fill()}x.restore()});
  x.globalAlpha=1;x.restore();
  if(n>8&&Math.random()<.04){const p=P[(n*.25)|0];emit(s,{x:p[0],y:p[1],vx:rnd(-8,8),vy:rnd(3,10),k:'pet',c:T.c1,s:rnd(1.8,2.6),rot:rnd(0,6),l:1.3,m:1.3})}
  if(Math.random()<.05){const p=P[(n*rnd(.2,.8))|0];emit(s,{x:p[0],y:p[1],vx:rnd(-4,4),vy:rnd(-12,-5),k:'dot',c:'#fff3b0',s:rnd(.5,.9),l:1,m:1})}},
 // frost: a soft icy mist, a fine tapering ice thread, and curved frost feathers that grow out where the ball passed, each at its own
 // angle and length, barbs curling toward the tip; soft glints breathe at the tips; fine snow drifts down
 snow(x,H,r,T,t,s,b){const n=H.length;if(n<4)return;x.save();x.globalCompositeOperation='lighter';x.lineCap='round';x.lineJoin='round';
  const P=H.map((p,i)=>{pseed(p,t);return[p.x,p.y,(n-1-i)/n,p]});
  for(let i=0;i<n;i+=2){const[cx,cy,f]=P[i],R=r*(.5+.85*sstep(f)),al=.12*(1-f*.85),g=x.createRadialGradient(cx,cy,0,cx,cy,R);g.addColorStop(0,hexA(T.c1,al));g.addColorStop(1,hexA(T.c1,0));x.fillStyle=g;x.beginPath();x.arc(cx,cy,R,0,TAU);x.fill()}
  ribbonP(x,P,i=>r*.11*(1-P[i][2])+.15);x.fillStyle='rgba(235,250,255,.4)';x.fill();
  P.forEach(([px,py,f,p],i)=>{if(p.q>.48||i<1||i>n-2)return;const al=1-sstep((f-.7)/.3);if(al<=0)return;const[nx,ny]=nrm(H,i),sd=p.q2<.5?1:-1,g=sstep(f*2.4),
    bx=H[i-1].x-H[i+1].x,by=H[i-1].y-H[i+1].y,bl=Math.hypot(bx,by)||1,ang=Math.atan2(ny*sd+by/bl*(1+.8*p.q),nx*sd+bx/bl*(1+.8*p.q)),L=r*(.8+1.6*p.q2)*g,cv=(p.q*2-.5)*sd;if(L<1)return;
   x.save();x.translate(px,py);x.rotate(ang);x.globalAlpha=al;
   const sp=u=>[L*u,Math.sin(u*Math.PI*.8)*cv*L*.25];
   x.beginPath();x.moveTo(0,-r*.1);x.quadraticCurveTo(L*.5,cv*L*.25-r*.06,L,sp(1)[1]);x.quadraticCurveTo(L*.5,cv*L*.25+r*.06,0,r*.1);x.fillStyle='rgba(230,250,255,.85)';x.fill();
   const nb=4+((p.q2*2)|0);for(let k=1;k<=nb;k++){const u=k/(nb+1),[qx,qy]=sp(u),bl2=L*.3*(1-u*.65)*(.8+.4*Math.sin(k*2.3+p.q*9));[-1,1].forEach(d=>{const bg=x.createLinearGradient(qx,qy,qx+bl2,qy+d*bl2*.3);bg.addColorStop(0,`rgba(225,248,255,${.6*(1-u*.35)})`);bg.addColorStop(1,'rgba(200,240,255,0)');x.strokeStyle=bg;x.lineWidth=.9*(1-u*.4);x.beginPath();x.moveTo(qx,qy);x.bezierCurveTo(qx+bl2*.3,qy+d*bl2*.5,qx+bl2*.75,qy+d*bl2*.5,qx+bl2,qy+d*bl2*.15);x.stroke()})}
   const[tx,ty]=sp(1),pu=Math.max(0,Math.sin(t*3+p.q*40)),gr=r*(.15+.35*pu*pu),gg=x.createRadialGradient(tx,ty,0,tx,ty,gr);gg.addColorStop(0,`rgba(255,255,255,${.85*pu*pu})`);gg.addColorStop(1,'rgba(200,240,255,0)');x.fillStyle=gg;x.beginPath();x.arc(tx,ty,gr,0,TAU);x.fill();x.restore()});
  x.globalAlpha=1;x.restore();
  if(Math.random()<.1){const p=P[(n*rnd(.1,.7))|0];emit(s,{x:p[0]+rnd(-r*.5,r*.5),y:p[1],vx:rnd(-3,3),vy:rnd(5,12),k:'dot',c:Math.random()<.5?'#ffffff':T.c1,s:rnd(.4,.9),l:1,m:1})}},
 // blocky staircase snapped to a grid, two colours
 pixel(x,H,r,T){const g=Math.max(3,r*.55),seen=new Set();for(let i=H.length-1;i>=0;i--){const f=i/H.length,qx=Math.round(H[i].x/g),qy=Math.round(H[i].y/g),k=qx+','+qy;if(seen.has(k))continue;seen.add(k);
  const z=g*(.4+.6*f);x.fillStyle=hexA((qx+qy)%2?T.c1:T.c2,f);x.fillRect(qx*g-z/2|0,qy*g-z/2|0,Math.ceil(z),Math.ceil(z))}},
 // a five-line staff following the ball, notes riding on it
 note(x,H,r,T,t){const n=H.length;for(let k=-2;k<=2;k++){x.strokeStyle=hexA(T.c1,.5);x.lineWidth=.6;x.beginPath();for(let i=0;i<n;i++){const[nx,ny]=nrm(H,i),o=k*r*.3*(i/n);i?x.lineTo(H[i].x+nx*o,H[i].y+ny*o):x.moveTo(H[i].x+nx*o,H[i].y+ny*o)}x.stroke()}
  x.font=`${r*1.2|0}px serif`;x.textAlign='center';for(let i=3;i<n-2;i+=5){const f=i/n,[nx,ny]=nrm(H,i),o=((i*7)%5-2)*r*.3*f;x.fillStyle=hexA(i%2?T.c2:'#ffffff',f);x.fillText(['♪','♫','♩','♬'][i%4],H[i].x+nx*o,H[i].y+ny*o+r*.35)}},
 // comet: a soft cloud-like dust tail built from overlapping glows that drifts aside and widens as it ages, a curving blue ion tail of soft
 // glows with two flowing streamers, twinkling grains, and a gentle coma; no hard edges
 comet(x,H,r,T,t,s,b){const n=H.length;if(n<4)return;x.save();x.globalCompositeOperation='lighter';x.lineCap='round';x.lineJoin='round';
  const p0=H[Math.max(0,n-5)];let ux=p0.x-b.x,uy=p0.y-b.y;const l=Math.hypot(ux,uy)||1;ux/=l;uy/=l;
  // the tail follows the way the ball actually came (the player's choice, 2026-12-21: a tail held straight back looked stiff), its corners
  // (walls, meteors) softened by a short weighted average; the newest point stays on the ball
    const SM=H.map((p,i)=>{if(i===n-1)return{x:p.x,y:p.y};let sx=0,sy=0,w=0;for(let k=-3;k<=3;k++){const j=Math.min(n-1,Math.max(0,i+k)),q=4-Math.abs(k);sx+=H[j].x*q;sy+=H[j].y*q;w+=q}return{x:sx/w,y:sy/w}});
  const D=H.map((p,i)=>{pseed(p,t);const f=(n-1-i)/n,[qx,qy]=nrm(SM,i),o=Math.sin(t*1.6+p.bt*3)*r*.15*f;return[SM[i].x+qx*o,SM[i].y+qy*o,f,p,qx,qy]});
  D.forEach(([cx,cy,f])=>{const R=r*(.7+2.7*sstep(f)),al=.34*Math.pow(1-f,1.1),g=x.createRadialGradient(cx,cy,0,cx,cy,R);g.addColorStop(0,`rgba(255,244,215,${al})`);g.addColorStop(.45,`rgba(255,222,160,${al*.55})`);g.addColorStop(1,'rgba(255,200,130,0)');x.fillStyle=g;x.beginPath();x.arc(cx,cy,R,0,TAU);x.fill()});
  D.forEach(([cx,cy,f,p,nx,ny])=>{if(p.q>.6)return;const R=r*(.7+2.7*sstep(f))*(p.q2*2-1)*.7,tw=.5+.5*Math.sin(t*6+p.q*50);x.fillStyle=`rgba(255,240,215,${.7*(1-f)*tw})`;x.beginPath();x.arc(cx+nx*R,cy+ny*R,.5+.6*tw,0,TAU);x.fill()});
  // ion tail: follows the dust tail's centre line and carries on past its end, so the blue streamers trail behind the gold dust
  const Q=D.slice().reverse().map(d=>[d[0],d[1]]),o0=Q[Q.length-1],o1=Q[Math.max(0,Q.length-4)];let ex=o0[0]-o1[0],ey=o0[1]-o1[1];const el=Math.hypot(ex,ey)||1;ex/=el;ey/=el;for(let m=1;m<=7;m++)Q.push([o0[0]+ex*r*m,o0[1]+ey*r*m]);
  const QL=Q.length,QA=u=>{const fi=u*(QL-1),i=Math.min(QL-2,fi|0),k=fi-i,a=Q[i],c=Q[i+1];let dx=c[0]-a[0],dy=c[1]-a[1];const l2=Math.hypot(dx,dy)||1;return[a[0]+dx*k,a[1]+dy*k,-dy/l2,dx/l2]},U0=.38;
  for(let m=0;m<=16;m++){const u=U0+(1-U0)*m/16,v=(u-U0)/(1-U0),bell=Math.sin(Math.PI*v),[cx,cy]=QA(u),R=r*(.5+.9*v),g=x.createRadialGradient(cx,cy,0,cx,cy,R);g.addColorStop(0,hexA(T.c1,.22*bell));g.addColorStop(1,hexA(T.c1,0));x.fillStyle=g;x.beginPath();x.arc(cx,cy,R,0,TAU);x.fill()}
  {const[ax,ay]=QA(U0),[zx,zy]=QA(1);[[.5,r*.15,0],[-.6,r*.1,1.7],[1.1,r*.08,3.1]].forEach(([q,w,ph])=>{const pts=[];for(let m=0;m<=14;m++){const u=U0+(1-U0)*m/14,v=(u-U0)/(1-U0),[cx,cy,nx,ny]=QA(u),o=q*r*.7*v+Math.sin(v*7-t*9+ph)*r*.3*v;pts.push([cx+nx*o,cy+ny*o])}
   const g=x.createLinearGradient(ax,ay,zx,zy);g.addColorStop(0,hexA(T.c1,0));g.addColorStop(.3,hexA('#ffffff',.6));g.addColorStop(.6,hexA(T.c1,.45));g.addColorStop(1,hexA(T.c1,0));x.strokeStyle=g;x.lineWidth=w;x.beginPath();spth(x,pts);x.stroke()})}
  const cg=x.createRadialGradient(b.x,b.y,0,b.x,b.y,r*3);cg.addColorStop(0,hexA(T.c1,.45));cg.addColorStop(.35,hexA(T.c1,.16));cg.addColorStop(1,hexA(T.c1,0));x.fillStyle=cg;x.beginPath();x.arc(b.x,b.y,r*3,0,TAU);x.fill();x.restore();
  if(Math.random()<.25)emit(s,{x:b.x,y:b.y,vx:ux*rnd(12,30)+rnd(-8,8),vy:uy*rnd(12,30)+rnd(-8,8),k:'dot',c:'#ffe6b0',s:rnd(.5,1),l:.8,m:.8})},

 // jagged electric arc re-rolled every frame, with a forked branch
 // lightning: a main channel re-struck ~25 times a second (not every frame, so it reads as discrete strikes), forks that branch again,
 // a plasma glow around the ball, little arcs crawling over its surface, and sparks where the bolt bends
 lightning(x,H,r,T,t,s,b){const n=H.length;if(n<4)return;s.lz=(s.lz||0)-1/60;
  if(!s.lb||s.lz<=0){s.lz=.04;const main=H.map((p,i)=>{const[nx,ny]=nrm(H,i),j=(Math.random()-.5)*r*.8*Math.sin(i/n*Math.PI);return[p.x+nx*j,p.y+ny*j]});
   const forks=[];const fork=(x0,y0,a,L,dep)=>{const pts=[[x0,y0]];let cx=x0,cy=y0;for(let i=0;i<4;i++){a+=rnd(-.6,.6);cx+=Math.cos(a)*L/4;cy+=Math.sin(a)*L/4;pts.push([cx,cy])}forks.push({pts,dep});if(dep<1&&Math.random()<.3)fork(cx,cy,a+rnd(-.8,.8),L*.55,dep+1)};
   for(let k=0;k<2;k++){const i=(n*(.25+Math.random()*.6))|0,[nx,ny]=nrm(H,i),sg=Math.random()<.5?1:-1;const bx=H[Math.max(0,i-2)].x-H[i].x,by=H[Math.max(0,i-2)].y-H[i].y,bl=Math.hypot(bx,by)||1;fork(main[i][0],main[i][1],Math.atan2(ny*sg+by/bl*1.2,nx*sg+bx/bl*1.2)+rnd(-.3,.3),r*rnd(.8,1.5),0)}
   s.lb={main,forks,fl:Math.random()<.18?1:.75}}
  const{main,forks,fl}=s.lb,line=(pts,w,c)=>{x.strokeStyle=c;x.lineWidth=w;x.lineJoin='miter';x.lineCap='round';x.beginPath();pts.forEach((p,i)=>i?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1]));x.stroke()};
  line(main,r*.7,hexA(T.c1,.12*fl));line(main,r*.32,hexA(T.c1,.45*fl));line(main,r*.18,hexA(T.c2,.95));line(main,r*.07,'#ffffff');
  for(const f of forks){line(f.pts,f.dep?.6:1.2,hexA(T.c2,.8*fl));line(f.pts,f.dep?.25:.5,'rgba(255,255,255,.9)')}
  for(let i=3;i<main.length-1;i+=8){const p=main[i];x.fillStyle=hexA('#ffffff',.7*fl);x.beginPath();x.arc(p[0],p[1],.9,0,TAU);x.fill()}
  const g=x.createRadialGradient(b.x,b.y,r*.6,b.x,b.y,r*1.8);g.addColorStop(0,hexA(T.c1,.35*fl));g.addColorStop(1,hexA(T.c1,0));x.fillStyle=g;x.beginPath();x.arc(b.x,b.y,r*1.8,0,TAU);x.fill();
  x.strokeStyle='#ffffff';x.lineWidth=.7;for(let k=0;k<1;k++){const a=t*7+k*3+Math.random()*.4;x.beginPath();for(let i=0;i<=5;i++){const aa=a+i*.18,rr=r*(1.05+Math.random()*.25);i?x.lineTo(b.x+Math.cos(aa)*rr,b.y+Math.sin(aa)*rr):x.moveTo(b.x+Math.cos(aa)*rr,b.y+Math.sin(aa)*rr)}x.stroke()}
  if(Math.random()<.08)emit(s,{x:b.x,y:b.y,vx:rnd(-40,40),vy:rnd(-40,40),k:'streak',c:T.c2,s:.7,l:.2,m:.2})},
 // afterimages: fading copies of the orb's outline
 ghost(x,H,r,T){for(let i=0;i<H.length-2;i+=4){const f=i/H.length;x.strokeStyle=hexA(i%8?T.c2:T.c1,f*.8);x.lineWidth=1.5;x.beginPath();x.arc(H[i].x,H[i].y,r*(.6+.4*f),0,TAU);x.stroke();x.fillStyle=hexA(T.c1,f*.15);x.fill()}},
 ink(x,H,r,T){for(let i=1;i<H.length;i++){const k=i/H.length;x.strokeStyle=hexA(T.c1,k*.35);x.lineWidth=r*2.8*k;x.lineCap='round';x.beginPath();x.moveTo(H[i-1].x,H[i-1].y);x.lineTo(H[i].x,H[i].y);x.stroke()}
  for(let i=1;i<H.length;i++){const k=i/H.length;x.strokeStyle=`rgba(14,16,22,${k*.9})`;x.lineWidth=r*2.2*k*(.7+.3*Math.sin(i*1.7));x.lineCap='round';x.beginPath();x.moveTo(H[i-1].x,H[i-1].y);x.lineTo(H[i].x,H[i].y);x.stroke()}},
};
// ---------- level-reward trails ----------
// Lv25: a hairline along the path with a string of note glyphs hung on it, bobbing in turn
TRAIL.notestring=(x,H,r,T,t)=>{const n=H.length;if(n<4)return;
 x.strokeStyle=hexA(T.c1,.35);x.lineWidth=.8;x.beginPath();H.forEach((p,i)=>i?x.lineTo(p.x,p.y):x.moveTo(p.x,p.y));x.stroke();
 for(let i=n-4;i>=2;i-=4){const f=i/n,[nx,ny]=nrm(H,i),o=Math.sin(t*5+i*.9)*r*.55*f;x.globalAlpha=f;note(x,H[i].x+nx*o,H[i].y+ny*o,r*(.3+.8*f),i%8<4?T.c1:T.c2)}x.globalAlpha=1};
// Lv65: a gold meteor with a white-hot core drags an unrolled five-line staff that fans out behind it, stars twinkling on the lines
TRAIL.meteorscore=(x,H,r,T,t,s,b)=>{const n=H.length;if(n<4)return;x.lineCap='round';
 for(let i=1;i<n;i++){const f=i/n;x.strokeStyle=hexA(T.c1,f*.5);x.lineWidth=r*1.5*f;x.beginPath();x.moveTo(H[i-1].x,H[i-1].y);x.lineTo(H[i].x,H[i].y);x.stroke()}
 for(let i=1;i<n;i++){const f=i/n;x.strokeStyle=hexA('#ffffff',f*.85);x.lineWidth=r*.34*f;x.beginPath();x.moveTo(H[i-1].x,H[i-1].y);x.lineTo(H[i].x,H[i].y);x.stroke()}
 for(let k=-2;k<=2;k++){if(!k)continue;x.strokeStyle=hexA('#ffffff',.45);x.lineWidth=.7;x.beginPath();for(let i=0;i<n;i++){const[nx,ny]=nrm(H,i),o=k*r*.55*(1-i/n);i?x.lineTo(H[i].x+nx*o,H[i].y+ny*o):x.moveTo(H[i].x+nx*o,H[i].y+ny*o)}x.stroke()}
 for(let i=2;i<n-3;i+=6){const f=i/n,[nx,ny]=nrm(H,i),o=(((i*7)%5)-2)*r*.34*(1-f),tw=.5+.5*Math.sin(t*6+i);star(x,H[i].x+nx*o,H[i].y+ny*o,r*(.2+.35*f)*(.6+.6*tw),i);x.fillStyle=hexA(i%12?T.c2:T.c1,f);x.fill()}
 if(Math.random()<.3)emit(s,{x:b.x,y:b.y,vx:rnd(-30,30),vy:rnd(-10,40),ay:60,k:'star',c:T.c1,s:rnd(.9,1.8),l:.6,m:.6})};
// Lv100 set: a wide gold-violet ribbon with the note string riding on it
TRAIL.lv100=(x,H,r,T,t,s,b)=>{const n=H.length;if(n<4)return;x.lineCap='round';
 for(let i=1;i<n;i++){const f=i/n;x.strokeStyle=hexA(T.c2,f*.4);x.lineWidth=r*2.1*f;x.beginPath();x.moveTo(H[i-1].x,H[i-1].y);x.lineTo(H[i].x,H[i].y);x.stroke();x.strokeStyle=hexA(T.c1,f*.7);x.lineWidth=r*.8*f;x.stroke()}
 TRAIL.notestring(x,H,r,T,t);
 if(Math.random()<.2)emit(s,{x:b.x,y:b.y,vx:rnd(-25,25),vy:rnd(-30,10),k:'star',c:'#ffffff',s:rnd(.8,1.5),l:.6,m:.6})};
// ---------- hits ----------
// ---------- hits: px,py = contact point on the wall, dir = direction back into the field (+1 = rightwards) ----------
function hit(kind,P,px,py,T,dir){const add=o=>P.push(Object.assign({l:.6,m:.6},o));
 const N=(n,f)=>{for(let i=0;i<n;i++)f(i)},A0=dir>0?0:Math.PI,fan=(spread)=>A0+rnd(-spread,spread);
 switch(kind){
 // default: two rings a beat apart plus a fan of sparks
 case'ring':add({x:px,y:py,k:'ring',c:T.c1,s:4,g:55});add({x:px,y:py,k:'ring',c:'#ffffff',s:2,g:32,l:.35,m:.35});add({x:px,y:py,k:'ring',c:T.c2,s:3,g:70,del:.08,l:.5,m:.5});
  N(8,i=>{const a=fan(1.1),v=rnd(40,80);add({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v,k:'streak',c:i%2?T.c1:'#fff',s:1,l:.35,m:.35})});break;
 // starburst: a lens-flare cross flashes and turns, a ring of little stars circles the point and twinkles out (nothing flies away)
 case'starburst':add({x:px,y:py,k:'flare',c:T.c1,s:34,l:.5,m:.5});N(8,i=>add({x:px,y:py,k:'orbit',c:i%2?T.c2:'#ffffff',a:i/8*TAU,R:17,w:dir*5,s:2.6,del:.04,l:.75,m:.75}));break;
 // companion (同行星芒): two lens-flare crosses, cyan and gold, turning against each other, and a few stars of both colours circling the point
 case'companion':add({x:px,y:py,k:'flare',c:T.c1,s:36,l:.55,m:.55});add({x:px,y:py,k:'flare',c:T.c2,s:32,l:.55,m:.55,rd:-1,ro:Math.PI/8,del:.04});N(6,i=>add({x:px,y:py,k:'orbit',c:i%2?T.c2:T.c1,a:i/6*TAU,R:19,w:dir*(i%2?-5:5),s:2.4,del:.06,l:.75,m:.75}));break;
 // firework: main shell bursts, then three delayed crackles
 case'firework':N(26,i=>{const a=i/26*TAU,v=rnd(55,95);add({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v,ay:70,k:'streak',c:i%2?T.c1:T.c2,s:1.4,l:.8,m:.8})});
  N(3,j=>{const a=fan(1),d=rnd(28,45),cx=px+Math.cos(a)*d,cy=py+Math.sin(a)*d;N(9,i=>{const b=i/9*TAU;add({x:cx,y:cy,vx:Math.cos(b)*35,vy:Math.sin(b)*35,ay:50,k:'dot',c:j%2?'#ffffff':T.c2,s:1.1,del:.22+j*.08,l:.4,m:.4})})});break;
 // splash: a crown of droplets on arcs, two flat ripples and fine mist
 case'splash':add({x:px,y:py,k:'ring',c:T.c1,s:3,g:45,flat:1});add({x:px,y:py,k:'ring',c:T.c2,s:2,g:30,flat:1,del:.12,l:.5,m:.5});
  N(14,i=>add({x:px,y:py,vx:dir*rnd(15,65),vy:rnd(-85,-25),ay:190,k:'drop',c:i%3?'#bff3ff':T.c1,s:rnd(1.3,2.4),l:.8,m:.8}));N(10,i=>add({x:px+dir*rnd(0,10),y:py+rnd(-14,14),vx:dir*rnd(5,20),vy:rnd(-8,8),k:'smoke',c:'#bff3ff',s:2,g:6,l:.6,m:.6}));break;
 // petals: a flower blooms open on the wall, then its petals come loose and drift down, tumbling and swaying
 case'petal':add({x:px+dir*8,y:py,k:'bloom',c:T.c1,c2:T.c2,s:14,l:.55,m:.55});N(10,i=>{const a=i/10*TAU;add({x:px+dir*8+Math.cos(a)*9,y:py+Math.sin(a)*9,vx:dir*rnd(6,22),vy:rnd(-6,6),ay:18,sway:rnd(2,4),ph:rnd(0,6),k:'fall',c:i%2?T.c1:T.c2,s:rnd(2.6,3.6),rot:a,del:.4,l:1.6,m:1.6})});break;
 // shatter: ice crystals grow out of the wall, crack, then burst into falling shards
 case'shatter':add({x:px,y:py,k:'ice',c:T.c1,a:A0,s:22,seed:Math.random()*1e4,l:.45,m:.45});N(10,i=>{const a=fan(1.1);add({x:px+Math.cos(a)*10,y:py+Math.sin(a)*10,vx:Math.cos(a)*rnd(30,70),vy:Math.sin(a)*rnd(30,70)-20,ay:160,k:'tri',c:i%3?'#e6f9ff':T.c1,s:rnd(2,4),rot:rnd(0,6),del:.38,l:.7,m:.7})});add({x:px,y:py,k:'ring',c:'#ffffff',s:6,g:26,del:.38,l:.3,m:.3});break;
 // pixel: square shockwaves in steps, then pixels scattering
 case'pixel':N(3,i=>add({x:px,y:py,k:'sqring',c:i%2?T.c2:T.c1,s:4,g:40,del:i*.07,l:.4,m:.4}));N(14,i=>{const a=i/14*TAU;add({x:px,y:py,vx:Math.round(Math.cos(a)*3)*20,vy:Math.round(Math.sin(a)*3)*20,k:'sq',c:i%2?T.c1:T.c2,s:4,l:.55,m:.55})});break;
 // flame: one tongue of fire jets into the field and curls upward, then embers and smoke rise from where it was
 case'flame':add({x:px,y:py,k:'jet',c:T.c1,c2:T.c2,a:A0,s:42,l:.55,m:.55});add({x:px,y:py,k:'ring',c:T.c2,s:3,g:22,flat:1,l:.3,m:.3});N(8,i=>add({x:px+dir*rnd(10,35),y:py+rnd(-5,5),vx:dir*rnd(10,30),vy:rnd(-50,-20),k:'dot',c:'#ffd36b',s:rnd(.8,1.4),del:rnd(.1,.35),l:.7,m:.7}));N(3,i=>add({x:px+dir*rnd(25,45),y:py-6,vx:dir*rnd(4,10),vy:rnd(-22,-12),k:'smoke',c:'#3a2a2a',s:5,g:12,del:.35,l:1,m:1}));break;
 // heart: a big outline heart pops, small hearts float up
 case'heart':add({x:px+dir*6,y:py,k:'hring',c:T.c1,s:5,g:16,l:.5,m:.5});N(6,i=>add({x:px+dir*rnd(4,20),y:py+rnd(-8,8),vx:dir*rnd(5,18),vy:rnd(-50,-25),k:'heart',c:i%2?T.c1:T.c2,s:rnd(2.5,4.5),l:1,m:1}));break;
 // ink: a splat bursts with tendrils and droplets, its edge bleeds colour into the paper, then a brush draws an enso circle around it
 case'inkdrop':add({x:px+dir*14,y:py,k:'enso',c:'#efe6cf',c2:T.c1,s:15,a:rnd(0,TAU),l:1.3,m:1.3});add({x:px+dir*3,y:py,k:'splat',c:'#0e1016',c2:T.c1,s:6,seed:Math.random()*1e4,a:A0,l:1.3,m:1.3});break;
 // sound wave: arcs rolling into the field and an equaliser along the wall
 case'wave':N(4,i=>add({x:px,y:py,k:'arc',c:i%2?T.c2:T.c1,a:A0,s:6,g:60,del:i*.06,l:.5,m:.5}));N(7,i=>add({x:px,y:py+(i-3)*7,k:'bar',c:i%2?T.c1:T.c2,a:dir,s:rnd(10,26),l:.45,m:.45}));break;
 // thunderbolt: two forked bolts strike out from the wall with a flash
 case'bolt':N(2,i=>add({x:px,y:py,k:'bolt',c:i?T.c2:T.c1,a:A0+(i?.5:-.5)*rnd(.3,1),s:rnd(38,55),seed:Math.random()*1e4,l:.3,m:.3}));add({x:px,y:py,k:'smoke',c:'#ffffff',s:3,g:20,l:.18,m:.18});break;
 // music: a five-line staff unrolls from the wall and notes get written onto it one by one, then float up
 case'notes':add({x:px,y:py,k:'staff',c:T.c1,a:dir,s:46,l:1,m:1});N(5,i=>add({x:px+dir*(10+i*8),y:py+(2-((i*3)%5))*3+3,vx:0,vy:-8,k:'note',c:i%2?T.c1:'#ffffff',s:9,g:i,del:.08+i*.07,l:.8,m:.8}));break;
 // level reward Lv35: three notes stack into a chord on a short staff and rise a little, a ring spreads and an echo follows
 case'chord':add({x:px+dir*14,y:py,k:'chordp',c:T.c1,c2:T.c2,s:11,l:.75,m:.75});add({x:px+dir*26,y:py-4,k:'chordp',c:T.c2,c2:T.c1,s:7,del:.14,l:.6,m:.6});add({x:px,y:py,k:'ring',c:T.c1,s:3,g:38,l:.4,m:.4});
  N(6,i=>{const a=fan(1.1),v=rnd(35,70);add({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v,k:'streak',c:i%2?T.c2:'#ffffff',s:1,l:.3,m:.3})});break;
 // level reward Lv75: a timpani is struck, its head trembles, rings and sound arcs roll out
 case'timpani':add({x:px,y:py,k:'drum',c:T.c1,c2:T.c2,a:dir,s:17,l:.75,m:.75});N(3,i=>add({x:px,y:py,k:'ring',c:i%2?T.c2:T.c1,s:5,g:52,flat:1,del:i*.07,l:.5,m:.5}));
  N(3,i=>add({x:px,y:py,k:'arc',c:i%2?T.c2:'#ffffff',a:A0,s:8,g:55,del:.04+i*.06,l:.45,m:.45}));N(6,i=>{const a=fan(1.2),v=rnd(25,60);add({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v-10,ay:80,k:'dot',c:i%2?T.c2:'#ffffff',s:1.2,l:.45,m:.45})});break;
 // level reward Lv100 set: chord, lens-flare cross and a gold ring
 case'lv100':hit('chord',P,px,py,T,dir);hit('starburst',P,px,py,{c1:T.c1,c2:'#ffffff'},dir);add({x:px,y:py,k:'ring',c:T.c2,s:6,g:80,del:.1,l:.6,m:.6});break;
 // achievement: supernova
 case'nova':hit('starburst',P,px,py,T,dir);hit('firework',P,px,py,{c1:'#ffffff',c2:T.c1},dir);add({x:px,y:py,k:'ring',c:T.c2,s:6,g:90,l:.8,m:.8});add({x:px,y:py,k:'ring',c:'#ffffff',s:4,g:120,del:.15,l:.7,m:.7});break;
 // achievement: perfect dial — a precise clock face with 60 ticks snaps shut, its hand sweeps a full turn
 case'tick':add({x:px,y:py,k:'dial',c:T.c1,s:26,l:.7,m:.7});add({x:px,y:py,k:'ring',c:'#ffffff',s:26,g:-22,l:.35,m:.35});N(4,i=>add({x:px,y:py,k:'ray',c:'#ffffff',a:i*Math.PI/2+Math.PI/4,s:1,L:44,l:.3,m:.3,del:.25}));break;
 }}
function drawP(x,p,dt){if(p.del>0){p.del-=dt;return}p.l-=dt;if(p.vx!==undefined){p.vy+=(p.ay||0)*dt;if(p.curl){const c=Math.cos(p.curl*dt),s=Math.sin(p.curl*dt),vx=p.vx;p.vx=vx*c-p.vy*s;p.vy=vx*s+p.vy*c}p.x+=p.vx*dt;p.y+=p.vy*dt}
 const k=Math.max(0,p.l/p.m);x.globalAlpha=k;
 switch(p.k){
 case'dot':x.fillStyle=p.c;x.beginPath();x.arc(p.x,p.y,p.shrink?p.s*k:p.s,0,TAU);x.fill();break;
 case'drop':x.fillStyle=p.c;x.save();x.translate(p.x,p.y);x.rotate(Math.atan2(p.vy,p.vx));x.beginPath();x.ellipse(0,0,p.s*1.8,p.s,0,0,TAU);x.fill();x.restore();break;
 case'bub':{const ox=p.wb!==undefined?Math.sin(p.l*8+p.wb)*2:0;x.strokeStyle=p.c;x.lineWidth=1;x.beginPath();x.arc(p.x+ox,p.y,p.s,0,TAU);x.stroke();x.fillStyle='rgba(255,255,255,.7)';x.beginPath();x.arc(p.x+ox-p.s*.35,p.y-p.s*.35,p.s*.22,0,TAU);x.fill();break}
 case'streak':x.strokeStyle=p.c;x.lineWidth=p.s;x.lineCap='round';x.beginPath();x.moveTo(p.x,p.y);x.lineTo(p.x-p.vx*.05,p.y-p.vy*.05);x.stroke();break;
 case'pet':p.rot+=dt*3;petal(x,p.x,p.y,p.s,p.rot,p.c);break;
 case'flake':p.rot=(p.rot||0)+dt*2;x.strokeStyle=p.c;x.lineWidth=1;for(let i=0;i<3;i++){const a=i*Math.PI/3+p.rot;x.beginPath();x.moveTo(p.x-Math.cos(a)*p.s,p.y-Math.sin(a)*p.s);x.lineTo(p.x+Math.cos(a)*p.s,p.y+Math.sin(a)*p.s);x.stroke()}break;
 case'ring':{const rr=Math.max(.5,p.s+(1-k)*p.g);x.strokeStyle=p.c;x.lineWidth=2*k+.5;x.beginPath();p.flat?x.ellipse(p.x,p.y,rr*.4,rr,0,0,TAU):x.arc(p.x,p.y,rr,0,TAU);x.stroke();break}
 case'tri':p.rot+=dt*6;x.save();x.translate(p.x,p.y);x.rotate(p.rot);x.fillStyle=p.c;x.beginPath();x.moveTo(0,-p.s);x.lineTo(p.s*.8,p.s*.6);x.lineTo(-p.s*.8,p.s*.6);x.fill();if(Math.sin(p.rot*2)>.8){x.strokeStyle='#fff';x.lineWidth=.8;x.stroke()}x.restore();break;
 case'blot':{const rr=p.s+(1-k)*p.g;x.fillStyle=p.c;x.beginPath();x.arc(p.x,p.y,rr,0,TAU);x.fill();break}
 case'smoke':{const rr=p.s+(1-k)*p.g;x.globalAlpha=k*.45;x.fillStyle=p.c;x.beginPath();x.arc(p.x,p.y,rr,0,TAU);x.fill();break}
 case'sq':x.fillStyle=p.c;x.fillRect(p.x-p.s/2|0,p.y-p.s/2|0,p.s,p.s);break;
 case'sqring':{const rr=Math.round((p.s+(1-k)*p.g)/3)*3;x.strokeStyle=p.c;x.lineWidth=2;x.strokeRect(p.x-rr|0,p.y-rr|0,rr*2,rr*2);break}
 case'ray':{const L=(p.L||36)*(.25+(1-k)*.9);x.strokeStyle=p.c;x.lineWidth=p.s;x.lineCap='round';x.beginPath();x.moveTo(p.x+Math.cos(p.a)*L*.3,p.y+Math.sin(p.a)*L*.3);x.lineTo(p.x+Math.cos(p.a)*L,p.y+Math.sin(p.a)*L);x.stroke();break}
 case'star':star(x,p.x,p.y,p.s*(p.spin?1:1+(1-k)),p.spin?(1-k)*p.spin:0);x.fillStyle=p.c;x.fill();break;
 case'heart':heart(x,p.x,p.y,p.s);x.fillStyle=p.c;x.fill();break;
 case'hring':heart(x,p.x,p.y,p.s+(1-k)*p.g);x.strokeStyle=p.c;x.lineWidth=1.6;x.stroke();break;
 case'flower':for(let i=0;i<6;i++){const a=i*TAU/6+(1-k)*2;petal(x,p.x+Math.cos(a)*p.s*(1.4-k),p.y+Math.sin(a)*p.s*(1.4-k),p.s*.7,a,p.c)}break;
 case'frost':x.strokeStyle=p.c;x.lineWidth=1;for(let i=0;i<6;i++){const a=i*Math.PI/3,L=p.s*(1.6-k);x.beginPath();x.moveTo(p.x,p.y);x.lineTo(p.x+Math.cos(a)*L,p.y+Math.sin(a)*L);x.moveTo(p.x+Math.cos(a)*L*.6,p.y+Math.sin(a)*L*.6);x.lineTo(p.x+Math.cos(a+.4)*L*.8,p.y+Math.sin(a+.4)*L*.8);x.stroke()}break;
 case'arc':{const rr=p.s+(1-k)*p.g;x.strokeStyle=p.c;x.lineWidth=2.4*k+.4;x.beginPath();x.arc(p.x,p.y,rr,p.a-.9,p.a+.9);x.stroke();break}
 case'bar':{const L=p.s*Math.sin(k*Math.PI);x.fillStyle=p.c;x.fillRect(p.a>0?p.x+2:p.x-2-L,p.y-2,L,4);break}
 case'bolt':{let s=p.seed;const R=()=>(s=(s*16807)%2147483647)/2147483647;let cx=p.x,cy=p.y;const pts=[[cx,cy]];for(let i=1;i<=7;i++){const f=i/7;pts.push([p.x+Math.cos(p.a)*p.s*f+(R()-.5)*10,p.y+Math.sin(p.a)*p.s*f+(R()-.5)*10])}
  [[4,hexA(p.c,.35)],[1.6,p.c],[.6,'#fff']].forEach(([lw,c])=>{x.strokeStyle=c;x.lineWidth=lw;x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.stroke()});
  const m=pts[4];x.strokeStyle=p.c;x.lineWidth=.8;x.beginPath();x.moveTo(m[0],m[1]);x.lineTo(m[0]+(R()-.5)*20,m[1]+(R()-.5)*20+8);x.stroke();break}
 case'note':x.fillStyle=p.c;x.font=`${p.s|0}px serif`;x.textAlign='center';x.fillText(['♪','♫','♩','♬'][p.g%4],p.x,p.y);break;
 case'dial':{const sh=Math.min(1,(1-k)*4),R=p.s*(1.6-.6*sh);x.strokeStyle=p.c;x.lineWidth=1.4;x.beginPath();x.arc(p.x,p.y,R,0,TAU);x.stroke();
  for(let i=0;i<60;i++){const a=i/60*TAU,L=i%5?2:5;x.lineWidth=i%5?.6:1.4;x.beginPath();x.moveTo(p.x+Math.cos(a)*R,p.y+Math.sin(a)*R);x.lineTo(p.x+Math.cos(a)*(R-L),p.y+Math.sin(a)*(R-L));x.stroke()}
  const ha=-Math.PI/2+(1-k)*TAU*1.4;x.strokeStyle='#ffffff';x.lineWidth=1.6;x.beginPath();x.moveTo(p.x,p.y);x.lineTo(p.x+Math.cos(ha)*R*.85,p.y+Math.sin(ha)*R*.85);x.stroke();x.fillStyle='#fff';x.beginPath();x.arc(p.x,p.y,1.8,0,TAU);x.fill();break}
 case'flare':{const e=1-k,L=p.s*(.3+.7*Math.min(1,e*4))*(k<.5?k*2:1),rot=e*.8*(p.rd||1)+(p.ro||0);x.save();x.translate(p.x,p.y);x.rotate(rot);glow(x,0,0,4+6*k,p.c);
  for(let i=0;i<8;i++){const a=i*Math.PI/4,LL=i%2?L*.45:L,wd=i%2?1.2:2.4;x.fillStyle=i%2?hexA(p.c,.8):'#ffffff';x.beginPath();x.moveTo(Math.cos(a)*LL,Math.sin(a)*LL);x.lineTo(Math.cos(a+Math.PI/2)*wd,Math.sin(a+Math.PI/2)*wd);x.lineTo(Math.cos(a-Math.PI/2)*wd,Math.sin(a-Math.PI/2)*wd);x.fill()}
  x.fillStyle='#fff';x.beginPath();x.arc(0,0,3*k+1,0,TAU);x.fill();x.restore();break}
 case'orbit':{const e=1-k,R=p.R*(.3+.7*Math.min(1,e*3)),a=p.a+e*p.w;star(x,p.x+Math.cos(a)*R,p.y+Math.sin(a)*R,p.s*(.6+.6*Math.abs(Math.sin(e*12+p.a))),e*4);x.fillStyle=p.c;x.fill();break}
 case'bloom':{const o=Math.min(1,(1-k)*3);x.save();x.translate(p.x,p.y);x.rotate((1-k)*.6);for(let i=0;i<5;i++){x.save();x.rotate(i*TAU/5);x.scale(o,o);x.fillStyle=i%2?p.c:(p.c2||p.c);x.beginPath();x.moveTo(0,0);x.bezierCurveTo(-p.s*.55,-p.s*.35,-p.s*.45,-p.s,-p.s*.12,-p.s*1.05);x.lineTo(0,-p.s*.85);x.lineTo(p.s*.12,-p.s*1.05);x.bezierCurveTo(p.s*.45,-p.s,p.s*.55,-p.s*.35,0,0);x.fill();x.restore()}
  x.fillStyle='#ffe3a0';x.beginPath();x.arc(0,0,p.s*.22*o,0,TAU);x.fill();x.restore();break}
 case'fall':{p.vx*=.97;const ox=Math.sin(p.l*p.sway+p.ph)*4;x.save();x.translate(p.x+ox,p.y);x.rotate(p.rot+Math.sin(p.l*3)*.8);x.scale(1,Math.abs(Math.cos(p.l*4+p.ph))*.8+.2);x.fillStyle=p.c;x.beginPath();x.ellipse(0,0,p.s,p.s*.6,0,0,TAU);x.fill();x.restore();break}
 case'jet':{const e=1-k,L=p.s*(e<.25?e/.25:1)*(k<.3?k/.3:1)+2;x.save();x.translate(p.x,p.y);x.scale(Math.cos(p.a)>0?1:-1,1);
  [[1,p.c,.8],[.65,p.c2||'#ffd36b',.9],[.32,'#ffffff',.95]].forEach(([sc,c,al])=>{x.fillStyle=hexA(c,al);x.beginPath();x.moveTo(0,0);const top=[],bot=[];for(let i=1;i<=14;i++){const u=i/14,w=L*.24*sc*Math.sin(Math.PI*Math.pow(u,.6))*(1+.18*Math.sin(u*18+p.l*50)),cx=u*L*(.55+.45*sc),cy=-u*u*L*.3;top.push([cx,cy-w]);bot.push([cx,cy+w])}
   top.forEach(([a,b])=>x.lineTo(a,b));bot.reverse().forEach(([a,b])=>x.lineTo(a,b));x.closePath();x.fill()});x.restore();break}
 case'ice':{const e=1-k,g=Math.min(1,e*3.2);let s=p.seed;const R=()=>(s=(s*16807)%2147483647)/2147483647;x.save();x.translate(p.x,p.y);x.globalAlpha=e>.82?(1-e)/.18:1;
  for(let i=0;i<6;i++){const a=p.a+(i/5-.5)*2.2+(R()-.5)*.2,L=p.s*(.5+R()*.6)*g,w=2.2+R()*2;x.save();x.rotate(a);
   x.fillStyle=hexA(p.c,.6);x.beginPath();x.moveTo(0,-w);x.lineTo(L*.8,-w);x.lineTo(L,0);x.lineTo(L*.8,w);x.lineTo(0,w);x.fill();
   x.fillStyle='rgba(255,255,255,.75)';x.beginPath();x.moveTo(0,-w);x.lineTo(L*.8,-w);x.lineTo(L,0);x.lineTo(0,0);x.fill();x.restore()}
  if(e>.5){x.strokeStyle='rgba(255,255,255,.95)';x.lineWidth=.8;for(let i=0;i<5;i++){const a=p.a+(R()-.5)*2.4,L=p.s*.9*(e-.5)*2;x.beginPath();x.moveTo(0,0);x.lineTo(Math.cos(a)*L*.5+R()*3,Math.sin(a)*L*.5);x.lineTo(Math.cos(a)*L,Math.sin(a)*L);x.stroke()}}
  x.restore();break}
 case'staff':{const e=1-k,L=p.s*Math.min(1,e*4);for(let j=-2;j<=2;j++){x.strokeStyle=hexA(p.c,.75);x.lineWidth=.7;x.beginPath();for(let i=0;i<=12;i++){const u=i/12*L;x.lineTo(p.x+p.a*u,p.y+j*3+Math.sin(u*.15+e*6)*1.5*(u/p.s))}x.stroke()}
  x.strokeStyle='#fff';x.lineWidth=1.2;x.beginPath();x.moveTo(p.x+p.a*2,p.y-7);x.lineTo(p.x+p.a*2,p.y+7);x.stroke();break}
 case'enso':{const e=1-k,pr=Math.min(1,e/.35)*TAU*.92;if(pr<.05)break;x.save();x.translate(p.x,p.y);x.rotate(p.a);x.lineCap='round';
  x.strokeStyle=hexA(p.c2,.3);x.lineWidth=7;x.beginPath();x.arc(0,0,p.s,0,pr);x.stroke();
  const n=40;x.strokeStyle=p.c;for(let i=0;i<n;i++){const f=i/n,u0=f*pr,u1=(i+1)/n*pr;x.lineWidth=1+4.5*Math.sin(Math.PI*Math.pow(f,.7))*(f>.85?(1-f)/.15*.8+.2:1);x.beginPath();x.arc(0,0,p.s+Math.sin(f*9)*.6,u0,u1+.02);x.stroke()}
  if(e>.35){x.lineWidth=.5;for(let j=0;j<3;j++){x.beginPath();x.arc(0,0,p.s-2+j*2,pr-.5,pr-.05);x.stroke()}}x.restore();break}
 case'splat':{const e=1-k,g=Math.min(1,e*6);let s=p.seed;const R=()=>(s=(s*16807)%2147483647)/2147483647;x.save();x.translate(p.x,p.y);const lb=[];for(let i=0;i<14;i++)lb.push(.7+R()*.6);
  x.fillStyle=hexA(p.c2,.4*Math.min(1,e*2));x.beginPath();for(let i=0;i<=14;i++){const a=i/14*TAU,rr=p.s*g*lb[i%14]*(1.35+e*.5);x.lineTo(Math.cos(a)*rr,Math.sin(a)*rr)}x.fill();
  x.fillStyle=p.c;x.beginPath();for(let i=0;i<=14;i++){const a=i/14*TAU,rr=p.s*g*lb[i%14];x.lineTo(Math.cos(a)*rr,Math.sin(a)*rr)}x.fill();
  for(let i=0;i<7;i++){const a=p.a+(R()-.5)*2.6,L=p.s*g*(1.4+R()*1.6),w=1+R()*1.4,d=L+3+R()*4;x.beginPath();x.moveTo(Math.cos(a+.25)*p.s*.6*g,Math.sin(a+.25)*p.s*.6*g);x.lineTo(Math.cos(a)*L,Math.sin(a)*L);x.lineTo(Math.cos(a-.25)*p.s*.6*g,Math.sin(a-.25)*p.s*.6*g);x.fill();x.beginPath();x.arc(Math.cos(a)*d,Math.sin(a)*d,w*g,0,TAU);x.fill()}
  x.strokeStyle=hexA(p.c2,.7);x.lineWidth=.8;x.beginPath();for(let i=0;i<=14;i++){const a=i/14*TAU,rr=p.s*g*lb[i%14];x.lineTo(Math.cos(a)*rr,Math.sin(a)*rr)}x.stroke();
  x.fillStyle='rgba(255,255,255,.35)';x.beginPath();x.ellipse(-p.s*.3*g,-p.s*.35*g,p.s*.3*g,p.s*.12*g,-.6,0,TAU);x.fill();x.restore();break}

 case'chordp':{const e=1-k,u=Math.min(1,e*5),s=p.s;x.save();x.translate(p.x,p.y-e*10);x.scale(u,u);
  x.strokeStyle=hexA(p.c,.45);x.lineWidth=.6;for(let j=-2;j<=2;j++){x.beginPath();x.moveTo(-s*1.7,j*s*.9);x.lineTo(s*1.7,j*s*.9);x.stroke()}
  x.strokeStyle=p.c;x.lineWidth=s*.16;x.lineCap='round';x.beginPath();x.moveTo(s*.55,s*.9);x.lineTo(s*.55,-s*.9-s*2.3);x.stroke();
  [p.c,'#ffffff',p.c2||p.c].forEach((c,j)=>{x.fillStyle=c;x.beginPath();x.ellipse(0,(j-1)*s*.9,s*.62,s*.45,-.4,0,TAU);x.fill()});x.restore();break}
 case'drum':{const e=1-k,R=p.s*Math.min(1,e*6),vib=Math.sin(e*46)*(1-e)*.14;x.save();x.translate(p.x+p.a*R*.6,p.y);x.scale(p.a>0?1:-1,1);
  const g=x.createLinearGradient(-R*.6,0,0,0);g.addColorStop(0,'#5a3016');g.addColorStop(1,p.c2||'#d9904a');x.fillStyle=g;x.beginPath();x.ellipse(0,0,R*.6,R,0,Math.PI/2,Math.PI*1.5);x.closePath();x.fill();
  x.fillStyle='rgba(244,238,222,.92)';x.beginPath();x.ellipse(0,0,R*.28,R,0,0,TAU);x.fill();x.strokeStyle=p.c;x.lineWidth=1.4;x.stroke();
  x.strokeStyle=hexA(p.c,.55);x.lineWidth=.7;for(let j=1;j<=3;j++){x.beginPath();x.ellipse(0,0,R*.28*(1-j*.22)*(1+vib),R*(1-j*.22)*(1+vib),0,0,TAU);x.stroke()}
  x.fillStyle=hexA('#ffffff',Math.max(0,1-e*5));x.beginPath();x.arc(0,0,R*.3,0,TAU);x.fill();x.restore();break}
 }x.globalAlpha=1}
// ---------- frames ----------
function frame(kind,x,w,h,T,t,fl,ox,oy){const m=10,rr=14;const path=()=>{x.beginPath();x.roundRect(m,m,w-2*m,h-2*m,rr)};
x.save();if(ox){x.translate(ox,oy)}
 switch(kind){
 case'glow':path();x.strokeStyle=hexA(T.c1,.35+.5*fl);x.lineWidth=1.5+2*fl;x.shadowColor=T.c1;x.shadowBlur=6+14*fl;x.stroke();break;
 case'neon':path();x.strokeStyle=hexA(T.c1,.9);x.lineWidth=3;x.shadowColor=T.c1;x.shadowBlur=14+10*fl;x.stroke();x.shadowBlur=0;path();x.strokeStyle='rgba(255,255,255,.8)';x.lineWidth=1;x.stroke();break;
 case'gold':{path();const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#8a6420');g.addColorStop(.3+.1*Math.sin(t),'#ffe8a8');g.addColorStop(.6,'#c8952e');g.addColorStop(1,'#7a5518');x.strokeStyle=g;x.lineWidth=3+fl;x.shadowColor='#ffd36b';x.shadowBlur=4+12*fl;x.stroke();
  [[m,m],[w-m,m],[m,h-m],[w-m,h-m]].forEach(([a,b])=>{star(x,a,b,5,0);x.fillStyle='#ffe8a8';x.fill()});break}
 case'ice':path();x.strokeStyle=`rgba(220,245,255,${.6+.4*fl})`;x.lineWidth=2;x.shadowColor='#bfefff';x.shadowBlur=8+10*fl;x.stroke();x.shadowBlur=0;
  x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=1;for(let i=0;i<8;i++){const px=m+20+i*(w-2*m-40)/7;x.beginPath();x.moveTo(px,m);x.lineTo(px+3,m+6+i%3*3);x.lineTo(px+6,m);x.stroke()}break;
 case'rainbow':{path();const g=x.createLinearGradient(0,0,w,0);for(let i=0;i<=6;i++)g.addColorStop(i/6,`hsl(${(i*60+t*90)%360},90%,65%)`);x.strokeStyle=g;x.lineWidth=3+2*fl;x.shadowColor='#fff';x.shadowBlur=6*fl;x.stroke();break}
 case'ink':x.strokeStyle=`rgba(232,224,204,${.5+.35*fl})`;x.lineCap='round';[[m,m,w-m,m],[w-m,m,w-m,h-m],[w-m,h-m,m,h-m],[m,h-m,m,m]].forEach(([a,b,c,d],i)=>{x.lineWidth=2.5+fl*2;x.beginPath();x.moveTo(a,b);x.quadraticCurveTo((a+c)/2+(i%2?3:0),(b+d)/2+(i%2?0:2),c,d);x.stroke()});break;
 case'pixel':x.fillStyle=hexA(T.c1,.6+.4*fl);for(let xx=m;xx<w-m;xx+=6){x.fillRect(xx,m,4,4);x.fillRect(xx,h-m-4,4,4)}for(let yy=m;yy<h-m;yy+=6){x.fillRect(m,yy,4,4);x.fillRect(w-m-4,yy,4,4)}break;
 // level reward Lv100 set: a gold outer line, a thin violet inner line, small stars at the corners and a note on the top edge
 case'lv100':{path();const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#fff3c4');g.addColorStop(.5,T.c1);g.addColorStop(1,'#fff3c4');x.strokeStyle=g;x.lineWidth=2.5+fl;x.shadowColor=T.c1;x.shadowBlur=6+10*fl;x.stroke();x.shadowBlur=0;
  x.beginPath();x.roundRect(m+5,m+5,w-2*m-10,h-2*m-10,rr-4);x.strokeStyle=hexA(T.c2,.5+.3*fl);x.lineWidth=1;x.stroke();
  [[m,m],[w-m,m],[m,h-m],[w-m,h-m]].forEach(([a,c])=>{star(x,a,c,5,0);x.fillStyle='#fff3c4';x.fill()});note(x,w/2,m+1,5,'#fff3c4');break}
 }x.restore()}
// The game draws the frame through this: the (shadow-blurred, expensive) frame is painted into an offscreen canvas and only repainted
// when what it looks like has changed (the flash level in 1/24 steps; the two animated frames, gold and rainbow, in 1/20 s steps).
// A resting frame is then a single drawImage. Same arguments as frame(), plus the canvas scale.
const frameCache={},FPAD=44;
function frameC(kind,x,w,h,T,t,fl,ox,oy,dpr){
  dpr=dpr||1;const qf=Math.round(fl*24)/24,qt=kind==='gold'||kind==='rainbow'?Math.round(t*20)/20:0,key=kind+'|'+Math.round(w)+'x'+Math.round(h)+'|'+T.c1+'|'+T.c2+'|'+dpr;
  let e=frameCache.cur;
  if(!e||e.key!==key){const c=document.createElement('canvas');c.width=Math.ceil((w+2*FPAD)*dpr);c.height=Math.ceil((h+2*FPAD)*dpr);e=frameCache.cur={key,c,x:c.getContext('2d'),f:-1,t:-1}}
  if(e.f!==qf||e.t!==qt){e.x.setTransform(1,0,0,1,0,0);e.x.clearRect(0,0,e.c.width,e.c.height);e.x.setTransform(dpr,0,0,dpr,0,0);frame(kind,e.x,w,h,T,qt,qf,FPAD,FPAD);e.f=qf;e.t=qt}
  x.drawImage(e.c,ox-FPAD,oy-FPAD,w+2*FPAD,h+2*FPAD)}
const TIERS=[{n:'0',h:210,s:0},{n:'10',h:135,s:100},{n:'20',h:205,s:100},{n:'35',h:272,s:100},{n:'50',h:24,s:100},{n:'75',h:356,s:100},{n:'100',h:0,s:100,rb:1},{n:'★',h:46,s:100,gold:1}];
function hsl2hex(h,s,l){h=(h%360+360)%360;s/=100;l/=100;const a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};return'#'+f(0)+f(8)+f(4)}
// ---------- avatars: drawn in a 100-unit circle, rendered to an image at the size it is shown ----------
// layers: tinted base, background pattern, emblem, gloss, rim (each avatar has its own rim style)
const AVPAT={
 stars(x,a){let s=a.seed||7;const R=()=>(s=(s*16807)%2147483647)/2147483647;for(let i=0;i<26;i++){x.fillStyle=`rgba(255,255,255,${.15+R()*.45})`;x.beginPath();x.arc(R()*100,R()*100,R()*1.2+.3,0,TAU);x.fill()}},
 nebula(x,a){[[28,30,a.acc],[72,70,a.acc2||'#8f6bff']].forEach(([p,q,c])=>{const g=x.createRadialGradient(p,q,0,p,q,40);g.addColorStop(0,hexA(c,.3));g.addColorStop(1,hexA(c,0));x.fillStyle=g;x.fillRect(0,0,100,100)});AVPAT.stars(x,a)},
 waves(x,a){x.strokeStyle=hexA(a.acc,.16);x.lineWidth=2;for(let k=0;k<7;k++){x.beginPath();for(let i=0;i<=20;i++){const p=i*5,q=62+k*7+Math.sin(i*.8+k)*2.5;i?x.lineTo(p,q):x.moveTo(p,q)}x.stroke()}
  x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=1;[[24,30,3],[78,24,2],[70,40,1.5]].forEach(([p,q,z])=>{x.beginPath();x.arc(p,q,z,0,TAU);x.stroke()})},
 grid(x,a){x.fillStyle=hexA(a.acc,.1);for(let j=0;j<10;j++)for(let i=0;i<10;i++)if((i*3+j*7)%5===0)x.fillRect(i*10+1,j*10+1,8,8);x.strokeStyle=hexA(a.acc,.12);x.lineWidth=.6;for(let i=0;i<=100;i+=10){x.beginPath();x.moveTo(i,0);x.lineTo(i,100);x.moveTo(0,i);x.lineTo(100,i);x.stroke()}},
 rays(x,a){x.save();x.translate(50,50);for(let i=0;i<16;i++){x.rotate(TAU/16);x.fillStyle=hexA(a.acc,i%2?.05:.12);x.beginPath();x.moveTo(0,0);x.lineTo(60,-10);x.lineTo(60,10);x.fill()}x.restore()},
 petals(x,a){for(let i=0;i<9;i++){const p=(i*37)%100,q=(i*61)%100;petal(x,p,q,4,i,hexA(a.acc,.22))}},
 embers(x,a){const g=x.createLinearGradient(0,100,0,30);g.addColorStop(0,hexA(a.acc,.35));g.addColorStop(1,hexA(a.acc,0));x.fillStyle=g;x.fillRect(0,0,100,100);for(let i=0;i<14;i++){x.fillStyle=`rgba(255,${150+i*7},80,${.25+(i%3)*.15})`;x.fillRect((i*29)%100,30+(i*43)%70,1.6,1.6)}},
 frost(x,a){x.strokeStyle=hexA(a.acc,.18);x.lineWidth=1;for(let i=0;i<6;i++){const p=(i*41)%100,q=(i*67)%100;for(let k=0;k<3;k++){const t=k*Math.PI/3;x.beginPath();x.moveTo(p-Math.cos(t)*6,q-Math.sin(t)*6);x.lineTo(p+Math.cos(t)*6,q+Math.sin(t)*6);x.stroke()}}},
 neon(x,a){x.strokeStyle=hexA(a.acc,.25);x.lineWidth=1;for(let i=0;i<8;i++){x.beginPath();x.moveTo(50,62);x.lineTo(-30+i*23,100);x.stroke()}for(let k=0;k<4;k++){const q=66+k*k*3.5;x.beginPath();x.moveTo(0,q);x.lineTo(100,q);x.stroke()}
  x.fillStyle=hexA(a.acc2||'#ff6f95',.25);x.beginPath();x.arc(50,62,22,Math.PI,0);x.fill()},
 grooves(x,a){x.strokeStyle='rgba(255,255,255,.05)';x.lineWidth=1;for(let r=8;r<50;r+=3){x.beginPath();x.arc(50,50,r,0,TAU);x.stroke()}},
 sparkle(x,a){AVPAT.stars(x,a);for(let i=0;i<5;i++){star(x,(i*31+12)%100,(i*53+18)%100,2.2,0);x.fillStyle=hexA(a.acc,.6);x.fill()}},
};
const AVRIM={
 plain(x,a,S){x.strokeStyle=hexA(a.acc,.85);x.lineWidth=S<30?5:3.2;x.beginPath();x.arc(50,50,47.5,0,TAU);x.stroke()},
 grad(x,a,S){const g=x.createLinearGradient(0,0,100,100);g.addColorStop(0,'#ffffff');g.addColorStop(.35,a.acc);g.addColorStop(1,a.acc2||a.acc);x.strokeStyle=g;x.lineWidth=S<30?6:4;x.beginPath();x.arc(50,50,47,0,TAU);x.stroke()},
 double(x,a,S){x.strokeStyle=hexA(a.acc,.9);x.lineWidth=S<30?4:2.4;x.beginPath();x.arc(50,50,48,0,TAU);x.stroke();if(S>=30){x.lineWidth=1;x.strokeStyle=hexA(a.acc,.5);x.beginPath();x.arc(50,50,43.5,0,TAU);x.stroke()}},
 ticks(x,a,S){AVRIM.plain(x,a,S);if(S<30)return;x.strokeStyle=hexA('#ffffff',.6);x.lineWidth=1.2;for(let i=0;i<12;i++){const t=i/12*TAU;x.beginPath();x.moveTo(50+Math.cos(t)*41,50+Math.sin(t)*41);x.lineTo(50+Math.cos(t)*(i%3?43.5:45),50+Math.sin(t)*(i%3?43.5:45));x.stroke()}},
 dashed(x,a,S){x.strokeStyle=hexA(a.acc,.9);x.lineWidth=S<30?5:3.2;x.setLineDash(S<30?[]:[10,4]);x.beginPath();x.arc(50,50,47.5,0,TAU);x.stroke();x.setLineDash([])},
 pixel(x,a,S){x.fillStyle=a.acc;for(let i=0;i<40;i++){const t=i/40*TAU;x.fillRect(50+Math.cos(t)*46-2.5|0,50+Math.sin(t)*46-2.5|0,5,5)}},
 gold(x,a,S){AVRIM.grad(x,a,S);if(S<30)return;for(let i=0;i<4;i++){const t=i*Math.PI/2-Math.PI/4;star(x,50+Math.cos(t)*47,50+Math.sin(t)*47,4,0);x.fillStyle='#fff3c4';x.fill()}},
 fine(x,a,S){const g=x.createLinearGradient(0,0,100,100);g.addColorStop(0,'#e6d3a0');g.addColorStop(.5,'#a8843e');g.addColorStop(1,'#6e5422');x.strokeStyle=g;x.lineWidth=S<30?4:2.4;x.beginPath();x.arc(50,50,48,0,TAU);x.stroke();if(S>=30){x.strokeStyle='rgba(217,189,122,.35)';x.lineWidth=.6;x.beginPath();x.arc(50,50,45.5,0,TAU);x.stroke()}},
};
const AVDRAW={
 orb(x,a){glow(x,50,50,13,a.acc);x.strokeStyle=hexA(a.acc,.55);x.lineWidth=2.2;x.beginPath();x.ellipse(50,50,30,11,-.45,0,TAU);x.stroke();
  const g=x.createRadialGradient(46,46,0,50,50,14);g.addColorStop(0,'#fff');g.addColorStop(.55,a.acc);g.addColorStop(1,hexA(a.acc,.2));x.fillStyle=g;x.beginPath();x.arc(50,50,14,0,TAU);x.fill();
  x.fillStyle='#fff';x.beginPath();x.arc(73,37,3.2,0,TAU);x.fill();x.fillStyle=hexA(a.acc,.8);x.beginPath();x.arc(27,63,2.2,0,TAU);x.fill()},
 // comet: a bright layered coma, a straight blue ion tail with streamers, a wide warm dust tail with striations curving away, a lit planet in the corner
 comet(x,a){const PX=86,PY=94,PR=30;{const ag=x.createRadialGradient(PX,PY,PR-2,PX,PY,PR+9);ag.addColorStop(0,hexA(a.acc,.45));ag.addColorStop(1,hexA(a.acc,0));x.fillStyle=ag;x.beginPath();x.arc(PX,PY,PR+9,0,TAU);x.fill()}
  x.save();x.beginPath();x.arc(PX,PY,PR,0,TAU);x.clip();{const pg=x.createRadialGradient(PX-16,PY-18,2,PX,PY,PR);pg.addColorStop(0,'#5c86d6');pg.addColorStop(.6,'#24407e');pg.addColorStop(1,'#0a1430');x.fillStyle=pg;x.fillRect(PX-PR,PY-PR,PR*2,PR*2)}
  x.strokeStyle='rgba(200,225,255,.16)';x.lineWidth=2.5;[-14,-6,3].forEach(o=>{x.beginPath();x.ellipse(PX,PY+o,PR*1.1,6,-.35,0,TAU);x.stroke()});x.fillStyle='rgba(255,255,255,.18)';x.beginPath();x.ellipse(PX-12,PY-8,5,2.6,-.35,0,TAU);x.fill();x.restore();
  x.strokeStyle=hexA(a.acc2,.95);x.lineWidth=1.6;x.beginPath();x.arc(PX,PY,PR,Math.PI*1.02,Math.PI*1.5);x.stroke();
  const HX=68,HY=30;x.save();x.globalCompositeOperation='lighter';
  x.beginPath();x.moveTo(HX-2,HY-3);x.quadraticCurveTo(30,22,-4,54);x.lineTo(10,98);x.quadraticCurveTo(44,64,HX+2,HY+4);x.closePath();{const d=x.createLinearGradient(HX,HY,4,80);d.addColorStop(0,'rgba(255,238,205,.8)');d.addColorStop(.5,'rgba(255,210,150,.3)');d.addColorStop(1,'rgba(255,190,120,0)');x.fillStyle=d;x.fill()}
  x.lineCap='round';[.18,.42,.66,.88].forEach((q,k)=>{const ex=-4+14*q,ey=54+44*q,cx=30+14*q,cy=22+42*q,sg=x.createLinearGradient(HX,HY,ex,ey);sg.addColorStop(0,'rgba(255,248,230,.5)');sg.addColorStop(1,'rgba(255,230,190,0)');x.strokeStyle=sg;x.lineWidth=1.1;x.beginPath();x.moveTo(HX,HY);x.quadraticCurveTo(cx,cy,ex,ey);x.stroke()});
  for(let j=0;j<22;j++){const u=((j*.618)%1),q=((Math.sin(j*12.9898)*43758.5453)%1+1)%1,ex=-4+14*q,ey=54+44*q,cx=30+14*q,cy=22+42*q,m=1-u,px=m*m*HX+2*m*u*cx+u*u*ex,py=m*m*HY+2*m*u*cy+u*u*ey;x.fillStyle=`rgba(255,240,210,${.5*(1-u)})`;x.beginPath();x.arc(px,py,.4+.5*(1-u),0,TAU);x.fill()}
  x.beginPath();x.moveTo(HX,HY-2);x.lineTo(-2,10);x.lineTo(-2,26);x.lineTo(HX,HY+2);x.closePath();{const ig=x.createLinearGradient(HX,HY,0,18);ig.addColorStop(0,hexA(a.acc,.6));ig.addColorStop(1,hexA(a.acc,0));x.fillStyle=ig;x.fill()}
  [[12,1.8,'#ffffff'],[18,1,a.acc],[24,1,a.acc]].forEach(([ey,lw,c])=>{const sg=x.createLinearGradient(HX,HY,0,ey);sg.addColorStop(0,hexA(c,.95));sg.addColorStop(1,hexA(c,0));x.strokeStyle=sg;x.lineWidth=lw;x.beginPath();x.moveTo(HX,HY);x.quadraticCurveTo(36,(HY+ey)/2+(ey-18)*.3,0,ey);x.stroke()});
  [[40,24,3],[22,20,2.2]].forEach(([p,q,z])=>{const kg=x.createRadialGradient(p,q,0,p,q,z);kg.addColorStop(0,'rgba(255,255,255,.85)');kg.addColorStop(1,hexA(a.acc,0));x.fillStyle=kg;x.beginPath();x.arc(p,q,z,0,TAU);x.fill()});
  const cg=x.createRadialGradient(HX,HY,0,HX,HY,18);cg.addColorStop(0,hexA(a.acc,.7));cg.addColorStop(.35,hexA(a.acc,.25));cg.addColorStop(1,hexA(a.acc,0));x.fillStyle=cg;x.beginPath();x.arc(HX,HY,18,0,TAU);x.fill();x.restore();
  const h=x.createRadialGradient(HX-1,HY-1,0,HX,HY,6.5);h.addColorStop(0,'#ffffff');h.addColorStop(.55,a.acc2);h.addColorStop(1,hexA(a.acc,0));x.fillStyle=h;x.beginPath();x.arc(HX,HY,6.5,0,TAU);x.fill();
  x.strokeStyle='rgba(255,255,255,.8)';x.lineWidth=.9;x.beginPath();x.moveTo(HX-11,HY);x.lineTo(HX+11,HY);x.moveTo(HX,HY-11);x.lineTo(HX,HY+11);x.stroke();
  [[84,16,2.6],[46,48,1.6],[26,78,1.8],[90,44,1.5],[12,40,1.3]].forEach(([p,q,z])=>{star(x,p,q,z,0);x.fillStyle='#fff';x.fill()})},
 twin(x,a){x.strokeStyle='rgba(255,255,255,.4)';x.lineWidth=1.6;x.setLineDash([3,4]);x.beginPath();x.ellipse(50,50,26,16,-.6,0,TAU);x.stroke();x.setLineDash([]);
  [[34,60,a.acc],[66,40,a.acc2]].forEach(([p,q,c])=>{glow(x,p,q,11,c);const g=x.createRadialGradient(p-3,q-3,0,p,q,12);g.addColorStop(0,'#fff');g.addColorStop(1,c);x.fillStyle=g;x.beginPath();x.arc(p,q,12,0,TAU);x.fill()});
  heart(x,50,50,4.5);x.fillStyle='#fff';x.fill()},
 // a sleepy crescent moon with a face, a note and a star hanging from it like a mobile, clouds below
 moonnote(x,a){[[22,90,12],[36,94,10],[70,92,13],[84,88,9]].forEach(([p,q,z])=>{x.fillStyle='rgba(200,190,255,.16)';x.beginPath();x.arc(p,q,z,0,TAU);x.fill()});
  glow(x,42,46,20,a.acc);x.save();x.beginPath();x.arc(42,46,28,0,TAU);x.moveTo(80,36);x.arc(56,36,24,0,TAU,true);x.clip('evenodd');
  const g=x.createLinearGradient(14,30,60,80);g.addColorStop(0,'#fff8e0');g.addColorStop(1,a.acc);x.fillStyle=g;x.fillRect(0,0,100,100);
  x.fillStyle='rgba(150,110,50,.22)';[[20,38,3],[22,64,2.5],[34,70,2]].forEach(([p,q,z])=>{x.beginPath();x.arc(p,q,z,0,TAU);x.fill()});x.restore();
  x.strokeStyle='#5a4220';x.lineWidth=1.6;x.lineCap='round';x.beginPath();x.arc(26,47,3.2,.2,Math.PI-.2);x.stroke();x.beginPath();x.arc(29,57,2.4,.3,Math.PI-.3);x.stroke();
  x.fillStyle='rgba(255,140,160,.55)';x.beginPath();x.ellipse(21,53,3,1.8,0,0,TAU);x.fill();
  x.strokeStyle='rgba(255,255,255,.55)';x.lineWidth=.7;x.beginPath();x.moveTo(67,57);x.lineTo(70,67);x.moveTo(42,73);x.lineTo(42,82);x.stroke();note(x,68,76,10,'#ffffff');star(x,42,86,4,0);x.fillStyle=a.acc;x.fill();
  x.fillStyle='#fff';x.font='bold 8px sans-serif';x.fillText('z',23,24);x.font='bold 6px sans-serif';x.fillText('z',16,32)},
 // ringed giant: two ring bands with a gap, banded body with a storm spot, ring shadow, a half-lit moon
 planet(x,a){const k=.32,R=20;x.save();x.translate(50,52);x.rotate(-.38);
  const band=(o,i,c,al,front)=>{x.fillStyle=hexA(c,al);x.beginPath();x.ellipse(0,0,o,o*k,0,front?0:Math.PI,front?Math.PI:TAU);x.ellipse(0,0,i,i*k,0,front?Math.PI:TAU,front?0:Math.PI,true);x.closePath();x.fill()};
  band(42,35,a.acc2,.9,0);band(33,25,a.acc,.7,0);
  x.save();x.beginPath();x.arc(0,0,R,0,TAU);x.clip();x.fillStyle=a.acc;x.fillRect(-R,-R,2*R,2*R);[[-16,5,a.acc2,.8],[-8,3,'#ffffff',.25],[-2,6,a.acc2,.6],[7,3,'#ffffff',.2],[11,5,a.acc2,.75]].forEach(([y,hh,c,al])=>{x.fillStyle=hexA(c,al);x.fillRect(-R,y,2*R,hh)});
  x.fillStyle=hexA(a.acc2,1);x.beginPath();x.ellipse(6,4,5,2.6,0,0,TAU);x.fill();x.strokeStyle='rgba(255,255,255,.6)';x.lineWidth=.8;x.stroke();
  x.strokeStyle='rgba(0,0,20,.4)';x.lineWidth=3.5;x.beginPath();x.ellipse(0,-2,29,29*k,0,0,Math.PI);x.stroke();
  const g=x.createRadialGradient(-8,-9,0,0,0,R*1.05);g.addColorStop(0,'rgba(255,255,255,.55)');g.addColorStop(.55,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,20,.55)');x.fillStyle=g;x.fillRect(-R,-R,2*R,2*R);x.restore();
  band(42,35,a.acc2,1,1);band(33,25,a.acc,.85,1);x.fillStyle='#fff';[[20,7],[-28,6]].forEach(([p,q])=>{x.beginPath();x.arc(p,q,1,0,TAU);x.fill()});x.restore();
  x.fillStyle='#e8e0ff';x.beginPath();x.arc(80,24,4.5,0,TAU);x.fill();x.fillStyle='rgba(0,0,20,.45)';x.beginPath();x.arc(80,24,4.5,-1.2,1.9);x.fill()},
 jelly(x,a){glow(x,50,42,15,a.acc);const g=x.createLinearGradient(0,26,0,52);g.addColorStop(0,'#ffffff');g.addColorStop(.3,a.acc);g.addColorStop(1,hexA(a.acc,.6));x.fillStyle=g;x.beginPath();x.arc(50,46,21,Math.PI,0);
  for(let i=0;i<=6;i++)x.lineTo(71-i*7,50+(i%2?4:0));x.fill();x.fillStyle=hexA(a.acc2,.9);[43,57].forEach(p=>{x.beginPath();x.arc(p,40,2,0,TAU);x.fill()});
  x.strokeStyle=hexA(a.acc,.85);x.lineCap='round';[36,43,50,57,64].forEach((p,i)=>{x.lineWidth=i%2?1.6:3;x.beginPath();x.moveTo(p,52);x.bezierCurveTo(p+(i%2?6:-6),62,p-(i%2?6:-6),70,p+(i%2?2:-2),84);x.stroke()});
  x.fillStyle='rgba(255,255,255,.85)';x.beginPath();x.ellipse(42,36,6,3,-.5,0,TAU);x.fill()},
 // sakura: a branch across a pale moon with three blossoms of different sizes, buds, falling petals
 sakura(x,a){const mg=x.createRadialGradient(68,34,0,68,34,28);mg.addColorStop(0,'rgba(255,244,236,.5)');mg.addColorStop(.6,'rgba(255,230,240,.18)');mg.addColorStop(1,'rgba(255,230,240,0)');x.fillStyle=mg;x.fillRect(0,0,100,100);x.fillStyle='rgba(255,246,236,.75)';x.beginPath();x.arc(68,34,15,0,TAU);x.fill();
  x.strokeStyle='#2a1018';x.lineCap='round';[[[0,80],[36,70],[94,26],6],[[46,66],[60,74],[74,80],3],[[30,72],[24,58],[22,48],2.5]].forEach(([[a1,b1],[c1,d1],[e1,f1],lw])=>{x.lineWidth=lw;x.beginPath();x.moveTo(a1,b1);x.quadraticCurveTo(c1,d1,e1,f1);x.stroke()});
  const bl=(cx,cy,s,rot)=>{x.save();x.translate(cx,cy);x.rotate(rot);for(let i=0;i<5;i++){x.save();x.rotate(i*TAU/5);const g=x.createLinearGradient(0,0,0,-s);g.addColorStop(0,a.acc2);g.addColorStop(1,a.acc);x.fillStyle=g;x.beginPath();x.moveTo(0,0);x.bezierCurveTo(-s*.5,-s*.3,-s*.42,-s*.95,-s*.12,-s);x.lineTo(0,-s*.85);x.lineTo(s*.12,-s);x.bezierCurveTo(s*.42,-s*.95,s*.5,-s*.3,0,0);x.fill();x.restore()}
   x.strokeStyle='rgba(200,60,110,.7)';x.lineWidth=.6;for(let i=0;i<8;i++){const t=i/8*TAU;x.beginPath();x.moveTo(0,0);x.lineTo(Math.cos(t)*s*.4,Math.sin(t)*s*.4);x.stroke()}x.fillStyle='#ffd36b';for(let i=0;i<8;i++){const t=i/8*TAU;x.beginPath();x.arc(Math.cos(t)*s*.42,Math.sin(t)*s*.42,s*.05+.4,0,TAU);x.fill()}x.restore()};
  glow(x,44,60,12,a.acc);bl(44,60,17,.3);bl(68,44,11,-.4);bl(22,50,9,.9);
  [[88,28,-.5],[16,74,.4],[74,80,.2]].forEach(([p,q,r])=>{x.save();x.translate(p,q);x.rotate(r);x.fillStyle='#d4568a';x.beginPath();x.ellipse(0,0,2.4,3.6,0,0,TAU);x.fill();x.restore()});
  [[34,28,.4],[84,62,1.4],[56,88,2.2]].forEach(([p,q,r])=>petal(x,p,q,3,r,hexA(a.acc,.8)))},
 // blazing ball: a white-hot ping-pong ball rushing up and to the right, wrapped in swept-back flame tongues (red, orange, gold, white core),
 // heat glow, embers and sparks streaming behind
 flame(x,a){const BX=62,BY=38,BR=11,A=2.36;glow(x,BX-6,BY+8,24,a.acc);
  const tongue=(ang,len,wid,bend,fill)=>{x.save();x.translate(BX,BY);x.rotate(A+ang);x.fillStyle=fill;x.beginPath();x.moveTo(0,-wid);x.bezierCurveTo(len*.3,-wid*1.2,len*.55,-bend*.5-wid*.5,len*.78,bend*.4-wid*.15);x.quadraticCurveTo(len*.9,bend*.9,len,bend*1.3);x.quadraticCurveTo(len*.86,bend*.7+wid*.1,len*.76,bend*.4+wid*.25);x.bezierCurveTo(len*.55,-bend*.4+wid*.55,len*.3,wid*1.15,0,wid);x.arc(0,0,wid,Math.PI/2,Math.PI*1.5);x.fill();x.restore()};
  const T=[[-.4,46,10,-14],[-.2,64,11,-6],[0,74,12,6],[.2,60,11,14],[.4,44,10,12],[-.6,30,8,-10],[.62,30,8,10]];
  const lay=(sc,ws,c0,c1)=>T.forEach(([an,len,wid,bend],k)=>{const L=len*sc,g=x.createLinearGradient(BX,BY,BX+Math.cos(A+an)*L,BY+Math.sin(A+an)*L);g.addColorStop(0,c0);g.addColorStop(1,c1);tongue(an*.9,L,wid*ws,bend*sc,g)});
  x.save();x.globalCompositeOperation='lighter';x.shadowColor=a.acc;x.shadowBlur=8;lay(1,1,'rgba(255,90,30,.75)','rgba(200,20,10,0)');x.shadowBlur=4;lay(.8,.8,'rgba(255,120,40,.7)','rgba(255,60,20,0)');x.shadowBlur=0;lay(.58,.62,'rgba(255,200,90,.75)','rgba(255,140,40,0)');lay(.34,.46,'rgba(255,246,216,.85)','rgba(255,220,140,0)');x.restore();
  [[30,62,1.6],[22,74,1.2],[40,80,1],[16,56,.9],[34,90,.8],[48,70,.9]].forEach(([p,q,z])=>{glow(x,p,q,z*1.8,a.acc2);x.fillStyle='#fff3c4';x.beginPath();x.arc(p,q,z,0,TAU);x.fill()});
  x.strokeStyle='rgba(255,220,150,.6)';x.lineWidth=.9;x.lineCap='round';[[44,58,30,74],[52,66,40,84],[38,48,24,60]].forEach(([p,q,r2,s2])=>{x.beginPath();x.moveTo(p,q);x.quadraticCurveTo((p+r2)/2+3,(q+s2)/2,r2,s2);x.stroke()});
  glow(x,BX,BY,BR*.9,'#ffd36b');const g=x.createRadialGradient(BX+3,BY-4,0,BX,BY,BR);g.addColorStop(0,'#ffffff');g.addColorStop(.55,'#fff1c8');g.addColorStop(.85,'#ffc36b');g.addColorStop(1,'#ff8a3d');x.fillStyle=g;x.beginPath();x.arc(BX,BY,BR,0,TAU);x.fill();
  x.strokeStyle='rgba(255,170,90,.55)';x.lineWidth=.8;x.beginPath();x.arc(BX,BY,BR-1.5,Math.PI*.6,Math.PI*1.25);x.stroke();
  x.fillStyle='rgba(255,255,255,.85)';x.beginPath();x.ellipse(BX+3.5,BY-4.5,3.2,1.8,-.6,0,TAU);x.fill();
  x.strokeStyle='rgba(255,240,200,.5)';x.lineWidth=1;[[78,20,86,12],[82,30,92,26],[70,14,74,5]].forEach(([p,q,r2,s2])=>{x.beginPath();x.moveTo(p,q);x.lineTo(r2,s2);x.stroke()})},
 // snowflake emblem: a six-armed dendritic snowflake with tapering arms, forward-swept side branches and hexagonal tip plates,
 // an engraved hexagonal centre, cool glow and an aurora wash behind, tiny flakes and twinkles around
 crystal(x,a){{const ag=x.createLinearGradient(0,10,100,60);ag.addColorStop(0,'rgba(90,255,200,0)');ag.addColorStop(.45,'rgba(90,255,200,.16)');ag.addColorStop(.7,'rgba(120,170,255,.14)');ag.addColorStop(1,'rgba(120,170,255,0)');x.fillStyle=ag;x.beginPath();x.moveTo(0,30);x.bezierCurveTo(30,10,60,50,100,20);x.lineTo(100,46);x.bezierCurveTo(60,72,30,34,0,56);x.fill()}
  glow(x,50,50,22,a.acc);const C=50;
  const taper=(x0,len,w0,w1)=>{x.beginPath();x.moveTo(x0,-w0);x.lineTo(x0+len,-w1);x.quadraticCurveTo(x0+len+w1*2,0,x0+len,w1);x.lineTo(x0,w0);x.closePath();x.fill()};
  const hexP=(cx,cy,R,rot)=>{x.beginPath();for(let k=0;k<6;k++){const q=rot+k*TAU/6;x.lineTo(cx+Math.cos(q)*R,cy+Math.sin(q)*R)}x.closePath()};
  const arm=()=>{const g=x.createLinearGradient(0,0,40,0);g.addColorStop(0,'#ffffff');g.addColorStop(.6,'#e2f8ff');g.addColorStop(1,a.acc);x.fillStyle=g;
   taper(4,32,2.4,.9);[[13,11,1.5],[22,9,1.3],[29,6,1]].forEach(([u,L,w])=>{[-1,1].forEach(d=>{x.save();x.translate(u,0);x.rotate(d*-1.05);taper(0,L,w,.5);x.save();x.translate(L*.5,0);x.rotate(d*.95);taper(0,L*.35,.6,.3);x.restore();x.restore()})});
   hexP(36,0,3.2,0);x.fill();x.strokeStyle=hexA(a.acc2,.8);x.lineWidth=.5;hexP(36,0,1.8,0);x.stroke();
   x.strokeStyle='rgba(60,140,210,.45)';x.lineWidth=.45;x.beginPath();x.moveTo(5,0);x.lineTo(33,0);x.stroke()};
  x.save();x.translate(C,C);x.shadowColor=a.acc;x.shadowBlur=6;for(let k=0;k<6;k++){x.save();x.rotate(-Math.PI/2+k*TAU/6);arm();x.restore()}x.shadowBlur=0;
  {const g=x.createRadialGradient(-2,-2,0,0,0,9);g.addColorStop(0,'#ffffff');g.addColorStop(1,'#bfefff');x.fillStyle=g;hexP(0,0,8.5,Math.PI/6);x.fill()}
  x.strokeStyle=hexA(a.acc2,.85);x.lineWidth=.7;hexP(0,0,5.5,Math.PI/6);x.stroke();x.beginPath();for(let k=0;k<6;k++){const q=-Math.PI/2+k*TAU/6;x.moveTo(0,0);x.lineTo(Math.cos(q)*5.5,Math.sin(q)*5.5)}x.stroke();
  x.fillStyle='#ffffff';x.beginPath();x.arc(0,0,1.4,0,TAU);x.fill();x.restore();
  const tw=(p,q,z)=>{x.fillStyle='#ffffff';x.beginPath();x.moveTo(p,q-z*1.7);x.quadraticCurveTo(p,q,p+z*1.7,q);x.quadraticCurveTo(p,q,p,q+z*1.7);x.quadraticCurveTo(p,q,p-z*1.7,q);x.quadraticCurveTo(p,q,p,q-z*1.7);x.fill()};
  [[16,24,2.2],[84,76,2],[82,22,1.6],[20,80,1.4]].forEach(([p,q,z])=>tw(p,q,z));
  x.strokeStyle='rgba(225,248,255,.6)';x.lineWidth=.6;[[86,48,3],[14,52,2.5],[60,90,2.2],[40,10,2]].forEach(([p,q,z])=>{x.beginPath();for(let k=0;k<3;k++){const an=k*Math.PI/3;x.moveTo(p-Math.cos(an)*z,q-Math.sin(an)*z);x.lineTo(p+Math.cos(an)*z,q+Math.sin(an)*z)}x.stroke()})},

 pixel(x,a){const g=['..####..','.######.','##++####','#+######','########','######=#','.####==.','..####..'];const s=7,o=50-4*s;
  g.forEach((row,j)=>[...row].forEach((ch,i)=>{if(ch==='.')return;x.fillStyle=ch==='+'?'#ffffff':ch==='='?a.acc2:a.acc;x.fillRect(o+i*s,o+j*s,s-.8,s-.8)}));
  x.fillStyle='#04060f';x.fillRect(o+2*s,o+3*s+1,s-.8,s*1.4);x.fillRect(o+5*s,o+3*s+1,s-.8,s*1.4)},
 vinyl(x,a){const R=36;x.fillStyle='#0b0b10';x.beginPath();x.arc(50,50,R,0,TAU);x.fill();x.strokeStyle='rgba(255,255,255,.1)';x.lineWidth=.8;for(let k=.5;k<1;k+=.08){x.beginPath();x.arc(50,50,R*k,0,TAU);x.stroke()}
  x.strokeStyle='rgba(255,255,255,.4)';x.lineWidth=5;x.beginPath();x.arc(50,50,R*.8,-2.4,-1.9);x.stroke();x.beginPath();x.arc(50,50,R*.8,.75,1.2);x.stroke();
  const g=x.createLinearGradient(36,36,64,64);g.addColorStop(0,a.acc);g.addColorStop(1,a.acc2);x.fillStyle=g;x.beginPath();x.arc(50,50,14,0,TAU);x.fill();x.fillStyle='#0b0b10';x.beginPath();x.arc(50,50,2.5,0,TAU);x.fill();
  x.strokeStyle=a.acc;x.lineWidth=2.5;x.lineCap='round';x.beginPath();x.moveTo(84,14);x.lineTo(70,34);x.lineTo(62,38);x.stroke()},
 disco(x,a){glow(x,50,50,18,a.acc);x.save();x.beginPath();x.arc(50,50,24,0,TAU);x.clip();const n=8,s=48/n;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=(i*7+j*13)%10,c=v>8?'#ffffff':v>5?a.acc:v>2?a.acc2:'#1a1f3a';x.fillStyle=c;x.fillRect(26+i*s,26+j*s,s-.8,s-.8)}
  const g=x.createRadialGradient(42,42,0,50,50,26);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,20,.55)');x.fillStyle=g;x.fillRect(24,24,52,52);x.restore();
  x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=1.2;x.beginPath();x.moveTo(50,10);x.lineTo(50,26);x.stroke();[[24,26],[80,64],[22,74]].forEach(([p,q])=>{star(x,p,q,3.5,0);x.fillStyle='#fff';x.fill()})},
 // sponsor: quiet luxury. a brushed-gold orb with one engraved band, a small three-point crown resting on it, a hairline inner ring,
 // two colours only (muted gold on near-black), lots of empty space
 gold(x,a){const G0='#5c4618',G1='#a8843e',G2='#d9bd7a',G3='#f3e6c2';
  x.strokeStyle=hexA(G2,.32);x.lineWidth=.6;x.beginPath();x.arc(50,50,40,0,TAU);x.stroke();
  x.save();x.translate(50,57);x.scale(1.22,1.22);x.translate(-50,-57);
  {const sg=x.createRadialGradient(50,80,0,50,80,16);sg.addColorStop(0,'rgba(0,0,0,.45)');sg.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=sg;x.beginPath();x.ellipse(50,80,16,3.5,0,0,TAU);x.fill()}
  const OX=50,OY=61,OR=15;{const g=x.createRadialGradient(OX-5,OY-6,0,OX,OY,OR);g.addColorStop(0,G3);g.addColorStop(.35,G2);g.addColorStop(.8,G1);g.addColorStop(1,G0);x.fillStyle=g;x.beginPath();x.arc(OX,OY,OR,0,TAU);x.fill()}
  x.save();x.beginPath();x.arc(OX,OY,OR,0,TAU);x.clip();x.strokeStyle='rgba(255,255,255,.05)';x.lineWidth=.5;for(let k=-14;k<=14;k+=1.6){x.beginPath();x.moveTo(OX-OR,OY+k);x.lineTo(OX+OR,OY+k-3);x.stroke()}
   x.strokeStyle=hexA(G0,.8);x.lineWidth=.7;x.beginPath();x.ellipse(OX,OY+1,OR,3.6,0,0,Math.PI);x.stroke();x.strokeStyle=hexA(G3,.45);x.lineWidth=.5;x.beginPath();x.ellipse(OX,OY-.2,OR,3.6,0,0,Math.PI);x.stroke();x.restore();
  x.strokeStyle=hexA(G0,.7);x.lineWidth=.5;x.beginPath();x.arc(OX,OY,OR,0,TAU);x.stroke();
  const CB=47,CL=39,CR=61;{const cg=x.createLinearGradient(CL,0,CR,0);cg.addColorStop(0,G1);cg.addColorStop(.35,G3);cg.addColorStop(.6,G2);cg.addColorStop(1,G1);x.fillStyle=cg;
   x.beginPath();x.moveTo(CL,CB);x.lineTo(CL,37);x.lineTo(44.5,41.5);x.lineTo(50,32);x.lineTo(55.5,41.5);x.lineTo(CR,37);x.lineTo(CR,CB);x.closePath();x.fill();x.strokeStyle=hexA(G0,.85);x.lineWidth=.5;x.stroke();
   x.fillStyle=cg;x.fillRect(CL-.5,CB-3,CR-CL+1,3);x.strokeRect(CL-.5,CB-3,CR-CL+1,3);x.strokeStyle=hexA(G3,.5);x.beginPath();x.moveTo(CL,CB-2.2);x.lineTo(CR,CB-2.2);x.stroke()}
  x.fillStyle=G3;[[CL,37],[50,32],[CR,37]].forEach(([p,q])=>{x.beginPath();x.arc(p,q,1.1,0,TAU);x.fill()});
  x.fillStyle='rgba(255,250,235,.5)';x.beginPath();x.ellipse(OX-6,OY-7,3.4,1.6,-.6,0,TAU);x.fill();x.restore()},
 cons(x,a){x.strokeStyle=hexA(a.acc,.22);x.lineWidth=1;for(let i=0;i<24;i++){const t=i/24*TAU,o=i%6?40:43;x.beginPath();x.moveTo(50+Math.cos(t)*37,50+Math.sin(t)*37);x.lineTo(50+Math.cos(t)*o,50+Math.sin(t)*o);x.stroke()}
  x.strokeStyle=hexA(a.acc,.75);x.lineWidth=2;x.beginPath();a.pts.forEach(([p,q],i)=>i?x.lineTo(p,q):x.moveTo(p,q));x.stroke();
  a.pts.forEach(([p,q],i)=>{const rr=i===a.big?5.5:3.2;glow(x,p,q,rr,a.acc);star(x,p,q,rr*1.2,0);x.fillStyle=i===a.big?'#fff':a.acc;x.fill()})},
};
// legend avatars
AVDRAW.crown=(x,a)=>{glow(x,50,58,16,a.acc);const g=x.createRadialGradient(45,52,0,50,58,17);g.addColorStop(0,'#fff');g.addColorStop(.5,'#ffe08a');g.addColorStop(1,'#b07a1a');x.fillStyle=g;x.beginPath();x.arc(50,60,16,0,TAU);x.fill();
 for(let i=0;i<5;i++){const t=Math.PI*(1.15+i*.175),R=i===2?7:5;const px=50+Math.cos(t)*30,py=60+Math.sin(t)*30;glow(x,px,py,R*.7,a.acc);star(x,px,py,R,0);x.fillStyle=i===2?'#ffffff':a.acc;x.fill()}
 x.strokeStyle=hexA(a.acc,.6);x.lineWidth=1.2;x.beginPath();x.arc(50,60,30,Math.PI*1.15,Math.PI*1.85);x.stroke()};
AVDRAW.reticle=(x,a)=>{x.strokeStyle=hexA(a.acc,.9);[34,24,12].forEach((R,i)=>{x.lineWidth=i===1?1:2;x.beginPath();x.arc(50,50,R,0,TAU);x.stroke()});
 x.lineWidth=2;[[50,8,50,30],[50,70,50,92],[8,50,30,50],[70,50,92,50]].forEach(([a1,b1,c1,d1])=>{x.beginPath();x.moveTo(a1,b1);x.lineTo(c1,d1);x.stroke()});
 for(let i=0;i<60;i++){const t=i/60*TAU,L=i%5?2:5;x.lineWidth=i%5?.6:1.2;x.beginPath();x.moveTo(50+Math.cos(t)*34,50+Math.sin(t)*34);x.lineTo(50+Math.cos(t)*(34-L),50+Math.sin(t)*(34-L));x.stroke()}
 glow(x,50,50,5,a.acc);x.fillStyle='#fff';x.beginPath();x.arc(50,50,3.4,0,TAU);x.fill();x.fillStyle='#ff4d5e';x.beginPath();x.arc(50,50,1.4,0,TAU);x.fill()};
AVDRAW.laurel=(x,a)=>{for(const sd of[-1,1])for(let i=0;i<8;i++){const t=Math.PI/2+sd*(.35+i*.28),px=50+Math.cos(t)*32,py=50+Math.sin(t)*32;x.save();x.translate(px,py);x.rotate(t+sd*.9);x.fillStyle=i%2?a.acc2:hexA(a.acc2,.75);x.beginPath();x.ellipse(0,0,6.5,2.8,0,0,TAU);x.fill();x.restore()}
 glow(x,50,48,14,a.acc);note(x,50,50,17,a.acc);x.strokeStyle='#fff';x.lineWidth=.8;x.beginPath();x.moveTo(30,84);x.quadraticCurveTo(50,92,70,84);x.stroke();star(x,50,20,4,0);x.fillStyle='#fff';x.fill()};
// legend orb "star core": shape grows with the combo tier (b.ti 0..7), turns with the shared spin
ORB.core=(x,b,r,T,t)=>{const ti=b.ti||0,ang=b.ang!==undefined?b.ang:t;glow(x,b.x,b.y,r*(1+ti*.1),T.c1);x.save();x.translate(b.x,b.y);
 const spikes=(n,L,w,c,rot)=>{x.fillStyle=c;for(let i=0;i<n;i++){const a=rot+i*TAU/n;x.beginPath();x.moveTo(Math.cos(a)*L,Math.sin(a)*L);x.lineTo(Math.cos(a+Math.PI/2)*w,Math.sin(a+Math.PI/2)*w);x.lineTo(Math.cos(a-Math.PI/2)*w,Math.sin(a-Math.PI/2)*w);x.fill()}};
 if(ti>=1){x.strokeStyle=hexA(T.c2,.8);x.lineWidth=1.2;x.beginPath();x.ellipse(0,0,r*1.5,r*.5,ang*.5,0,TAU);x.stroke()}
 if(ti>=2)spikes(4,r*1.75,r*.32,T.c1,ang);
 if(ti>=3)spikes(4,r*1.2,r*.24,T.c2,ang+Math.PI/4);
 if(ti>=4){x.strokeStyle=hexA('#ffffff',.6);x.lineWidth=1;x.beginPath();for(let i=0;i<=6;i++){const a=-ang*.7+i*TAU/6;x.lineTo(Math.cos(a)*r*1.35,Math.sin(a)*r*1.35)}x.stroke()}
 if(ti>=5){for(let i=0;i<8;i++){const a=ang*1.5+i*TAU/8,L=r*(2+.4*Math.sin(t*8+i));x.strokeStyle=hexA(T.c1,.55);x.lineWidth=.8;x.beginPath();x.moveTo(Math.cos(a)*r*1.1,Math.sin(a)*r*1.1);x.lineTo(Math.cos(a)*L,Math.sin(a)*L);x.stroke()}}
 const cg=ti>=6&&x.createConicGradient?x.createConicGradient(ang,0,0):null;if(cg){['#ff5e5e','#ffd36b','#5eff8f','#5ecbff','#c25eff','#ff5e5e'].forEach((c,i)=>cg.addColorStop(i/5,c))}
 const g=x.createRadialGradient(-r*.2,-r*.2,0,0,0,r*.75);g.addColorStop(0,'#fff');g.addColorStop(1,T.c1);x.fillStyle=cg||g;x.beginPath();for(let i=0;i<6;i++){const a=ang+i*TAU/6;x.lineTo(Math.cos(a)*r*.75,Math.sin(a)*r*.75)}x.fill();
 x.fillStyle='rgba(255,255,255,.9)';x.beginPath();x.arc(0,0,r*.28,0,TAU);x.fill();
 if(ti>=7){for(let i=0;i<5;i++){const a=-Math.PI/2+(i-2)*.42;star(x,Math.cos(a)*r*2,Math.sin(a)*r*2,r*(i===2?.42:.3),0);x.fillStyle=i===2?'#fff':'#ffd36b';x.fill()}}
 x.restore()};
function avDraw(x,a,S){x.save();x.scale(S/100,S/100);x.beginPath();x.arc(50,50,49,0,TAU);x.clip();
 const g=x.createRadialGradient(50,38,0,50,50,58);g.addColorStop(0,a.bg||'#1b2148');g.addColorStop(1,'#04050d');x.fillStyle=g;x.fillRect(0,0,100,100);
 if(a.pat&&S>=30)AVPAT[a.pat](x,a);AVDRAW[a.k](x,a);
 const gl=x.createLinearGradient(0,0,0,55);gl.addColorStop(0,'rgba(255,255,255,.16)');gl.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gl;x.beginPath();x.ellipse(50,22,36,20,0,0,TAU);x.fill();
 {const v=x.createRadialGradient(50,50,34,50,50,50);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,10,.45)');x.fillStyle=v;x.fillRect(0,0,100,100)}
 x.restore();x.save();x.scale(S/100,S/100);AVRIM[a.rim||'plain'](x,a,S);if(S>=30){x.strokeStyle='rgba(255,255,255,.45)';x.lineWidth=1.2;x.beginPath();x.arc(50,50,45.5,Math.PI*1.08,Math.PI*1.42);x.stroke()}x.restore()}
const avCache={};
function avURL(a,px){const key=JSON.stringify(a)+px;if(avCache[key])return avCache[key];const d=Math.round(Math.min(3,devicePixelRatio||1)*px),c=document.createElement('canvas');c.width=c.height=d;avDraw(c.getContext('2d'),a,d);return avCache[key]=c.toDataURL()}
const avImg=(a,px,on)=>`<span class="avw${a.lux?' lux':''}"><img src="${avURL(a,px)}" width="${px}" height="${px}" alt="">${on?'<i class="on"></i>':''}</span>`;
const TIERHEX=TIERS.slice(0,7).map(T=>T.rb?'#ff5ecf':hsl2hex(T.h,T.s,T.s?62:88));
const AVDEF=k=>({k:'orb',acc:TIERHEX[k],bg:['#1b2148','#0b3a1e','#0b2a4a','#24104a','#3a1a06','#3a0812','#2a1040'][k]});

// =====================================================================================================================
// Item catalogue. id = <cat>.<key>. how: 'default' | 'buy' | 'ach:<achievement name>' | 'sponsor'. vis: other players can see it.
// k = drawing key (defaults to the part of the id after the dot), c1/c2 = the item's own colours (used when combo colour is off).
// `also` marks an achievement that hands out an item which can ALSO be bought. parts = ids a theme bundle contains.
// =====================================================================================================================
const PFX='com.nocticat.pingponglight.';
const CATS=['theme','orb','trail','hit','frame','bg','plate','avatar','emote','share','title'];
const SLOTS=['orb','trail','hit','frame','bg','plate','avatar','emote','share','title'];
const DEFAULTS={orb:'orb.circle',trail:'trail.ribbon',hit:'hit.ring',frame:'frame.glow',bg:'bg.stars',plate:'plate.basic',avatar:'avatar.orb',emote:'emote.basic',share:'share.basic',title:''};
const items=[],byId={};
// the name and description shown to players come from the language files (cos.json; titles fall back to ach.json); the Chinese given to I() stays the source
// and is what ids/how were made from, so this runs last, inside I(), after the caller has used the Chinese text
const CATP={theme:'主題套組',bg:'背景',orb:'光球',trail:'尾跡',hit:'打擊特效',frame:'框線',avatar:'頭像',plate:'名牌框',share:'分享圖外框',emote:'表情'};
function i18nItem(it){
  if(!I18)return;
  const o=I18.cos(it.id),h=String(it.how||''),a=it.cat==='title'&&h.indexOf('ach:')===0?I18.ach(h.slice(4)):undefined;
  const nm=o&&o.name||a&&a.name,ds=o&&o.desc||a&&a.desc;
  if(nm)it.name=nm;if(ds)it.desc=ds;
  if(it.cat==='emote'&&o&&Array.isArray(o.list)){it.list=o.list.slice();it.desc=it.list.join(' ')}}
function I(id,cat,name,desc,how,price,x){
  if(CATP[cat])name=CATP[cat]+'：'+name;   // every cosmetic is shown as 類別：名稱 (the same as the App Store names), so no two items ever read alike
  const it=Object.assign({id,cat,name,desc:desc||'',price:price||0,how,pid:how==='buy'?PFX+id:null,vis:cat==='avatar'||cat==='plate'||cat==='title',parts:null,k:id.split('.')[1]},x||{});
  if(byId[id])throw new Error('duplicate item '+id);i18nItem(it);items.push(it);byId[id]=it;return it}
const P30=30,P90=90;
// ---- full version and sponsorship (shop sections, not equippable) ----
{const f=I('full','full','完整版','購買後立即開放目前收錄的全部正式曲目（不含獎勵星座），可依任意順序遊玩。一次性購買，非訂閱制，無廣告。未來新增的曲目需另行購買，不包含於完整版內。','buy',50);f.pid=PFX+'full';f.k='full'}
[['sponsor.30','請喝咖啡',30,'贊助者稱號「點燈人」'],['sponsor.90','買一張唱片',90,'稱號「點燈人」＋金冠頭像'],['sponsor.300','送一台鋼琴',300,'稱號「點燈人」＋金冠頭像＋名牌框「燈塔」']].forEach(([id,n,p,d])=>I(id,'sponsor',n,d,'buy',p,{consumable:true}));
// ---- backgrounds ----
const BGS=[['stars','星空','default','預設外觀：深色星空，色調隨曲目緩緩變化。'],['aurora','極光','buy','綠藍色極光於夜空中流動，雪嶺下有一片映照光芒的靜湖。'],['city','霓虹城市','buy','復古條紋夕陽、雙層天際線與閃爍的霓虹招牌，地面格線持續向前延伸。'],['sakura','櫻花夜','buy','月夜櫻花，花瓣緩緩飄落於地面。'],['sea','深海','buy','海面光束、魟魚、魚群、發光水母與珊瑚，氣泡緩緩上升。'],['lava','熔岩','buy','暗紅色岩漿與飄升的火星，以及冒煙的火山與發光的岩縫。'],['snow','雪原','buy','雪原夜空，雪頂山峰、結冰的湖泊、小木屋與飄雪。'],['grid','像素方格','buy','8-bit 像素星空、捲動的像素山脈與街機掃描線。'],['candy','夜光糖果','buy','深梅色夜晚、甜甜圈月亮、糖霜丘陵與飄落的糖粒。'],['nebula','星雲','buy','層層發光的氣體、暗色塵埃柱與新生恆星。'],['paper','墨夜山水','ach:墨上聽潮','墨色夜景與層疊遠山，一葉小舟。'],['gold','金色星座','ach:摘星者','緩緩轉動的黃道環與金色星座連線。'],['mysky','我的星圖','ach:七十一夜','以您的通關紀錄繪製的星空：已通關的曲目將化為星星。']];
BGS.forEach(([k,n,h,d])=>I('bg.'+k,'bg',n,d,h,h==='buy'?P30:0,k==='mysky'?{limited:true}:k==='nebula'?{also:'ach:五線全能'}:null));
// ---- frames ----
[['glow','冷光','default','預設外觀：兩條亮色擊球線。',{}],['neon','霓虹管','buy','粗亮的霓虹燈管，內含白色燈芯。',{c1:'#ff6f95'}],['gold','鎏金','buy','具流動反光的金屬框，四角鑲有星星。',{}],['ice','冰柱','buy','結霜的框線，上緣垂掛冰柱。',{}],['rainbow','彩虹流動','buy','彩虹色沿框線流動。',{}],['pixel','像素點線','buy','由方塊逐格組成的框線。',{c1:'#8fe388'}],['ink','墨線','ach:墨上聽潮','以毛筆繪製的墨線。',{}]]
 .forEach(([k,n,h,d,x])=>I('frame.'+k,'frame',n,d,h,h==='buy'?P30:0,x));
// ---- orbs ----
const ORBS=[['circle','光點','default','預設外觀，顏色隨連擊變化。',{}],
 ['star','切面星','buy','五角星的每個角皆分為亮暗兩面，旋轉時尖端閃光。',{c1:'#ffd36b',c2:'#ff9f3d',also:'ach:繁星滿袖'}],['heart','心跳','buy','以雙拍節奏跳動，兩顆小愛心環繞旋轉。',{c1:'#ff4f8f',c2:'#ffb3d1'}],['note','雙音符','buy','粗體連桿十六分音符，隨節拍上下跳動，兩側發出聲波。',{c1:'#c9b6ff',c2:'#ffffff'}],
 ['gem','八面晶體','buy','立體旋轉的八面體，各面明暗不同。',{c1:'#7fe8ff',c2:'#d9f7ff'}],['pixel','像素精靈','buy','8-bit 雙格動畫，周圍環繞像素光點。',{c1:'#8fe388',c2:'#3aa35a'}],['moon','月牙','buy','月相於新月與半月之間變化，下方懸掛一顆擺動的小星星。',{c1:'#fff1c2',c2:'#ffd36b'}],
 ['ring','條紋行星','buy','寬版雙層光環，條紋持續流動，擊球時轉速加快，衛星環繞至星球後方。',{c1:'#ff6f95',c2:'#8f6bff'}],['petal','重瓣花','buy','內外兩層花瓣反向旋轉，中央有花蕊。',{c1:'#ff9fd0',c2:'#ffe0f0'}],['bubble','七彩泡泡','buy','泡泡膜上的彩光流動，並輕微晃動。',{c1:'#5fe0ff',c2:'#c9b6ff'}],
 ['vinyl','黑膠唱片','buy','旋轉的黑膠唱片，具音軌紋路、彩色標籤與反光。',{c1:'#ff8a3d',c2:'#ffd36b'}],['disco','迪斯可球','buy','鏡面小方塊輪流反光，並射出光束。',{c1:'#7cf0ff',c2:'#ff6fb5'}],
 ['pinwheel','風車','buy','四片捲邊扇葉，雙色交錯。',{c1:'#ffd36b',c2:'#ff6f95',spin:1}],['gear','齒輪','buy','十齒齒輪，中央有輪輻。',{c1:'#bfcfff',c2:'#7cf0ff',spin:1}],['shuriken','星鏢','buy','四刃金屬星鏢，刃口反光。',{c1:'#cfe6ff',c2:'#5a7bd6',spin:1}],['propeller','電風扇','buy','扇葉於固定的護網內旋轉，擊中後加速旋轉並吹出氣流。',{c1:'#7cf0ff',c2:'#3a6bff',spin:1}],
 ['galaxy','螺旋星系','buy','由星點組成的兩條旋臂。',{c1:'#c9b6ff',c2:'#ff8fd1',spin:1,also:'ach:滿天星斗'}],['snowstar','雪晶','buy','六臂帶分岔的雪花結晶。',{c1:'#bfefff',c2:'#ffffff',spin:1}],['boomerang','迴力鏢','buy','三葉迴力鏢，邊緣有亮線。',{c1:'#ff8a3d',c2:'#ffd36b',spin:1}],['clover','四葉草','buy','四片心形葉，具葉脈。',{c1:'#8fe388',c2:'#3fd87a',spin:1}],
 ['ink','墨珠','ach:墨上聽潮','墨珠光球，外圈透出連擊色。',{c1:'#222222',c2:'#555555'}],
 ['core','星核','ach:超新星','連擊越高形態越完整：光點→光環→四芒→八芒→外框→光焰→彩晶→金冠，共 8 個形態。',{c1:'#c9b6ff',c2:'#7cf0ff',limited:true,legend:true}]];
ORBS.forEach(([k,n,h,d,x])=>I('orb.'+k,'orb',n,d,h,h==='buy'?P30:0,x));
// ---- trails ----
const TRAILS=[['ribbon','光帶','default','預設外觀，顏色隨連擊變化。',{}],['braid','編織光絲','buy','三條細絲相互纏繞。',{c1:'#7cf0ff',c2:'#ff6fb5'}],['spark','火花','buy','火星向外甩出並受重力落下，僅留下一條細線。',{c1:'#ffd36b',also:'ach:十全'}],['flame','火舌','buy','搖曳的火焰，伴隨飄起的火星。',{c1:'#ff5a1f',c2:'#ffd36b'}],
 ['comet','彗尾','buy','沿光球行進路線延伸的金白色塵埃尾，後方伴隨飄動的藍色離子光條。',{c1:'#7cf0ff',c2:'#ffffff',also:'ach:疾風勁草'}],['lightning','閃電','buy','每一格畫面重新繪製的鋸齒狀電弧，帶有分岔。',{c1:'#b9a4ff',c2:'#7cf0ff'}],['ghost','殘影','buy','光球輪廓逐圈留下後淡出。',{c1:'#7cf0ff',c2:'#c9b6ff'}],
 ['bubble','氣泡','buy','無光帶，僅有搖曳上升的泡泡。',{c1:'#5fe0ff'}],['petal','花藤','buy','沿路徑生長藤蔓，越往後花朵越大，偶爾飄落花瓣。',{c1:'#ff9fd0',c2:'#ffe0f0'}],['snow','霜晶','buy','路徑上凝結出彎曲的羽狀冰霜，尖端微微閃光，冰屑向下飄落。',{c1:'#bfefff'}],
 ['pixel','像素階梯','buy','對齊格線的方塊，排列成階梯狀。',{c1:'#8fe388',c2:'#ff6f95'}],['note','五線譜','buy','隨光球彎曲的五線譜，音符位於譜線上。',{c1:'#c9b6ff',c2:'#ffd36b'}],
 ['ink','墨跡','ach:墨上聽潮','如毛筆般的墨跡。',{}],['meteor','流星','ach:流星雨','金色的彗尾。',{c1:'#ffd36b',k:'comet',limited:true}]];
TRAILS.forEach(([k,n,h,d,x])=>I('trail.'+k,'trail',n,d,h,h==='buy'?P30:0,x));
// ---- hit effects ----
const HITS=[['ring','光環','default','預設外觀：兩圈光環與一簇火花。',{}],['starburst','星芒','buy','十字光芒閃現並旋轉，一圈小星星環繞擊球點旋轉。',{also:'ach:拾星'}],['firework','煙火','buy','一次主爆炸，接著三次延遲小爆炸。',{c1:'#ff6f95',c2:'#ffd36b'}],['splash','水花','buy','一圈水滴、兩道漣漪與細霧。',{c1:'#5fe0ff'}],['petal','花開花落','buy','牆面先綻放一朵花，花瓣再逐片翻轉飄落。',{c1:'#ff9fd0',c2:'#ffe0f0'}],
 ['shatter','冰晶碎裂','buy','牆邊生成一叢冰晶，碎裂後碎片向下掉落。',{}],['pixel','像素爆破','buy','方形衝擊波逐格擴散，像素向四周飛散。',{c1:'#8fe388',c2:'#ff6f95'}],['flame','火焰噴發','buy','一道火舌向場內噴出後向上捲起，留下火星與煙霧。',{c1:'#ff8a3d',c2:'#ffd36b'}],['heart','愛心飄升','buy','大愛心彈出，小愛心向上飄升。',{c1:'#ff6fb5'}],
 ['wave','音波','buy','弧形音波逐圈推進，牆邊出現等化器。',{c1:'#7cf0ff',c2:'#8fe388'}],['bolt','落雷','buy','兩道帶分岔的雷電自牆面劈出。',{c1:'#b9a4ff',c2:'#7cf0ff'}],['notes','音符噴泉','buy','牆邊展開一段五線譜，音符逐一寫上後飄散。',{c1:'#ffd36b'}],
 ['inkdrop','墨滴','ach:墨上聽潮','墨點濺開，邊緣暈染出連擊色，接著以毛筆於一旁畫出一個圓（圓相）。',{}],['tick','完美刻度','ach:分毫不差','每次擊中時彈出 60 格刻度的錶盤，指針掃過一圈。',{c1:'#ffd36b',c2:'#ffffff',limited:true,legend:true}],['nova','超新星','ach:超新星','星芒與煙火，再加上兩圈衝擊波。',{c1:'#c9b6ff',c2:'#7cf0ff',limited:true,legend:true}],
 ['companion','同行星芒','invite','青色與金色兩道星芒交錯閃過並反向旋轉。完成好友邀請後，邀請者與受邀者雙方皆可取得。',{c1:'#7cf0ff',c2:'#ffd36b'}]];
HITS.forEach(([k,n,h,d,x])=>I('hit.'+k,'hit',n,d,h,h==='buy'?P30:0,x));
// ---- theme bundles: five parts (bg, frame, orb, trail, hit) plus a share frame where the catalogue has one ----
const DEFK={bg:'stars',frame:'glow',orb:'circle',trail:'ribbon',hit:'ring'};
const THEMES=[['stars','星光','default','預設外觀：星空、冷光框線、光帶尾跡與光環特效。',{}],
 ['aurora','極光','buy','綠藍色極光於夜空中流動，搭配七彩泡泡光球、編織光絲尾跡、星芒特效與分享圖外框。',{bg:'aurora',orb:'bubble',trail:'braid',hit:'starburst',c1:'#8fe388',c2:'#3fd8ff',share:'aurora'}],
 ['city','霓虹城市','buy','復古條紋夕陽、雙層天際線與閃爍的霓虹招牌，搭配迪斯可球、閃電尾跡與落雷特效。',{bg:'city',frame:'neon',orb:'disco',trail:'lightning',hit:'bolt',c1:'#ff6f95',c2:'#8f6bff'}],
 ['sakura','櫻花夜','buy','月夜櫻花，搭配重瓣花光球、花藤尾跡、花開花落特效與分享圖外框。',{bg:'sakura',orb:'petal',trail:'petal',hit:'petal',c1:'#ff9fd0',c2:'#ffd1e8',share:'sakura'}],
 ['sea','深海','buy','海面光束與上升的氣泡，搭配泡泡光球與水花特效。',{bg:'sea',orb:'bubble',trail:'bubble',hit:'splash',c1:'#5fe0ff',c2:'#1b6bff'}],
 ['lava','熔岩','buy','暗紅色岩漿與飄升的火星，搭配黑膠唱片光球與火舌尾跡。',{bg:'lava',frame:'gold',orb:'vinyl',trail:'flame',hit:'flame',c1:'#ff8a3d',c2:'#ffd36b'}],
 ['ice','冰晶','buy','雪原夜空，搭配冰柱框線、晶體光球與冰晶碎裂特效。',{bg:'snow',frame:'ice',orb:'gem',trail:'snow',hit:'shatter',c1:'#bfefff',c2:'#ffffff'}],
 ['arcade','像素街機','buy','8-bit 方格背景，搭配方塊光球與像素爆破特效。',{bg:'grid',frame:'pixel',orb:'pixel',trail:'pixel',hit:'pixel',c1:'#8fe388',c2:'#ff6f95'}],
 ['candy','糖果','buy','深梅色夜晚與糖果丘陵，搭配彩虹框線、心跳光球與編織光絲尾跡。',{bg:'candy',frame:'rainbow',orb:'heart',trail:'braid',hit:'heart',c1:'#ff6fb5',c2:'#ffd36b'}],
 ['galaxy','銀河樂章','buy','星雲背景，搭配雙音符光球與五線譜尾跡，擊中時噴出音符。',{bg:'nebula',orb:'note',trail:'note',hit:'notes',c1:'#c9b6ff',c2:'#ff8fd1'}],
 ['ink','水墨','ach:墨上聽潮','墨色夜景與層疊遠山，搭配墨珠光球、墨跡尾跡與墨滴特效。',{bg:'paper',frame:'ink',orb:'ink',trail:'ink',hit:'inkdrop',c1:'#222222',c2:'#555555',share:'ink',limited:true}],
 ['gold','金色星座','ach:摘星者','金色星座連線，搭配金框、切面星光球、彗尾與星芒特效。',{bg:'gold',frame:'gold',orb:'star',trail:'comet',hit:'starburst',c1:'#ffd36b',c2:'#ff9f3d',share:'gold',limited:true}]];
THEMES.forEach(([k,n,h,d,T])=>{
  const parts=[];for(const s of ['bg','frame','orb','trail','hit']){if(T[s]&&T[s]!==DEFK[s])parts.push(s+'.'+T[s])}
  if(T.share)parts.push('share.'+T.share);
  I('theme.'+k,'theme',n,d,h,h==='buy'?P90:0,{parts,T:Object.assign({bg:'stars',frame:'glow',orb:'circle',trail:'ribbon',hit:'ring',c1:'#7cf0ff',c2:'#8f6bff'},T),limited:!!T.limited,
    note:parts.length?TX('內含 {n} 件外觀',{n:parts.length}):''})});
// ---- name plates (css = the plate itself; avatar and nickname sit inside) ----
[['basic','基本','default','預設名牌框。','background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15)'],
 ['glow','冷光','buy','淡藍色冷光。','background:rgba(124,240,255,.14);border:1px solid #3fd8ff;box-shadow:0 0 10px rgba(63,216,255,.5)',{also:'ach:半程'}],
 ['neonflow','霓虹流光','buy','流動的霓虹漸層。','background:linear-gradient(90deg,#ff6f95,#8f6bff,#ff6f95);background-size:200% 100%;animation:cx-flow 3s linear infinite;color:#fff',{also:'ach:八方之冠'}],
 ['sakura','櫻花','buy','粉色櫻花。','background:linear-gradient(90deg,rgba(255,159,208,.3),rgba(255,209,232,.2));border:1px solid #ff9fd0'],
 ['ice','冰晶','buy','冰藍色漸層。','background:linear-gradient(180deg,#1b4a6b,#0b1a33);border:1px solid #bfefff'],
 ['pixel','像素','buy','8-bit 方框。','background:#111;border:2px solid #8fe388;border-radius:4px;font-family:monospace'],
 ['beacon','燈塔','sponsor','金色名牌框，贊助者專屬。','background:linear-gradient(90deg,rgba(255,211,107,.35),rgba(255,143,209,.25));border:1px solid #ffd36b;box-shadow:0 0 12px rgba(255,211,107,.5)'],
 ['ink','水墨','ach:墨上聽潮','宣紙底色搭配黑框。','background:#ece5d6;color:#1a1a1a;border:1px solid #1a1a1a'],
 ['orbit','星軌','ach:七十一夜','彩色星軌流經的外框。','background:rgba(10,12,30,.9);border:2px solid transparent;background-image:linear-gradient(#0a0c1e,#0a0c1e),conic-gradient(#7cf0ff,#c9b6ff,#ffd36b,#7cf0ff);background-origin:border-box;background-clip:padding-box,border-box',{limited:true}],
 ['immortal','不朽','ach:不朽樂章','框內的五線譜與音符持續流動。','',{cls:'immortal',limited:true,legend:true}]]
 .forEach(([k,n,h,d,css,x])=>I('plate.'+k,'plate',n,d,h,h==='buy'?P30:0,Object.assign({css},x||{})));
// ---- avatars: a = the drawing spec for avDraw ----
const AVSPEC={
 comet:{k:'comet',acc:'#7cf0ff',acc2:'#c9f6ff',bg:'#12306b',pat:'nebula',rim:'grad'},twin:{k:'twin',acc:'#ff9fd0',acc2:'#7cf0ff',bg:'#2a1a4a',pat:'stars',rim:'double'},moonnote:{k:'moonnote',acc:'#ffd36b',bg:'#2a2450',pat:'stars',rim:'double',seed:21},
 planet:{k:'planet',acc:'#ff6f95',acc2:'#8f6bff',bg:'#2a0b3a',pat:'neon',rim:'grad'},jelly:{k:'jelly',acc:'#5fe0ff',acc2:'#ff9fd0',bg:'#04324a',pat:'waves',rim:'dashed'},sakura:{k:'sakura',acc:'#ff9fd0',acc2:'#fff0f6',bg:'#3b1838',pat:'petals',rim:'double'},
 flame:{k:'flame',acc:'#ff5a1f',acc2:'#ffd36b',bg:'#3a0a02',pat:'embers',rim:'grad'},crystal:{k:'crystal',acc:'#7fe8ff',acc2:'#3a8fd0',bg:'#16304d',pat:'frost',rim:'ticks'},pixel:{k:'pixel',acc:'#8fe388',acc2:'#3aa35a',bg:'#0f1f12',pat:'grid',rim:'pixel'},
 vinyl:{k:'vinyl',acc:'#ff8a3d',acc2:'#ffd36b',bg:'#1a1420',pat:'grooves',rim:'double'},disco:{k:'disco',acc:'#7cf0ff',acc2:'#ff6fb5',bg:'#1a1040',pat:'rays',rim:'grad'},
 crown:{k:'crown',acc:'#ffd36b',acc2:'#ff9f3d',bg:'#2a1c05',pat:'sparkle',rim:'gold',lux:1},reticle:{k:'reticle',acc:'#7cf0ff',acc2:'#ffffff',bg:'#06223a',pat:'rays',rim:'ticks',lux:1},laurel:{k:'laurel',acc:'#ffe08a',acc2:'#8fe388',bg:'#1a1a08',pat:'stars',rim:'double',lux:1},
 gold:{k:'gold',acc:'#d9bd7a',acc2:'#a8843e',bg:'#0d0b08',pat:'grooves',rim:'fine'}};
const CONS=[['古老旋律座','#8fe388'],['巴洛克座','#ffd36b'],['古典座','#7cf0ff'],['浪漫座','#ff9fd0'],['歌劇與名歌座','#ff6f95'],['晚浪漫與印象座','#c9b6ff'],['聖誕座','#bfefff'],['聖詩座','#ffe9a8'],['童謠民謠座','#ffb86b'],['霓虹座','#ff6fb5']];
function consAv(c,i){let sd=i*977+13;const R=()=>(sd=(sd*16807)%2147483647)/2147483647;const n=4+i%3,pts=[];for(let j=0;j<n;j++){const ang=j/n*TAU+R()*.9,rr=14+R()*16;pts.push([50+Math.cos(ang)*rr,50+Math.sin(ang)*rr])}
 pts.sort((p,q)=>p[0]-q[0]);return{k:'cons',acc:c,bg:'#0b1030',pat:'nebula',acc2:'#1b2148',seed:i*7+3,rim:'ticks',pts:pts.map(p=>[+p[0].toFixed(1),+p[1].toFixed(1)]),big:i%n}}
[['orb','光點','default','預設頭像：光色代表您的生涯最高連擊階級（經伺服器驗證）。',null],
 ['comet','彗星','ach:千回百轉','累計通關 1,000 次。',AVSPEC.comet],['twin','雙星','ach:朋友圈','好友達到 10 位。',AVSPEC.twin],['moonnote','月與音符','ach:完美開場','隱藏成就「完美開場」。',AVSPEC.moonnote],
 ['planet','條紋行星','buy','霓虹城市系列。',AVSPEC.planet],['jelly','水母','buy','深海系列。',AVSPEC.jelly],['sakura','櫻花','buy','櫻花夜系列。',AVSPEC.sakura],['flame','火焰','buy','熔岩系列。',AVSPEC.flame],['crystal','冰晶','buy','冰晶系列。',AVSPEC.crystal],['pixel','像素精靈','buy','像素街機系列。',AVSPEC.pixel],['vinyl','黑膠唱片','buy','單件販售。',AVSPEC.vinyl],['disco','迪斯可球','buy','單件販售。',AVSPEC.disco],
 ['crown','星冠','ach:天籟','傳說頭像，外圈持續流光。',AVSPEC.crown,{limited:true,legend:true}],['reticle','準星','ach:絕對音準','傳說頭像，外圈持續流光。',AVSPEC.reticle,{limited:true,legend:true}],['laurel','桂冠','ach:不朽樂章','傳說頭像，外圈持續流光。',AVSPEC.laurel,{limited:true,legend:true}],
 ['gold','金冠','sponsor','贊助者專屬。',AVSPEC.gold]]
 .forEach(([k,n,h,d,a,x])=>I('avatar.'+k,'avatar',n,d,h,h==='buy'?P30:0,Object.assign({a},x||{})));
CONS.forEach(([n,c],i)=>I('avatar.cons'+i,'avatar',n.replace('座','')+'座徽章','通關「'+n+'」全部曲目。','ach:'+n+'完成',0,{a:consAv(c,i),limited:true}));
// ---- emotes (fixed phrases) ----
[['basic','基本包','default',['👍 好球','😮 太驚訝了','🤝 對局愉快','🔁 再一局']],['hot','熱血包','buy',['🔥 全力以赴','💪 請看我的表現','😤 歡迎挑戰','⚡ 太快了'],{also:'ach:初次交手'}],['cute','可愛包','buy',['🥰 很棒','🙈 失誤了','🎉 太好了','🍵 休息一下']],['music','音樂包','buy',['🎵 節奏感','🎹 好聽','🥁 跟上了','🎼 再來一首']]]
 .forEach(([k,n,h,l,x])=>I('emote.'+k,'emote',n,l.join('・'),h,h==='buy'?P30:0,Object.assign({list:l},x||{})));
// ---- share-card frames ----
[['basic','基本','default','background:linear-gradient(160deg,#1e2450,#0e1028);border:1px solid #3fd8ff;color:#e8ecff','#7cf0ff'],
 ['aurora','極光','buy','background:linear-gradient(160deg,#03221a,#032a3a);border:2px solid #8fe388;color:#e8ffe8','#8fe388',{also:'ach:三光並行'}],
 ['sakura','櫻花','buy','background:linear-gradient(160deg,#3b1838,#1a0c2a);border:2px solid #ff9fd0;color:#ffe8f4','#ff9fd0'],
 ['ink','水墨','ach:墨上聽潮','background:#ece5d6;border:3px double #1a1a1a;color:#1a1a1a','#a02020'],
 ['gold','金色','ach:摘星者','background:linear-gradient(160deg,#1a1306,#0a0710);border:3px solid #ffd36b;color:#ffe8a8;box-shadow:inset 0 0 20px rgba(255,211,107,.3)','#ffd36b']]
 .forEach(([k,n,h,css,c,x])=>I('share.'+k,'share',n,k==='basic'?'預設成績分享圖外框。':'成績分享圖外框。',h,h==='buy'?P30:0,Object.assign({css,sc:c},x||{})));
// ---- titles: cannot be bought ----
const TITLES=[["newstar","新星",1,"通關任 1 首（任何難度）"],["half","半程",2,"71 首中通關 36 首"],["chaser","追光人",2,"累計通關 50 首","追光人（已停發）"],["n71","七十一夜",3,"71 首全部通關"],["hundred","百回",2,"累計通關 100 次（同一首重複也算）"],["thousand","千回百轉",3,"累計通關 1,000 次"],["echo","迴聲",2,"同一首歌通關 20 次"],["steady","穩拍",2,"普通難度通關 20 首","穩拍（已停發）"],["headwind","逆風",2,"困難難度通關 10 首"],["gale","勁草",3,"困難難度通關 40 首","疾風勁草"],["tri1","三光初現",2,"專家難度（三顆球）通關第 1 首"],["tri10","三光並行",3,"專家難度通關 10 首"],["allstaff","五線全能",3,"5 個難度各通關 20 首"],["leapfrog","越級者",2,"首次通關某曲目時，即以困難以上難度完成","越級者（已停發）"],["traveler","星座旅人",2,"5 個星座全通關"],["inkwave","墨上聽潮",3,"浪漫座全部曲目在困難以上通關"],["stargazer","摘星者",3,"10 個星座的全部曲目都在普通以上難度通關"],["firstvoice","初聲",2,"入門難度 71 首全通關 → 獎勵星座「初聲・盾牌座」浮現，解鎖 5 首獎勵曲"],["folk","鄉謠",2,"簡單難度 71 首全通關 → 獎勵星座「鄉謠・天秤座」浮現，解鎖 5 首獎勵曲"],["classic","名曲",3,"普通難度 71 首全通關 → 獎勵星座「名曲・仙王座」浮現，解鎖 5 首獎勵曲"],["swift","疾風",3,"困難難度 71 首全通關 → 獎勵星座「疾風・天箭座」浮現，解鎖 5 首獎勵曲"],["virtuoso","炫技",4,"專家難度 71 首全通關 → 獎勵星座「炫技・后髮座」浮現，解鎖 3 首獎勵曲"],["zenith","至高",4,"專家難度 71 首全部拿到 S → 獎勵星座「至高・小犬座」浮現，解鎖 2 首獎勵曲"],["gleaner","拾遺",4,"通關全部 25 首獎勵曲（用各自的難度）"],["heaven","天籟",4,"10 個正式星座全部完成，且 6 個獎勵星座全部浮現，金色「音符座」浮現"],["pick","拾星",2,"累計 10 個 S（各難度分開算）"],["starsleeve","繁星滿袖",2,"累計 30 個 S"],["starry","滿天星斗",3,"累計 100 個 S"],["zeroerr","一曲無瑕",2,"任何難度任 1 首精準度 100%","零誤差"],["sharpshooter","百發百中",3,"一首歌裡連續 100 個「完美」"],["exact","分毫不差",3,"困難以上任 1 首精準度 100%"],["perfectpitch","絕對音準",4,"困難以上 10 首精準度 100%（各難度分開算）"],["immortal","不朽樂章",4,"71 首全部在困難以上拿到 S"],["rainbow","彩虹橋",2,"一首歌裡連擊達到 100（光球變成彩虹）"],["longbow","長虹",3,"一首歌裡連擊達到 200"],["hair","御虹者",4,"單曲連擊達到 400。","千鈞一線"],["fcmaster","全連擊大師",3,"困難以上全連擊 10 首（各難度分開算）"],["tripure","三光無缺",4,"專家難度全連擊 10 首"],["goldmoment","金色時刻",3,"星星時間內連擊突破 100"],["tenk","萬擊",2,"累計擊中 10,000 次"],["lightyear","十萬光年",3,"累計擊中 100,000 次"],["debut","初露鋒芒",2,"對戰獲勝 10 場（至少勝過 3 位不同對手）"],["regular","擂台常駐",2,"完成 50 場對戰（不論勝負）"],["triumph","凱旋曲",3,"對戰獲勝 50 場（至少勝過 10 位不同對手）"],["veteran","身經百戰",3,"完成 200 場對戰（不論勝負）","百戰"],["champion","常勝樂章",4,"對戰獲勝 200 場（至少勝過 20 位不同對手）"],["octacrown","八方之冠",3,"開局 8 人的房間拿到第 1 名（至少 6 位有效對手）"],["bestfield","全場最佳",3,"開局 8 人的房間以全連擊拿到第 1 名（至少 6 位有效對手）"],["finale","終章逆轉",2,"對戰最後 10% 由最後一名逆轉為第一名。","最終樂章（已停發）"],["kindred","知音",2,"對戰結束時與對手的精準度完全相同。","知音（已停發）"],["buddy","好夥伴",2,"和好友對戰 20 場"],["conductor","指揮家",2,"在私人房當房主開局 30 場"],["guide","引路人",2,"您邀請的好友完成首次通關。","引路人（已停發）"],["ensemble","合奏團",3,"和好友組 4 人以上的房間完成 10 場（房內至少 2 位好友）"],["octet","八音和鳴",3,"和 7 位好友坐滿 8 人房完成 1 場"],["collector","珍藏家",3,"用成就拿到 25 件外觀"],["hoard","秘藏",3,"擁有 5 件標「限定」的成就獎勵外觀（星座徽章頭像不算）"],["myriad","萬象",4,"擁有全部成就限定外觀"],["lifeline","一線生機",2,"「差一點就倒下了」：生命值低於 10% 時通關。","一線生機（已停發）"],["persist","屢敗屢戰",2,"「失敗是成功的…」：同一首曲目失敗 5 次後通關。","屢敗屢戰（已停發）"],["undying","絕處逢生",3,"提示：「還沒結束」→ 生命值曾經僅剩 1 點，最後還是拿到 A 以上","不滅"],["disciple","入室弟子",2,"普通難度通關 20 首","穩拍"],["fivestrings","五弦俱全",2,"同一首歌 5 個難度全部通關"],["supernova","超新星",4,"任 1 個正式星座的全部曲目都在專家難度通關"],["tenfull","十全",2,"全連擊累計 10 首（各難度分開算）"],["meteorshower","流星雨",3,"全連擊累計 30 首（各難度分開算）"],["bond","結緣人",2,"好友達到 10 位","朋友圈"],["threader","穿星者",3,"累計星弧成功 100 次","穿星者 III"]];
// title text = n; the achievement it belongs to is `a` (its id, which never changes) when the text was renamed
// a title whose achievement no longer gives it (a = '<id>（已停發）') stays in the catalogue: players who already own it keep it (it can be worn and is shown), nobody can earn it any more
TITLES.forEach(([k,n,tier,cond,a])=>I('title.'+k,'title',n,cond,'ach:'+(a||n),0,/（已停發）$/.test(a||'')?{tier,retired:true}:{tier}));
I('title.lamplighter','title','點燈人','任一贊助包；替這片星空點一盞燈。','sponsor',0,{tier:5});

// ---- level rewards: how = lv:N. They cannot be bought; the server gives them when the player reaches Lv N (see the level spec, section 4).
// Titles are title.<Chinese name>, everything else <cat>.lv<N> (a second item of the same category at the same level would get a letter after N).
{const LV=(n,id,cat,name,desc,x)=>I(id,cat,name,desc,'lv:'+n,0,x),D=n=>'達到 Lv '+n+' 獲得';
 const EM=(n,id,name,list)=>I(id,'emote',name,list.join('・'),'lv:'+n,0,{list});
 const AV=(n,k,name,desc,a)=>LV(n,'avatar.lv'+n,'avatar',name,desc,{a});
 EM(5,'emote.lv5','拍手包',['👏 精彩','👏 好球','👏 漂亮','👏 給您掌聲']);
 EM(55,'emote.lv55','安可包',['🎵 安可','🎵 再來一首','👏 太好聽了','🎵 還想聽']);
 EM(95,'emote.lv95','謝幕包',['🙇 謝謝大家','👏 感謝有您','🎵 完美落幕','✨ 下次見']);
 [[10,'見習樂手',1],[20,'樂團團員',1],[30,'聲部首席',2],[40,'樂團首席',2],[50,'獨奏家',3],[60,'協奏名家',3],[70,'宮廷樂長',3],[80,'樂壇巨匠',4],[90,'傳世名家',4],[100,'星光樂聖',5]]
  .forEach(([n,nm,tier])=>LV(n,'title.'+nm,'title',nm,D(n),{tier}));
 AV(10,'bronze','銅框','銅色雙圈外框。',{k:'orb',acc:'#d9965a',bg:'#2a1708',pat:'stars',rim:'double'});
 AV(30,'silver','銀框','銀色刻度外框。',{k:'orb',acc:'#d5deee',bg:'#161c2a',pat:'stars',rim:'ticks'});
 AV(50,'gold','金框','金色漸層外框，四角鑲星。',{k:'orb',acc:'#ffd36b',acc2:'#ff9f3d',bg:'#2a1c05',pat:'sparkle',rim:'gold'});
 AV(70,'platinum','白金框','白金漸層外框，下方有放射狀光芒。',{k:'orb',acc:'#e8f4ff',acc2:'#8fb8ff',bg:'#10243a',pat:'rays',rim:'grad'});
 AV(90,'starlight','星輝框','星輝外框，持續流光。',{k:'orb',acc:'#c9b6ff',acc2:'#7cf0ff',bg:'#1a1040',pat:'sparkle',rim:'gold',lux:1});
 LV(15,'orb.lv15','orb','音符','粗體八分音符，隨節拍輕輕彈跳，兩側發出聲波。',{k:'solonote',c1:'#ffd36b',c2:'#fff1c2'});
 LV(50,'orb.lv50','orb','節拍器','節拍器擺錘隨節拍左右擺動，擺至兩端時閃光。',{k:'metronome',c1:'#7cf0ff',c2:'#3a6bff'});
 LV(25,'trail.lv25','trail','音符串','一串音符沿路徑排列，輪流上下晃動。',{k:'notestring',c1:'#ffd36b',c2:'#ff8fd1'});
 LV(65,'trail.lv65','trail','流星譜','金色流星拖曳出一段展開的五線譜，譜上星光閃爍。',{k:'meteorscore',c1:'#ffd36b',c2:'#ffffff'});
 LV(35,'hit.lv35','hit','和弦','三個音符於五線譜上疊成和弦，並伴隨一圈光環。',{k:'chord',c1:'#c9b6ff',c2:'#7cf0ff'});
 LV(75,'hit.lv75','hit','定音鼓','敲響定音鼓，鼓面震動，音波逐圈擴散。',{k:'timpani',c1:'#ffb86b',c2:'#ffe3b0'});
 LV(20,'plate.lv20','plate','五線譜','淡紫色五線譜底紋名牌。',{css:'background-color:rgba(10,12,30,.92);background-image:repeating-linear-gradient(180deg,transparent 0,transparent 4px,rgba(201,182,255,.5) 4px,rgba(201,182,255,.5) 5px);border:1px solid #c9b6ff'});
 LV(40,'plate.lv40','plate','譜架','深木色譜架，上緣有一道金屬橫桿。',{css:'background:linear-gradient(180deg,#3a2616,#24160c);border:1px solid #8a6a3a;border-top:3px solid #c9a35a;box-shadow:0 2px 0 #5a4020'});
 LV(60,'plate.lv60','plate','金色譜表','金色五線譜底紋，外框帶有微光。',{css:'background-color:rgba(26,18,4,.94);background-image:repeating-linear-gradient(180deg,transparent 0,transparent 4px,rgba(255,211,107,.55) 4px,rgba(255,211,107,.55) 5px);border:1px solid #ffd36b;box-shadow:0 0 10px rgba(255,211,107,.45);color:#fff3c4'});
 LV(80,'plate.lv80','plate','樂聖手稿','泛黃羊皮紙搭配墨色雙線框，宛如樂聖手稿。',{css:'background:linear-gradient(90deg,#d9c79a,#efe2bd 30%,#e6d6a8 70%,#cdb988);color:#3a2a10;border:3px double #7a5a2a'});
 LV(45,'bg.lv45','bg','音樂廳','紅色絨布幕、金色拱門、吊燈與舞台聚光燈，底部為觀眾席剪影。',{k:'hall'});
 LV(85,'bg.lv85','bg','星空音樂廳','音樂廳屋頂向夜空敞開，音符從舞台逐一飄向星空。',{k:'starhall'});
 const T100={c1:'#ffd36b',c2:'#c9b6ff'};
 LV(100,'bg.lv100','bg','樂聖之夜','金色五線譜於紫色星夜中流動，譜上音符明滅閃爍。',Object.assign({k:'lv100'},T100));
 LV(100,'frame.lv100','frame','樂聖之夜','金色外線搭配紫色細內線，四角鑲有星星，上緣有一個音符。',Object.assign({k:'lv100'},T100));
 LV(100,'orb.lv100','orb','樂聖之夜','刻有八分音符的金色圓盤，三個小音符環繞旋轉。',Object.assign({k:'lv100'},T100));
 LV(100,'trail.lv100','trail','樂聖之夜','金紫色寬帶，一串音符沿帶排列。',Object.assign({k:'lv100'},T100));
 LV(100,'hit.lv100','hit','樂聖之夜','和弦浮現、星芒閃爍，再加上一圈金環。',Object.assign({k:'lv100'},T100));
 LV(100,'theme.lv100','theme','樂聖之夜','金色五線譜於紫色星夜中流動，搭配音符光球、音符串尾跡、和弦與星芒特效。',{parts:['bg.lv100','frame.lv100','orb.lv100','trail.lv100','hit.lv100'],T:Object.assign({bg:'lv100',frame:'lv100',orb:'lv100',trail:'lv100',hit:'lv100'},T100),limited:false,note:''});}
// ---------- preview scene (same engine as the catalogue) ----------
const DEF={bg:'stars',frame:'glow',orb:'circle',trail:'ribbon',hit:'ring',c1:'#7cf0ff',c2:'#8f6bff'};
// the made-up game screens drawn in the preview (home, song menu): shown text, translated once
const PVMENU=TXA(['線上對戰','星空','好友','設定']),PVSONGS=[TX('土耳其進行曲'),TX('小夜曲'),'K.545',TX('月光'),TX('命運')];
function scene(cv,T){T=Object.assign({},DEF,T);const s={cv,T,t:Math.random()*3,H:[],P:[],fl:0,last:0,vis:false,ph:Math.random()};return s}
function step(s,dt){const{cv,T}=s,x=cv.getContext('2d'),dpr=cv._dpr||Math.min(3,devicePixelRatio||1),W=cv.clientWidth||cv._w||0,Hh=cv.clientHeight||cv._h||0;if(!W||!Hh)return;
 const pw=Math.round(W*dpr),ph=Math.round(Hh*dpr);if(cv.width!==pw||cv.height!==ph){cv.width=pw;cv.height=ph}
 // draw in a fixed 180-unit-tall space, so the ball, particles and lines scale with the card (and with the full-screen view)
 const LH=180,k=ph/LH;x.setTransform(k,0,0,k,0,0);const h=LH,w=LH*W/Hh;s.t+=dt;const t=s.t;
 if(!s.skipBG)BG[T.bg](x,w,h,t);
 // song-hue tint, as in the game: drifts with song progress (simulated here as a slow cycle)
 const sh=(s.ph*360+t*14)%360;x.save();x.globalCompositeOperation='lighter';
 [[.15,.3,sh,.10],[.88,.75,(sh+140)%360,.09]].forEach(([a,b,hh,al])=>{const g=x.createRadialGradient(w*a,h*b,0,w*a,h*b,Math.max(w,h)*.5);g.addColorStop(0,`hsla(${hh},80%,50%,${al})`);g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h)});x.restore();
 const m=10;
 if(T.view==='home'){x.fillStyle='rgba(3,4,12,.5)';x.fillRect(0,0,w,h);x.textAlign='center';x.fillStyle='#e8ecff';x.font='800 22px '+FF;x.fillText('PingPongLight',w/2,h*.36);
  x.fillStyle='#8a93c0';x.font='400 10px '+FF;x.fillText(TX('節奏彈球遊戲'),w/2,h*.36+16);
  const bw=110,bx=w/2-bw/2,by=h*.52;const g=x.createLinearGradient(bx,0,bx+bw,0);g.addColorStop(0,'#3fd8ff');g.addColorStop(1,'#8f6bff');x.fillStyle=g;x.beginPath();x.roundRect(bx,by,bw,24,12);x.fill();
  x.fillStyle='#04060f';x.font='700 11px '+FF;x.fillText(TX('開始遊戲'),w/2,by+16);
  PVMENU.forEach((n,i)=>{const cx=w/2+(i-1.5)*62;x.strokeStyle='rgba(255,255,255,.18)';x.fillStyle='rgba(255,255,255,.06)';x.beginPath();x.roundRect(cx-27,h*.7,54,18,9);x.fill();x.stroke();x.fillStyle='#e8ecff';x.font='400 9px '+FF;x.fillText(n,cx,h*.7+12.5)});return}
 if(T.view==='menu'){x.fillStyle='rgba(3,4,12,.88)';x.fillRect(0,0,w,h);x.textAlign='left';x.fillStyle='#e8ecff';x.font='700 12px '+FF;{const bk=TX('返回');x.strokeStyle='#c9cfee';x.lineWidth=1.6;x.lineCap=x.lineJoin='round';x.beginPath();x.moveTo(19,13.5);x.lineTo(15.5,18);x.lineTo(19,22.5);x.stroke();x.fillStyle='#c9cfee';x.fillText(bk,23,22);x.fillStyle='#e8ecff';x.fillText(TX('選擇曲目'),23+x.measureText(bk).width+16,22)}   // v65 fix3: the back button and the title are two texts with a gap between them (not one run-on phrase)
  for(let i=0;i<5;i++){x.fillStyle=i===1?'rgba(124,240,255,.14)':'rgba(255,255,255,.04)';x.beginPath();x.roundRect(14,34+i*27,w*.42,22,7);x.fill();x.fillStyle=i===1?'#7cf0ff':'#c9cfee';x.font='400 10px '+FF;x.fillText(PVSONGS[i],24,49+i*27)}
  x.fillStyle='rgba(30,36,80,.6)';x.beginPath();x.roundRect(w*.47,34,w*.53-14,h-48,10);x.fill();x.fillStyle='#e8ecff';x.font='800 14px '+FF;x.fillText(TX('小夜曲'),w*.47+12,58);
  x.fillStyle='#8a93c0';x.font='400 9px '+FF;x.fillText(TX('莫札特 · 古典座'),w*.47+12,72);return}
 // play field: dim inner area like the game (rgba(10,14,40,.55))
 x.fillStyle='rgba(10,14,40,.55)';x.beginPath();x.roundRect(m,m,w-2*m,h-2*m,14);x.fill();
 const r=h*.08,L=m+r+2,R=w-m-r-2,per=1.3;
 let u=((t/per)+s.ph)%2,dir=u<1?1:-1;u=u<1?u:2-u;const px=L+(R-L)*u,py=h*.5+Math.sin(t*2.1)*h*.22;
 s.px=px;s.py=py;s.dir=dir;s.m=m;   // v65: where the ball is, for close-up thumbnails
 // combo tier: cycles through every tier so each cosmetic shows how combo colour reads on it
 const TI=T.tier!=null?T.tier:Math.floor((t+s.ph*20)/1.8)%TIERS.length,Ti=TIERS[TI],hh=Ti.rb?(t*90)%360:Ti.h;
 const tc=Ti.gold?'#ffd36b':hsl2hex(hh,Ti.s,Ti.s?62:88);
 const K=T.keep?T:Object.assign({},T,{c1:tc,c2:Ti.gold?'#fff1c2':hsl2hex(hh+20,Ti.s,Ti.s?72:96)});
 if(s.sp===undefined){s.sp=2;s.ang=0}s.sp+=(2-s.sp)*Math.min(1,dt*1.4);s.ang+=s.sp*dt;
 const prev=s.u;s.u=u;
 if(prev!==undefined&&((prev<.97&&u>=.97&&dir>0)||(prev>.03&&u<=.03&&dir<0))){s.fl=1;s.hx=dir>0?w-m:m;s.hy=py;s.sp=Math.min(30,s.sp+16);hit(T.hit,s.P,dir>0?w-m:m,py,K,dir>0?-1:1)}
 s.fl=Math.max(0,s.fl-dt*3);
 frame(T.frame,x,w,h,T,t,s.fl);
 // next-beat cue on the thumb line the ball is heading to: always drawn on top of any frame style
 {const near=dir>0?u:1-u,a=Math.max(0,near-.35)/.65*(.45+.3*Math.sin(t*10)),lx=dir>0?w-m:m;x.save();x.globalCompositeOperation='lighter';x.lineCap='round';
  x.strokeStyle=`hsla(${190+(1-near)*40},100%,62%,${a*.3})`;x.lineWidth=12;x.beginPath();x.moveTo(lx,m+8);x.lineTo(lx,h-m-8);x.stroke();
  x.strokeStyle=`hsla(${190+(1-near)*40},100%,75%,${a})`;x.lineWidth=4;x.stroke();x.restore()}
 s.H.push({x:px,y:py});if(s.H.length>22)s.H.shift();
 x.globalCompositeOperation=T.trail!=='ink'?'lighter':'source-over';
 TRAIL[T.trail](x,s.H,r,K,t,s,{x:px,y:py});
 for(let i=s.P.length-1;i>=0;i--){drawP(x,s.P[i],dt);if(s.P[i].l<=0)s.P.splice(i,1)}
 x.globalCompositeOperation='lighter';
 // tier extras kept for every orb: gold four-ray glint, orbiting motes from purple, breathing ring from orange
 if(T.keep&&TI){const g=x.createRadialGradient(px,py,0,px,py,r*(1.6+TI*.45));g.addColorStop(0,hexA(K.c1,.18+TI*.04));g.addColorStop(1,hexA(K.c1,0));x.fillStyle=g;x.beginPath();x.arc(px,py,r*(1.6+TI*.45),0,TAU);x.fill()}
 if(Ti.gold){x.save();x.translate(px,py);x.rotate(t*.8);for(let i=0;i<4;i++){x.rotate(Math.PI/2);const g=x.createLinearGradient(0,0,r*4.2,0);g.addColorStop(0,'rgba(255,236,170,.6)');g.addColorStop(1,'rgba(255,236,170,0)');x.fillStyle=g;x.beginPath();x.moveTo(0,-r*.22);x.lineTo(r*4.2,0);x.lineTo(0,r*.22);x.fill()}x.restore()}
 if(TI>=3){const n=TI>=5?3:2;x.fillStyle=hexA(K.c2,.9);for(let i=0;i<n;i++){const a=t*4.2+i*TAU/n,RR=r*(1.75+.15*Math.sin(t*3+i));x.beginPath();x.arc(px+Math.cos(a)*RR,py+Math.sin(a)*RR*.85,r*.2,0,TAU);x.fill()}}
 if(TI>=4){x.strokeStyle=hexA(K.c1,.38+.14*Math.sin(t*6));x.lineWidth=1.6;x.beginPath();x.arc(px,py,r*(2.3+.12*Math.sin(t*5)),0,TAU);x.stroke()}
 x.globalCompositeOperation='source-over';
 ORB[T.orb](x,{x:px,y:py,ang:s.ang,sp:s.sp,ti:TI},r,K,t);
 // tier badge (top-right); nb = without it (the star card's theme cell)
 if(!T.nb){x.font='800 10px '+FF;const lab=Ti.gold?TX('★ 星星時間'):TX('連擊 {n}',{n:Ti.n}),tw=x.measureText(lab).width+14,bx=w-m-6-tw,by=m+6;
 x.fillStyle='rgba(4,6,15,.75)';x.beginPath();x.roundRect(bx,by,tw,16,8);x.fill();x.strokeStyle=tc;x.lineWidth=1;x.stroke();x.fillStyle=tc;x.textAlign='center';x.fillText(lab,bx+tw/2,by+11.5);}
}

// =====================================================================================================================
// State (own / equipped / combo-colour switches), the resolved "look" the game draws with, previews and avatar/plate helpers.
// shop.js owns persistence and the server; game.js only reads PPLC.look().
// =====================================================================================================================
const state={own:new Set(),eq:Object.assign({},DEFAULTS),keep:{},themeCol:'',trial:null,rev:1};
for(const it of items)if(it.how==='default')state.own.add(it.id);
const bump=()=>{state.rev++;_look=null};
let _look=null,_lookRev=-1;
// colours of the theme bundle the equipped part came from (set when a whole theme is equipped), otherwise the item's own colours
function resolve(slot,src){
  src=src||state;const id=(src.eqOverride&&src.eqOverride[slot])||state.eq[slot],it=byId[id]||byId[DEFAULTS[slot]];
  let c1=it.c1||'#7cf0ff',c2=it.c2||'#8f6bff';
  const th=byId[src.themeColOverride!==undefined?src.themeColOverride:state.themeCol];
  if(th&&th.parts&&th.parts.indexOf(it.id)>=0){c1=th.T.c1;c2=th.T.c2}
  return{id:it.id,k:it.k,c1,c2,def:it.id===DEFAULTS[slot],keep:!!state.keep[it.id]}}
// trial = {orb:'orb.star',...,themeCol:'theme.aurora'} used by the "try one song" button without touching what is equipped
// a trial (try one song) is a new object each time and always comes with bump(): its identity is the cache key, no JSON per call
const trialIds=new WeakMap();let trialN=0;
const trialKey=tr=>{if(!tr)return'';let k=trialIds.get(tr);if(!k){k=++trialN;trialIds.set(tr,k)}return 't'+k};
function look(){
  const tr=state.trial,key=state.rev+'|'+trialKey(tr);
  if(_look&&_lookRev===key)return _look;
  const src=tr?{eqOverride:tr,themeColOverride:tr.themeCol||''}:state,L={};
  for(const s of ['bg','frame','orb','trail','hit'])L[s]=resolve(s,src);
  L.allDef=['bg','frame','orb','trail','hit'].every(s=>L[s].def);
  _look=L;_lookRev=key;return L}
const ownedItem=id=>state.own.has(id);
function equipOne(slot,id){state.eq[slot]=id||DEFAULTS[slot];if(['bg','frame','orb','trail','hit'].indexOf(slot)>=0&&state.themeCol){const th=byId[state.themeCol];if(!th||!th.parts||th.parts.indexOf(state.eq[slot])<0)state.themeCol=''}bump()}
// a whole theme: its five slots (defaults for the ones it does not change), colours from the bundle
function themeSlots(th){const o={};for(const s of ['bg','frame','orb','trail','hit'])o[s]=s+'.'+th.T[s];return o}
function equipTheme(th){const o=themeSlots(th);for(const s in o)state.eq[s]=o[s];state.themeCol=th.id;bump()}
// theme-wide combo-colour switch: the bundle's orb, trail and hit
function keepOf(id){return !!state.keep[id]}
function setKeep(id,v){if(v)state.keep[id]=1;else delete state.keep[id];bump()}
function comboCols(h,sat,g){const gold=g>.5,hh=h;return{c1:gold?'#ffd36b':hsl2hex(hh,sat,sat?62:88),c2:gold?'#fff1c2':hsl2hex(hh+20,sat,sat?72:96)}}
// the achievement id (what how / also hold) is never renamed; the name shown to players comes from ach-data.js (PPLACH), when it differs
function achName(id){const D=window.PPLACH,a=D&&D.list&&D.list.find(x=>x.id===id),o=I18&&I18.ach(id);return o&&o.name||(a?a.name:id)}
function howText(it){const h=it.how;return it.retired?TX('已停止取得（原本持有者保留）'):h==='default'?TX('預設'):h==='buy'?TX('購買'):h==='sponsor'?TX('贊助'):h==='invite'?TX('邀請好友'):h.indexOf('ach:')===0?TX('成就：{name}',{name:achName(h.slice(4))}):h.indexOf('lv:')===0?TX('達到 Lv {n} 獲得',{n:h.slice(3)}):h}
// every id a purchase of `it` hands out (a theme gives its parts; sponsorship gives the title/avatar/plate)
function grants(it){
  if(!it)return[];if(it.cat==='theme')return [it.id].concat(it.parts||[]);
  if(it.id==='sponsor.30')return['title.lamplighter'];if(it.id==='sponsor.90')return['title.lamplighter','avatar.gold'];if(it.id==='sponsor.300')return['title.lamplighter','avatar.gold','plate.beacon'];
  return[it.id]}
// the scene description (draw keys + colours) used to preview an item on its own
const INKSET={bg:'paper',frame:'ink',orb:'ink',trail:'ink'};
function previewT(it){
  if(it.cat==='theme')return Object.assign({},it.T);
  const T={c1:it.c1||'#7cf0ff',c2:it.c2||'#8f6bff'};
  if(['bg','frame','orb','trail','hit'].indexOf(it.cat)>=0){T[it.cat]=it.k;
    if(it.how==='ach:墨上聽潮'||it.id==='hit.inkdrop'){for(const s in INKSET)if(!T[s])T[s]=INKSET[s]}
    if(it.id==='bg.mysky')T.orb='circle'}
  return T}
// ---- avatar / plate / title html (used by the shop, the collection and, once the server sends them, lists and rooms) ----
const esc=s=>String(s==null?'':s).replace(/[&<>"'`]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'}[c]));
// 小光 stickers stand in for these emoji wherever phrases are shown (room bubbles, quick-say, messages, shop)
const EMO={'👍':'good','👌':'good','🔥':'fire','🥰':'love','😮':'wow','🙌':'wow','👏':'clap','🤝':'gg','😭':'cry','🎵':'encore','🔁':'encore',
  '💪':'strong','😤':'huff','⚡':'zap','🙈':'oops','🎉':'party','🍵':'tea','🎹':'piano','🥁':'drum','🎼':'score','🙇':'bow','✨':'sparkle',
  '👋':'wave','🙋':'wave','⏳':'wait','🚀':'rocket','🤣':'lol','😹':'stunned','🫠':'melt','😏':'smirk','😎':'cool','🧋':'boba','👀':'peek','🙏':'please','🎮':'game','☕':'coffee','🌌':'galaxy'};
// skin tones, ZWJ sequences and FE0F forms stay as they are. No lookbehind (Safari before 16.4 cannot parse one, and the whole file would fail):
// a ZWJ right before the emoji is matched as group 1 and the match is then left unchanged.
let EMO_RE=null;try{EMO_RE=new RegExp('(\\u200D)?('+Object.keys(EMO).join('|')+')(?!\\uFE0F|\\u200D|\\p{Emoji_Modifier})','gu')}catch(e){}
const emo=s=>{const h=esc(s);return EMO_RE?h.replace(EMO_RE,(m,z,e)=>z?m:'<img class="emo" src="emo_'+EMO[e]+'.webp" alt="'+e+'" draggable="false">'):h};
function avSpec(id,tier){const it=byId[id];return it&&it.a?it.a:AVDEF(tier==null?2:Math.max(0,Math.min(6,tier)))}
function avHTML(spec,px,online){return '<span class="cx-avw'+(spec.lux?' lux':'')+'"><img src="'+avURL(spec,px)+'" width="'+px+'" height="'+px+'" alt="">'+(online?'<i class="on"></i>':'')+'</span>'}
const TIERCLS=['','t1','t2','t3','t4','sp'];
function titleHTML(id){const it=byId[id];if(!it||it.cat!=='title')return'';const t=it.tier===5?'sp':'t'+it.tier;return '<span class="cx-tt '+t+'">'+esc(it.name)+'</span>'}
function plateHTML(plateId,avId,name,titleId,px,tier){
  const p=byId[plateId]||byId['plate.basic'];
  return '<span class="cx-plate'+(p.cls?' '+p.cls:'')+'" style="'+(p.css||'')+'">'+avHTML(avSpec(avId,tier),px||30)+'<span class="cx-pn">'+esc(name)+'</span>'+(titleId?' '+titleHTML(titleId):'')+'</span>'}
// a player's name for lists: the name plate's look around the name (no avatar), then the title. The default plate is just the name.
function nameHTML(plateId,name,titleId){
  const p=plateId&&plateId!=='plate.basic'?byId[plateId]:null,t=titleId?' '+titleHTML(titleId):'';
  if(!p||p.cat!=='plate')return '<span class="wn">'+esc(name)+'</span>'+t;
  return '<span class="cx-plate np'+(p.cls?' '+p.cls:'')+'" style="'+(p.css||'')+'"><span class="wn">'+esc(name)+'</span></span>'+t}
// ---- previews: one still frame as an image (cached), or a live scene on a canvas ----
const thumbCache={};
const thumbBlobs=new Set();let thumbVer=null;   // keys of the thumbnails that live as object URLs; when the AI background version changes they are revoked (the old pictures are never asked for again)
function thumbVerCheck(){const v=window.PPLAIBG?PPLAIBG.ver:0;if(thumbVer!==null&&v!==thumbVer){for(const k of thumbBlobs){try{URL.revokeObjectURL(thumbCache[k])}catch(e){}delete thumbCache[k]}thumbBlobs.clear()}thumbVer=v}
// v65 fix3: the hit-effect close-up. The effect is played on its own, on a big off-screen canvas (the contact point well inside it, no ball, no wall),
// the frame where it covers the most is kept, and the picture is cropped around what was really drawn - so nothing is cut by an edge and a 49x30 cell still shows its shape.
function hitThumb(T,w,h,dpr){
  const WW=200,WH=200,S=1.5,cv=document.createElement('canvas');cv.width=WW*S;cv.height=WH*S;const x=cv.getContext('2d',{willReadFrequently:true});
  const TI=T.tier!=null?T.tier:2,Ti=TIERS[TI]||TIERS[2],hh=Ti.rb?0:Ti.h,tc=Ti.gold?'#ffd36b':hsl2hex(hh,Ti.s,Ti.s?62:88);
  const K=T.keep?T:Object.assign({},T,{c1:tc,c2:Ti.gold?'#fff1c2':hsl2hex(hh+20,Ti.s,Ti.s?72:96)});
  const P=[];hit(T.hit,P,64,100,K,1);
  const keep=document.createElement('canvas');keep.width=cv.width;keep.height=cv.height;const kx=keep.getContext('2d');
  let best=-1,box=null;const BG=[7,10,28];
  for(let i=0;i<48;i++){
    x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-over';x.globalAlpha=1;x.fillStyle='rgb('+BG+')';x.fillRect(0,0,cv.width,cv.height);
    x.setTransform(S,0,0,S,0,0);
    for(let j=P.length-1;j>=0;j--){drawP(x,P[j],1/60);if(P[j].l<=0)P.splice(j,1)}
    x.globalCompositeOperation='source-over';x.globalAlpha=1;
    if(i<4||i%2)continue;
    const d=x.getImageData(0,0,cv.width,cv.height).data;let sc=0,x0=1e9,y0=1e9,x1=-1,y1=-1;
    for(let y=0;y<cv.height;y+=2)for(let xx=0;xx<cv.width;xx+=2){const o=(y*cv.width+xx)*4,df=Math.abs(d[o]-BG[0])+Math.abs(d[o+1]-BG[1])+Math.abs(d[o+2]-BG[2]);if(df>45){sc+=Math.min(df,300);if(xx<x0)x0=xx;if(xx>x1)x1=xx;if(y<y0)y0=y;if(y>y1)y1=y}}
    if(sc>best){best=sc;box=x1>=0?[x0,y0,x1,y1]:null;kx.clearRect(0,0,keep.width,keep.height);kx.drawImage(cv,0,0)}
  }
  const o=document.createElement('canvas');o.width=Math.round(w*dpr);o.height=Math.round(h*dpr);const ox=o.getContext('2d');
  ox.fillStyle='rgb('+BG+')';ox.fillRect(0,0,o.width,o.height);
  if(box){const a=w/h,bw=box[2]-box[0]+8,bh=box[3]-box[1]+8,cx=(box[0]+box[2])/2,cy=(box[1]+box[3])/2;
    let cw=Math.max(bw*1.12,bh*1.12*a,60*S*a),ch=cw/a;cw=Math.min(cw,keep.width);ch=cw/a;if(ch>keep.height){ch=keep.height;cw=ch*a}
    const sx=Math.max(0,Math.min(keep.width-cw,cx-cw/2)),sy=Math.max(0,Math.min(keep.height-ch,cy-ch/2));
    ox.drawImage(keep,sx,sy,cw,ch,0,0,o.width,o.height)}
  try{return o.toDataURL()}catch(e){return ''}
}
function thumbNow(T,w,h,dpr,zoom){
  dpr=dpr||1;const key=JSON.stringify(T)+'|'+w+'x'+h+'x'+dpr+'|'+(zoom||'')+'|'+(window.PPLAIBG?PPLAIBG.ver:0);if(thumbCache[key])return thumbCache[key];
  if(zoom==='hit'&&T.hit)return thumbCache[key]=hitThumb(T,w,h,dpr);
  let url='';try{const c=thumbCv(T,w,h,dpr,zoom);if(c)url=c.toDataURL()}catch(e){}
  return thumbCache[key]=url}
function thumbCv(T,w,h,dpr,zoom){   // draws the picture and returns its canvas (the PNG encoding is left to the caller: thumbNow encodes at once, thumbRun lets toBlob do it off the main thread)
  const cv=document.createElement('canvas');cv._w=w;cv._h=h;cv._dpr=dpr;
  const s=scene(cv,Object.assign({tier:T.tier!=null?T.tier:2},T));s.t=1.1;s.ph=.15;s.skipBG=true;
  // v65 close-ups (zoom = 'orb' | 'trail' | 'hit'): one part, enlarged around the ball, so a 49x30 cell still tells parts apart
  let rest=26;
  if(zoom==='hit'){let n=0;for(;n<200;n++){step(s,1/30);if(s.fl>=.85)break}rest=1}
  for(let i=0;i<rest;i++)step(s,1/30);
  s.skipBG=false;step(s,1/30);
  try{
    if(zoom&&s.px!=null){
      const LH=180,k=cv.height/LH,Z=zoom==='orb'?3:zoom==='trail'?2.2:4.6,cw=LH*cv._w/cv._h/Z,ch=LH/Z;
      const cx=zoom==='hit'?s.hx:zoom==='trail'?s.px-s.dir*cw*.28:s.px,cy=zoom==='hit'?s.hy:s.py;
      const sx=Math.max(0,Math.min(cv.width-cw*k,(cx-cw/2)*k)),sy=Math.max(0,Math.min(cv.height-ch*k,(cy-ch/2)*k));
      const o=document.createElement('canvas');o.width=Math.round(w*dpr);o.height=Math.round(h*dpr);o.getContext('2d').drawImage(cv,sx,sy,cw*k,ch*k,0,0,o.width,o.height);return o}
    return cv}catch(e){return null}}
// v68: a thumbnail used to be drawn and PNG-encoded on the spot, so opening the shop or the star card held the main thread for up to a second (the music ran dry and the audio thread was starved).
// Now thumb() answers at once: a cached picture as before, otherwise an empty picture of the same size that is replaced in the page when the real one is ready.
// The pictures are made one per timer tick (in the order they were asked for), each result is kept in thumbCache, so the second visit costs nothing.
const thumbQ=[],thumbWait=new Map();let thumbT=0;
function thumbRun(){
  thumbT=0;thumbVerCheck();const t0=performance.now();
  while(thumbQ.length){
    const a=thumbQ.shift(),ph=thumbWait.get(a.key);
    const fin=url=>{thumbWait.delete(a.key);if(url&&ph)for(const im of document.querySelectorAll('img[data-th]')){if(im.dataset.th===ph.id){im.removeAttribute('data-th');im.src=url}}};
    if(thumbCache[a.key]){fin(thumbCache[a.key]);continue}
    if(a.zoom==='hit'&&a.T.hit){let u='';try{u=thumbNow(a.T,a.w,a.h,a.dpr,a.zoom)}catch(e){}fin(u)}
    else{
      let c=null;try{c=thumbCv(a.T,a.w,a.h,a.dpr||1,a.zoom)}catch(e){}
      if(!c)fin('');
      else if(c.toBlob)try{c.toBlob(bl=>{let u='';try{u=bl?URL.createObjectURL(bl):c.toDataURL()}catch(e){}if(u){thumbCache[a.key]=u;if(bl)thumbBlobs.add(a.key)}fin(u)})}catch(e){fin('')}
      else{let u='';try{u=c.toDataURL()}catch(e){}if(u)thumbCache[a.key]=u;fin(u)}
    }
    if(performance.now()-t0>5)break;   // a slice of one picture (a few ms to a few tens of ms): the page can draw and play between two pictures
  }
  if(thumbQ.length)thumbT=setTimeout(thumbRun,0);
}
let thumbSeq=0;
function thumb(T,w,h,dpr,zoom){
  thumbVerCheck();
  dpr=dpr||1;const key=JSON.stringify(T)+'|'+w+'x'+h+'x'+dpr+'|'+(zoom||'')+'|'+(window.PPLAIBG?PPLAIBG.ver:0);
  if(thumbCache[key])return thumbCache[key];
  let ph=thumbWait.get(key);
  if(!ph){ph={id:'t'+(++thumbSeq),url:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"/>')};thumbWait.set(key,ph);thumbQ.push({key,T,w,h,dpr,zoom});if(!thumbT)thumbT=setTimeout(thumbRun,0)}
  return ph.url+'" data-th="'+ph.id;   // goes into  src="…": the extra attribute marks the picture to replace
}
// v69: the star card's equipment cells: one part alone, live, on a clear background (no field, no frame, no combo badge, no dark box)
// kind 'orb': the orb by itself, spinning; every 2.4 s it gets the kick a hit gives, then eases back (the spin-up loops)
// kind 'trail': the equipped orb crossing the cell, with the equipped trail behind it
// kind 'hit': the hit effect by itself, again every 1.1 s
// drawn in the same 180-unit space as the preview scene, then enlarged (Z), so line widths and particle sizes keep their look
function mini(cv,T,kind){T=Object.assign({},DEF,T);return{cv,T,kind,t:0,H:[],P:[],sp:2,ang:0,cd:.4}}
function miniStep(s,dt){const{cv,T,kind}=s,x=cv.getContext('2d'),dpr=Math.min(3,devicePixelRatio||1),W=cv.clientWidth,Hh=cv.clientHeight;if(!W||!Hh)return;
 const pw=Math.round(W*dpr),ph=Math.round(Hh*dpr);if(cv.width!==pw||cv.height!==ph){cv.width=pw;cv.height=ph}
 const Z=kind==='orb'?3:kind==='trail'?2.4:2.2,k=ph/180*Z,h=180/Z,w=h*W/Hh;
 x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-over';x.globalAlpha=1;x.clearRect(0,0,pw,ph);x.setTransform(k,0,0,k,0,0);
 s.t+=dt;const t=s.t,r=180*.08;
 const TI=T.tier!=null?T.tier:2,Ti=TIERS[TI]||TIERS[2],hh=Ti.rb?(t*90)%360:Ti.h,tc=Ti.gold?'#ffd36b':hsl2hex(hh,Ti.s,Ti.s?62:88);
 const K=T.keep?T:Object.assign({},T,{c1:tc,c2:Ti.gold?'#fff1c2':hsl2hex(hh+20,Ti.s,Ti.s?72:96)});
 s.cd-=dt;
 if(kind==='hit'){
  if(s.cd<=0){s.cd=1.1;hit(T.hit,s.P,w*.5,h*.5,K,1)}
  x.globalCompositeOperation='lighter';for(let i=s.P.length-1;i>=0;i--){drawP(x,s.P[i],dt);if(s.P[i].l<=0)s.P.splice(i,1)}
  x.globalCompositeOperation='source-over';return}
 if(kind==='orb'){if(s.cd<=0){s.cd=2.4;s.sp=Math.min(30,s.sp+16)}}
 s.sp+=(2-s.sp)*Math.min(1,dt*1.4);s.ang+=s.sp*dt;
 let px=w/2,py=h/2;
 if(kind==='trail'){const L=r*1.9,R=w-r*1.9,per=1.1;let u=(t/per)%2;u=u<1?u:2-u;px=L+(R-L)*u;py=h*.5+Math.sin(t*2.1)*h*.16;
  s.H.push({x:px,y:py});if(s.H.length>22)s.H.shift();
  x.globalCompositeOperation=T.trail!=='ink'?'lighter':'source-over';TRAIL[T.trail](x,s.H,r,K,t,s,{x:px,y:py});
  x.globalCompositeOperation='lighter';for(let i=s.P.length-1;i>=0;i--){drawP(x,s.P[i],dt);if(s.P[i].l<=0)s.P.splice(i,1)}}   // the particles a trail gives off (sparks, flames, bubbles) are drawn and expire, as in the preview scene
 x.globalCompositeOperation='source-over';
 ORB[T.orb](x,{x:px,y:py,ang:s.ang,sp:s.sp,ti:TI},r,K,t);
}
// ---- room seats: only a border colour and a soft background (the full plate look stays in lists and the shop) ----
const SEATS={'plate.glow':['#3fd8ff','rgba(124,240,255,.14)'],'plate.neonflow':['#ff6f95','linear-gradient(90deg,rgba(255,111,149,.3),rgba(143,107,255,.3))'],'plate.sakura':['#ff9fd0','rgba(255,159,208,.2)'],
 'plate.ice':['#bfefff','rgba(63,140,190,.32)'],'plate.pixel':['#8fe388','rgba(12,24,12,.75)','4px'],'plate.beacon':['#ffd36b','linear-gradient(90deg,rgba(255,211,107,.26),rgba(255,143,209,.18))'],
 'plate.ink':['#cfc6b0','rgba(236,229,214,.14)'],'plate.orbit':['#c9b6ff','rgba(201,182,255,.14)'],'plate.immortal':['#f6e7b4','rgba(246,231,180,.15)'],
 'plate.lv20':['#c9b6ff','rgba(201,182,255,.14)'],'plate.lv40':['#c9a35a','rgba(90,64,32,.5)'],'plate.lv60':['#ffd36b','rgba(255,211,107,.16)'],'plate.lv80':['#7a5a2a','rgba(217,199,154,.3)']};
function seatStyle(plateId){const s=SEATS[plateId];return s?'border-color:'+s[0]+';background:'+s[1]+(s[2]?';border-radius:'+s[2]:''):''}
// ---- share-card frames on the real result picture (game.js shareImg, 1200 x 630): ground, text colours and a small motif for each ----
const SHST={
 'share.basic':{bg:['#10173a','#04050d'],glow:'rgba(124,240,255,.18)',ink:'#e8ecff',sub:'#b9c1ea',dim:'#8a93c0'},
 'share.aurora':{bg:['#03221a','#032a3a'],glow:'rgba(143,227,136,.20)',ink:'#e8ffe8',sub:'#b5dcc6',dim:'#8fb8a8'},
 'share.sakura':{bg:['#3b1838','#1a0c2a'],glow:'rgba(255,159,208,.22)',ink:'#ffe8f4',sub:'#e6bcd4',dim:'#c297b4'},
 'share.ink':{bg:['#ece5d6','#ece5d6'],glow:'rgba(0,0,0,0)',ink:'#1a1a1a',sub:'#3d3a35',dim:'#5e594f',rank:'#a02020'},   // paper: dark text, one red rank, no glow
 'share.gold':{bg:['#1a1306','#0a0710'],glow:'rgba(255,211,107,.20)',ink:'#ffe8a8',sub:'#dcc48a',dim:'#b19c68'}};
const shr=i=>{const v=Math.sin(i*127.1+11.7)*43758.5453;return v-Math.floor(v)};   // the same scatter in every picture
const shBox=(x,m,r)=>{const e=1200-m,b=630-m;x.beginPath();x.moveTo(m+r,m);x.arcTo(e,m,e,b,r);x.arcTo(e,b,m,b,r);x.arcTo(m,b,m,m,r);x.arcTo(m,m,e,m,r);x.closePath()};   // (no roundRect: iOS 15 does not have it)
const SHMO={
 'share.basic'(x){x.strokeStyle='rgba(63,216,255,.75)';x.lineWidth=2;shBox(x,20,28);x.stroke()},
 'share.aurora'(x){
  x.save();x.globalCompositeOperation='lighter';
  [[70,'143,227,136',.30,0],[120,'63,216,255',.24,1.7],[165,'143,227,136',.16,3.1]].forEach(([y0,c,a,p])=>{
   for(let i=0;i<=1200;i+=4){const y=y0+Math.sin(i/170+p)*34+Math.sin(i/67+p*2)*10,h=150+60*Math.sin(i/110+p),g=x.createLinearGradient(0,y-h*.35,0,y+h*.65);
    const k=a*(.45+.55*Math.abs(Math.sin(i/95+p)))*(.35+.65*Math.min(1,Math.max(0,(i-260)/500)));
    g.addColorStop(0,`rgba(${c},0)`);g.addColorStop(.42,`rgba(${c},${k})`);g.addColorStop(1,`rgba(${c},0)`);x.fillStyle=g;x.fillRect(i,y-h*.35,4,h)}});
  for(let i=0;i<46;i++){x.fillStyle=`rgba(232,255,232,${.2+.5*shr(i+9)})`;x.beginPath();x.arc(shr(i)*1200,shr(i+50)*630,.8+shr(i+99)*1.2,0,7);x.fill()}
  x.restore();x.strokeStyle='#8fe388';x.lineWidth=5;shBox(x,20,28);x.stroke()},
 'share.sakura'(x){
  const petal=(px,py,s,r,a)=>{x.save();x.translate(px,py);x.rotate(r);x.globalAlpha=a;const g=x.createLinearGradient(0,-s,0,s);g.addColorStop(0,'#ffe3f0');g.addColorStop(1,'#ff9fd0');x.fillStyle=g;x.beginPath();x.moveTo(0,s);x.bezierCurveTo(-s*.95,s*.35,-s*.75,-s*.8,-s*.2,-s);x.lineTo(0,-s*.72);x.lineTo(s*.2,-s);x.bezierCurveTo(s*.75,-s*.8,s*.95,s*.35,0,s);x.fill();x.restore()};
  const flower=(px,py,s,r)=>{for(let i=0;i<5;i++){const a=r+i*Math.PI*2/5;petal(px+Math.cos(a)*s*.95,py+Math.sin(a)*s*.95,s,a+Math.PI/2,.95)}x.fillStyle='#ffd36b';for(let i=0;i<7;i++){const a=i*.9;x.beginPath();x.arc(px+Math.cos(a)*s*.28,py+Math.sin(a)*s*.28,s*.07,0,7);x.fill()}};
  x.strokeStyle='#ff9fd0';x.lineWidth=5;shBox(x,20,28);x.stroke();
  x.save();x.strokeStyle='#8a4a6e';x.lineCap='round';x.lineWidth=9;x.beginPath();x.moveTo(1200,46);x.quadraticCurveTo(1090,52,985,96);x.stroke();x.lineWidth=5;x.beginPath();x.moveTo(1105,58);x.quadraticCurveTo(1080,110,1096,150);x.stroke();x.restore();
  flower(990,92,25,.2);flower(1058,70,29,.8);flower(1090,148,23,.5);flower(1128,82,26,1.4);
  for(let i=0;i<20;i++)petal(640+shr(i)*530,150+shr(i+30)*440,7+shr(i+60)*8,shr(i+90)*6.3,.35+.45*shr(i+120))},
 'share.ink'(x){
  for(let i=0;i<900;i++){x.fillStyle=`rgba(90,70,40,${.03+.05*shr(i)})`;x.fillRect(shr(i+7)*1200,shr(i+3)*630,1+shr(i+5)*2,1)}
  const hill=(y,a,amp,p,f)=>{const g=x.createLinearGradient(0,y-amp,0,630);g.addColorStop(0,`rgba(26,26,26,${a})`);g.addColorStop(f,'rgba(26,26,26,0)');x.fillStyle=g;x.beginPath();x.moveTo(520,630);for(let i=520;i<=1200;i+=6){const e=Math.min(1,(i-520)/260);x.lineTo(i,630-(630-(y-amp*(.5+.5*Math.sin(i/120+p))*(.7+.3*Math.sin(i/47+p*2))))*e)}x.lineTo(1200,630);x.fill()};
  x.save();shBox(x,29,6);x.clip();hill(500,.20,130,1.2,.62);hill(545,.30,100,3.4,.6);hill(590,.42,70,.4,.8);x.restore();
  x.strokeStyle='#1a1a1a';x.lineWidth=5;shBox(x,18,10);x.stroke();x.lineWidth=2;shBox(x,29,6);x.stroke()},
 'share.gold'(x){
  const P=[[640,90],[735,150],[850,96],[965,132],[1060,84],[1130,170],[1135,436],[1080,498],[985,470],[880,506]],line=Q=>{x.beginPath();Q.forEach((p,i)=>i?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1]));x.stroke()};
  x.strokeStyle='rgba(255,211,107,.42)';x.lineWidth=2;line(P.slice(0,6));line(P.slice(6));
  P.forEach(([a,b],i)=>{const s=9+5*shr(i);x.save();x.shadowColor='#ffd36b';x.shadowBlur=18;x.fillStyle='#ffe8a8';x.beginPath();for(let k=0;k<8;k++){const q=k*Math.PI/4,d=k%2?s*.32:s;x.lineTo(a+Math.cos(q)*d,b+Math.sin(q)*d)}x.fill();x.restore()});
  for(let i=0;i<70;i++){x.fillStyle=`rgba(255,226,150,${.12+.4*shr(i+4)})`;x.beginPath();x.arc(shr(i)*1200,shr(i+70)*630,.7+shr(i+33)*1.3,0,7);x.fill()}
  const g=x.createLinearGradient(0,0,1200,630);g.addColorStop(0,'#fff0c0');g.addColorStop(.3,'#ffd36b');g.addColorStop(.55,'#b8842a');g.addColorStop(.8,'#ffd36b');g.addColorStop(1,'#fff0c0');x.strokeStyle=g;x.lineWidth=7;shBox(x,20,28);x.stroke();x.lineWidth=1.5;shBox(x,33,19);x.stroke()}};
function shareGround(x,id){   // paints the ground of the frame `id` (an unknown one: the basic frame) and returns its text colours
 const k=Object.prototype.hasOwnProperty.call(SHST,id)?id:'share.basic',s=SHST[k],g=x.createLinearGradient(0,0,1200,630),b=x.createRadialGradient(950,315,0,950,315,420);
 g.addColorStop(0,s.bg[0]);g.addColorStop(1,s.bg[1]);x.fillStyle=g;x.fillRect(0,0,1200,630);b.addColorStop(0,s.glow);b.addColorStop(1,'transparent');x.fillStyle=b;x.fillRect(0,0,1200,630);
 x.save();SHMO[k](x);x.restore();return s;
}
const tierOfCombo=c=>c>=100?6:c>=75?5:c>=50?4:c>=35?3:c>=20?2:c>=10?1:0;
return{seatStyle,shareGround,tierOfCombo,items,byId,cats:CATS,slots:SLOTS,defaults:DEFAULTS,state,pfx:PFX,look,resolve,bump,ownedItem,equipOne,equipTheme,themeSlots,keepOf,setKeep,comboCols,howText,achName,grants,previewT,
  scene,step,mini,miniStep,thumb,avDraw,avURL,avSpec,avHTML,plateHTML,nameHTML,titleHTML,esc,emo,hsl2hex,hexA,TIERS,
  draw:{BG,ORB,TRAIL,hit,drawP,frame,frameC,TAU,glow,rnd},cons:CONS,
  summary(){const c={};for(const it of items)c[it.cat]=(c[it.cat]||0)+1;return{total:items.length,byCat:c}}};
})();
