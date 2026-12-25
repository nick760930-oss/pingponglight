(()=>{
'use strict';
const $=s=>document.querySelector(s);const FF=PPLI18N.font;
// line icons in one style (24 grid, 2px round strokes, like the menu icons): never a text symbol such as ‹ ✕ ⋯ ⚑ as an icon
const IC={bk:'<path d="M14.5 5.5 8 12l6.5 6.5"/>',fwd:'<path d="M9.5 5.5 16 12l-6.5 6.5"/>',dn:'<path d="M6.5 9.5 12 15l5.5-5.5"/>',x:'<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  more:'<circle cx="5.5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
  flag:'<path d="M6 21V3.5"/><path d="M6 4.5h11.5l-2.5 4.5 2.5 4.5H6"/>',block:'<circle cx="12" cy="12" r="8.5"/><path d="M6 18 18 6"/>',chk:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',plus:'<path d="M12 5v14M5 12h14"/>'};
const ico=(k,c)=>'<svg class="i'+(c?' '+c:'')+'" viewBox="0 0 24 24" aria-hidden="true">'+IC[k]+'</svg>';window.PPLICO=ico;
let UPD=false;   // forced update screen is up (updateNeeded): nothing plays, nothing is sent
let errShown=0,LASTERR='';   // LASTERR: the latest error text, offered with a bug report
function showErr(e){
  try{console.error(e)}catch(_){}
  try{LASTERR=String((e&&(e.message||e))||e).slice(0,300)}catch(_){}
  if(errShown++>0)return;
  const el=$('#err');if(!el)return;
  $('#errT').textContent=TX('發生錯誤，請截圖回報：')+String((e&&(e.message||e))||e).slice(0,160);el.style.display='block';
  $('#errR').onclick=()=>{try{softSuspend()}catch(_){}setTimeout(()=>location.reload(),80)};   // v68: the sound fades out first (about 80 ms), then the page loads again
}
addEventListener('error',ev=>{if(ev&&ev.message&&!/ResizeObserver/.test(ev.message))showErr(ev.error||ev.message)});
const cv=$('#c'),ctx=cv.getContext('2d');
const COS=window.PPLC||null;   // cosmetics.js (optional: without it the game looks like it always did)
let W=0,H=0,dpr=1,rscale=Math.min(window.devicePixelRatio||1,1.75);
const rand=(a,b)=>a+Math.random()*(b-a);
let RNG=Math.random;const srand=(a,b)=>a+RNG()*(b-a);   // ball starts are seeded in a duel so both phones get the same (its meteors and items: duelPlan)
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function rr(x,px,py,w,h,r){x.beginPath();x.moveTo(px+r,py);x.arcTo(px+w,py,px+w,py+h,r);x.arcTo(px+w,py+h,px,py+h,r);x.arcTo(px,py+h,px,py,r);x.arcTo(px,py,px+w,py,r);x.closePath()}

/* ================= audio =================
   Rhythm-game style mix: the BACKING (everything except the melody line) plays continuously and quietly;
   the MELODY is the foreground voice and only sounds when the player hits the matching beat. */
let AC=null,master=null,wet=null,useAC=false,busMel=null,busBk=null,busFx=null,bkLP=null,melSend=null;
const RM=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const SET=Object.assign({mel:80,bk:80,fx:80,lowFx:RM,vib:true,lat:null,ml:true},(()=>{try{return JSON.parse(lsGet('ppl-set')||'{}')}catch(e){return{}}})());
function saveSet(){lsSet('ppl-set',JSON.stringify(SET))}
const evA=(n,d)=>{try{if(window.PPLA)window.PPLA.ev(n,d)}catch(e){}};   // achievements decided on this device (ach.js; the game never depends on it)
let runPaused=false,runMute0=false;   // this run: was it paused and resumed, did it start with the music turned off (achievements 喘口氣 / 心中有歌)
// v67.1 audio: a gain is never set with a bare .value while something sounds (a click) and never cut to nothing: every change is a short anchored ramp
function ramp(par,v,tc){try{const n=AC.currentTime;par.cancelScheduledValues(n);par.setValueAtTime(par.value,n);par.setTargetAtTime(v,n,tc)}catch(e){}}   // (the anchor keeps the level where it is: no jump in a browser that drops it on cancel)
function applyVol(){if(!AC)return;if(AC.state==='running'){ramp(busMel.gain,SET.mel/80,.02);ramp(busBk.gain,SET.bk/80,.02);ramp(busFx.gain,SET.fx/80,.02)}else{busMel.gain.value=SET.mel/80;busBk.gain.value=SET.bk/80;busFx.gain.value=SET.fx/80}}
// pause and the forced-update screen: the master fades out in about 60 ms and only then is the context suspended (a suspend at full level clicks on the device); every resume brings the master back
const SOFT={tm:0,on:false};
function softSuspend(){
  if(!AC||AC.state!=='running'||!AC.suspend)return;
  if(master){ramp(master.gain,0,.012);SOFT.on=true}
  clearTimeout(SOFT.tm);const ac=AC;SOFT.tm=setTimeout(()=>{SOFT.tm=0;if(ac===AC&&SOFT.on&&ac.state==='running'){try{const q=ac.suspend();if(q&&q.catch)q.catch(()=>{})}catch(e){}}},70);
}
function masterUp(){clearTimeout(SOFT.tm);SOFT.tm=0;if(SOFT.on&&AC&&master&&!(document.hidden)){SOFT.on=false;ramp(master.gain,MASTER_G,.02)}else if(SOFT.on&&!AC)SOFT.on=false}
function acResume(){masterUp();if(AC&&AC.resume){const p=AC.resume();if(p&&p.catch)p.catch(()=>{});return p}}
// audio latency compensation (s): sounds are scheduled this much earlier so they are HEARD on the beat
function latS(){if(SET.lat!=null)return clamp(SET.lat,-100,400)/1000;if(!AC)return 0;return clamp((AC.outputLatency||AC.baseLatency||0),0,.3)}
// the app shell cannot save a downloaded file: offer the score card only where the system share sheet takes images
function shareOK(){if(!APP)return true;try{return !!(window.Capacitor&&Capacitor.isPluginAvailable&&Capacitor.isPluginAvailable('Share')&&Capacitor.isPluginAvailable('Filesystem'))}catch(e){return false}}
// vibration: k = the kind of tap (0 perfect, 1 great, 2 good, 3 miss, 4 shield, 5 out of life, 6 star arc, 7 first place, 8 bump); p = the pattern for navigator.vibrate (Android browsers).
// iPhones have no vibration API in a page: the app plays the kind with the Taptic Engine (native plugin PPLHaptics, app/ios/App/App/PPLHaptics.swift). HAP: null = not asked yet, false = none
let HAP=null;
function vib(p,k){if(!SET.vib)return;
  if(HAP){if(k!=null)capCall('PPLHaptics','play',{k}).catch(()=>{});return}
  if(p)try{if(navigator.vibrate)navigator.vibrate(p)}catch(e){}}
try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(e){}   // iOS 16.4+: Web Audio keeps playing with the silent switch on
let silentEl=null;
function wavUri(){   // 0.25 s of silence as a data URI (keeps iOS audio session in "playback" mode)
  const n=2000,b=new Uint8Array(44+n),v=new DataView(b.buffer),w=(o,t)=>{for(let i=0;i<t.length;i++)b[o+i]=t.charCodeAt(i)};
  w(0,'RIFF');v.setUint32(4,36+n,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);w(36,'data');v.setUint32(40,n,true);
  for(let i=0;i<n;i++)b[44+i]=128;
  let s='';for(const x of b)s+=String.fromCharCode(x);return 'data:audio/wav;base64,'+btoa(s);
}
// running inside the store app (Capacitor shell): no browser chrome, no service worker, links point at the website
// Japan: the Japanese law notice (tokushoho) is shown only to a reader of Japanese or a device set to Japan (a -JP region or a Japanese language)
const isJP=()=>{try{if(PPLI18N.lang==='ja')return true;return [navigator.language].concat(navigator.languages?Array.from(navigator.languages):[]).some(l=>/(^ja($|-))|-JP$/i.test(String(l||'')))}catch(e){return false}};
const APP=location.protocol==='capacitor:'||!!(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform());
const SITE='https://pingponglight.vercel.app/';
const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// the app's web view reported zero side safe areas on a Dynamic Island iPhone (menus and the HUD ran into the island).
// When the web view gives none, the app asks the native side for this phone's real insets (PPLSafe in AppDelegate.swift);
// until it answers, or if it cannot, a long landscape screen (notch / island models are about 2.16:1) keeps 50px clear.
let nSafeTm=0;
function appSafe(){
  if(!APP||!isIOS)return;const s=document.documentElement.style;s.removeProperty('--sl');s.removeProperty('--sr');
  const c=getComputedStyle(document.getElementById('safe')),side=(parseFloat(c.paddingLeft)||0)+(parseFloat(c.paddingRight)||0);
  if(side)return;   // the web view knows the insets: CSS env() already has them
  const W=innerWidth,H=innerHeight;
  if(W>H&&W/H>=1.95){s.setProperty('--sl','50px');s.setProperty('--sr','50px')}
  const ask=()=>capCall('PPLSafe','get',{}).then(i=>{
    if(!i||typeof i.left!=='number')return;
    s.setProperty('--sl',Math.round(i.left)+'px');s.setProperty('--sr',Math.round(i.right)+'px');
    if(typeof layout==='function')layout()}).catch(()=>{});
  ask();clearTimeout(nSafeTm);nSafeTm=setTimeout(ask,400);   // again after a rotation has settled
}
appSafe();addEventListener('resize',appSafe);
function stopSilent(){try{if(silentEl){silentEl.pause();silentEl.removeAttribute('src');silentEl.load();silentEl=null}}catch(e){}}
function unlockAudio(){
  if(UPD)return;
  let ses=false;try{if(navigator.audioSession){navigator.audioSession.type='playback';ses=true}}catch(e){}
  // iPhone silent-switch workaround only; elsewhere an <audio> element would create a media notification
  if(isIOS&&!ses){try{if(!silentEl){silentEl=new Audio(wavUri());silentEl.loop=true;silentEl.volume=1;silentEl.setAttribute('playsinline','')}
      const p=silentEl.play();if(p&&p.catch)p.catch(()=>{})}catch(e){}}
  if(AC){
    masterUp();if(AC.state!=='running'&&AC.resume){const p=AC.resume();if(p&&p.catch)p.catch(()=>{})}
    try{const bf=AC.createBuffer(1,1,22050),src=AC.createBufferSource();src.buffer=bf;src.connect(AC.destination);src.start(0)}catch(e){}
  }
}
function audioStatus(){
  const el=$('#aud');if(!el)return;
  if(!AC){el.textContent='';return}
  el.textContent='';
  // instrument samples that failed to load: say so here too (the failure toast is held back during a run)
  if(Object.keys(INSTOK).some(k=>!INSTOK[k])){el.textContent=TX('樂器音色載入失敗：')+instErrText().slice(0,140);el.style.color='#ffb86b'}
}
let acStale=false,acWatch={t:-1,w:0};
// iOS: after switching apps / an interruption the context can report "running" yet stay silent;
// such a context is closed and rebuilt on the next button press (never in the middle of a run)
function resetAudio(){   // decoded samples (AudioBuffers) stay valid across contexts
  // v68: a context that is making sound is never closed outright (that cut the wave mid-way: a pop). Its master fades first (time constant 12 ms), the close follows 90 ms later; the new context is made at once
  try{if(AC&&AC.close&&AC.state!=='closed'){const old=AC,run=old.state==='running'&&master&&master.gain.value>.002,cl=()=>{try{const p=old.close();if(p&&p.catch)p.catch(()=>{})}catch(e){}};
    if(run){try{const n=old.currentTime;master.gain.cancelScheduledValues(n);master.gain.setValueAtTime(master.gain.value,n);master.gain.setTargetAtTime(0,n,.012)}catch(e){}setTimeout(cl,90)}else cl()}}catch(e){}
  AC=null;master=wet=busMel=busBk=busFx=bkLP=melSend=null;mlFx=-1;noiseBuf=null;live.length=0;acStale=false;acWatch={t:-1,w:0};
}
const MASTER_G=.79;   // overall level into the compressor and limiter (was .55 with a curve that doubled everything after the limiter)
function initAudio(force){
  if(UPD)return;
  if(AC&&(force||acStale||AC.state==='closed'||AC.state==='interrupted')&&(st!=='play'||paused))resetAudio();
  if(AC){unlockAudio();return}
  try{
    AC=new(window.AudioContext||window.webkitAudioContext)();
    master=AC.createGain();master.gain.value=MASTER_G;   // the music keeps playing while the report form is open (1.1)
    const comp=AC.createDynamicsCompressor();
    comp.threshold.value=-16;comp.knee.value=10;comp.ratio.value=3.5;comp.attack.value=.004;comp.release.value=.25;
    const lim=AC.createDynamicsCompressor();lim.threshold.value=-3;lim.knee.value=0;lim.ratio.value=20;lim.attack.value=.001;lim.release.value=.08;
    const out=AC.createGain();out.gain.value=.98;   // sustained limiting lands at about 0.87-0.90 here; only the loudest peaks touch the clipper's soft zone
    const sat=AC.createWaveShaper(),cv2=new Float32Array(1025);   // soft clipper: unity below 0.8, smooth above (the curve spans inputs -1..1)
    for(let i=0;i<1025;i++){const x=i/512-1,a=Math.abs(x);cv2[i]=Math.sign(x)*(a<.8?a:.8+.2*(1-(1-(a-.8)/.2)**2))}   // knee: slope 1 at 0.8, flat at 1.0
    sat.curve=cv2;
    master.connect(comp);comp.connect(lim);lim.connect(out);out.connect(sat);sat.connect(AC.destination);
    // small-hall reverb (generated impulse response) instead of a slap-back echo
    wet=AC.createConvolver();wet.buffer=hallIR(2.2);const wOut=AC.createGain();wOut.gain.value=.85;wet.connect(wOut);wOut.connect(master);
    busMel=AC.createGain();busBk=AC.createGain();busFx=AC.createGain();
    // backing passes a low-pass so music layer 0 can sound distant; the melody's reverb send grows at layer 3
    bkLP=AC.createBiquadFilter();bkLP.type='lowpass';bkLP.Q.value=-3.01;bkLP.frequency.value=AC.sampleRate/2;busBk.connect(bkLP);
    for(const[b,send]of[[busMel,.3],[bkLP,.2],[busFx,.25]]){b.connect(master);const sg=AC.createGain();sg.gain.value=send;b.connect(sg);sg.connect(wet);if(b===busMel)melSend=sg}
    applyVol();
    AC.onstatechange=()=>{audioStatus();if(AC&&AC.state==='running'&&SOFT.on)masterUp()};
  }catch(e){AC=null}
  unlockAudio();
}
const live=[];
function hallIR(sec){   // stereo noise with an exponential tail, softened by a one-pole low-pass
  const r=AC.sampleRate,n=Math.floor(r*sec),b=AC.createBuffer(2,n,r);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);let y=0;
    for(let i=0;i<n;i++){const x=Math.random()*2-1;y+=.3*(x-y);const k=i/n;d[i]=y*Math.pow(1-k,3.2)*Math.min(1,i/(r*.012))}}
  return b;
}
function track(g,end){const now=AC.currentTime;for(let i=live.length-1;i>=0;i--)if(live[i].end<now-.5)live.splice(i,1);live.push({g,end})}
// piano-like tone: harmonic partials that start together and decay at different rates (upper ones faster)
function pluck(f,t,hold,vol,parts,decay,dest,cents){
  const g=AC.createGain();g.gain.value=vol;g.connect(dest);
  const end=t+hold;
  for(const[m,a]of parts){
    const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.value=f*m*(1+.00035*m*m);if(cents)o.detune.value=cents;
    const tc=decay/Math.pow(m,.75);
    og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(a,t+.005);og.gain.setTargetAtTime(0,t+.005,tc);
    og.gain.setTargetAtTime(0,end,.09);
    o.connect(og);og.connect(g);o.start(t);o.stop(end+.6);
  }
  if(dest!==HM.g)track(g,end+.4);   // the menu music is not cut when a screen changes (cutAll)
}
const P_LEAD=[[1,1],[2,.42],[3,.17],[4,.07]],P_BK=[[1,1],[2,.28],[3,.08]],P_BASS=[[1,1],[2,.55],[3,.3],[4,.12]];
/* ---- sampled instruments: real recordings (Salamander piano, FluidR3 GM), one sample every 3 semitones ----
   g: loudness match, rel: release after the note ends, lo/hi: natural range (notes outside fold by octaves), pan */
const INST={
  piano:{g:.67,rel:.35,lo:27,hi:102},violin:{g:2.2,rel:.22,lo:55,hi:100},viola:{g:2.05,rel:.22,lo:48,hi:88},
  cello:{g:2.25,rel:.25,lo:36,hi:76},strings:{g:2.1,rel:.3,lo:36,hi:96},flute:{g:1.1,rel:.12,lo:59,hi:96,sl:60},
  recorder:{g:1.05,rel:.1,lo:60,hi:96},guitar:{g:1.8,rel:.45,lo:40,hi:84},organ:{g:1.5,rel:.12,lo:36,hi:96},
  choir:{g:2.2,rel:.3,lo:48,hi:87,sh:84},trumpet:{g:1.6,rel:.1,lo:52,hi:91,sh:90},clarinet:{g:.82,rel:.1,lo:50,hi:99,sh:96},pizz:{g:1.3,rel:.3,lo:28,hi:92,sh:90}};
// which instrument plays which part of each piece (lead = melody, bk = accompaniment, bass = accompaniment below E3, ctr = counter-melody)
const INSTMAP={green:{lead:'flute',bk:'guitar'},canon:{lead:'violin',bk:'strings',bass:'cello'},prelude:{lead:'piano',bk:'piano'},
  minuetg:{lead:'piano',bk:'piano'},spring:{lead:'violin',bk:'strings',bass:'cello'},air:{lead:'violin',bk:'strings',bass:'cello'},
  hallelujah:{lead:'choir',bk:'choir',bass:'cello'},twinkle:{lead:'piano',bk:'piano'},turkish:{lead:'piano',bk:'piano'},
  nacht:{lead:'violin',bk:'viola',bass:'cello'},auld:{lead:'flute',bk:'guitar'},k545:{lead:'piano',bk:'piano'},moon:{lead:'piano',bk:'piano'},
  fifth:{lead:'strings',bk:'strings',bass:'cello'},elise:{lead:'piano',bk:'piano'},silent:{lead:'choir',bk:'guitar',ctr:'choir'},
  ode:{lead:'violin',bk:'strings',bass:'cello',ctr:'viola'},schubert:{lead:'violin',bk:'piano'},nocturne:{lead:'piano',bk:'piano'},
  grace:{lead:'flute',bk:'organ'},traum:{lead:'piano',bk:'piano'},wedding:{lead:'organ',bk:'organ'},minute:{lead:'piano',bk:'piano'},
  gounod:{lead:'violin',bk:'piano'},danube:{lead:'violin',bk:'strings',bass:'cello'},lullaby:{lead:'recorder',bk:'guitar'},
  carmen:{lead:'trumpet',bk:'strings',bass:'cello'},mountain:{lead:'clarinet',bk:'pizz'},gymno:{lead:'piano',bk:'piano'},
  entertainer:{lead:'piano',bk:'piano'},clair:{lead:'piano',bk:'piano'}};
const SAMP={},SGAIN=5;   // samples are recorded quieter than the synth voices
function decodeAB(ab){return new Promise((res,rej)=>{const p=AC.decodeAudioData(ab,res,rej);if(p&&p.then)p.then(res,rej)})}
// v68: at most 2 samples are decoded at the same time (a whole piece asks for dozens at once: decoding them side by side held the CPU and the audio thread). The 8 s limit starts when a decode starts, not when it waits in line
const DEC={n:0,q:[]};
function decodeQ(ab){return new Promise((res,rej)=>{const go=()=>{DEC.n++;const done=()=>{DEC.n--;const nx=DEC.q.shift();if(nx)nx()};
    (AC?tmo(decodeAB(ab),8000,'decode'):Promise.reject(new Error('no audio'))).then(b=>{done();res(b)},e=>{done();rej(e)})};
  if(DEC.n<2)go();else DEC.q.push(go)})}
function trimLead(buf){   // MP3 decoders may leave encoder padding: start every sample exactly at its attack
  const d=buf.getChannelData(0);let pk=0;for(let i=0;i<d.length;i+=4)pk=Math.max(pk,Math.abs(d[i]));
  let i=0;const th=pk*.004;while(i<d.length&&Math.abs(d[i])<th)i++;i=Math.max(0,i-44);
  if(i<32)return buf;
  const nb=AC.createBuffer(1,buf.length-i,buf.sampleRate);nb.getChannelData(0).set(d.subarray(i));return nb;
}
// sample bytes. Website: fetch, then XHR. Store app: the samples ship as one script per instrument (inst/<name>.js, base64,
// made by app/build.mjs), because the app web view's file loading cannot be checked here; the website copy is the fallback.
// Every step has a time limit, so a request that never answers moves on instead of leaving the piece on synth sound.
let instWarned=false;const INSTOK={},INSTERR={};   // per instrument: loaded or not, and its first error
function noteErr(name,e){if(!INSTERR[name])INSTERR[name]=String(e&&e.message||e)}
const instErrText=()=>Object.keys(INSTERR).filter(k=>INSTOK[k]===false).map(k=>k+': '+INSTERR[k]).join('；');
const tmo=(p,ms,lb,onTo)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>{if(onTo)onTo();rej(lb+' timeout')},ms))]);
function xhrAB(u){return new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open('GET',u);x.responseType='arraybuffer';
  x.onload=()=>(x.status>=200&&x.status<300||x.status===0)&&x.response&&x.response.byteLength?res(x.response):rej('xhr '+x.status);x.onerror=()=>rej('xhr error');x.send()})}
// generous limit (a whole piece's samples download together, slow mobile data must still make it); a stuck request is cancelled
function fetchAB(u,lb){const ac=window.AbortController?new AbortController():null;
  return tmo(fetch(u,ac?{signal:ac.signal}:{}).then(r=>r.ok?r.arrayBuffer():Promise.reject(lb+' '+r.status)).then(ab=>ab.byteLength?ab:Promise.reject(lb+' empty')),30000,lb,()=>ac&&ac.abort())}
function getAB(u){
  if(APP)return fetchAB(SITE+u,'site');
  return fetchAB(u,'fetch').catch(e1=>tmo(xhrAB(u),30000,'xhr').catch(e2=>Promise.reject(e1+' / '+e2)))}
const PPLI=window.PPLI=window.PPLI||{};
function instScript(name){   // app only: inst/<name>.js sets PPLI[name] = {midi: base64 mp3}
  if(PPLI[name])return Promise.resolve(PPLI[name]);
  return tmo(new Promise((res,rej)=>{const s=document.createElement('script');s.src='inst/'+name+'.js';s.async=true;
    s.onload=()=>PPLI[name]?res(PPLI[name]):rej('script empty');s.onerror=()=>rej('script error');document.head.appendChild(s)}),8000,'script');
}
function b64AB(b){const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u.buffer}
function instFail(){if(instWarned||busyNow())return;instWarned=true;   // during a run it waits: the home screen line shows it
  try{toast(TX('樂器音色載入失敗，先用合成音播放（{err}）',{err:instErrText().slice(0,80)}))}catch(e){}}
function loadInst(name){
  if(SAMP[name])return SAMP[name].p;
  const I=INST[name],S=SAMP[name]={buf:{},n:0,total:0,ready:false};
  const ms=[];for(let m=I.sl||I.lo-2;m<=(I.sh||I.hi+2);m++)if(m%3===0)ms.push(m);S.total=ms.length;   // sl/sh: lowest/highest sample when the playable range reaches past the recorded ones
  const pack=APP?instScript(name).catch(e=>{noteErr(name,e);return null}):Promise.resolve(null);
  S.p=pack.then(pk=>Promise.all(ms.map(m=>(pk&&pk[m]?Promise.resolve().then(()=>b64AB(pk[m])).catch(()=>getAB('inst/'+name+'/'+m+'.mp3')):getAB('inst/'+name+'/'+m+'.mp3'))
      .then(ab=>AC?decodeQ(ab).catch(e=>Promise.reject('decode '+(e&&e.message||e))):Promise.reject('no audio')).then(b=>{S.buf[m]=trimLead(b);S.n++}).catch(e=>{S.n++;noteErr(name,e)}))))
    .then(()=>{S.ready=Object.keys(S.buf).length>S.total*.8;INSTOK[name]=S.ready;if(!S.ready){delete SAMP[name];instFail()}});   // a failed load is retried next time
  return S.p;
}
const instMap=s=>s&&(INSTMAP[s.key]||s.inst);
function songInsts(s){const m=instMap(s);return m?[...new Set(Object.values(m))]:[]}
let instLoad={busy:false,n:0,total:0};
function preloadSong(s){
  if(!AC||!s)return Promise.resolve();
  const L=songInsts(s);if(!L.length)return Promise.resolve();
  instLoad={busy:true,n:0,total:0,key:s.key};
  const tick2=()=>{let n=0,t=0;for(const k of L){const S=SAMP[k];if(S){n+=S.n;t+=S.total}}instLoad.n=n;instLoad.total=t};
  const iv=setInterval(tick2,120);
  return Promise.race([Promise.all(L.map(loadInst)),new Promise(r=>setTimeout(r,12000))]).then(()=>{clearInterval(iv);tick2();if(instLoad.key===s.key)instLoad.busy=false});
}
const PAN={lead:0,bk:-.18,bass:.16,ctr:.22};
function playInst(name,role,midi,t,hold,vol,cents,dest){
  const S=SAMP[name];if(!S||!S.ready)return false;
  const I=INST[name];while(midi>I.hi)midi-=12;while(midi<I.lo)midi+=12;
  let m0=Math.round(midi/3)*3;if(!S.buf[m0]){m0=+Object.keys(S.buf).reduce((a,b)=>Math.abs(b-midi)<Math.abs(a-midi)?b:a)}
  const buf=S.buf[m0];if(!buf)return false;
  const src=AC.createBufferSource(),g=AC.createGain();src.buffer=buf;src.playbackRate.value=Math.pow(2,(midi-m0)/12);
  if(cents&&src.detune)src.detune.value=cents;
  const end=t+Math.min(hold,buf.duration/src.playbackRate.value-.05);
  g.gain.setValueAtTime(vol*I.g*SGAIN*(role==='lead'?1:1.15),t);g.gain.setTargetAtTime(0,end,I.rel/3);
  let out=g;if(AC.createStereoPanner&&PAN[role]){const pn=AC.createStereoPanner();pn.pan.value=PAN[role];g.connect(pn);out=pn}
  src.connect(g);out.connect(dest||(role==='lead'?busMel:busBk));src.start(t);src.stop(end+I.rel+.1);
  track(g,end+I.rel);return true;
}
function instOf(role){const m=instMap(song);if(!m||st==='home'||st==='menu')return null;return role==='ctr'?(m.ctr||m.bk):role==='bass'?(m.bass||m.bk):m[role]}
function voice(midi,when,dur,vol,cents,lead,bus){
  if(!AC)return;
  if(!bus){   // pieces with real-instrument samples
    const role=lead?'lead':(midi<52?'bass':'bk'),nm=instOf(role);
    if(nm&&playInst(nm,role,midi,AC.currentTime+Math.max(0,when),clamp(dur*1.05,.12,3),lead?vol*.62:vol,cents))return;
  }
  const f=440*Math.pow(2,(midi-69)/12),t=AC.currentTime+Math.max(0,when);
  if(!lead){   // backing: soft piano; low notes get extra harmonics so phone speakers can reproduce them
    const hold=clamp(dur*1.05,.18,2.4);
    pluck(f,t,hold,vol,midi<52?P_BASS:P_BK,midi<52?1.1:.8,bus||busBk,0);return;
  }
  const hold=clamp(dur*1.1,.22,2.4);
  if(LEADTYPE==='triangle'){pluck(f,t,hold,vol*.62,P_LEAD,1.0,bus||busMel,cents);return}
  // original tracks: filtered saw / square synth lead with a short filter sweep
  const g=AC.createGain(),lp=AC.createBiquadFilter(),o=AC.createOscillator(),o2=AC.createOscillator();
  lp.type='lowpass';lp.Q.value=.7;lp.frequency.setValueAtTime(Math.min(8000,f*7),t);lp.frequency.setTargetAtTime(Math.min(5000,f*2.6),t+.01,.12);
  o.type=o2.type=LEADTYPE;o.frequency.value=o2.frequency.value=f;o.detune.value=(cents||0)-5;o2.detune.value=(cents||0)+5;
  const a=vol*.4;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(a,t+.006);g.gain.setTargetAtTime(a*.6,t+.01,.15);g.gain.setTargetAtTime(0,t+hold,.07);
  o.connect(lp);o2.connect(lp);lp.connect(g);g.connect(bus||busMel);o.start(t);o2.start(t);o.stop(t+hold+.5);o2.stop(t+hold+.5);
  track(g,t+hold+.3);
}
function cvoice(midi,when,dur,vol){   // counter-melody: soft, rounder timbre, always under the melody
  if(!AC)return;
  {const nm=instOf('ctr');if(nm&&playInst(nm,'ctr',midi,AC.currentTime+Math.max(0,when),clamp(dur*1.05,.12,3),vol*.9,0))return}
  const f=440*Math.pow(2,(midi-69)/12),t=AC.currentTime+Math.max(0,when),d=Math.max(.2,Math.min(dur*1.15,2.4));
  const g=AC.createGain(),lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=Math.min(5000,f*4);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.025);g.gain.setTargetAtTime(vol*.55,t+.05,.25);g.gain.setTargetAtTime(.0001,t+d*.8,d*.12+.03);
  for(const[m,type,a]of[[1,'triangle',1],[2,'sine',.22]]){const o=AC.createOscillator(),og=AC.createGain();o.type=type;o.frequency.value=f*m;og.gain.value=a;o.connect(og);og.connect(lp);o.start(t);o.stop(t+d+.4)}
  lp.connect(g);g.connect(busBk);
  live.push({g,end:t+d});
}
function cutAll(){
  if(!AC)return;const now=AC.currentTime;
  for(const v of live)if(v.end>now){ramp(v.g.gain,.0001,.025)}
  live.length=0;
}
/* ---- menu music: an original slow piano piece (D major, 72 BPM, 8-bar loop) for the home, song-select and duel-lobby screens.
   It fades in after the first tap (browsers only allow sound after one), fades out when a run, the tutorial or calibration
   starts, and follows the backing-volume setting. The melody joins on the 2nd and 3rd pass and the arpeggio varies per pass. */
const HM={g:null,on:false,next:0,step:0,loop:0},HM_E=60/72/2;   // one step = an eighth note
const HM_CH=[[50,[62,66,69,73]],[47,[62,66,69,71]],[43,[62,66,67,71]],[45,[62,64,69,71]],
  [42,[61,64,66,69]],[47,[62,66,69,71]],[40,[62,64,67,71]],[45,[61,64,67,69]]];   // [bass, voicing]: Dmaj7 Bm7 Gmaj7 Asus F#m7 Bm7 Em7 A7
const HM_MEL=[[[0,78,3],[3,76,1],[4,73,4]],[[0,74,4],[4,73,2],[6,71,2]],[[0,71,3],[3,74,1],[4,78,4]],[[0,76,6],[6,73,2]],
  [[0,73,3],[3,71,1],[4,69,4]],[[0,74,3],[3,73,1],[4,71,4]],[[0,71,2],[2,74,2],[4,79,4]],[[0,78,4],[4,76,4]]];   // [eighth, midi, length]
const HM_ARP=[[0,1,2,3,2,1,2,3],[0,2,1,3,0,2,3,1],[3,2,1,0,1,2,3,2]];
const homeWant=()=>!!AC&&AC.state==='running'&&(st==='home'||st==='menu')&&!PV.s&&mode!=='tut'&&!document.hidden&&$('#cal').classList.contains('hidden');
function hNote(midi,t,hold,vol){   // piano sample when loaded, soft synth piano otherwise
  const S=SAMP.piano;
  if(S&&S.ready){const I=INST.piano;let m0=Math.round(midi/3)*3;if(!S.buf[m0])m0=+Object.keys(S.buf).reduce((a,b)=>Math.abs(b-midi)<Math.abs(a-midi)?b:a);
    const buf=S.buf[m0];if(buf){const src=AC.createBufferSource(),g=AC.createGain();src.buffer=buf;src.playbackRate.value=Math.pow(2,(midi-m0)/12);
      const end=t+Math.min(hold,buf.duration/src.playbackRate.value-.05);g.gain.setValueAtTime(vol*I.g*SGAIN,t);g.gain.setTargetAtTime(0,end,I.rel/3);
      src.connect(g);g.connect(HM.g);src.start(t);src.stop(end+I.rel+.1);return}}
  pluck(440*Math.pow(2,(midi-69)/12),t,hold,vol,midi<52?P_BASS:P_BK,midi<52?1.1:.9,HM.g,0);
}
function hPad(notes,t,dur){   // quiet sustained chord underneath
  const g=AC.createGain(),lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=900;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.035,t+1.1);g.gain.setTargetAtTime(0,t+dur-.3,.5);
  for(const m of notes){const o=AC.createOscillator();o.type='triangle';o.frequency.value=440*Math.pow(2,(m-12-69)/12);o.detune.value=(m%2?4:-4);o.connect(lp);o.start(t);o.stop(t+dur+2.5)}
  lp.connect(g);g.connect(HM.g);
}
function homeStep(k,t){
  const bar=k>>3,e=k&7,[bass,v]=HM_CH[bar],mel=HM.loop%3!==0;
  if(e===0){hNote(bass,t,HM_E*4,.34);hPad(v,t,HM_E*8)}else if(e===4)hNote(bass+7,t,HM_E*3,.2);
  hNote(v[HM_ARP[HM.loop%3][e]],t,HM_E*1.6,(e%4===0?.2:.14)*(mel?.75:1));
  if(mel)for(const[n,m,l]of HM_MEL[bar])if(n===e)hNote(m,t,HM_E*l,.36);
}
function homeTick(){
  if(!AC)return;
  if(!HM.g||HM.g.context!==AC){HM.g=AC.createGain();HM.g.gain.value=0;HM.g.connect(busBk);HM.on=false}
  const want=homeWant(),now=AC.currentTime;
  // first start: let the piano samples load and decode before the music begins (decoding them while it plays crackled
  // on the iPhone, and the opening bars came out as synth); after 4 s it starts anyway
  if(want&&!HM.on&&HM.ld!==2){if(!HM.ld){HM.ld=1;Promise.race([loadInst('piano'),new Promise(r=>setTimeout(r,4000))]).then(()=>{HM.ld=2})}return}
  if(want!==HM.on){HM.on=want;ramp(HM.g.gain,want?.55:0,want?.9:.12);   // ~5 dB under gameplay music
    if(want){HM.next=now+.2;HM.step=0;HM.loop=0;loadInst('piano')}
    else{const og=HM.g;setTimeout(()=>{try{og.disconnect()}catch(e){}},2600);HM.g=AC.createGain();HM.g.gain.value=0;HM.g.connect(busBk)}}   // notes already queued fade out on the old node, a restart never doubles them
  if(!HM.on)return;
  if(HM.next<now-.1)HM.next=now+.05;   // timer was throttled: skip ahead instead of bursting notes
  // queued 2 s ahead: opening the shop or the achievements page can block a phone's main thread for over half a second, and the music must not run dry
  while(HM.next<now+2){homeStep(HM.step,HM.next);HM.next+=HM_E;if(++HM.step>=64){HM.step=0;HM.loop++}}
}
setInterval(homeTick,150);
/* ---- song preview: a piece tapped on the select screen plays quietly from its first tune note for PV_LEN seconds, with its own
   instruments (synth until the samples arrive); the menu music steps aside meanwhile and comes back afterwards */
const PV={g:null,s:null,n:null,i:0,t0:0,stop:0,tok:0},PV_LEN=20;
const pvWant=()=>!!AC&&AC.state==='running'&&st==='menu'&&mode==='normal'&&!$('#menu').classList.contains('hidden')&&!document.hidden;
function pvEnd(){
  if(PV.g&&AC){const g=PV.g;ramp(g.gain,0,.12);setTimeout(()=>{try{g.disconnect()}catch(e){}},1500)}
  PV.g=null;PV.s=null;PV.n=null;PV.tok++;
}
function pvPlay(s){
  pvEnd();if(!AC||!s||!s.n||!pvWant())return;
  const tok=PV.tok;PV.s=s;   // claims the music slot now, so the menu music fades while the samples load
  Promise.race([preloadSong(s),new Promise(r=>setTimeout(r,1500))]).then(()=>{
    if(tok!==PV.tok||!pvWant()){if(tok===PV.tok)pvEnd();return}
    const n=s.n.filter(x=>x[3]!==2).sort((a,b)=>a[0]-b[0]),m=n.find(x=>x[3]===1),off=m?Math.max(0,m[0]-40):0,now=AC.currentTime;
    PV.n=n;PV.i=n.findIndex(x=>x[0]>=off);if(PV.i<0)PV.i=n.length;
    PV.t0=now+.25-off/100;PV.stop=off+PV_LEN*100;
    const g=PV.g=AC.createGain();g.gain.setValueAtTime(0,now);g.gain.setTargetAtTime(.6,now,.3);g.gain.setTargetAtTime(0,PV.t0+PV.stop/100-2,.6);g.connect(busBk);
  });
}
function pvNote(x){
  const k=x[3],role=k===1?'lead':k===3?'ctr':x[2]<52?'bass':'bk',m=instMap(PV.s),t=PV.t0+x[0]/100,hold=clamp(x[1]/100*1.05,.15,2.4);
  const nm=m&&(role==='ctr'?(m.ctr||m.bk):role==='bass'?(m.bass||m.bk):m[role]),vol=k===1?.36:.2;
  if(nm&&playInst(nm,role,x[2],t,hold,k===1?vol*.62:vol,0,PV.g))return;
  pluck(440*Math.pow(2,(x[2]-69)/12),t,hold,vol,k===1?P_LEAD:x[2]<52?P_BASS:P_BK,x[2]<52?1.1:.9,PV.g,0);
}
function pvTick(){
  if(!PV.s)return;
  if(!pvWant()){pvEnd();return}
  if(!PV.n||!PV.g)return;
  const now=AC.currentTime;
  if(now>PV.t0+PV.stop/100+.5){pvEnd();return}
  while(PV.i<PV.n.length){const x=PV.n[PV.i],t=PV.t0+x[0]/100;if(t>now+.6||x[0]>PV.stop)break;if(t>=now-.05)pvNote(x);PV.i++}
}
setInterval(pvTick,150);
// the first tap anywhere on a menu screen enables sound, so the menu music can start
// (pointerup/click: on touch screens a pointerdown does not count as a gesture that may start audio)
function menuWake(){if(st!=='home'&&st!=='menu')return;if(!AC)initAudio();else if(AC.state!=='running')unlockAudio()}
for(const ev of ['pointerdown','pointerup','click'])document.addEventListener(ev,menuWake,{capture:true,passive:true});
// focus rings only while the keyboard is in use (index.html: html.ptr hides them after a tap or click)
{const R=document.documentElement;R.classList.add('ptr');document.addEventListener('pointerdown',()=>R.classList.add('ptr'),{capture:true,passive:true});document.addEventListener('keydown',e=>{if(e.key==='Tab'||e.key.startsWith('Arrow'))R.classList.remove('ptr')},{capture:true})}
let noiseBuf=null;
function noise(){if(!noiseBuf){const n=AC.sampleRate*.4,b=AC.createBuffer(1,n,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;noiseBuf=b}return noiseBuf}
function drum(kind,when){      // 36 kick, 38 snare, 42 hi-hat
  if(!AC)return;const t=AC.currentTime+Math.max(0,when);
  if(kind===36){
    const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(42,t+.12);
    g.gain.setValueAtTime(.5,t);g.gain.exponentialRampToValueAtTime(.001,t+.2);o.connect(g);g.connect(busBk);o.start(t);o.stop(t+.22);live.push({g,end:t+.22});
  }else{
    const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=noise();
    if(kind===38){f.type='bandpass';f.frequency.value=1900;g.gain.setValueAtTime(.3,t);g.gain.exponentialRampToValueAtTime(.001,t+.14);
      const o=AC.createOscillator(),og=AC.createGain();o.type='triangle';o.frequency.value=190;og.gain.setValueAtTime(.18,t);og.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(og);og.connect(busBk);o.start(t);o.stop(t+.1)}
    else{f.type='highpass';f.frequency.value=7500;g.gain.setValueAtTime(.1,t);g.gain.exponentialRampToValueAtTime(.001,t+.05)}
    s.connect(f);f.connect(g);g.connect(busBk);s.start(t);s.stop(t+.16);live.push({g,end:t+.16});
  }
}
let LEADTYPE='triangle';
function tick(when,vol){
  if(!AC)return;const t=AC.currentTime+Math.max(0,when),o=AC.createOscillator(),g=AC.createGain();
  o.type='sine';o.frequency.value=1400;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol||.1,t+.003);g.gain.exponentialRampToValueAtTime(.0005,t+.07);
  o.connect(g);g.connect(busFx);o.start(t);o.stop(t+.1);
}
// timing error (seconds, negative = early) -> detune in cents: early = flat, late = sharp
function centsOf(e){const a=Math.abs(e);return a<.035?0:Math.sign(e)*Math.min(18,(a-.035)/.115*18)}   // subtle: the tune must stay pleasant
const pitchTxt=c=>Math.abs(c)<6?'':c<0?' ♭':' ♯';   // beside the points: only when the note is off, flat or sharp

/* ================= songs ================= */
const SD=window.SONGDATA||{};
// songs not open yet (tools/constellations.json "lock", whole constellations only) are not in songs.js at all: no key, name or note data reaches the page.
// songs.js only says how many songs each locked constellation has (window.SONGLOCKCONS=[[name, songs]]): the sky draws it as one dark '？？？'
// (LK_CONS, 尚未開放) with as many stars as songs. Take the lock off in constellations.json and rebuild: they become ordinary songs.
const ORDER=window.SONGORDER||Object.keys(SD);
const SONGS=ORDER.filter(k=>SD[k]).map(k=>Object.assign({key:k},SD[k],PPLI18N.song(k)||{}));
// constellations: groups of songs in play order. They shape the star map and the song list, and songs unlock
// within each constellation. A song listed nowhere joins the last constellation.
const CONS_DEF=window.SONGCONS||[
  ['古老旋律座',['green','twinkle','auld','grace','silent']],
  ['巴洛克座',['canon','prelude','minuetg','spring','air','hallelujah']],
  ['古典座',['turkish','nacht','k545','moon','fifth','elise','ode']],
  ['浪漫座',['schubert','traum','nocturne','wedding','minute','gounod','danube','lullaby']],
  ['晚浪漫與印象座',['carmen','mountain','gymno','entertainer','clair']],
  ['霓虹座',['neon','pixel','velvet']]];
const CONS=(()=>{
  const used=new Set(),out=[];
  // an optional third element marks a reward constellation: {rw: the level every regular song must be cleared at
  // (LVL, 0 入門 … 4 專家) or 'S' (an S or better at 專家 on every one), di: the one difficulty its songs are played at}
  for(const[name,keys,opt]of CONS_DEF){const ii=[];for(const k of keys){const i=SONGS.findIndex(x=>x.key===k);if(i>=0&&!used.has(i)){used.add(i);ii.push(i)}}
    if(ii.length)out.push(opt&&opt.rw!=null?{name,id:name,ii,rw:opt.rw,rdi:opt.di|0}:{name,id:name,ii})}
  const rest=SONGS.map((_,i)=>i).filter(i=>!used.has(i)),reg=out.filter(c=>c.rw==null);
  if(rest.length){if(reg.length)reg[reg.length-1].ii.push(...rest);else out.push({name:'星空',id:'星空',ii:rest})}
  return out;
})();
const LK_CONS=(window.SONGLOCKCONS||[]).filter(([,n])=>n>0).map(([name,n])=>({name,id:name,ii:Array(n).fill(-1)}));   // constellations locked as a whole (songs not in songs.js)
const CON_OF=[];CONS.forEach((c,k)=>c.ii.forEach((i,j)=>{CON_OF[i]=[k,j]}));
if(!SONGS.length)setTimeout(()=>showErr(TX('曲目資料載入失敗，請確認網路後重新載入。')),0);
const songHue=i=>(i*53+200)%360;
let song=SONGS[0],melList=[],bkList=[],bkV=[],tg=[];
// beat picking: within [gap, 1.6*gap] after the previous target prefer long notes, local peaks and phrase onsets
function pickTargets(mel,gap){
  const out=[];let last=-1e9,i=0;
  while(i<mel.length){
    const t0=mel[i][0]/100;
    if(t0-last<gap){i++;continue}
    if(!out.length){out.push(i);last=t0;i++;continue}
    let best=i,bs=-1e9;
    for(let j=i;j<mel.length;j++){
      const t=mel[j][0]/100;if(j>i&&t>last+gap*1.6)break;
      const pv=mel[j-1],nx=mel[j+1];
      const peak=(!pv||mel[j][2]>=pv[2])&&(!nx||mel[j][2]>=nx[2])?1:0;
      const onset=pv?Math.min(.6,t-pv[0]/100):.6;
      const sc=Math.min(1,mel[j][1]/100)+.25*peak+.35*onset-.5*(t-last-gap)/gap;
      if(sc>bs){bs=sc;best=j}
    }
    out.push(best);last=mel[best][0]/100;i=best+1;
  }
  return out;
}
// difficulty stars come from tools/stars.mjs (what the game actually throws at 困難 and 專家); the old note-density guess is only a fallback
const STARS=SONGS.map(s=>{const k=(window.SONGSTARS||{})[s.key];if(k>=1&&k<=5)return k;const m=s.n.filter(n=>n[3]===1).length/Math.max(1,s.dur);return m<1?1:m<2?2:m<3?3:m<4.5?4:5});
const starTxt=n=>'★'.repeat(n)+'☆'.repeat(5-n);
// when the tune rests or holds one note for long (Canon's slow voice, long intros), lend the top accompaniment line
// to the player so the beats keep flowing; those notes then ring only when hit, like the tune itself
const FILL_GAP=160,FILL_EDGE=30,FILL_MIN=25,FILL_LOW=55;   // centiseconds, MIDI pitch
// a held tune note of the same pitch would make the lent note sound like the tune stuttering
const ringing=(t,p)=>melList.some(n=>n[2]===p&&n[0]<=t&&t<n[0]+n[1]);
function lendTop(){
  const on=[0,...melList.map(n=>n[0])],take=new Set();   // the song start counts as an edge, so silent intros fill too
  for(let g=0;g+1<on.length;g++){
    const a=on[g],b=on[g+1];if(b-a<=FILL_GAP)continue;
    let last=-1e9;
    for(let j=0;j<bkList.length;j++){
      const t=bkList[j][0];if(t<a+(g?FILL_EDGE:0)||t>b-FILL_EDGE||bkList[j][3]!==0)continue;
      let top=j;for(let k=j+1;k<bkList.length&&bkList[k][0]-t<=3;k++)if(bkList[k][3]===0&&bkList[k][2]>bkList[top][2])top=k;   // top note of the chord
      if(bkList[top][2]<FILL_LOW||t-last<FILL_MIN||ringing(t,bkList[top][2]))continue;
      take.add(top);last=t;
    }
  }
  if(!take.size)return;
  melList=melList.concat([...take].map(i=>bkList[i])).sort((x,y)=>x[0]-y[0]||y[2]-x[2]);
  bkList=bkList.filter((_,i)=>!take.has(i));
}
function prepare(s){
  melList=[];bkList=[];
  for(const n of s.n)(n[3]===1?melList:bkList).push(n);
  lendTop();
  // chords: notes struck together share the loudness so dense accompaniment never swamps the tune
  bkV=new Float32Array(bkList.length);
  for(let i=0;i<bkList.length;i++){
    if(bkList[i][3]!==0){bkV[i]=1;continue}
    let c=1;const t0=bkList[i][0];
    for(let j=i-1;j>=0&&t0-bkList[j][0]<=3;j--)if(bkList[j][3]===0)c++;
    for(let j=i+1;j<bkList.length&&bkList[j][0]-t0<=3;j++)if(bkList[j][3]===0)c++;
    bkV[i]=Math.max(.4,1/Math.sqrt(c));
  }
  tg=pickTargets(melList,D.gap).map(i=>({t:melList[i][0]/100,mi:i,mend:0}));
  if(mode==='tut')tg=tg.slice(0,tutFull?TUTN:TUTS);else if(mode==='try')tg=trySong>=0?tg.slice(0,Math.max(8,tg.filter(x=>x.t/SPD<=TRYSEC).length)):tg.slice(0,TRYN);
  tg.forEach((x,i)=>{x.mend=i+1<tg.length?tg[i+1].mi:melList.length});
}

/* ================= state ================= */
let FR={x:0,y:0,w:0,h:0},BR=9,BR0=9,V0=420,HR=50,portrait=false;
function sizeFor(){BR=BR0*(D&&D.bm||1);HR=Math.max(46,BR0*5.5)*(D&&D.hm||1)}   // ball and touch size follow the difficulty
const HRe=()=>HR*(rangeT>0?rangeMul:1)*(DU.shrinkT>0?.7:1);
/* online duel state */
const DU={ws:null,rel:{},says:{},relIds:'',code:'',you:0,host:0,players:[],cfg:{song:'',di:1,pub:false,max:6,vote:false,qm:false},votes:{},auto:0,phase:'lobby',off:0,pings:[],seed:1,startAt:0,
  board:[],names:{},n:1,rank:0,rankT:0,res:null,myFin:null,left:false,joined:false,pstreak:0,fogT:0,shrinkT:0,sprint:false,banner:null,prevDi:null,ready:false,
  lob:{di:-1,max:4},aiS:{},raceAi:null,shS:{},raceSh:null,matching:false,roomsIv:0,roomsTok:0,statTok:0,autoIv:0,pingIv:0,note:''};
(()=>{const d=parseInt(lsGet('ppl-qdi')||'',10),m=parseInt(lsGet('ppl-qmax')||'',10);if(d>=-1&&d<5)DU.lob.di=d;if([4,6,8].includes(m))DU.lob.max=m})();
let mode='normal',D=null,life=30,lifeMax=30,resumeCD=0,lastRes=null,freezeG=0;
const LIFE0=30;   // every run opens with 30 HP, which is also the cap (levels never add life: the player's choice, 2026-11-24)
const lifeP=()=>Math.round(life/lifeMax*100);   // percent, as the room and spectator protocol expects
let trySong=-1;   // see trySongGo
const TRYSEC=30,TRYN=40,TUTN=30,TUTS=10,TUTD={n:TX('教學'),nb:1,gap:1.25,spd:.9,dmg:0,bm:1.4,hm:1.4,wm:1.3,ob:.5,noSmall:1,mr:[10,20]};
// tutorial stops (mode 'tut'): tutHold = the stop now on screen (the game clock, music, ball and effects are frozen),
// tutE = timing error forced on the perfect hit that answers stop 1/2/3, tutDn = which of the 11 stops already happened
let tutHold=null,tutE=null,tutDn=[0,0,0,0,0,0,0,0,0,0,0],tutN=0,tutMiss=false,tutHitAt=-9,tutLast=-9,tutIt=0;   // tutHitAt: game time of the 8th beat's hit; tutLast: beats settled when the last stop began; tutIt: how many of the 4 tutorial items were laid out
// two lengths (1.1.5): the first run of a new player is the short one (tutFull false: TUTS beats, stops 1-3 only, no meteor or item); the home button "新手教學" is the full one (TUTN beats, all 11 stops)
let tutFull=false,tutDi=3;   // tutDi: the level the end card recommends (3 beginner, 0 easy)
const tutAt=()=>tutFull?[0,3,7]:[0,2,4];   // the beats of stops 1/2/3
const tutOn=()=>!!tutHold&&st==='play'&&!tutHold.menu;
let st='home',si=0,offset=0,nt=0,resolved=0,nb=1,bi=0,tickQ=[],endAt=0,paused=false,exitT=0;
let score=0,combo=0,maxCombo=0,tierCount=[0,0,0,0],time=0,ts=1,gAC=0,gT=0,cp={ti:0,score:0},lastCents=0;
let balls=[],bumps=[],items=[],rings=[],floats=[],parts=[],aims=[],missCount=0,runFrom=0;
let arcC=null,arcPid=-1,arcLast='',TAINT=false,pbF=null,pbE=null,failTi=-1;   // pbF / pbE: test hooks only (__pb.T.onFrame / T.err): a function run after every frame, a forced timing error for a tap. TAINT: a test hook (__pb.T) or a script's pointer was used this page load: the runs stay off the leaderboard. failTi: the beat of the ball whose miss ended the run (with several balls it can be past resolved)
//   // star arc (a perfect hit followed by a quick up / down slide, see arcStart): the candidate waiting for the slide, and the pointer that made the hit
const ARC_MS=120;
// 1.1.7: SDT = the dots the hits leave ([beat, time]); sdC = their picture, sdK its layout, sdN how many are in it; GA = the gathering after the last beat, gaW = when it may start; cb* = the combo number in the field
let SDT=[],sdC=null,sdK='',sdN=0,sdLo=127,sdHi=0,GA=null,gaW=0,cbL=0,cbN=0,cbT=-9,cbO=-9,cbM=null;const CB_MIN=10;
let shake=0,flash={a:0,hue:0},lineFx=[],easeT=0,starT=0,shield=0,rangeT=0,rangeMul=1,edgeGlow=[0,0,0,0],edgeHue=[0,0,0,0],spawnT=4,itemT=8;
const LEADIN=2.6,CPN=25;
// Difficulties. The index is what records, the leaderboard and duels store, so 0-2 keep their old meaning and new ones are added
// at the end; DORD is the order shown to players and LVL the rank of each (0 = easiest) used for star colours.
//   bm: ball size, hm: touch radius, wm: hit window (all × the base), side: a tap anywhere on the ball's half counts,
//   ob: obstacle amount, noSmall: no "smaller touch range" item. Tuned with an analysis of every song on an iPhone in landscape.
//   Keep it on one line: server/scripts/charts.mjs reads it from here.
const DIFFS=[{n:'簡單',nb:1,gap:1.0,spd:1.0,dmg:2,bm:1.4,hm:1.6,wm:1.5,tm:[53,106,177],hl:[2,1,1,0],ob:.5,noSmall:1,mr:[10,20]},{n:'普通',nb:2,gap:.55,spd:1.05,dmg:3,bm:1.25,hm:1,wm:1,tm:[45,90,150],hl:[2,1,1,0],ob:1,mr:[15,30]},{n:'困難',nb:2,gap:.36,spd:1.15,dmg:5,bm:1.1,hm:1,wm:.85,tm:[38,77,128],hl:[2,1,0,0],ob:1,mr:[20,40]},{n:'入門',nb:1,gap:1.3,spd:.9,dmg:1,bm:1.5,hm:1.3,wm:1.7,tm:[62,124,207],hl:[2,1,1,0],side:1,ob:0,noSmall:1},{n:'專家',nb:3,gap:.22,spd:1.35,dmg:8,hm:1,wm:.72,tm:[32,65,108],hl:[1,0,0,0],ob:1,mr:[20,45]}];   // each step up: ~x1.5 balls a second, timing tiers x0.85, damage x1.6; the touch range never gets smaller than 普通 (v65: too hard). dmg: life a miss costs; tm: tier limits in whole ms (完美/極佳/良好, beyond = 尚可); hl: life a hit of each tier gives back (server/scripts/charts.mjs copies dmg/tm/hl/nb into server/src/charts.js for the server); mr: how far a mirror turns a ball (degrees from level, solo)
const DORD=[3,0,1,2,4],LVL=[1,2,3,0,4],BALLS=['',TX('單球'),TX('雙球'),TX('三球')],DN_ZH=DIFFS.map(d=>d.n);TXA(['簡單','普通','困難','入門','專家']).forEach((n,i)=>{DIFFS[i].n=n});   // the DIFFS line above stays plain data: server/scripts/charts.mjs and tools/stars.mjs run it on its own, without TX. DN_ZH: the names as the server and the bug reports know them (never shown)
/* music layers: the accompaniment grows with unbroken good hits; a miss drops one layer */
const ML_STEP=[10,15,25],ML_NAME=TXA(['微光','明亮','輝映','星耀']),ML_HUE=[225,185,265,48],ML_TIP=['',TX('和聲與鼓組加入'),TX('加入副旋律'),TX('主旋律加入高八度鐘聲')];
let mlv=0,mgrow=0,mlBan=null,mlFx=-1;
const mlOn=()=>SET.ml!==false&&mode!=='tut';
const mlFull=()=>SP.on?SP.m<0:(!mlOn()||st!=='play');        // layering off (or not playing): the full accompaniment, as before; a spectator follows the watched player's layer
function mlSet(v,up){
  mlv=v;mgrow=0;
  mlBan={text:TX('音樂層次 · {name}',{name:ML_NAME[v]}),tip:up?ML_TIP[v]:'',hue:ML_HUE[v],up,t:1.5,max:1.5,lo:up&&combo>=CB_MIN};
  if(up){edgeGlow[1]=edgeGlow[3]=1;edgeHue[1]=edgeHue[3]=ML_HUE[v]}   // both hit lines light up (1.1.7: no more wash over the field)
  hud();
}
const mlBanY=b=>FR.y+FR.h*(b.lo?.8:.44)-(1-b.t/b.max)*10;   // the banner's baseline: lower when the combo number stands in the middle
function mlTick(){   // backing filter + melody reverb follow the layer (only touched when it changes)
  if(!AC||!bkLP||!melSend)return;
  const full=mlFull(),k=full?1:mlv;
  if(k===mlFx)return;mlFx=k;
  const now=AC.currentTime;
  bkLP.frequency.cancelScheduledValues(now);bkLP.frequency.setTargetAtTime(!full&&mlv<1?1300:AC.sampleRate/2,now,.25);   // at Nyquist the filter is exactly transparent
  ramp(melSend.gain,!full&&mlv>=3?.48:.3,.3);
}
let di=(v=>isNaN(v)?1:Math.min(DIFFS.length-1,Math.max(0,v)))(parseInt(lsGet('pmb6-di')||'1',10)),SPD=1;
D=DIFFS[di];
// records are keyed by song id (not level number) so adding songs never shifts them
// nine ranks, low to high. An older save keeps the letter it stored (S A B C D are valid here); every comparison uses this order
const RANKS=['F','E','D','C','B','A','S','SS','SSS'],RANK_COL={SSS:'#ffe8a8',SS:'#e8f8ff',S:'#ffd36b',A:'#7cf0ff',B:'#8fe388',C:'#c9b6ff',D:'#9aa3c7',E:'#8a93c0',F:'#5a6090'};
const rkAtLeastS=r=>RANKS.indexOf(r)>=6;
const KEY_SC=(i,d)=>'ppl-sc-'+SONGS[i].key+'-'+d,KEY_RK=(i,d)=>'ppl-rk-'+SONGS[i].key+'-'+d,KEY_CL=i=>'ppl-cl-'+SONGS[i].key;
(function migrate(){   // one-time copy of the old level-number records (original 21-level order)
  if(lsGet('ppl-mig1'))return;
  const OLD=['green','prelude','twinkle','turkish','nacht','moon','fifth','elise','silent','ode','schubert','traum','minute','gounod','mountain','gymno','entertainer','clair','neon','pixel','velvet'];
  OLD.forEach((k,i)=>{if(!SONGS.some(s=>s.key===k))return;
    if(lsGet('pmb6c-'+i))lsSet('ppl-cl-'+k,'1');
    for(let d=0;d<3;d++){const a=lsGet('pmb6-'+i+'-'+d),r=lsGet('pmb6r-'+i+'-'+d);if(a)lsSet('ppl-sc-'+k+'-'+d,a);if(r)lsSet('ppl-rk-'+k+'-'+d,r)}});
  lsSet('ppl-mig1','1');
})();
const cleared=i=>!!lsGet(KEY_CL(i));
const LOCKS=true;   // sequential unlock: only the first song of each constellation is open, every clear opens the next one (the free version stops at the first 30%, see fullLocked; past it the full version is needed in the app)
const openN=k=>Math.ceil(CONS[k].ii.length*.3);   // how many songs of a constellation the free version plays (30%, rounded up; shop.js says the same)
const conCleared=k=>CONS[k].ii.reduce((a,i)=>a+(cleared(i)?1:0),0);
// reward constellations stay hidden (a dim '？？？' in the sky, nothing in the song list) until every regular song is
// cleared at exactly their level (each difficulty separately: a harder clear does not count for an easier one); once found they are kept, so new regular songs added later never hide them again
const isRw=i=>!!CON_OF[i]&&CONS[CON_OF[i][0]].rw!=null;
const REG=SONGS.map((_,i)=>i).filter(i=>CON_OF[i]&&!isRw(i));
const RW_LV=TXA(['入門','簡單','普通','困難','專家']);
const rwNeed=c=>c.rw==='S'?TX('所有正式曲目以「專家」拿到 S 以上'):TX('所有正式曲目以「{lv}」難度通關',{lv:RW_LV[c.rw]});
let rwDirty=true;
function rwRefresh(){   // returns the reward constellations found just now
  rwDirty=false;const got=[];if(!CONS.some(c=>c.rw!=null&&!c.open))return got;const vs=REG.map(starOf);
  for(const c of CONS){if(c.rw==null||c.open)continue;
    if(lsGet('ppl-rw-'+c.id)){c.open=true;continue}
    if(vs.length&&vs.every(v=>{const k=c.rw==='S'?4:LVL.indexOf(c.rw),p=v.per[k];return c.rw==='S'?!!(p&&rkAtLeastS(p.r)):!!p||(k===0&&v.old)})){c.open=true;lsSet('ppl-rw-'+c.id,'1');got.push(c)}}
  return got}
const rwOpen=c=>c.rw==null||(rwDirty&&rwRefresh(),!!c.open);
const shown=i=>!isRw(i)||rwOpen(CONS[CON_OF[i][0]]);
const fixDi=i=>isRw(i)?CONS[CON_OF[i][0]].rdi:null;   // a reward song is played at its constellation's difficulty only
let diPref=null;   // the player's own difficulty, kept while a reward song holds it fixed
function diSync(){const f=fixDi(si);if(f!=null){if(diPref==null)diPref=di;di=f}else if(diPref!=null){di=diPref;diPref=null}}
// signature songs (1.1.5, the player's choice of 2026-12-22): open from the start and part of the free version, whatever their place in the constellation. In the order they are recommended
const SIG=['canon','elise','turkish'],isSig=i=>!!SONGS[i]&&SIG.includes(SONGS[i].key);
// the full-version lock: outside the free test period, each regular constellation plays only its first 30% (rounded up) until the full version is owned (shop.js: PPLSHOP.mode / ownsFull, read at call time)
const fullLocked=i=>{const S=window.PPLSHOP;if(!S||isRw(i)||isSig(i)||!CON_OF[i]||!S.lockOn()||S.ownsFull()||cleared(i))return false;const c=CON_OF[i];return c[1]>=openN(c[0])};   // a cleared song is never held back by the full-version lock (cleared(i) above)
const openFullShop=back=>{if(RSEL.on){toast(TX('本曲為完整版曲目，離開房間後可於商城取得完整版'));return}   // in a room: stay in it (leaving the screen without duelLeave would keep the connection open)
  if(window.PPLSHOP){if(!APP&&window.PPLSHOP.mode&&window.PPLSHOP.mode()==='web'){toast(TX('本曲為完整版曲目，請於 iOS App 內取得完整版。網頁版可免費遊玩部分曲目。'));return}   // the web version has no shop: say so here instead of leaving the song page (U-17)
    const fromMenu=!$('#menu').classList.contains('hidden'),sky=SELSKY;showHome();window.PPLSHOP.openCat('full');if(typeof back==='function')NAVRET=back;else if(fromMenu)NAVRET=()=>{showSelect();SELSKY=sky}}};   // back from the shop returns to the song list, not the home screen
const fullOwned=()=>!!(window.PPLSHOP&&window.PPLSHOP.ownsFull());   // 1.1.6: the full version opens every regular song at once (constellations and achievements still need the clears)
const unlocked=i=>{if(isRw(i))return rwOpen(CONS[CON_OF[i][0]]);if(cleared(i)||isSig(i)||fullOwned())return true;if(fullLocked(i))return false;if(!LOCKS)return true;const c=CON_OF[i];return !c||c[1]<1+conCleared(c[0])};   // a cleared song is always open (also without the full version: the full-version lock only holds back songs not yet cleared); only the first song of each constellation is open at the start; each song cleared there opens one more
const TIERS=[
  {n:TX('完美'),hue:48,m:3,ring:3,part:28,shake:5,vol:.4},
  {n:TX('極佳'),hue:185,m:2,ring:2,part:15,shake:3,vol:.37},
  {n:TX('良好'),hue:125,m:1.2,ring:1,part:6,shake:1.5,vol:.34},
  {n:TX('尚可'),hue:225,m:1,ring:1,part:0,shake:0,vol:.3}
];
const tierOf=a=>{const m=a*1000,L=D&&D.tm||[45,90,150];return m<L[0]?0:m<L[1]?1:m<L[2]?2:3};      // |seconds| away from the beat; limits by difficulty, in whole ms like the server
const G=()=>useAC?AC.currentTime-gAC:gT;
const GB=()=>simG!=null?simG:G();               // physics clock: the current sub-step's time          // game clock (seconds; first beat arrives at LEADIN)
const timeOf=t=>(t-offset)/SPD+LEADIN;                  // song time -> game clock
const tT=i=>timeOf(tg[i].t);
const sideOf=i=>(Math.floor(i/nb)+(i%nb))%2?3:1;  // 1 = right line, 3 = left line (alternate thumbs)
// spectate (see the section "spectate" below): SP = what the viewer shows of the watched player; evq = events of my own run that watchers get
const SP={on:false,i:-1,fr:[],Dw:[],D:0,t0:0,old:false,s:0,c:0,l:100,m:-1,pi:0,rg:0,nb:0,alive:[]};let evq=[];
const hueNow=()=>(songHue(si)+(tg.length?(SP.on?SP.pi:resolved)/tg.length:0)*140)%360;
const LEAD=v=>Math.max(BR0*5,(v||0)*.13)*(easeT>0?1.6:1)*(D&&D.wm||1),GRACE=v=>Math.max(BR0*5,(v||0)*.11)*(easeT>0?1.6:1)*(D&&D.wm||1);

function safeIns(){const c=getComputedStyle($('#safe'));return{t:parseFloat(c.paddingTop)||0,r:parseFloat(c.paddingRight)||0,b:parseFloat(c.paddingBottom)||0,l:parseFloat(c.paddingLeft)||0}}
let SA={t:0,r:0,b:0,l:0};   // the safe areas as of the last layout(): text drawn on the canvas centres between them
let layoutRetry=0;
function viewSize(){   // some browsers briefly report 0 during fullscreen / rotation changes
  const vv=window.visualViewport,c=[[vv&&vv.width,vv&&vv.height],[innerWidth,innerHeight],[DE.clientWidth,DE.clientHeight]];
  for(const[w,h]of c)if(w>=50&&h>=50)return[Math.round(w),Math.round(h)];
  return null;
}
let vpT=-1e9;
function vpCheck(){
  const o=typeof window.orientation==='number'?Math.abs(window.orientation)===90:(screen.orientation&&/landscape/.test(screen.orientation.type||''));
  const vv=window.visualViewport,w=innerWidth,h=innerHeight;
  const off=(o===true&&w<h)||(o===false&&w>h*1.05&&Math.min(screen.width,screen.height)<700)||(vv&&vv.scale&&Math.abs(vv.scale-1)>.01);
  if(!off||performance.now()-vpT<1500)return;
  vpT=performance.now();const m=document.querySelector('meta[name=viewport]');if(!m)return;const c=m.getAttribute('content');
  m.setAttribute('content',c.replace('initial-scale=1','initial-scale=1.01'));
  requestAnimationFrame(()=>{m.setAttribute('content',c);setTimeout(layout,60)});
}
function layout(){
  const sz=viewSize();
  if(!sz){clearTimeout(layoutRetry);layoutRetry=setTimeout(layout,150);return}
  dpr=rscale;
  W=sz[0];H=sz[1];
  cv.width=W*dpr;cv.height=H*dpr;
  portrait=H>W*1.05;
  $('#rot').classList.toggle('hidden',!portrait);
  const sa=SA=safeIns(),hb=$('#hud').getBoundingClientRect().bottom||0,top=Math.max(hb+6,Math.max(60,Math.min(70,H*.15))+sa.t*.5),bot=Math.max(12,H*.04)+sa.b;
  const side=Math.max(24,W*.04)+Math.max(sa.l,sa.r),rp=mode==='duel'?Math.round(Math.min(200,Math.max(150,W*.2))):0;   // room on the right for the standings in a race
  FR.w=Math.min(W-side*2-rp,900);FR.h=Math.min(H-top-bot,FR.w*.5);FR.w=Math.min(FR.w,FR.h*2.4);
  FR.x=Math.round((W-rp-FR.w)/2);FR.y=Math.round(top+(H-top-bot-FR.h)/2);
  BR0=Math.max(8,Math.min(FR.w,FR.h)*.032);V0=FR.w*.55;sizeFor();
  for(const b of balls){b.x=clamp(b.x,FR.x+BR,FR.x+FR.w-BR);b.y=clamp(b.y,FR.y+BR,FR.y+FR.h-BR)}
  if(mode==='duel')mpLadPlace();
}

/* ================= run control ================= */
function hud(){
  $('#score').textContent=score.toLocaleString();if(SHA)$('#shMe').textContent=score.toLocaleString();
  if(mode==='duel'){const top=Math.max(score,...DU.board.map(b=>b.s)),o=DU.board[0],tot=score+(o?o.s:0);$('#pf').style.width=(top?score/top*100:100)+'%';duelSub()}   // 2 players: tug of war; more: share of the leader's score
  else $('#pf').style.width=(tg.length?resolved/tg.length*100:0)+'%';
  const lf=$('#life');lf.style.width=life/lifeMax*100+'%';lf.classList.toggle('low',life<lifeMax*.35);
  $('#combo').innerHTML=(mlOn()&&st==='play'?'<span class="mlv" style="--c:hsl('+ML_HUE[mlv]+',90%,'+(mlv?68:62)+'%)">'+[0,1,2,3].map(i=>'<i'+(i<=mlv?' class="on"':'')+'></i>').join('')+'</span>'+ML_NAME[mlv]+' · ':'')+(combo>1?TX('連擊 {n}',{n:combo})+' · ':'')+resolved+' / '+tg.length+(rangeT>0?(rangeMul>1?' · '+TX('範圍放大'):' · '+TX('範圍縮小')):'')+(starT>0?' · '+TX('分數×2'):'')+(shield?' · '+TX('護盾')+(shield>1?' ×'+shield:''):'');
}
function newBall(ti){
  const s=sideOf(ti),dy=srand(-.35,.35),l=Math.hypot(1,dy);
  return{x:FR.x+FR.w*(s===1?srand(.25,.4):srand(.6,.75)),y:FR.y+FR.h*(nb===3?[.2,.5,.8][ti%3]:nb===2?(ti%2?.7:.3):.5),dx:(s===1?1:-1)/l,dy:dy/l,v:0,pop:0,ti,side:s,win:null,trail:[],sq:0,sqn:0,laps:0,away:false};
}
function startRun(from){SELSKY=false;
  from=from||0;
  if(CHA&&!CHW&&mode==='normal'&&songIdx(CHA.k)===si&&CHA.d===di&&chBlock(si)){CHA=null;CHW=false;showHome();return}   // every way into a run (result card's retry / continue, pause restart, tutorial end): a challenge on a Full Version song never starts
if(SP.on)specOff(false);DU.wn=0;tutHold=null;tutE=null;tutDn=[0,0,0,0,0,0,0,0,0,0,0];tutN=0;tutMiss=false;tutHitAt=-9;tutLast=-9;tutIt=0;evq.length=0;spEye();$('#sky').classList.add('hidden');$('#lbv').classList.add('hidden');
  if(mode==='tut'){D=TUTD;si=SONGS.findIndex(s=>s.key==='twinkle');if(si<0)si=0}
  else if(mode==='try'&&trySong>=0){si=trySong;D=DIFFS[di]}   // the free trial of a Full Version song: its first 30 seconds at the player's own level
  else if(mode==='try'){D=DIFFS[3];si=SONGS.findIndex(s=>s.key==='twinkle');if(si<0)si=0}   // shop trial: the easiest level of a short song
  else D=DIFFS[di];
  RNG=mode==='duel'?mulberry32(DU.seed):Math.random;
  DU.pstreak=0;DU.fogT=0;DU.shrinkT=0;DU.sprint=false;DU.myFin=null;DU.lastS=0;
  sizeFor();song=SONGS[si];LEADTYPE=song.lead||'triangle';SPD=D.spd;nb=D.nb;prepare(song);arcC=null;
  from=Math.min(from,Math.max(0,tg.length-1));
  offset=from>0?tg[from].t-.02:0;
  bi=bkList.findIndex(n=>n[0]/100>=offset);if(bi<0)bi=bkList.length;
  resolved=from;nt=from+nb;score=from?cp.score:0;if(!from)cp={ti:0,score:0};
  combo=0;maxCombo=0;tierCount=[0,0,0,0];shake=0;exitT=0;easeT=0;starT=0;shield=0;rangeT=0;rangeMul=1;paused=false;resumeCD=0;lifeMax=LIFE0;life=LIFE0;missCount=0;runFrom=from;flash.a=0;edgeGlow=[0,0,0,0];
  TIP=null;bumps=[];items=[];rings=[];floats=[];parts=[];aims=[];hfx=[];spawnT=5;itemT=9;tickQ=[];cutAll();mlv=0;mgrow=0;mlBan=null;lineFx=[];sdReset();cbReset();
  balls=[];for(let j=0;j<nb;j++)if(from+j<tg.length)balls.push(newBall(from+j));
  failTi=-1;
  RUN=(mode==='normal'||mode==='duel')&&!from&&(ME||mode==='normal')?{log:new Array(tg.length).fill(null),star:new Uint8Array(tg.length),seq:[],ended:false,ok:!TAINT,ticket:null,key:song.key,d:di,duel:mode==='duel',sent:false,m:mode==='normal'?lvEffM():1}:null;   // a player without a nickname gets a ticket too (the server counts experience for them, nothing else)   // only full solo runs can enter the leaderboard; a duel run (duel:true) is only sent to the room (duelLog)
  endAt=mode==='tut'||mode==='try'?timeOf(tg[tg.length-1].t)+2:timeOf(song.dur)+1.2;
  DU.plan=mode==='duel'?duelPlan():null;
  runPaused=false;runMute0=SET.mel===0&&SET.bk===0;
  st='ready';hudShow(true);preloadSong(song);
  $('#sub').textContent=(mode==='tut'?TX('新手教學'):mode==='try'?(trySong>=0?TX('試玩前 30 秒'):TX('外觀試玩')):TX('第 {n} 關',{n:si+1}))+(mode==='tut'?'':' · '+D.n)+' · '+TX('{n} 拍',{n:tg.length})+(nb>1?' · '+BALLS[nb]:'')+(from?' · '+TX('自第 {n} 拍',{n:from+1}):'')+' · '+NBS(TX('《{song}》',{song:song.name}));   // NBS: a wrapped line breaks before the name, not inside it. The song name goes last: when the line is too long it is the name that is cut, not the difficulty or the beat count (U-14)
  bt2Start(from);
  hud();
  for(const o of['#home','#menu','#end','#pause','#set','#cal','#shop'])$(o).classList.add('hidden');
}
// long gaps (intros, rests): instead of crawling, the ball makes silent extra round trips and still lands on the beat
const lineOf=b=>b.side===1?FR.x+FR.w:FR.x,farOf=b=>b.side===1?FR.x+BR:FR.x+FR.w-BR;
function planLaps(b){
  b.away=false;b.laps=0;if(b.ti<0)return;
  const tau=tT(b.ti)-GB();if(tau<=0)return;
  const dX=(lineOf(b)-b.x)*(b.side===1?1:-1),adx=Math.max(.3,Math.abs(b.dx)),W2=FR.w-2*BR;
  while(b.laps<40&&(dX+2*W2*b.laps)/adx/tau<.35*V0)b.laps++;
}
function ballWant(b){
  const tau=Math.max(.04,tT(b.ti)-GB()),lineX=lineOf(b),fx=farOf(b),W2=FR.w-2*BR;
  const remX=(b.away?Math.abs(b.x-fx)+Math.abs(lineX-fx):(lineX-b.x)*(b.side===1?1:-1))+2*W2*(b.laps||0);
  const raw=remX/Math.max(.3,Math.abs(b.dx))/tau;
  return clamp(raw,.2*V0,8*V0);   // time left until the note / distance left: a longer detour simply means a faster ball
}
async function launch(){
  st='starting';
  initAudio();
  if(AC&&AC.state!=='running'&&AC.resume){masterUp();try{await Promise.race([AC.resume(),new Promise(r=>setTimeout(r,900))])}catch(e){}}
  useAC=!!(AC&&AC.state==='running');
  if(useAC)gAC=AC.currentTime+.08;else gT=-.08;
  tickQ=[LEADIN-1.5,LEADIN-1,LEADIN-.5];
  for(const b of balls){planLaps(b);b.vr=0;b.v=ballWant(b);b.vr=b.v}
  st='play';audioStatus();setMedia(true);hud();
  if(RUN&&!RUN.duel&&!RUN.ticket)RUN.ticket=Promise.race([LBP,new Promise(r=>setTimeout(r,tkWait()))]).catch(()=>{}).then(()=>api('/lb/start',{song:RUN.key,d:RUN.d,pk:pkey(),m:RUN.m||1})).then(j=>typeof j.run==='string'?j.run:{e:j.error||'net'});   // the server's signed start time
}

/* ================= input ================= */
// no force input: a touch always counts as P_FIX (what a mouse or a device without pressure sensing always gave, so turns and scores are the same as before for everyone)
const P_FIX=.5;
function tap(x,y,e){
  if(AC)unlockAudio();else initAudio();   // never rebuild audio here: pointerdown is not an audio gesture on iOS
  if(portrait)return;
  if(tutHold&&st==='play'){if(!tutHold.menu&&!resumeCD)tutTap(x,y,e);return}   // a tutorial stop: touches answer the stop, never the game
  if(paused)return;
  if(st==='starting'||st==='ready')return;  // the run starts on "click" (see below)
  if(st!=='play')return;
  if(mode==='tut'&&balls.some(tutSoon))return;   // the stop for this beat comes when the ball is on the line
  let best=null,bd=1e9;
  for(const b of balls){if(!b.win)continue;const d=Math.hypot(b.x-x,b.y-y);if(d<=HRe()&&d<bd){bd=d;best=b}}
  if(!best&&D&&D.side){const half=x>FR.x+FR.w/2?1:3;for(const b of balls){if(!b.win||b.side!==half)continue;const d=Math.abs(b.y-y);if(d<bd){bd=d;best=b}}}   // 入門: anywhere on the ball's half
  rings.push({x,y,r0:6,life:.3,max:.3,hue:best?hueNow():220,w:1.5});     // visual only; a wrong tap makes no sound
  if(!best)return;
  const scr=!!e&&e.isTrusted===false;   // a tap made by a script, not a finger: this page load's runs stay off the leaderboard, and no star arc
  if(scr){TAINT=true;if(RUN)RUN.ok=false}
  arcPid=!scr&&e&&e.pointerId!=null?e.pointerId:-1;
  bounce(best,x,y);
}
cv.addEventListener('pointerdown',e=>{e.preventDefault();tap(e.clientX,e.clientY,e)});
cv.addEventListener('click',()=>{if(mode==='duel'){initAudio();return}if(st==='ready'&&!paused&&!portrait&&!instLoad.busy){initAudio();launch()}});   // click = a valid audio gesture on iOS
// How long a new ticket waits for the last run's /lb/submit or /lb/end (a new ticket voids the experience, counts and achievements of a run that has not settled yet: S-10). On a slow network the old request needs longer than
// 2.5 s, so the wait is longer, but never more than the slack the server's minimum play time leaves (a ticket issued late must still be old enough when this run ends): 10% of the song plus the lead-in, less 1.5 s
function tkWait(){const sg=SONGS.find(x=>RUN&&x.key===RUN.key),d=RUN?RUN.d:0,sp=DIFFS[d]&&DIFFS[d].spd||1,slack=sg&&sg.dur?(sg.dur/sp*.1+LEADIN)*1000-1500:2500;return Math.max(2500,Math.min(8000,slack))}
function setMedia(on){
  try{
    if(!navigator.mediaSession)return;
    if(on&&window.MediaMetadata){navigator.mediaSession.metadata=new MediaMetadata({title:'PingPongLight',artist:TX('節奏彈球遊戲'),artwork:[{src:'icon-512.png',sizes:'512x512',type:'image/png'}]});navigator.mediaSession.playbackState='playing'}
    else{navigator.mediaSession.playbackState='none';navigator.mediaSession.metadata=null}
    navigator.mediaSession.setActionHandler('pause',pauseGame);
    navigator.mediaSession.setActionHandler('play',resumeGame);
  }catch(e){}
}
// pause: silence everything already scheduled and rewind the backing scheduler, so nothing plays out of sync on resume
function holdMusic(){
  cutAll();freezeG=G();
  const t=offset+(freezeG-LEADIN)*SPD;bi=bkList.findIndex(n=>n[0]/100>=t-.01);if(bi<0)bi=bkList.length;
}
const NBS=s=>innerWidth>=620&&[...s].length<=26?s.replace(/ /g,'\u00a0'):s;   // a short song name is not broken at its spaces (English); not on the narrowest screens, where the name would be pushed out of the two lines
function pauseGame(){
  if(mode==='duel')return;
  if(tutHold&&st==='play'){if(!tutHold.menu){tutHold.menu=true;showPauseMenu()}return}   // already frozen by a tutorial stop: just show the menu over it
  if(st==='ready'||st==='starting'){if(!paused){paused=true;resumeCD=0;showPauseMenu()}return}
  if(st!=='play'||(paused&&!resumeCD))return;
  holdMusic();paused=true;resumeCD=0;runPaused=true;
  softSuspend();
  showPauseMenu();
}
function showPauseMenu(){$('#bQuit').textContent=mode==='tut'?TX('離開教學'):mode==='try'?TX('結束試玩'):TX('離開');$('#pause').classList.remove('hidden')}
function resumeGame(){   // audio resumes inside the tap (iOS needs a gesture); the game clock stays frozen during the count-in
  if(!paused||resumeCD)return;
  if(!$('#bugv').classList.contains('hidden'))return;   // not while the bug report is open over the pause menu (lock-screen play button)
  if(tutHold&&st==='play'){tutHold.menu=false;$('#pause').classList.add('hidden');return}   // back to the tutorial stop it was opened over
  if(st!=='play'){paused=false;$('#pause').classList.add('hidden');return}
  $('#pause').classList.add('hidden');resumeCD=1.5;
  unlockAudio();acResume();
}
function doResume(){resumeCD=0;paused=false;unlockAudio();acResume()}
function hushAll(){
  if(mode==='duel'&&st==='play'){over(TX('離開遊戲'));}
  if(st==='play'){if(!paused||resumeCD)holdMusic();paused=true;resumeCD=0;if(tutHold)tutHold.menu=true;showPauseMenu()}
  cutAll();stopSilent();
  if(AC&&AC.state==='running'&&master){const now=AC.currentTime;try{master.gain.cancelScheduledValues(now);master.gain.setValueAtTime(master.gain.value,now);master.gain.setTargetAtTime(0,now,.02)}catch(e){}}
  const ac=AC;setTimeout(()=>{if(ac&&ac===AC&&document.hidden&&ac.state==='running'&&ac.suspend){try{ac.suspend()}catch(e){}}},120);
  try{if(navigator.mediaSession){navigator.mediaSession.playbackState='none';navigator.mediaSession.metadata=null}}catch(e){}
}
function gainBack(){if(AC&&master){try{const now=AC.currentTime;master.gain.cancelScheduledValues(now);master.gain.setValueAtTime(master.gain.value,now);master.gain.setTargetAtTime(MASTER_G,now,.03)}catch(e){}}}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)hushAll();
  else{try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(e){}if(isIOS){acStale=true;if(!APP&&AC&&st!=='play'&&st!=='ready'&&st!=='starting'&&st!=='over'&&st!=='done')resetAudio()}gainBack();   // v68 web on iOS: the stale context is dropped now, while it is still silent (faded out when the page went away), not closed by the first button press after it has resumed; the next tap makes a new one (the app does the same 300 ms later, below)
    if(APP&&(st==='home'||st==='menu')&&$('#cal').classList.contains('hidden'))setTimeout(()=>{if(!document.hidden&&(st==='home'||st==='menu')&&$('#cal').classList.contains('hidden'))initAudio()},300)}   // the app may play without a tap: menu music comes back by itself
});
addEventListener('pagehide',hushAll);
// links to the other pages (credits, privacy): fade the sound out first; cutting it off mid-note as the page goes crackled
document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const a=e.target.closest&&e.target.closest('a[href]');if(!a||a.target==='_blank'||!/\.html(\?|#|$)/.test(a.getAttribute('href')))return;
  e.preventDefault();docOpen(a.getAttribute('href'),a);   // shown over the game (reloading the game page changed its layout in the app)
});
addEventListener('pageshow',gainBack);   // back from that page (page cache)
// credits / privacy open as a card over the game, like the how-to card: the page's own content is read in and shown
let docFrom=null,docHref='';const DOCS={};
function docText(u){return fetch(u).then(r=>r.ok?r.text():Promise.reject(r.status)).catch(()=>new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open('GET',u);
  x.onload=()=>(x.status>=200&&x.status<300||x.status===0)&&x.responseText?res(x.responseText):rej(x.status);x.onerror=()=>rej('xhr');x.send()}))}
// the page in the player's language: credits.html -> credits.en.html (tools/i18n.mjs build writes those from the Chinese page)
const docZh=h=>h.replace(/\.(?:en|ja)\.html(?=$|[?#])/,'.html'),docLoc=h=>PPLI18N.lang==='zh'?h:docZh(h).replace(/\.html(?=$|[?#])/,'.'+PPLI18N.lang+'.html');
document.querySelectorAll('.foot a[href$=".html"]').forEach(a=>a.setAttribute('href',docLoc(a.getAttribute('href'))));   // also right for "open in a new tab"
const DOC_OK=new Set(['privacy.html','terms.html','tokushoho.html','credits.html']);   // the only pages the reader opens: a fixed list, never a free URL
function docOpen(href,from){
  if(typeof href==='string')href=href.replace(/^\.\//,'');   // './privacy.html' (the links inside the English / Japanese pages) = 'privacy.html'
  if(typeof href!=='string'||!DOC_OK.has(docZh(href).replace(/[?#].*$/,'')))return;
  href=docLoc(href);
  const v=$('#docv'),b=$('#docB'),t=(from&&from.textContent.trim())||TX('說明');docFrom=from||null;docHref=href;
  $('#docT').textContent=t;v.classList.remove('hidden');$('#home').inert=true;$('#docv .card').scrollTop=0;$('#docv .card').focus();
  const show=h=>{if(docHref===href)b.innerHTML=h};
  if(DOCS[href]){show(DOCS[href]);return}
  b.innerHTML='<p class="dim">'+TX('載入中⋯')+'</p>';
  // a language's page that is not there: the Chinese one rather than nothing
  docText(href).catch(e=>APP?docText(SITE+href):Promise.reject(e)).catch(e=>docZh(href)===href?Promise.reject(e):docText(docZh(href))).then(s=>{const m=new DOMParser().parseFromString(s,'text/html').querySelector('main');if(!m)throw 0;
    m.querySelectorAll('a[href^="http"]').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'});
    if(!isJP())m.querySelectorAll('[data-jp]').forEach(e=>e.remove());   // the Japanese law notice is only shown to a reader of Japanese or a device set to Japan
    DOCS[href]=m.innerHTML;show(DOCS[href])})
    .catch(()=>show('<p>'+TX('無法載入內容，請確認網路後再試一次。')+'</p>'));
}
function docClose(){const v=$('#docv');if(v.classList.contains('hidden'))return;v.classList.add('hidden');$('#home').inert=false;
  if(docFrom&&docFrom.isConnected)docFrom.focus({preventScroll:true});docFrom=null}
$('#docX').onclick=docClose;
$('#docv').addEventListener('click',e=>{if(e.target.id==='docv')docClose()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#docv').classList.contains('hidden'))docClose()});

/* ---- fullscreen + no scroll / zoom / long-press ---- */
const DE=document.documentElement;
const inFs=()=>document.fullscreenElement||document.webkitFullscreenElement;
async function goFs(){
  // the store app and an iPhone home-screen app are already full screen: asking again only adds iOS's close button and banner
  try{if(!APP&&!(isIOS&&standalone)&&!inFs()){const r=DE.requestFullscreen||DE.webkitRequestFullscreen;if(r)await r.call(DE,{navigationUI:'hide'})}}catch(e){}
  try{if(screen.orientation&&screen.orientation.lock)await screen.orientation.lock('landscape')}catch(e){}
}
async function toggleFs(){
  if(inFs()){try{(document.exitFullscreen||document.webkitExitFullscreen).call(document)}catch(e){}}
  else await goFs();
}
['gesturestart','gesturechange','gestureend'].forEach(t=>document.addEventListener(t,e=>e.preventDefault()));
function inScroller(el){for(;el&&el!==document.body&&el.nodeType===1;el=el.parentElement){const c=getComputedStyle(el);if(/(auto|scroll)/.test(c.overflowY+c.overflowX)&&(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1))return true}return false}
document.addEventListener('touchmove',e=>{if(!(e.target.closest&&e.target.closest('.card,.ddp'))&&!inScroller(e.target))e.preventDefault()},{passive:false});
document.addEventListener('touchstart',e=>{if(e.touches.length>1&&!(e.target.closest&&e.target.closest('.card,.ddp')))e.preventDefault()},{passive:false});
// no dblclick listener: on iOS any dblclick handler makes every tap wait ~350 ms for a possible double tap (zoom is already off via touch-action)
document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('selectstart',e=>{if(!(e.target.closest&&e.target.closest('input,select,textarea,.doc')))e.preventDefault()});
document.addEventListener('wheel',e=>{if(e.ctrlKey||!(e.target.closest&&e.target.closest('.card,.ddp'))&&!inScroller(e.target))e.preventDefault()},{passive:false});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&['+','-','=','0'].includes(e.key))e.preventDefault();
  else if(e.key==='Escape'||e.key==='p'||e.key==='P'){if(st==='play'&&$('#bugv').classList.contains('hidden')&&!(e.target&&e.target.closest&&e.target.closest('input,textarea'))){/* not while a bug report is open or being typed */if(paused&&!resumeCD&&!tutOn())resumeGame();else pauseGame()}}});
const standalone=APP||!!(navigator.standalone||(window.matchMedia&&matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches));
if(!(DE.requestFullscreen||DE.webkitRequestFullscreen)&&!standalone)$('#fsHint').style.display='block';

/* ================= game logic ================= */
function burst(x,y,hue,n,sp,life){
  if(SET.lowFx)n=Math.round(n*.3);
  for(let i=0;i<n;i++){const a=rand(0,6.283),v=rand(.3,1)*sp;parts.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:rand(.4,1)*life,max:life,hue:hue+rand(-18,18),r:rand(1.2,3)})}
}
// the words of a hit stand beside the ball's way out, never on it: above a ball that leaves downwards, below one that leaves upwards; a flat one takes the side with room (above first: the finger covers what is below). L: [text, size] lines
function hitTxt(x,y,dy,L,hue,life){
  const fp=Math.max(13,BR*1.6),hs=L.map(l=>fp*l[1]),tot=hs.reduce((a,h)=>a+h*1.08,0),gap=BR*2.6,way=Math.min(1.2,Math.abs(dy)/Math.sqrt(Math.max(.05,1-dy*dy)))*110;   // way: how far up or down the ball gets before it is past the words
  const gu=gap+(dy<0?way:0),gd=gap+(dy>0?way:0),up=y-gu-tot>=FR.y+6,dn=y+gd+tot<=FR.y+FR.h-6;
  let above=dy>.12?true:dy<-.12?false:up;if(!(above?up:dn)&&(above?dn:up))above=!above;
  let t=above?y-gu-tot:y+gd;t=clamp(t,FR.y+6,FR.y+FR.h-6-tot);
  for(const f of floats)if(f.dr&&Math.abs(f.x-x)<80&&f.y>t-14&&f.y<t+tot+14)f.life=Math.min(f.life,f.max*.12);   // the words of an earlier hit at the same place make room
  L.forEach((l,i)=>{floats.push({x,y:t+hs[i]*.54,text:l[0],hue,life,max:life,size:l[1],dr:above?-8:8});t+=hs[i]*1.08});
}
// a perfect hit: light runs from the touch point along the hit line, both ways (it used to be a wash over the whole field)
function lineLit(lx,nx,y,hue){lineFx.push({x:lx,nx,y,hue,life:.4,max:.4})}
function nextPitch(){const t=tg[Math.min(tg.length-1,Math.max(0,resolved))];return melList[t.mi][2]}
function keyBell(vol){if(!AC)return;const p=nextPitch()+12;pluck(440*Math.pow(2,(p-69)/12),AC.currentTime,.5,vol*.7,[[1,1],[3,.12]],.5,busFx,0)}   // in-key accent (never a clash)
// an obstacle hit plays the chord the backing is on right now, in the backing instrument: it blends into the accompaniment
function harmNote(vol){
  if(!AC)return;
  const t=(G()-LEADIN)*SPD+offset;let j=Math.min(bi,bkList.length)-1;
  while(j>=0&&(bkList[j][3]!==0||bkList[j][0]/100>t))j--;
  if(j<0){keyBell(vol*.6);return}
  let p=bkList[j][2];for(let k=j-1;k>=0&&bkList[j][0]-bkList[k][0]<=3;k--)if(bkList[k][3]===0)p=Math.max(p,bkList[k][2]);   // top of that chord
  while(p<60)p+=12;while(p>76)p-=12;
  voice(p,0,.45,vol,0,false);
}
function playMel(ti,cents,vol,gn){   // gn: a spectator times the notes against the watched player's displayed clock instead of its own
  const t=tg[ti],Gn=gn==null?G():gn,L=latS();
  for(let i=t.mi;i<t.mend;i++){
    const n=melList[i],w=timeOf(n[0]/100)-Gn;
    if(w<-.05&&i>t.mi)continue;                    // notes already in the past are dropped
    voice(n[2],Math.max(0,w-L),n[1]/100/SPD,vol,cents,true);
    if(AC&&!mlFull()&&mlv>=3){const p=n[2]+12;pluck(440*Math.pow(2,(p-69)/12),AC.currentTime+Math.max(0,w-L),clamp(n[1]/100/SPD,.25,1.2),vol*.28,[[1,1],[3,.12]],.6,busMel,cents)}   // layer 3: octave bell
  }
}
function resolveTarget(b){
  resolved++;if(b.arc){const a=b.arc,w=a.dodged&&!a.touched;arcLast=(w?'early/':'target/')+a.u.toFixed(2);b.arc=null;if(b.arcTr)b.arcTr.end=time;if(w)arcWin(b,a)}   // a new target (a hit that came before the line): a star arc in flight is over; one that had got past its meteor and never touched one is settled now, once (b.arc is cleared first). A miss clears the arc before this call
  b.ti=nt<tg.length?nt++:-1;
  if(b.ti>=0)b.side=sideOf(b.ti);
  if(resolved%CPN===0&&resolved<tg.length)cp={ti:resolved,score};
  hud();
}
function bounce(b,tx,ty){
  const hti=b.ti,e=tutE!=null?tutE:pbE!=null?pbE:G()-tT(b.ti),ae=Math.abs(e),ti=tierOf(ae),T=TIERS[ti];
  const cents=centsOf(e);lastCents=cents;
  const old=b.side,nx=old===1?-1:1;
  const off=clamp((b.y-ty)/HRe(),-1,1),th=(.45+.75*P_FIX)*off;      // touch above the ball -> ball goes down
  b.dx=nx*Math.cos(th);b.dy=Math.sin(th);
  const lineX=old===1?FR.x+FR.w:FR.x;b.x=lineX+nx*BR*.3;
  aims.push({x1:b.x,y1:b.y,x2:tx,y2:ty,life:.4,max:.4,hue:T.hue});
  b.win=null;b.sq=1;b.sqn=old;
  if(DU.wn>0)spEv(ti,b,b.ti,cents);
  playMel(b.ti,cents,T.vol);                                   // melody is heard ONLY on a correct hit
  tierCount[ti]++;combo=ti<=2?combo+1:0;life=Math.min(lifeMax,life+(D.hl||[2,1,1,0])[ti]);vib(ti===0?12:0,ti<3?ti:null);maxCombo=Math.max(maxCombo,combo);
  if(mlOn()&&ti<=2&&mlv<3&&++mgrow>=ML_STEP[mlv])mlSet(mlv+1,true);   // "尚可" neither counts nor breaks the climb
  const sf=Math.pow(Math.max(.3,b.v/V0),1.1),base=Math.round((100*T.m*sf*(1+.3*P_FIX)*(starT>0?2:1))*(mode==='duel'&&DU.sprint?2:1)),pts=base+combo*5;
  if(RUN&&b.ti<RUN.log.length){RUN.log[b.ti]=[Math.max(-400,Math.min(400,Math.trunc(e*1000))),base];RUN.star[b.ti]=starT>0?1:0;RUN.seq.push(b.ti)}   // ms toward zero keeps the same timing tier as here; seq = beat indices in the order they were settled (several balls can settle out of order); star = was the x2 power-up running when this beat was settled
  score+=pts;if(sdOn())SDT.push([b.ti,time]);
  const hue=T.hue;
  hitTxt(b.x+nx*40,b.y,b.dy,[[T.n,ti===0?1.5:ti===1?1.25:1],['+'+pts+pitchTxt(cents),.9]],hue,.9);
  if(COS&&!COS.look().hit.def)cosHit(b,lineX,nx);   // equipped hit effect replaces the default rings and sparks
  else{for(let i=0;i<T.ring;i++)rings.push({x:b.x,y:b.y,r0:BR*(1+i*.4),life:.5+i*.12,max:.5+i*.12,hue:hue+i*20,w:4-i*.8});
  burst(b.x,b.y,hue,T.part,BR*16,.8)}
  if(b.cs)b.cs.sp=Math.min(30,b.cs.sp+(ti===0?16:ti===1?13:10));   // spinning orbs kick on every hit, then ease back
  shake=Math.max(shake,T.shake);
  const ei=old;edgeGlow[ei]=ti===0?1:ti===1?.75:ti===2?.5:.3;edgeHue[ei]=hue;
  if(ti===0)lineLit(lineX,nx,b.y,hue);
  if(mode==='tut'&&b.ti===7)tutHitAt=GB();
  resolveTarget(b);
  if(b.ti>=0){planLaps(b);b.vr=0;b.v=ballWant(b);b.vr=b.v}
  if(ti===0&&mode!=='tut'&&mode!=='try'&&tutE==null&&b.ti>=0)arcC={b,pid:arcPid,hti,base,t0:performance.now(),x0:tx,y0:ty};   // a perfect hit may become a star arc: a quick up / down slide of the same finger within ARC_MS
  if(mode==='duel')duelHit(ti);
}
function miss(b){
  if(DU.wn>0)spEv(4,b);
  missCount++;combo=0;if(mode==='tut')tutMiss=true;
  if(mlOn()){if(mlv>0)mlSet(mlv-1,false);else mgrow=0}
  const old=b.side,nx=old===1?-1:1,sh=shield>0;
  if(RUN&&b.ti>=0&&b.ti<RUN.log.length){RUN.star[b.ti]=starT>0?1:0;RUN.seq.push(b.ti);if(sh)RUN.log[b.ti]=0}   // a miss the shield absorbed is 0 in the log (null = a miss that cost life)
  if(sh)shield--;else{life=Math.max(mode==='try'&&trySong>=0?1:0,life-(D.dmg||0));if(D.dmg>0)tipOnce('life',W-200,FR.y+26)}   // a plain miss stays silent
  vib(sh?20:[40,30,40],sh?4:3);
  const say=dy=>hitTxt(b.x+nx*40,b.y,dy,[[sh?TX('護盾抵銷'):TX('失誤'),1.2]],sh?190:350,1);
  const hue=sh?190:350;
  rings.push({x:b.x,y:b.y,r0:BR,life:.7,max:.7,hue,w:5});burst(b.x,b.y,hue,24,BR*14,.8);
  if(mode==='duel')duelHit(4);
  if(b.arc){arcLast='miss/'+b.arc.u.toFixed(2);b.arc=null;if(b.arcTr)b.arcTr.end=time}   // a miss: no star arc
  if(life<=0){say(0);failTi=b.ti;hud();vib(120,5);lbEnd('fail');over(TX('生命值歸零'));return}
  if(!sh){shake=Math.max(shake,6);flash.a=.14;flash.hue=350}
  const lineX=old===1?FR.x+FR.w:FR.x,a=rand(-.5,.5);       // the ball comes back into play
  say(Math.sin(a));   // the word keeps out of its way
  b.x=lineX+nx*BR*.3;b.dx=nx*Math.cos(a);b.dy=Math.sin(a);b.win=null;b.ct=[];
  resolveTarget(b);if(b.ti>=0){planLaps(b);b.vr=0;b.v=ballWant(b);b.vr=b.v}
}
function bumpH(o){
  if(o.age<.35)return 0;                                       // telegraph phase
  const g=Math.min(1,(o.age-.35)/.22),e=1+2.2*Math.pow(g-1,3)+1.2*Math.pow(g-1,2);   // quick pop with overshoot
  const out=o.age>o.life?Math.max(0,1-(o.age-o.life)/.4):1;
  return o.Rm*Math.max(0,e)*out;
}
// obstacles are round meteors (the player's choice, 2026-11-25; the bounce rule of 2026-12-20 is in rockOut): the ball bounces off the
// round face where it touched (angle out = angle in about that normal); a bounce that would send it back is mirrored about the meteor's
// upright middle line and leaves from the far side. Three rules keep it humanly playable; a touch that would break one lets the ball pass
// straight through and the meteor dims for a moment instead (so does a way out steeper than 70° or cut by the top or bottom wall):
//   at least MIR_T s before the beat · speed after at most 1.4x before and 3x V0 (speed still comes from ballWant, so it stays on time)
const MIR_T=.6;
const angDiff=(a,b)=>{let d=(a-b)%6.2832;if(d>3.1416)d-=6.2832;else if(d<-3.1416)d+=6.2832;return d};
// a bounce (2026-12-20: no gulp any more) gives the rock a small knock: it dents in by ROCK_IN over SUCK_T s and springs back a little past
// its size over ROCK_BACK s; the ball itself shows the equipped hit effect (rockFx). SUCK_T / POP_* also time the old gulp code still in
// updateBall / drawBalls, which no longer runs (b.hold stays 0).
const SUCK_T=.08,POP_T=.12,POP_S=.4,ROCK_IN=.08,ROCK_BACK=.2;
const easeOut=p=>1-(1-p)*(1-p);
// how big the struck rock is drawn e s after the blow: it shrinks as it swallows, then springs back a little past its size as it spits
function rockKick(o){
  const e=o.st!=null?time-o.st:9;if(o.kex==null||e>=SUCK_T+ROCK_BACK)return null;
  if(e<SUCK_T)return{s:1-ROCK_IN*easeOut(e/SUCK_T)};
  const u=(e-SUCK_T)/ROCK_BACK;return{s:1+.08*Math.sin(u*Math.PI)*(1-u)};   // snaps back at the spit, a small swell (about +5%) as in the approved draft
}
// the way out (the player's rule, 2026-12-20): a real bounce off the round face with normal (nx,ny), angle out = angle in. One that would
// go back toward the ball's own side is mirrored about the meteor's upright middle line: it leaves from the mirrored point on the far
// side, at the same angle, going on forward (no angle limit of its own; a way steeper than 70° passes through, see rockHit).
function rockOut(dx,dy,nx,ny,fw){
  const dn=dx*nx+dy*ny;let ox=dx-2*dn*nx,oy=dy-2*dn*ny;const back=ox*fw<0;
  if(back)ox=-ox;
  return{ox,oy,back};
}
// the bounce shows the player's equipped hit effect where the ball leaves the rock (the default rings and sparks without one)
function rockFx(b,x,y,dir){
  if(COS&&!COS.look().hit.def){cosHit({x,y,fx:b.fx},x,dir);return}
  const T=TIERS[0];for(let i=0;i<2;i++)rings.push({x,y,r0:BR*(1+i*.4),life:.45+i*.1,max:.45+i*.1,hue:T.hue+i*20,w:3.5-i*.8});
  burst(x,y,T.hue,Math.round(T.part*.6),BR*12,.6);
}
function rockHit(b,o,h,nx,ny){
  const fw=b.side===1?1:-1,r=rockOut(b.dx,b.dy,nx,ny,fw);
  let ok=b.ti>=0&&!b.away&&!b.laps&&tT(b.ti)-GB()>=MIR_T&&Math.abs(r.oy)<=.94;
  const sx=b.x,sy=b.y,sdx=b.dx,sdy=b.dy,v0=b.v;
  let px=o.x+nx*(h+BR+.5),py=o.y+ny*(h+BR+.5);
  const mir=r.back;if(mir)px=2*o.x-px;                           // out of the far side, at the mirrored point
  if(py<FR.y+BR||py>FR.y+FR.h-BR)ok=false;                       // the way out is cut by a wall: pass through instead
  if(ok){b.x=px;b.y=py;b.dx=r.ox;b.dy=r.oy;const v=ballWant(b);   // same limits as before (a bounce stays as common as it was); after the gulp updateBall makes up the held time
    if(v>1.4*v0+1||v>3*V0){b.x=sx;b.y=sy;b.dx=sdx;b.dy=sdy;ok=false}else b.v=v}
  if(!ok){o.dim=time;return false}                               // passes straight through
  b.win=null;   // no gulp any more (2026-12-20): it simply bounces off the face; out of the far side the trail starts afresh (no streak across the rock)
  if(r.back){b.trail.length=0;if(b.ct)b.ct.length=0;if(b.fx)b.fx.sp.length=0;if(b.arcTr)b.arcTr.pts.length=0}
  o.st=time;o.kex=r.ox;o.key=r.oy;o.ktw=(sdx*ny-sdy*nx)<0?-1:1;rockFx(b,b.x,b.y,b.dx<0?-1:1);
  shake=Math.max(shake,3);
  return true;
}
// where a ball will be t seconds from now if nothing gets in its way (straight on, off the top and bottom walls)
function ballAt(b,t){const v=b.v||ballWant(b),lo=FR.y+BR,L=FR.h-2*BR;let u=(b.y+b.dy*v*t-lo)%(2*L);if(u<0)u+=2*L;return{x:b.x+b.dx*v*t,y:lo+(u>L?2*L-u:u)}}
function spawnBump(){
  // solo: meteors are put on a ball's way (the player's choice, 2026-11-24: a whole song with hardly any bounce is dull), where it
  // will be 0.6 s from now or later (the meteor has grown by then) and at least MIR_T s before its beat, placed so the bounce sends the
  // ball on forward at a random angle of the difficulty's range (D.mr, degrees from level) that differs from its own way by 10° or more:
  // half of them a glancing touch (a plain bounce), half a head-on one that is mirrored out of the far side (see rockOut).
  // Not for a duel: its meteors are laid out before the race (duelPlan).
  const way=balls.filter(b=>b.ti>=0&&!b.away&&!b.laps);
  for(let tries=0;tries<12;tries++){
    let x=FR.x+FR.w*srand(.2,.8),y=FR.y+FR.h*srand(.14,.86),aim=null;
    const Rm=Math.min(FR.w,FR.h)*srand(.07,.12);
    // solo: always on a ball's way (a random one is mostly met too close to the beat and only passed through)
    if(way.length&&tries<9){const b=way[Math.floor(RNG()*way.length)],t1=Math.min(2.4,tT(b.ti)-GB()-MIR_T-.1);if(t1<.6)continue;
      const tp=srand(.6,t1),p=ballAt(b,tp),q=ballAt(b,tp+.03),ai=Math.atan2(q.y-p.y,q.x-p.x),fw=b.side===1?1:-1;
      const R=(D&&D.mr)||[15,30];let phi=srand(R[0],R[1])*Math.PI/180*(RNG()<.5?-1:1),ao=fw>0?phi:Math.PI-phi;
      if(Math.abs(angDiff(ao,ai))<.175){phi=-phi;ao=fw>0?phi:Math.PI-phi}
      if(Math.abs(angDiff(ao,ai))<.175)continue;
      // the real bounce wanted: ao itself (glancing), or ao turned back (head-on, then mirrored forward); its normal is along out − in
      const back=RNG()<.5,rx=back?-Math.cos(ao):Math.cos(ao),ry=Math.sin(ao),mx=rx-Math.cos(ai),my=ry-Math.sin(ai),ml=Math.hypot(mx,my)||1;
      x=p.x-mx/ml*(Rm+BR);y=p.y-my/ml*(Rm+BR);aim=b;             // the ball touches the meteor where it is at p
      if(x<FR.x+FR.w*.2||x>FR.x+FR.w*.8||y<FR.y+FR.h*.1||y>FR.y+FR.h*.9)continue}
    if(!aim)continue;   // solo: no mirror this time rather than one in a random place
    let ok=true;
    for(const b of balls)if(Math.hypot(b.x-x,b.y-y)<FR.h*(b===aim?.25:.35))ok=false;
    for(const o of bumps)if(Math.hypot(o.x-x,o.y-y)<FR.h*.4)ok=false;
    for(const it of items)if(Math.hypot(it.x-x,it.y-y)<itemGap(Rm))ok=false;   // never on top of / hugging an item
    if(ok){bumps.push({x,y,Rm,age:0,life:srand(3.2,5.5)});return}
  }
}
// an item must stay reachable: keep it clear of an obstacle's full (overshooting) radius plus a ball's width and some room
const itemGap=Rm=>Rm*1.3+BR*2+17+30;
function spawnItem(){
  const r=RNG(),type=r<.3?'big':r<.5?(D&&D.noSmall?'big':'small'):r<.78?'star':'shield';
  for(let tries=0;tries<16;tries++){
    const x=FR.x+FR.w*srand(.25,.75),y=FR.y+FR.h*srand(.2,.8);
    if(bumps.every(o=>Math.hypot(o.x-x,o.y-y)>=itemGap(o.Rm))){items.push({x,y,type,age:0,life:7});return}
  }
}
/* a duel's meteors and items are all laid out before the race (1.1.8), from the shared seed and the song alone: never from what is on a
   player's own field (balls, items already taken, a rival's extra meteor) and never from the screen, so everyone in the room gets the same
   ones at the same time and place. Meteors and items each have their own random stream. Places are shares of the field; distances are in
   field heights on the narrowest field there is (2:1, see layout), so what is clear of each other here is clear on every screen. How many,
   how big and how long are as in spawnBump / spawnItem; the beats that are due by then stand for the player's own progress. */
function duelPlan(){
  const M=mulberry32(DU.seed^0x6d6574),I=mulberry32(DU.seed^0x697465),r=(R,a,b)=>a+R()*(b-a),L=[],bm=D&&D.ob!=null?D.ob:1,N=tg.length;
  const near=(o,x,y,g)=>{const dx=(o.x-x)*2,dy=o.y-y;return dx*dx+dy*dy<g*g},gap=s=>s*1.3+.3;   // gap: itemGap on a small phone
  let tm=bm>0?5:Infinity,ti=9,k=0;
  for(;;){
    const t=Math.min(tm,ti);if(!(t<endAt))break;
    while(k<N&&timeOf(tg[k].t)<=t)k++;
    const prog=N?k/N:0,on=L.filter(o=>o.t+o.life+(o.type?0:.4)>t),mets=on.filter(o=>!o.type);
    if(tm<=ti){
      if(mets.length<(1+Math.floor(prog*3))*bm)for(let n=0;n<12;n++){
        const x=r(M,.2,.8),y=r(M,.14,.86),s=r(M,.07,.12);
        if(on.some(o=>near(o,x,y,o.type?gap(s):.4)))continue;
        L.push({t,x,y,s,life:r(M,3.2,5.5)});break}
      tm+=Math.max(1.8,4.5-prog*2.6)/bm*r(M,.8,1.2);
    }else{
      const q=I(),type=q<.3?'big':q<.5?(D&&D.noSmall?'big':'small'):q<.78?'star':'shield';
      for(let n=0;n<16;n++){
        const x=r(I,.25,.75),y=r(I,.2,.8);
        if(mets.some(o=>near(o,x,y,gap(o.s))))continue;
        L.push({t,x,y,type,life:7});break}
      ti+=r(I,8,12);
    }
  }
  return{L,i:0};
}
function duelSpawn(t){   // what the plan has due by t (the physics clock); it ends when it does for everyone else
  const P=DU.plan;if(!P)return;
  for(;P.i<P.L.length&&P.L[P.i].t<=t;P.i++){
    const e=P.L[P.i],x=FR.x+FR.w*e.x,y=FR.y+FR.h*e.y,life=e.life-(t-e.t);if(life<1)continue;
    if(e.type)items.push({x,y,type:e.type,age:0,life});
    else{bumps.push({x,y,Rm:FR.h*e.s,age:0,life});if(DU.wn>0)spEv('bump',{x,y})}
  }
}
const ITEM_HUE={big:165,small:340,star:50,shield:190};
/*RANK-BEGIN*/
// Integer arithmetic only, the same as the server (server/src/lb.js judge): tier weights 20/16/10/5 (a miss is 0), bp = floor(w20*500/N) in basis points (9842 = 98.42 %), so the order of the hits never matters and both sides agree on every boundary.
// SSS every ball perfect (tiers[0]===N; bp 10000 is the same thing) · SS bp>=9800, no miss, no good, no ok · S bp>=9500, no miss, no ok · A 9000 · B 8000 · C 7000 · D 6000 · E 5000 · F the rest (a clear is still a clear)
function bpOf(t,n){return Math.floor((t[0]*20+t[1]*16+t[2]*10+t[3]*5)*500/n)}
function rankOf(bp,miss,good,ok){
  if(bp>=10000&&!miss&&!good&&!ok)return'SSS';
  if(bp>=9800&&!miss&&!good&&!ok)return'SS';
  if(bp>=9500&&!miss&&!ok)return'S';
  return bp>=9000?'A':bp>=8000?'B':bp>=7000?'C':bp>=6000?'D':bp>=5000?'E':'F'}
// why the next S / SS / SSS was missed, when the mix of hits is what blocks it ('' when plain accuracy is the only gap)
function rankGap(bp,miss,good,ok,great){
  const r=rankOf(bp,miss,good,ok);
  if(r==='SSS')return'';
  if(r==='SS')return great>0?TX('差 1 級：有 {n} 個極佳',{n:great}):'';
  if(r==='S')return good>0?TX('差 1 級：有 {n} 個良好',{n:good}):great>0?TX('差 1 級：極佳偏多，精準度需 98%'):'';
  if(bp>=9500){const a=[];if(miss>0)a.push(TX('有 {n} 次失誤',{n:miss}));if(ok>0)a.push(miss>0?TX('{n} 個尚可',{n:ok}):TX('有 {n} 個尚可',{n:ok}));return a.length?TX('差 1 級：{list}',{list:a.join(TX('、'))}):''}
  return''}
/*RANK-END*/
const rsssCls=r=>r==='SSS'?' rsss':'';   // SSS is a platinum gradient text (class .rsss), the other ranks a plain colour
const rkColorAttr=r=>r==='SSS'?'':' style="color:'+RANK_COL[r]+'"';
function jingleWin(rank){
  initAudio();cutAll();
  const n={SSS:7,SS:7,S:7,A:6,B:5,C:4,D:3,E:3,F:3}[rank]||3,arp=[60,64,67,72,76,79,84].slice(0,n);
  arp.forEach((p,i)=>voice(p,.05+i*.11,1.1,.13,0,true,busFx));   // levels measured offline: the old ones drove the output soft clipper hard (crackle); it then doubled every input, so 0.4 already reached its soft zone
  const t=.05+arp.length*.11;
  [48,60,64,67,72].forEach((p,i)=>voice(p,t+i*.02,1.8,i?.07:.12,0,i?true:false,busFx));   // a quick strum, not five attacks at once
  if(rkAtLeastS(rank)){voice(91,t+.12,1.2,.07,0,true,busFx);voice(96,t+.25,1.2,.06,0,true,busFx)}
}
function jingleLose(){
  initAudio();cutAll();
  [67,64,60].forEach((p,i)=>voice(p,.05+i*.3,1,.22,0,true,busFx));voice(48,.05,1.8,.18,0,false,busFx);
}
// the rank lands on the card (once; not with reduced effects)
function popIn(el){if(RM||SET.lowFx||!el.animate)return;el.animate([{transform:'scale(1.6)',opacity:0},{transform:'scale(.95)',opacity:1,offset:.65},{transform:'none',opacity:1}],{duration:460,easing:'cubic-bezier(.2,.8,.3,1)'})}
function countUp(el,to){const t0=performance.now();(function f(n){const k=Math.min(1,(n-t0)/900);el.textContent=Math.round(to*k*(2-k)).toLocaleString();if(k<1)requestAnimationFrame(f)})(t0)}
let tryKeep=null;   // the song and level the player had picked before a trial run (a trial plays its own short song at the easiest level)
// the free trial of a Full Version song (1.1.6): trySong = its index while the trial runs, -1 otherwise (then a 'try' run is the shop's cosmetic trial). Nothing is recorded, losing all life does not end it early, and it goes back to the song's page
function trySongGo(){if(RSEL&&RSEL.on||!fullLocked(si))return;initAudio();goFs();const sky=SELSKY;trySong=si;tryKeep={si,di,sky};mode='try';startRun(0)}
function tryEnd(){   // back to the shop after a trial run (nothing is recorded: no score, rank, leaderboard or progress)
  setMedia(false);cutAll();hudShow(false);mode='normal';balls=[];tg=[];resolved=0;st='home';hud();hfx=[];
  paused=false;resumeCD=0;exitT=0;   // ended from the pause menu: nothing may stay frozen (dimmed screen, slow redraws, suspended audio)
  if(AC)acResume();   // (always: a soft-suspended pause leaves the master at 0, whatever state the context is in)
  const own=trySong>=0,sky=!!(tryKeep&&tryKeep.sky);trySong=-1;
  if(tryKeep){si=tryKeep.si;di=tryKeep.di;tryKeep=null}D=DIFFS[di];
  if(COS){COS.state.trial=null;COS.bump()}
  for(const o of['#end','#pause'])$(o).classList.add('hidden');
  if(own){showSelect();SELSKY=sky;toast(TX('試玩結束，成績不列入紀錄。'));return}
  if(window.PPLG&&window.PPLG.onTryEnd)window.PPLG.onTryEnd();else showHome();
}
// what the tutorial's end card recommends: the first signature song not cleared yet, then the first open song not cleared yet
const recSong=()=>{const o=SONGS.map((_,k)=>k).filter(k=>CON_OF[k]&&!isRw(k)&&shown(k)&&unlocked(k)),n=o.filter(k=>!cleared(k)),g=SIG.map(songIdx).find(k=>n.includes(k));return g!=null?g:n.length?n[0]:o.length?o[0]:0};
// the recommended level: easy when the beats hit without help (the stops' forced hits do not count) had no miss and at least 5 in 7 perfect or great, else beginner
function tutLevel(){const own=Math.max(1,tg.length-3),good=tierCount[0]+tierCount[1]-3;tutDi=missCount===0&&good*7>=own*5?0:3;tutOwn()}
function tutOwn(){if(lsGet('pmb6-di')!=null||SONGS.some((_,i)=>cleared(i)))return;lsSet('pmb6-di',String(tutDi));if(diPref!=null)diPref=tutDi;else di=tutDi}   // a new player who never picked a level: the song list starts on the recommended one
// the song the result card goes on to: the next one in order, or (when that one is still locked) a signature song not cleared yet; -1 = none
const nextUp=()=>{if(mode!=='normal')return -1;if(si+1<SONGS.length&&unlocked(si+1))return si+1;const g=SIG.map(songIdx).find(k=>k>=0&&k!==si&&!cleared(k));return g==null?-1:g};
const nextTxt=(i,seq)=>i===si+1?seq:TX('下一首：《{song}》',{song:SONGS[i].name});
function showResult(ok,msg){
  if(mode==='try'){tryEnd();return}
  hud();   // st is no longer 'play': clears the music-layer meter behind the result card
  const N=Math.max(1,tg.length-runFrom),hits=tierCount[0]+tierCount[1]+tierCount[2]+tierCount[3],played=Math.max(1,hits+missCount);
  const bp=bpOf(tierCount,ok?N:played),acc=bp/10000;   // acc is only the basis points as a fraction: every rank and every shown percentage comes from bp
  const rank=rankOf(bp,missCount,tierCount[2],tierCount[3]);
  const kS=KEY_SC(si,di),kR=KEY_RK(si,di),prev=parseInt(lsGet(kS)||'0',10);
  const newBest=ok&&mode==='normal'&&!CHT&&score>prev;   // CHT: a challenge on a song that is still locked is played for the server only: no local clear, best, rank, sky or unlock progress, no failKey, no first-fail or first-clear card, no practice button
  const failAt=!ok&&mode==='normal'&&!CHT?Math.min((failTi>=0?Math.max(failTi,resolved):resolved)+1,tg.length):null,ff=failAt!=null&&!lsGet('ppl-first-fail'),fcP=ok&&mode==='normal'&&!CHT&&!lsGet('ppl-first-clear');   // CHT writes and shows nothing of the first-fail / first-clear / practice kind. failAt: the beat (counted from 1) the run failed on, null when it did not fail - shown on the card; ff: the first failure ever gets an encouraging card; fcP: the first clear ever
  const skyB=ok&&mode==='normal'&&!CHT?starOf(si):null,skyC=CON_OF[si]?CONS[CON_OF[si][0]]:null,skyCB=!!skyC&&skyDone(skyC),noteB=!!skyB&&regDone();
  srcPlay();   // v70: the first song of a browser that came from a tagged link (once)
  if(mode==='tut'){lsSet('ppl-tut',tutFull?'1':'2');tutLevel();evA('tut')}
  else if(ok&&mode==='normal'&&!CHT){
    lsSet(KEY_CL(si),'1');
    {const lp='ppl-lp-'+SONGS[si].key,last=parseInt(lsGet(lp)||'0',10)||0;lsSet(lp,String(Date.now()));
      evA('clear',{key:SONGS[si].key,last,paused:runPaused,musicOff:runMute0&&SET.mel===0&&SET.bk===0})}
    if(newBest)lsSet(kS,String(score));
    const pr=lsGet(kR);if(!pr||RANKS.indexOf(rank)>RANKS.indexOf(pr))lsSet(kR,rank);
    cp={ti:0,score:0};
    rwDirty=true;
  }
  const found=rwDirty?rwRefresh():[];if(found.length)SKY=null;   // a reward constellation just appeared: the sky is drawn again with it
  $('#rk').textContent=mode==='tut'?'':(ok?TX('通關'):TX('失敗'));
  $('#rt').textContent=mode==='tut'?TX('教學完成'):ff?TX('挑戰未完成'):TX('第 {n} 關',{n:si+1})+' · '+TX('《{song}》',{song:song.name})+' · '+D.n;
  lastRes={ok,rank,score,acc,bp,maxCombo,name:song.name,label:$('#rt').textContent,key:song.key,d:di};
  rchSet(ok);$('#bChal').hidden=!(mode==='normal'&&ok&&score>0&&!runFrom);
  const rk=$('#rank');rk.textContent=ok?rank:TX('失敗');rk.className=ok&&rank==='SSS'?'rsss':'';rk.style.color=ok?(rank==='SSS'?'':RANK_COL[rank]):'#ff7a93';fcAt=performance.now();if(ok)popIn(rk);rk.style.fontSize=ok?(rank.length===3?'clamp(44px,12.5vh,76px)':rank.length===2?'clamp(50px,14vh,86px)':''):'clamp(40px,11vh,64px)';
  {const gp=$('#rgap');gp.textContent=ok&&mode==='normal'?rankGap(bp,missCount,tierCount[2],tierCount[3],tierCount[1]):'';gp.hidden=!gp.textContent}
  $('#end').classList.toggle('fail',!ok);$('#end').classList.toggle('tutdone',mode==='tut'||ff);   // the tutorial's end card is only a title, one line and the buttons (index.html: #end.tutdone)
  const done=Math.min(resolved,tg.length)-runFrom,tutCh=mode==='tut'&&CHA&&CHW&&!chBlock(songIdx(CHA.k))?CHA:null;   // tutCh: the tutorial was started by a challenge link: its end card names that song and level instead of the recommendation
  $('#rbest').innerHTML=(ok&&mode==='normal'&&fullCb()?'<span class="badge fullc">'+TX('全連擊')+'</span>':'')+(newBest?'<span class="badge">'+TX('新紀錄')+'</span>':'');
  const tq=mode==='tut'?SONGS[tutCh?songIdx(tutCh.k):recSong()]:null,td=tq?DIFFS[tutCh?tutCh.d:tutDi]:null;
  $('#rnew').innerHTML=tq?(SONGS.some((_,i)=>cleared(i))?'':'<div class="sub">'+TX('接下來，請演奏您的第一首曲目。')+'</div>')+'<div class="rcard"><div class="rk1">'+(tutCh?TX('挑戰曲目'):TX('推薦曲目'))+'</div><div class="rk2">'+esc(TX('《{song}》',{song:tq.name}))+'</div><div class="rk3">'+esc(tq.composer)+' · '+td.n+' · '+TX('約 {t}',{t:durTxt({dur:Math.round(tq.dur/td.spd/10)*10})})+'</div></div>':ff?'<div class="ffl">'+TX('本次進行至第 <b>{n}</b> ／ {m} 拍',{n:failAt,m:tg.length})+'</div><div class="ffbar"><i style="width:'+Math.round(Math.min(1,failAt/Math.max(1,tg.length))*100)+'%"></i></div>':ok?'':'<span class="sub">'+esc(msg||'')+'</span><div class="sub">'+TX('進度 {p}%',{p:Math.round(Math.max(0,Math.min(1,done/N))*100)})+'</div>';
  const cell=(l,v,c)=>'<div><i style="color:'+c+'">'+l+'</i><b>'+v+'</b></div>';
  $('#rjg').innerHTML=cell(TX('完美'),tierCount[0],'#ffd36b')+cell(TX('極佳'),tierCount[1],'#7cf0ff')+cell(TX('良好'),tierCount[2],'#8fe388')+cell(TX('尚可'),tierCount[3],'#9aa3c7')+cell(TX('失誤'),missCount,'#ff7a93');
  $('#rst').innerHTML='<span>'+TX('最高連擊')+'<b>'+maxCombo+'</b></span><span>'+TX('精準度')+'<b>'+pct(bp)+'</b></span><span>'+TX('完成度')+'<b>'+done+' / '+N+'</b></span>';
  if(ok&&mode==='normal'&&!runFrom&&!CHT){const kA=KEY_AC(si,di);if(bp>(parseInt(lsGet(kA)||'0',10)||0))lsSet(kA,String(bp))}
  const rs=$('#rsky');rs.hidden=true;rs.textContent='';
  if(skyB){const a=starOf(si),full=!!skyC&&!skyCB&&skyDone(skyC);
    const note=!noteB&&regDone();
    rs.textContent=found.length?(note?TX('✦ 新的星座現身了：{list}；星空中也浮現了音符座',{list:found.map(c=>c.name).join(TX('、'))}):TX('✦ 新的星座現身了：{list}',{list:found.map(c=>c.name).join(TX('、'))})):note?TX('✦ 所有星座都點亮了，星空中浮現了音符座'):full?TX('✦ {name} 完成',{name:skyC.name}):!skyB.lit?TX('✦ 《{song}》在星空中亮起了',{song:song.name}):(a.d>skyB.d||a.r>skyB.r)?TX('✦ 《{song}》在星空中更亮了',{song:song.name}):'';
    rs.hidden=!rs.textContent;
    if(rs.textContent){const tx=rs.textContent;rs.textContent='';const sp=document.createElement('span');sp.className='skt';sp.textContent=tx;rs.appendChild(sp)}   // the text in its own span: only it is clamped to two lines, the arrow (::after) stays beside it
    if(full)rvMark('con');
    if(full||note||found.length)setTimeout(()=>{if(AC&&!$('#end').classList.contains('hidden'))[62,66,69,74].forEach((p,k)=>voice(p,k*.06,1.6,.12,0,true,busFx))},1500)}
  countUp($('#rscore'),score);
  const nx=ok?nextUp():-1;
  $('#bNext').style.display=mode==='tut'||nx>=0?'':'none';$('#bNext').textContent=mode==='tut'?TX('開始演奏'):nx>=0?nextTxt(nx,TX('下一關')):'';
  $('#bShare').style.display=mode==='tut'||!ok||!shareOK()?'none':'';
  const cb=$('#bCont');if(!ok&&cp.ti>0){cb.style.display='';cb.textContent=TX('從第 {n} 拍繼續',{n:cp.ti+1})}else cb.style.display='none';
  $('#end').classList.toggle('duel',mode==='duel');
  if(mode==='duel')duelFinish(ok,rank,acc);
  else for(const id of['bRetry','bSel'])$('#'+id).style.display='';
  $('#bRetry').textContent=ff?TX('再試一次'):TX('再挑戰一次');$('#bSel').textContent=mode==='tut'?TX('選擇其他曲目'):TX('關卡選擇');
  if(mode==='tut')$('#bRetry').style.display='none';
  if(ff){for(const id of['bSel','bShare','bNext'])$('#'+id).style.display='none'}   // the first-failure card keeps only 'try again' and 'continue from the checkpoint' (every result sets these buttons again, so the next one is back to normal)
  if(ff)lsSet('ppl-first-fail','1');
  $('#end').classList.remove('hidden');
  const rl=$('#rlb');rl.hidden=true;rl.classList.remove('hold');rl.style.minWidth=rl.style.minHeight='';lvRowOff();
  FCP=fcP;if(fcP)lsSet('ppl-first-clear','1');if(fcP&&!(!runFrom&&RUN&&RUN.ok)){const tk=lastRes;setTimeout(()=>{if(lastRes===tk)fcShow(null)},1000)}   // a clear that is not sent to the server (continued from a save point, or a script's run): the card has no level to name
  if(ok&&mode==='normal'&&!runFrom){if(RUN&&RUN.ok)LBP=lbSubmit(RUN).catch(()=>{});else if(!ME){rl.hidden=false;$('#rlbT').textContent=TX('設定暱稱後，通關成績將列入排行榜');const b=$('#rlbB');b.textContent=TX('設定暱稱');b.hidden=false}}
  else if(!ok&&mode==='normal'&&!runFrom&&RUN&&RUN.ok&&RUN.endP){LBP=RUN.endP;lvFail(RUN)}
  RUN=null;
  if(ok)jingleWin(rank);else jingleLose();
  if(ok&&mode==='normal'&&!CHT){if(rkAtLeastS(rank))rvMark('s');rvAsk()}
  if(window.PPLA)window.PPLA.flush();   // achievements earned during the run show up with the result
}
/* ---- App Store rating (1.1.5, app only): Apple's own rating sheet (native plugin PPLReview), asked for on the result card after the first S or better and after the first finished constellation.
   At most once per app version (the plugin compares versions); whether the sheet really shows is up to iOS. No reward, no page of our own. ppl-rv-p: a milestone is waiting to be asked about ---- */
function rvMark(k){if(!APP||lsGet('ppl-rv-'+k))return;lsSet('ppl-rv-'+k,'1');lsSet('ppl-rv-p','1')}
function rvAsk(){
  if(!APP||lsGet('ppl-rv-p')!=='1')return;const tk=lastRes;let n=0;
  const go=()=>{
    if(lastRes!==tk||$('#end').classList.contains('hidden')||document.hidden)return;   // the player has moved on: the next result card asks
    if(FCP||[...document.querySelectorAll('.ov:not(.hidden)')].some(o=>o.id!=='end')){if(n++<30)setTimeout(go,1000);return}   // never on top of another page (first clear, also one still waiting for the server; level up, nickname)
    capCall('PPLReview','ask',{last:lsGet('ppl-rv-v')||''}).then(r=>{if(!r||r.asked===false)return;lsSet('ppl-rv-p','0');if(typeof r.v==='string'&&r.v)lsSet('ppl-rv-v',r.v.slice(0,20))}).catch(()=>{});
  };
  setTimeout(go,2500);
}
function over(msg){
  $('#pause').classList.add('hidden');setMedia(false);st='over';exitT=1.2;cutAll();
  setTimeout(()=>{if(st==='over')showResult(false,msg)},1000);
}
function win(){
  if(mode==='normal'&&tierCount[0]+tierCount[1]+tierCount[2]+tierCount[3]===0){lbEnd('fail');over(TX('未擊中任何音符'));return}   // a run with no hit at all is always a fail, never "cleared, F, 0 points" (U-07)
  setMedia(false);st='done';if(!GA)gaStart();
  const t0=performance.now(),g=GA;
  setTimeout(function f(){if(st!=='done'||GA!==g)return;if(g&&g.t<g.T&&performance.now()-t0<4000){setTimeout(f,50);return}showResult(true)},500);   // after the stars have gathered (4 s at most, should drawing stand still)
}
function hudShow(v){$('#hud').style.visibility=v?'visible':'hidden';$('#bPause').style.display=mode==='duel'?'none':'';$('#prog').classList.toggle('duel',v&&mode==='duel')}
// home: one small line under the start button, a song for the game day (04:00 Taiwan time turns it over); no reward, nothing recorded
function recRender(){
  const b=$('#bRec');if(!b)return;
  const L=SONGS.map((_,i)=>i).filter(i=>CON_OF[i]&&!isRw(i)&&shown(i)&&unlocked(i)),day=Math.floor((Date.now()+4*3600e3)/86400e3);
  if(!L.length||!tutDone()){b.hidden=true;return}
  const i=L[(Math.imul(day,2654435761)>>>0)%L.length];b.dataset.i=String(i);b.textContent=TX('今日推薦曲目：《{song}》',{song:SONGS[i].name});b.hidden=false;
}
var SELSKY=false;   // the song list was opened from a star in the sky (its back button returns there); a run or the home screen ends it
function showHome(){ivClose();LVRET=false;NAVRET=null;SELSKY=false;SHA=null;CHA=null;CHW=false;CHT=false;if(SP.on)specOff(false);if(RSEL&&RSEL.on)mpSelOff();docClose();mode='normal';setMedia(false);hudShow(false);st='home';cutAll();balls=[];tg=[];resolved=0;hud();$('#menu').classList.add('hidden');$('#end').classList.add('hidden');$('#sky').classList.add('hidden');$('#lbv').classList.add('hidden');$('#frv').classList.add('hidden');$('#shop').classList.add('hidden');$('#lvp').classList.add('hidden');$('#ach').classList.add('hidden');$('#home').classList.remove('hidden');recRender();lvPlateRender();lvLoad();audioStatus();frBadge();layout();if(CHP)setTimeout(chOpen,0)}
function showSelect(){SHA=null;CHA=null;CHW=false;CHT=false;if(SP.on)specOff(false);mode='normal';setMedia(false);hudShow(false);st='menu';cutAll();balls=[];buildChips();$('#home').classList.add('hidden');$('#end').classList.add('hidden');$('#lbv').classList.add('hidden');$('#menu').classList.remove('hidden');lvLoad();selScroll()}

/* ================= update ================= */
function wallFx(b,e){rings.push({x:b.x,y:b.y,r0:BR*.5,life:.3,max:.3,hue:hueNow()+80,w:1.5});edgeGlow[e]=Math.max(edgeGlow[e],.18);edgeHue[e]=hueNow()}
function stepFree(b,dt){b.x+=b.dx*b.v*dt;b.y+=b.dy*b.v*dt}
function trailStep(b){const last=b.trail[b.trail.length-1];
  if(!last||Math.hypot(b.x-last.x,b.y-last.y)>BR*.45){b.trail.push({x:b.x,y:b.y});if(b.trail.length>20)b.trail.shift()}
  else if(b.trail.length>4)b.trail.shift();
  ctStep(b)}
// cosmetic trails get their own history like the catalog preview: one point per ~60 Hz frame, 22 points, never shortened by a slow ball
function ctStep(b){if(!b.ct)b.ct=[];if(!(time-b.ctT<.012)){b.ctT=time;b.ct.push({x:b.x,y:b.y});if(b.ct.length>22)b.ct.shift()}}
/* ---- star arc (星弧) ----
   A perfect hit followed within ARC_MS by a quick up / down slide of the same finger (at least 1.5 ball widths, mostly vertical) bends the ball's flight:
   it leaves the plain path by A * sin(PI * u) (u = share of the way to the line), so it is back on the plain path exactly at the line and the speed, the beat
   and every rule stay as they were. A up = the finger went up. The offset is laid over the plain path each frame (updateBall: taken off first, put on after the walls).
   It counts as a star arc when the plain path would have met a grown meteor on the way but the ball got past it: that hit's points rise by 10 %.
   A real bounce off a meteor, a miss or a new target ends the arc without the bonus. Not in the tutorial; no laps / away balls. */
function arcStart(c,dy,ms){
  const b=c.b;if(!b||!balls.includes(b)||st!=='play'||paused||b.ti<0||b.laps>0||b.away||b.arc||mode==='tut')return;
  const W=Math.abs(lineOf(b)-b.x);if(W<BR*6)return;   // too close to the line to bend
  const sp=Math.abs(dy)/Math.max(.016,ms/1000),A=(dy<0?-1:1)*FR.h/3*clamp(sp/(FR.h*6),.35,1);
  b.arc={x0:b.x,W,A,prev:0,hti:c.hti,base:c.base,dodged:false,touched:false,u:0,mx:(b.x+lineOf(b))/2,ay:b.y};b.arcTr={pts:[],end:0};
  if(DU.wn>0&&evq.length<24)evq.push(['arc',n3((b.x-FR.x)/FR.w),n3((b.y-FR.y)/FR.h),n3(A/FR.h)]);
}
function arcPush(b){const T=b.arcTr||(b.arcTr={pts:[],end:0});T.end=0;T.pts.push({x:b.x,y:b.y});if(T.pts.length>140)T.pts.shift()}
function arcLay(b){const a=b.arc,u=clamp(Math.abs(b.x-a.x0)/a.W,0,1),off=u>=1?0:a.A*Math.sin(Math.PI*u),base=b.y;
  b.y=clamp(base+off,FR.y+BR,FR.y+FR.h-BR);a.prev=b.y-base;a.u=u;if(u<=.5)a.ay=b.y;arcPush(b)}   // ay: where the bend peaks (the notice goes under it)
function arcCheck(b,px0){   // after the meteors: did the plain path meet one that the ball got past? at the line: the arc is done
  const a=b.arc;
  if(!a.dodged&&tT(b.ti)-GB()>=MIR_T){const base=b.y-a.prev,lo=Math.min(px0,b.x)-BR,hi=Math.max(px0,b.x)+BR;
    for(const o of bumps){const h=bumpH(o);if(h<4)continue;if(o.x>=lo&&o.x<=hi&&Math.abs(base-o.y)<h+BR){a.dodged=true;break}}}
  if(a.u>=1)arcEnd(b,a.dodged&&!a.touched);
}
function arcEnd(b,win,why){const a=b.arc;b.arc=null;arcLast=(win?'win':why||'line')+'/'+a.u.toFixed(2);if(b.arcTr)b.arcTr.end=time;if(win)arcWin(b,a)}
function arcTxt(x,y){   // the skill's name and what it gave, on the concave side of the bend (x, y = the name's place)
  const o=(y<FR.y+FR.h/2?1:-1)*BR*3.2,fp=Math.max(13,BR*1.6),hn=fp*2.4,hc=fp*.9,lo=FR.y+16,hi=FR.y+FR.h-16;
  const span=ny=>{const cy=Math.max(lo,Math.min(hi,ny+o)),n2=Math.max(lo,Math.min(hi,ny));return[Math.min(n2-hn*.75,cy-hc*.75),Math.max(n2+hn*.25,cy+hc*.25),n2,cy,Math.abs(cy-n2)<Math.abs(o)*.9]};   // the two lines' vertical extent (text sits on its baseline)
  const busy=[];   // places to keep clear (U-23): the music-layer notice, and the star-arc text of another ball that is still on screen
  if(mlBan&&mlBan.t>0&&st==='play'){const fs=Math.round(Math.min(mlBan.up?24:18,FR.h*(mlBan.up?.08:.06))),yb=mlBanY(mlBan);busy.push([yb-fs,yb+(mlBan.tip?fs*1.3:fs*.3)])}
  for(const f of floats)if(f.arc)busy.push(f.arc);
  const clash=r=>r[4]||busy.some(q=>r[0]<q[1]+4&&r[1]>q[0]-4);
  let ny=y,r=span(ny);
  for(let d=8;clash(r)&&d<=FR.h;d+=8){const u=span(y-d),v=span(y+d);if(!clash(u)){ny=y-d;r=u;break}if(!clash(v)){ny=y+d;r=v;break}}
  floats.push({x,y:r[2],text:TX('星弧'),hue:272,life:1.4,max:1.4,size:2.4,arc:[r[0],r[1]]},{x,y:r[3],text:TX('完美・分數 ＋10%'),hue:48,life:1.4,max:1.4,size:.9});
}
function arcWin(b,a){
  const nb2=Math.round(a.base*1.1),d=nb2-a.base;
  if(RUN){const L=a.hti<RUN.log.length?RUN.log[a.hti]:null;if(!Array.isArray(L)||L[1]!==a.base)return;L[1]=nb2}   // the log and the score move together (the server accepts up to 10 % over the plain base, lb.js Q_MAX)
  score+=d;
  if(mode!=='try'){const n=(parseInt(lsGet('ppl-arc-n')||'0',10)||0)+1;lsSet('ppl-arc-n',String(n));evA('arc',{n})}   // 穿星者: 1 / 20 / 100 star arcs in all (ach.js)
  const ax=a.mx,ay=a.ay-(a.A<0?-1:1)*BR*3.2;arcTxt(ax,ay);
  rings.push({x:b.x,y:b.y,r0:BR,life:.7,max:.7,hue:272,w:5},{x:b.x,y:b.y,r0:BR*.6,life:.9,max:.9,hue:200,w:3});burst(b.x,b.y,272,26,BR*14,.9);
  flash.a=Math.max(flash.a,.14);flash.hue=272;vib(20,6);
  if(AC)[72,76,79,84,91].forEach((p,i)=>voice(p,i*.045,.9,.09,0,true,busFx));
  if(DU.wn>0&&evq.length<24)evq.push(['arcw',n3((ax-FR.x)/FR.w),n3((ay-FR.y)/FR.h)]);
  hud();
}
function drawArcTrail(x,b){   // a bright violet-to-white ribbon along the bent path, fading after the arc is over
  const T=b.arcTr,P=T.pts;if(!(b.arc||b.arcV>time)&&!T.end)T.end=time;
  const k=T.end?1-(time-T.end)/.8:1;if(k<=0){b.arcTr=null;return}
  const n=P.length;if(n<2)return;
  x.save();x.globalCompositeOperation='lighter';x.lineCap='round';x.lineJoin='round';
  for(const[wm,al,L]of SET.lowFx?[[1.3,.9,90]]:[[2.8,.2,62],[1.5,.5,74],[.7,.95,92]])for(let i=1;i<n;i++){
    const f=i/n;x.strokeStyle='hsla('+Math.round(268-70*f)+','+Math.round(100-55*f)+'%,'+L+'%,'+(al*k*Math.pow(f,.8)).toFixed(3)+')';x.lineWidth=BR*wm*(.35+.65*f);
    x.beginPath();x.moveTo(P[i-1].x,P[i-1].y);x.lineTo(P[i].x,P[i].y);x.stroke()}
  x.restore();
}
cv.addEventListener('pointermove',e=>{const c=arcC;if(!c||e.pointerId!==c.pid)return;
  if(e.isTrusted===false){TAINT=true;if(RUN)RUN.ok=false;arcC=null;return}   // a move made by a script, not a finger: no star arc, and this page load's runs stay off the leaderboard
  if(performance.now()-c.t0>ARC_MS){arcC=null;return}
  const dy=e.clientY-c.y0,dx=e.clientX-c.x0;
  if(Math.abs(dy)>=3*BR&&Math.abs(dy)>2*Math.abs(dx)){arcC=null;arcStart(c,dy,performance.now()-c.t0)}   // 1.5 ball widths (2 * BR is one width) and mostly vertical
});
function updateBall(b,dt){
  if(b.pop<1)b.pop=Math.min(1,b.pop+dt*3);
  if(b.sq>0)b.sq=Math.max(0,b.sq-dt*6);
  if(b.em<1)b.em=Math.min(1,b.em+(b.hold>0?0:dt/POP_T));
  if(b.hold>0){b.hold-=dt;if(b.hold<=0){b.hold=0;burst(b.x,b.y,45,6,BR*6,.35);b.suck=null;if(b.cs)b.cs.sp=Math.min(30,b.cs.sp+16);b.trail.length=0;if(b.ct)b.ct.length=0}else return}   // inside the meteor: no move; it comes out with a fresh trail
  if(b.ti<0){                                     // no more targets: drift and fade
    b.v=Math.max(b.v,V0*.5);stepFree(b,dt);trailStep(b);
    if(b.y<FR.y+BR){b.y=FR.y+BR;b.dy=Math.abs(b.dy)}else if(b.y>FR.y+FR.h-BR){b.y=FR.y+FR.h-BR;b.dy=-Math.abs(b.dy)}
    if(b.x<FR.x+BR){b.x=FR.x+BR;b.dx=Math.abs(b.dx)}else if(b.x>FR.x+FR.w-BR){b.x=FR.x+FR.w-BR;b.dx=-Math.abs(b.dx)}
    return;
  }
  // speed is recomputed every step from the path still to travel and the time left: it lands exactly on the beat
  if(tT(b.ti)-GB()>.05||b.v<1)b.v=ballWant(b);   // in the last 50 ms keep the (already exact) speed instead of creeping toward the line
  const hadArc=!!b.arc;if(hadArc)b.y-=b.arc.prev;   // star arc: the walls and the speed work on the plain path; the arc's offset is laid over it below
  const px0=b.x;
  b.x+=b.dx*b.v*dt;b.y+=b.dy*b.v*dt;
  if(!hadArc)trailStep(b);
  // top / bottom walls and the far side line are plain walls (silent)
  if(b.y<FR.y+BR){b.y=FR.y+BR;b.dy=Math.abs(b.dy);wallFx(b,0)}
  else if(b.y>FR.y+FR.h-BR){b.y=FR.y+FR.h-BR;b.dy=-Math.abs(b.dy);wallFx(b,2)}
  if(b.side===1&&b.x<FR.x+BR){b.x=FR.x+BR;b.dx=Math.abs(b.dx);wallFx(b,3);if(b.away)b.away=false;else planLaps(b)}
  else if(b.side===3&&b.x>FR.x+FR.w-BR){b.x=FR.x+FR.w-BR;b.dx=-Math.abs(b.dx);wallFx(b,1);if(b.away)b.away=false;else planLaps(b)}
  if(b.laps>0&&!b.away){   // waiting lap: the target line acts as a silent wall
    if(b.side===1&&b.x>FR.x+FR.w-BR){b.x=FR.x+FR.w-BR;b.dx=-Math.abs(b.dx);b.laps--;b.away=true;wallFx(b,1)}
    else if(b.side===3&&b.x<FR.x+BR){b.x=FR.x+BR;b.dx=Math.abs(b.dx);b.laps--;b.away=true;wallFx(b,3)}
  }
  if(b.arc)arcLay(b);
  // obstacles are meteors (see rockHit()): a ball moving onto a grown one bounces off it
  for(const o of bumps){
    const h=bumpH(o);if(h<4)continue;
    const rx=b.x-o.x,ry=b.y-o.y,d=Math.hypot(rx,ry)||1;
    if(b.arc&&d<h+BR)b.arc.touched=true;   // the ball met this meteor (a bounce or a pass-through alike): no star arc from this crossing
    if(b.lbo===o){if(d<h+BR+2)continue;b.lbo=null}   // passing through this one: not again until it is clear of it
    if(d>=h+BR)continue;
    const nx=rx/d,ny=ry/d;if(b.dx*nx+b.dy*ny>=0)continue;   // already leaving it
    b.lbo=o;if(rockHit(b,o,h,nx,ny)&&b.arc)arcEnd(b,false,'rock');   // a real bounce: the arc is off, the physics go on as before
  }
  if(b.arc)arcCheck(b,px0);
  if(hadArc)trailStep(b);
  const want=(b.side===1?1:-1)*(b.away?-1:1);
  // never close to straight up and down (it would zig-zag between the top and bottom walls): at most 70° from level. A real bounce
  // off an obstacle keeps its own angle up to that (the player's choice, 2026-11-24); launches and rebounds never come near it
  if(b.dx*want<.342){b.dx=.342*want;b.dy=(b.dy<0?-1:1)*.94}
  // items
  for(let i=items.length-1;i>=0;i--){
    const it=items[i];
    if(Math.hypot(b.x-it.x,b.y-it.y)<BR+17){
      items.splice(i,1);const hue=ITEM_HUE[it.type];let txt;
      if(it.type==='big'){rangeT=9;rangeMul=1.7;txt=TX('點擊範圍放大')}
      else if(it.type==='small'){rangeT=9;rangeMul=.6;txt=TX('點擊範圍縮小')}
      else if(it.type==='star'){starT=8;txt=TX('分數 ×2')}
      else{shield++;txt=TX('護盾 +1')}
      hud();burst(it.x,it.y,hue,22,BR*16,.9);flash.a=.2;flash.hue=hue;
      rings.push({x:it.x,y:it.y,r0:8,life:.6,max:.6,hue,w:4},{x:it.x,y:it.y,r0:6,life:.8,max:.8,hue:hue+25,w:3});
      floats.push({x:it.x,y:it.y-18,text:txt,hue,life:1,max:1,size:1.2});
      keyBell(.1);tipOnce(it.type,it.x,it.y+26);
    }
  }
  // hit window around the target line
  const lineX=b.side===1?FR.x+FR.w:FR.x,depth=b.side===1?b.x-lineX:lineX-b.x;
  if(!b.away&&!b.laps&&depth>-LEAD(b.v)){b.win={edge:b.side,depth};if(depth>GRACE(b.v))miss(b)}else b.win=null;
}
function update(dt){
  if(tutHold&&st==='play'){if(useAC)gAC=AC.currentTime-freezeG;if(!tutHold.menu)return}   // tutorial stop: clock, balls, meteors, effects and animation clock all stand still
  time+=dt;
  mlTick();if(mlBan&&!paused&&!portrait&&(mlBan.t-=dt)<=0)mlBan=null;
  shake=Math.max(0,shake-dt*22);flash.a=Math.max(0,flash.a-dt*.6);
  for(let i=0;i<4;i++)edgeGlow[i]=Math.max(0,edgeGlow[i]-dt*2.2);
  for(let i=lineFx.length-1;i>=0;i--){lineFx[i].life-=dt;if(lineFx[i].life<=0)lineFx.splice(i,1)}
  if(GA&&!paused&&!portrait)GA.t+=dt;
  for(let i=rings.length-1;i>=0;i--){rings[i].life-=dt;if(rings[i].life<=0)rings.splice(i,1)}
  for(let i=floats.length-1;i>=0;i--){floats[i].life-=dt;if(floats[i].life<=0)floats.splice(i,1)}
  for(let i=aims.length-1;i>=0;i--){aims[i].life-=dt;if(aims[i].life<=0)aims.splice(i,1)}
  for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.life-=dt;if(p.life<=0){parts.splice(i,1);continue}p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.96;p.vy*=.96}
  if(SP.on){specStep(dt);return}
  if(st==='over'&&exitT>0){exitT-=dt;for(const b of balls){stepFree(b,dt);ctStep(b)}return}
  if(paused&&resumeCD>0&&st==='play'){
    if(useAC)gAC=AC.currentTime-freezeG;           // keep the game clock still while the audio clock runs
    resumeCD-=dt;if(resumeCD<=0){if(useAC)gAC=AC.currentTime-freezeG;doResume()}return}
  if(st==='ready')for(const b of balls)if(b.pop<1)b.pop=Math.min(1,b.pop+dt*3);   // ball visible while waiting for the first tap
  if(st!=='play'||paused||portrait)return;
  if(!useAC)gT+=dt;
  const Gn=G();
  // count-in ticks and the continuous backing track
  const L=latS();
  while(tickQ.length&&tickQ[0]-L<Gn+.3){const w=tickQ.shift()-Gn-L;tick(Math.max(0,w),.1)}
  while(bi<bkList.length&&timeOf(bkList[bi][0]/100)-L<Gn+1){
    const n=bkList[bi++],t0=timeOf(n[0]/100),w=t0-Gn-L;if(t0>endAt-.8)continue;
    if(w>-.05){const k=n[3],full=mlFull();
      if(k===2){if(full||mlv>=1||n[2]===36)drum(n[2],Math.max(0,w))}                  // layer 0 keeps only the kick
      else if(k===3){if(full||mlv>=2)cvoice(n[2],Math.max(0,w),n[1]/100/SPD,.12)}      // counter-melody from layer 2
      else voice(n[2],Math.max(0,w),n[1]/100/SPD,.16*bkV[bi-1]*(full||mlv>=1||n[2]<52?1:.45),0,false)}}   // layer 0: harmony soft, bass full
  if(rangeT>0){rangeT-=dt;if(rangeT<=0){rangeMul=1;hud()}}
  if(mode==='duel'){if(DU.fogT>0)DU.fogT-=dt;if(DU.shrinkT>0){DU.shrinkT-=dt;if(DU.shrinkT<=0)hud()}
    if(!DU.sprint&&tg.length&&resolved>=tg.length*.8){DU.sprint=true;mpBanner('info',TX('最後衝刺'),TX('分數 ×2'),'#ffd36b',true);flash.a=.25;flash.hue=48;hud()}}
  if(starT>0){starT-=dt;if(starT<=0)hud()}
  const prog=tg.length?resolved/tg.length:0;
  const bm=D&&D.ob!=null?D.ob:1,tut=mode==='tut';
  if(mode==='duel')duelSpawn(GB());   // the sub-step's own time, as the balls: a stall is caught up over the next frames, G() is already past it
  else{
  spawnT-=dt;if(spawnT<=0&&Gn>LEADIN&&bm>0&&(!tut||(tutFull&&resolved>=10&&!tutDn[4]))){if(bumps.length<(tut?1:(1+Math.floor(prog*3))*bm))spawnBump();spawnT=Math.max(1.8,4.5-prog*2.6)/bm*srand(.8,1.2)}
  itemT-=dt;if(itemT<=0&&Gn>LEADIN&&!tut){if(items.length<1)spawnItem();itemT=srand(8,12)}
  }
  for(let i=bumps.length-1;i>=0;i--){const o=bumps[i];o.age+=dt;if(o.age>=.5&&!o.tip){o.tip=1;const up=o.y-o.Rm*1.5-24;tipOnce('met',o.x,up>FR.y+20?up:o.y+o.Rm*1.5+24)}if(o.age>o.life+.4)bumps.splice(i,1)}
  for(let i=items.length-1;i>=0;i--){const it=items[i];it.age+=dt;if(it.age>it.life)items.splice(i,1)}
  if(tut&&tutCheck())return;
  for(const b of balls){updateBall(b,dt);if(st!=='play')return}
  if(resolved>=tg.length){if(!gaW)gaW=time+.45;else if(!GA&&time>gaW)gaStart()}   // the last beat is behind: nothing is left to hit
  if(resolved>=tg.length&&Gn>endAt)win();
}

/* ================= draw ================= */
const stars=(()=>{let s=7;const r=()=>{s=(s*16807)%2147483647;return s/2147483647};return Array.from({length:90},()=>({x:r(),y:r(),r:r()*1.4+.3,p:r()*6.28}))})();
let bgC=null,bgKey='';
function paintBG(x,h){
  const g=x.createRadialGradient(W/2,H*.5,0,W/2,H*.5,Math.max(W,H)*.8);g.addColorStop(0,'#10173a');g.addColorStop(1,'#04050d');
  x.fillStyle=g;x.fillRect(0,0,W,H);
  x.save();x.globalCompositeOperation='lighter';
  const b=x.createRadialGradient(W*.15,H*.3,0,W*.15,H*.3,Math.max(W,H)*.5);b.addColorStop(0,`hsla(${h},80%,50%,.10)`);b.addColorStop(1,'transparent');x.fillStyle=b;x.fillRect(0,0,W,H);
  const b2=x.createRadialGradient(W*.88,H*.75,0,W*.88,H*.75,Math.max(W,H)*.5);b2.addColorStop(0,`hsla(${(h+140)%360},80%,50%,.09)`);b2.addColorStop(1,'transparent');x.fillStyle=b2;x.fillRect(0,0,W,H);
  x.restore();
  x.fillStyle='#cfe0ff';for(const s of stars){x.globalAlpha=.3+.3*((s.p*7)%1);x.beginPath();x.arc(s.x*W,s.y*H,s.r,0,6.283);x.fill()}
  x.globalAlpha=1;
}
let bgAt=0,bgMs=4,bgSlow=false;   // bgMs: smoothed cost of one custom-background paint, sets how often it is repainted
function paintCosBG(c,kind,h,t){   // equipped background, drawn in the catalogue's 180-unit-tall space, plus the same song-hue tint as the default
  c.save();const k=H/180;c.scale(k,k);COS.draw.BG[kind](c,W/k,180,t);c.restore();
  c.save();c.globalCompositeOperation='lighter';
  const b=c.createRadialGradient(W*.15,H*.3,0,W*.15,H*.3,Math.max(W,H)*.5);b.addColorStop(0,`hsla(${h},80%,50%,.10)`);b.addColorStop(1,'transparent');c.fillStyle=b;c.fillRect(0,0,W,H);
  const b2=c.createRadialGradient(W*.88,H*.75,0,W*.88,H*.75,Math.max(W,H)*.5);b2.addColorStop(0,`hsla(${(h+140)%360},80%,50%,.09)`);b2.addColorStop(1,'transparent');c.fillStyle=b2;c.fillRect(0,0,W,H);
  c.restore();
}
function drawBG(x){   // rendered once per size/hue step, then blitted
  // the default 星空 also goes through the catalogue painter once its AI painting has loaded (ai_bg.js); PPLAIBG.ver repaints the cache when an image arrives
  const h=hueNow(),L=COS?COS.look():null,AI=window.PPLAIBG,cb=!!L&&(!L.bg.def||!!(AI&&AI.ready[L.bg.k])),key=W+'x'+H+'/'+Math.round(h/8)+(cb?'/'+L.bg.id+(SET.lowFx?'/s':''):'')+'/'+(AI?AI.ver:0);
  if(W<1||H<1)return;
  const now=performance.now();
  // a custom background animates into the cache as often as its cost allows (every frame when cheap, at most ~25% of the time, never under ~9 fps);
  // the cost includes the blit (a software canvas rasterises there); outside play at most ~30 fps; a frame already over budget falls back to ~9 fps; reduced effects: drawn once, still
  if(costEMA>8)bgSlow=true;else if(costEMA<5)bgSlow=false;
  let rep=false;
  if(!bgC||key!==bgKey||(cb&&!SET.lowFx&&L.bg.k!=='stars'&&now-bgAt>=(bgSlow?110:clamp(bgMs*4,st==='play'?14:33,110)))){
    if(!bgC||key!==bgKey){bgKey=key;bgC=document.createElement('canvas');bgC.width=W;bgC.height=H}
    bgAt=now;const c=bgC.getContext('2d');
    if(cb){c.clearRect(0,0,W,H);paintCosBG(c,L.bg.k,h,SET.lowFx?3:time);rep=true}else paintBG(c,h);
  }
  x.drawImage(bgC,0,0);
  if(rep)bgMs+=(Math.min(60,performance.now()-now)-bgMs)*.2;
}
const hsl=(h,a,l)=>`hsla(${h},100%,${l||65}%,${a})`;
function gline(x,a,b,c,d,h,al,w){x.lineWidth=w*2.8;x.strokeStyle=hsl(h,al*.28,62);seg(x,a,b,c,d);x.lineWidth=w;x.strokeStyle=hsl(h,al,70);seg(x,a,b,c,d)}   // cheap glow (no shadowBlur)
const sprites={};
function sprite(h){
  const k=Math.round(h/12)%30;if(sprites[k])return sprites[k];
  const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
  const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.25,`hsla(${k*12},100%,66%,.7)`);g.addColorStop(1,'transparent');
  x.fillStyle=g;x.fillRect(0,0,128,128);return sprites[k]=c;
}
function edgeLine(e){return e===0?[FR.x,FR.y,FR.x+FR.w,FR.y]:e===1?[FR.x+FR.w,FR.y,FR.x+FR.w,FR.y+FR.h]:e===2?[FR.x,FR.y+FR.h,FR.x+FR.w,FR.y+FR.h]:[FR.x,FR.y,FR.x,FR.y+FR.h]}
function seg(x,a,b,c,d){x.beginPath();x.moveTo(a,b);x.lineTo(c,d);x.stroke()}
function drawField(x){
  const h=hueNow(),R=FR;
  rr(x,R.x,R.y,R.w,R.h,10);x.fillStyle='rgba(10,14,40,.55)';x.fill();
  if(flash.a>0){rr(x,R.x,R.y,R.w,R.h,10);x.fillStyle=`hsla(${flash.hue},100%,60%,${flash.a*(SET.lowFx?.3:1)})`;x.fill()}
  // frame: top/bottom are walls (dim); the two thumb lines are bright
  const CL=COS?COS.look():null,cF=!!CL&&!CL.frame.def;
  if(cF){const F=CL.frame;COS.draw.frameC(F.k,x,R.w+20,R.h+20,{c1:F.c1,c2:F.c2},time,Math.min(1,Math.max(edgeGlow[1],edgeGlow[3],flash.a*3)),R.x-10,R.y-10,dpr)}   // custom frame: the next-beat cue below is still drawn on top of it
  else{x.save();x.lineCap='round';
  x.lineWidth=2;x.strokeStyle='rgba(150,170,255,.35)';seg(x,R.x,R.y,R.x+R.w,R.y);seg(x,R.x,R.y+R.h,R.x+R.w,R.y+R.h);
  gline(x,R.x,R.y,R.x,R.y+R.h,h,.9,3);gline(x,R.x+R.w,R.y,R.x+R.w,R.y+R.h,h,.9,3);
  x.restore()}
  // the line the next beat will arrive at
  const cues=SP.on?spCues():st==='play'||st==='ready'?balls:[],gv=SP.on?SP.rg:G();   // a spectator computes them from the song and the watched player's clock
  for(const b of cues){
    if(b.ti<0)continue;
    const tau=tT(b.ti)-gv,a=st==='ready'?.5:clamp(1.3-tau,0,1)*(.4+.3*Math.sin(time*10)),l=edgeLine(b.side);
    if(a<=0)continue;
    x.save();x.globalCompositeOperation='lighter';x.lineCap='round';gline(x,l[0],l[1],l[2],l[3],190+tau*40,a,7);x.restore();
  }
  x.save();x.globalCompositeOperation='lighter';x.lineCap='round';
  if(!cF)for(let e=0;e<4;e++)if(edgeGlow[e]>0){const l=edgeLine(e);gline(x,l[0],l[1],l[2],l[3],edgeHue[e],edgeGlow[e]*(lineFx.some(f=>f.x===l[0]&&e%2)?.3:1),6)}   // under a running line light the plain glow steps back, so the run is seen
  for(const f of lineFx){
    const k=1-f.life/f.max,low=SET.lowFx,e=low?1:easeOut(Math.min(1,k*1.5)),a=k<.45?1:1-(k-.45)/.55,y0=Math.max(R.y,f.y-e*R.h),y1=Math.min(R.y+R.h,f.y+e*R.h);
    if(low){gline(x,f.x,y0,f.x,y1,f.hue,a*.5,4);continue}   // reduced effects: the line only lights up and fades
    const w=BR*4,g=x.createLinearGradient(f.x,0,f.x+f.nx*w,0);g.addColorStop(0,hsl(f.hue,.3*a,62));g.addColorStop(1,hsl(f.hue,0,62));
    x.fillStyle=g;x.fillRect(Math.min(f.x,f.x+f.nx*w),y0,w,y1-y0);
    x.lineWidth=4;x.strokeStyle=hsl(f.hue,a,82);seg(x,f.x,y0,f.x,y1);
    const r=BR*1.7,sp=sprite(f.hue);x.globalAlpha=a;if(y0>R.y+1)x.drawImage(sp,f.x-r,y0-r,r*2,r*2);if(y1<R.y+R.h-1)x.drawImage(sp,f.x-r,y1-r,r*2,r*2);x.globalAlpha=1;
  }
  x.restore();
}
// realistic meteor pictures (AI-made with Codex, 2026-11-25): cold airless rock lit by a far sun from the upper left (no heat glow:
// a rock in space is cold, the player's correction); k = the rock's average radius as a share of the picture's half width
const METEOR=[.952,.961,.962].map((k,i)=>{const im=new Image();im.k=k;im.src='meteor_'+(i+1)+'.webp';return im});
function drawBumps(x){
  x.save();rr(x,FR.x,FR.y,FR.w,FR.h,10);x.clip();
  for(const o of bumps){
    if(o.age<.35){   // telegraph: a dashed ring where the meteor will land, closing in
      const k=o.age/.35;x.save();x.strokeStyle=`hsla(205,80%,80%,${.35+.5*k})`;x.lineWidth=2;x.setLineDash([5,5]);
      x.beginPath();x.arc(o.x,o.y,o.Rm*(1.6-.6*k),0,6.283);x.stroke();x.restore();continue;
    }
    const h=bumpH(o);if(h<1)continue;
    // meteor: a cold rock picture (or, until it loads, a drawn lumpy grey rock with a few craters); its look comes from its place. The ball
    // bounces off the round face (the lumps are only looks). On a bounce: the rock shrinks as it swallows the ball, a soft glow where it
    // touched, then (after the gulp) a flash where it comes out and a short ray along the new way; when one passes through, it dims for a moment
    if(!o.rk){let s=Math.abs(Math.sin(o.x*12.9898+o.y*78.233)*43758.5453);const r=()=>(s=(s*9301+49297)%233280)/233280;
      o.rk={v:Array.from({length:11},()=>.88+r()*.16),c:Array.from({length:3},()=>[r()*6.283,r()*.55,.16+r()*.14]),sp:(r()-.5)*.8,i:Math.floor(r()*METEOR.length)}}
    const dm=o.dim!=null?time-o.dim:9,a=(o.age>o.life?.6:1)*(dm<.45?.35+.65*dm/.45:1),e=o.st!=null?time-o.st:9,rot=time*o.rk.sp,V=o.rk.v;
    x.save();
    const kk=rockKick(o);if(kk){x.translate(o.x,o.y);x.scale(kk.s,kk.s);x.translate(-o.x,-o.y)}   // shrinks as it swallows the ball (drawn only)
    const aur=x.createRadialGradient(o.x,o.y,h*.9,o.x,o.y,h*1.35);   // faint cool halo so the dark rock reads on the dark field (no heat)
    aur.addColorStop(0,`hsla(210,70%,75%,${(.16+(e<.3?.3*(1-e/.3):0))*a})`);aur.addColorStop(1,'transparent');
    x.fillStyle=aur;x.beginPath();x.arc(o.x,o.y,h*1.35,0,6.283);x.fill();
    const im=METEOR[o.rk.i];
    if(im.complete&&im.naturalWidth){   // the realistic rock picture (lit from the upper left, so it does not turn), sized so its rock fills the round face
      const S=h/im.k;x.globalAlpha=a;x.drawImage(im,o.x-S,o.y-S,S*2,S*2);x.globalAlpha=1;
    }else{   // until the picture has loaded: the drawn rock
    x.beginPath();
    for(let i=0;i<=V.length;i++){const k=i%V.length,t=rot+k/V.length*6.283;x[i?'lineTo':'moveTo'](o.x+Math.cos(t)*h*V[k],o.y+Math.sin(t)*h*V[k])}
    x.closePath();
    const body=x.createRadialGradient(o.x-h*.35,o.y-h*.35,h*.1,o.x,o.y,h);                       // lit from the upper left
    body.addColorStop(0,`hsla(30,8%,62%,${a})`);body.addColorStop(.7,`hsla(30,6%,36%,${a})`);body.addColorStop(1,`hsla(220,10%,20%,${a})`);
    x.fillStyle=body;x.fill();
    x.lineWidth=1.5;x.strokeStyle=`hsla(210,60%,78%,${.45*a})`;x.stroke();   // cool rim light
    for(const c of o.rk.c){const t=rot+c[0],cx=o.x+Math.cos(t)*h*c[1],cy=o.y+Math.sin(t)*h*c[1],cr=h*c[2];   // craters
      x.fillStyle=`hsla(30,6%,22%,${.55*a})`;x.beginPath();x.arc(cx,cy,cr,0,6.283);x.fill();
      x.strokeStyle=`hsla(30,10%,75%,${.35*a})`;x.lineWidth=1;x.beginPath();x.arc(cx,cy,cr,3.6,5.6);x.stroke()}
    }
    if(dm<.45){x.setLineDash([4,4]);x.strokeStyle=`hsla(205,50%,85%,${.6*(1-dm/.45)})`;x.lineWidth=1.5;x.beginPath();x.arc(o.x,o.y,h+3,0,6.283);x.stroke();x.setLineDash([])}
    x.restore();
  }
  x.restore();
}
function drawItems(x){
  for(const it of items){
    const p=.5+.5*Math.sin(time*5+it.x),a=it.age>it.life-1.5?(.4+.6*Math.abs(Math.sin(time*12))):1,hue=ITEM_HUE[it.type];
    x.save();x.globalAlpha=a;x.translate(it.x,it.y);
    const g=x.createRadialGradient(0,0,0,0,0,26+p*4);g.addColorStop(0,`hsla(${hue},100%,65%,.55)`);g.addColorStop(1,'transparent');
    x.globalCompositeOperation='lighter';x.fillStyle=g;x.beginPath();x.arc(0,0,26+p*4,0,6.283);x.fill();
    x.globalCompositeOperation='source-over';x.lineWidth=2.5;x.strokeStyle=`hsl(${hue},100%,72%)`;x.fillStyle=x.strokeStyle;
    x.beginPath();x.arc(0,0,13,0,6.283);x.stroke();
    if(it.type==='big'){x.beginPath();x.arc(0,0,5,0,6.283);x.stroke();x.beginPath();x.moveTo(-9,0);x.lineTo(-6,0);x.moveTo(9,0);x.lineTo(6,0);x.moveTo(0,-9);x.lineTo(0,-6);x.moveTo(0,9);x.lineTo(0,6);x.stroke()}
    else if(it.type==='small'){x.beginPath();x.moveTo(-6,0);x.lineTo(6,0);x.stroke();x.beginPath();x.moveTo(-9,-4);x.lineTo(-5,0);x.lineTo(-9,4);x.moveTo(9,-4);x.lineTo(5,0);x.lineTo(9,4);x.stroke()}
    else if(it.type==='star'){x.beginPath();for(let i=0;i<10;i++){const r=i%2?3.5:8,an=-Math.PI/2+i*Math.PI/5;x.lineTo(Math.cos(an)*r,Math.sin(an)*r)}x.closePath();x.fill()}
    else{x.beginPath();x.moveTo(0,-7);x.lineTo(6,-3);x.lineTo(5,4);x.lineTo(0,8);x.lineTo(-5,4);x.lineTo(-6,-3);x.closePath();x.stroke()}
    x.restore();
  }
}
/* ---- ball look: colour by combo tier (white, green, blue, purple, orange, red, rainbow), gold while score x2 is active ---- */
const BFX={TIERS:[{c:0,h:210,s:0},{c:10,h:135,s:100},{c:20,h:205,s:100},{c:35,h:272,s:100},{c:50,h:24,s:100},{c:75,h:356,s:100},{c:100,h:-1,s:100}],GH:46,glow:new Map(),star:null};
BFX.tier=c=>{let k=0;for(let i=0;i<BFX.TIERS.length;i++)if(c>=BFX.TIERS[i].c)k=i;return k};
// gold blinks back to the tier colour in its last 1.5 s; the phase uses the remaining time only (about 1.3 Hz speeding up to 3.7 Hz); no blinking with reduced effects
BFX.target=(combo,starT,time,low)=>{const k=BFX.tier(combo),T=BFX.TIERS[k],rb=T.h<0;let g=0,bl=false;
  if(starT>0){if(starT>1.5||low)g=1;else{const u=1.5-starT;g=Math.sin(u*(8+u*5))>0?1:0;bl=true}}
  return{h:rb?(time*90)%360:T.h,k,g,rb,bl,sat:T.s}};
BFX.mix=(a,b,t)=>{let d=((b-a+540)%360)-180;return(a+d*t+360)%360};
BFX.rgb=(h,s,l)=>{h=(h%360+360)%360;s/=100;l/=100;const a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return 255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))};return[f(0),f(8),f(4)]};
// tier colour to gold by way of warm white, so the blend never passes through another tier's hue
BFX.col=(h,sat,lit,g)=>{const c=BFX.rgb(h,sat,lit);if(g<=0)return c;const W=[255,248,236],G=g<.5?W:BFX.rgb(BFX.GH,100,Math.min(90,lit+4)),A=g<.5?c:W,t=g<.5?g*2:g*2-1;return[A[0]+(G[0]-A[0])*t,A[1]+(G[1]-A[1])*t,A[2]+(G[2]-A[2])*t]};
BFX.css=(c,a)=>'rgba('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+','+(a<.001?0:a.toFixed(3))+')';
BFX.state=()=>({h:210,g:0,sp:[],ph:0,sat:0,t:0});
// glow body as a cached sprite per (quantised) colour; the gold glint is one cached sprite rotated
BFX.glowOf=c=>{const q=v=>Math.round(v/24)*24,k=q(c[0])+','+q(c[1])+','+q(c[2]);let e=BFX.glow.get(k);if(e)return e;
  if(BFX.glow.size>240)BFX.glow.clear();e=document.createElement('canvas');e.width=e.height=128;const x=e.getContext('2d'),C=[q(c[0]),q(c[1]),q(c[2])];
  const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.22,BFX.css(C,.75));g.addColorStop(.55,BFX.css(C,.18));g.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=g;x.fillRect(0,0,128,128);BFX.glow.set(k,e);return e};
BFX.starOf=()=>{if(BFX.star)return BFX.star;const e=document.createElement('canvas');e.width=e.height=256;const x=e.getContext('2d');x.translate(128,128);
  for(let i=0;i<4;i++){x.rotate(Math.PI/2);const gr=x.createLinearGradient(0,0,128,0);gr.addColorStop(0,'rgba(255,236,170,.6)');gr.addColorStop(1,'rgba(255,236,170,0)');x.fillStyle=gr;x.beginPath();x.moveTo(0,-7);x.lineTo(128,0);x.lineTo(0,7);x.fill()}
  return BFX.star=e};
// one frame for one ball: s = its fx state, b = {x,y,trail}, r = radius, o = {combo,starT}, boost = music layer 3 (brighter, wider trail)
BFX.draw=(x,s,b,r,o,dt,time,low,boost,opt)=>{   // opt (cosmetics): {noTrail,noGlow,fix:[rgb,rgb]} a non-default trail / orb draws that part itself
  const T=BFX.target(o.combo,o.starT,time,low);s.h=BFX.mix(s.h,T.h,Math.min(1,dt*6));s.sat+=(T.sat-s.sat)*Math.min(1,dt*6);s.g+=(T.g-s.g)*Math.min(1,dt*(T.bl?30:10));
  const g=s.g,lvl=Math.min(6,Math.round(T.k*.67)+(g>.5?1:0)),L=60+18*(1-s.sat/100),span=T.rb?-330*(1-g)-18*g:-18;
  const tr=b.trail,n=tr.length;x.save();x.globalCompositeOperation='lighter';x.lineCap='round';x.lineJoin='round';
  // ribbon trail: tapered passes along a smoothed path (soft halo, colour body, hot core)
  const pass=(wm,al,lit)=>{for(let i=1;i<n;i++){const f=i/n,e=Math.pow(f,1.35);x.strokeStyle=BFX.css(BFX.col(s.h+(1-f)*span,s.sat,lit,g),al*e);x.lineWidth=r*wm*e;
      const p=tr[i-1],q=tr[i],m=tr[i+1]||b;x.beginPath();x.moveTo((p.x+q.x)/2,(p.y+q.y)/2);x.quadraticCurveTo(q.x,q.y,(q.x+m.x)/2,(q.y+m.y)/2);x.stroke()}};
  const bw=boost?1.25:1,ba=boost?1.3:1;
  if(!(opt&&opt.noTrail)){if(!low)pass((3.2+lvl*.35)*bw,.16*ba,L);pass(1.6*bw,Math.min(1,.55*ba),L+6);pass(.55*bw,.9,90)}
  // sparks shed behind the ball: more at higher tiers, glints in gold (none with reduced effects)
  if(!low&&!(opt&&opt.noTrail)){s.ph+=[5,8,11,15,20,26,32][lvl]*(1+g*.6)*dt;
    while(s.ph>=1){s.ph--;const a=Math.random()*6.283,v=r*(.6+Math.random()*1.8),rh=T.rb&&Math.random()>g;
      s.sp.push({x:b.x+Math.cos(a)*r*.6,y:b.y+Math.sin(a)*r*.6,vx:Math.cos(a)*v,vy:Math.sin(a)*v-r*.3,l:0,m:.45+Math.random()*.5,c:BFX.col(rh?Math.random()*360:s.h+(Math.random()-.5)*30,rh?100:s.sat,80,rh?0:g),st:g>.5&&Math.random()<.45})}}
  let w=0;for(const p of s.sp){p.l+=dt;if(p.l>=p.m)continue;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.96;p.vy=p.vy*.96+r*.9*dt;s.sp[w++]=p}
  s.sp.length=Math.min(w,160);
  for(const p of s.sp){const a=1-p.l/p.m,tw=.6+.4*Math.sin(time*30+p.x);x.fillStyle=BFX.css(p.c,a*tw);
    if(p.st){const z=r*.55*a;x.beginPath();x.moveTo(p.x,p.y-z);x.lineTo(p.x+z*.22,p.y-z*.22);x.lineTo(p.x+z,p.y);x.lineTo(p.x+z*.22,p.y+z*.22);x.lineTo(p.x,p.y+z);x.lineTo(p.x-z*.22,p.y+z*.22);x.lineTo(p.x-z,p.y);x.lineTo(p.x-z*.22,p.y-z*.22);x.fill()}
    else{x.beginPath();x.arc(p.x,p.y,r*(.1+.16*a),0,6.283);x.fill()}}
  if(!(opt&&opt.noGlow)){const c=BFX.col(s.h,s.sat,L+6,g);x.drawImage(BFX.glowOf(c),b.x-r*3.8,b.y-r*3.8,r*7.6,r*7.6)}
  // orbiting motes from purple (three from red), a breathing ring from orange
  if(T.k>=3&&!low){const k=T.k>=5?3:2,mc=BFX.css(opt&&opt.fix?opt.fix[1]:BFX.col(s.h+40,s.sat,82,g),.9);x.fillStyle=mc;for(let i=0;i<k;i++){const a=time*4.2+i*6.283/k,R=r*(1.75+.15*Math.sin(time*3+i));
      x.beginPath();x.arc(b.x+Math.cos(a)*R,b.y+Math.sin(a)*R*.85,r*.22,0,6.283);x.fill()}}
  if(T.k>=4){x.strokeStyle=BFX.css(opt&&opt.fix?opt.fix[0]:BFX.col(s.h,s.sat,78,g),low?.4:.38+.14*Math.sin(time*6));x.lineWidth=1.6;x.beginPath();x.arc(b.x,b.y,r*(low?2.3:2.3+.12*Math.sin(time*5)),0,6.283);x.stroke()}
  // gold: four-ray glint behind the ball (still with reduced effects)
  if(g>.05){x.save();x.globalAlpha=g;x.translate(b.x,b.y);if(!low)x.rotate(time*.8);x.drawImage(BFX.starOf(),-r*4.2,-r*4.2,r*8.4,r*8.4);x.restore()}
  x.restore();
};
/* ---- cosmetics (cosmetics.js): equipped orb / trail / hit effect / frame / background. Every default item keeps the original code path. ---- */
const hex2rgb=h=>{const n=parseInt(h.slice(1),16);return[n>>16&255,n>>8&255,n&255]};
const cosFix=I=>[hex2rgb(I.c1),hex2rgb(I.c2)];
let hfx=[],hfxT=0;   // hit-effect particles
const COS_KEEP=new Set(['ring','flare','bloom','jet','ice','staff','enso','splat','dial','sqring','arc','bar','bolt','hring']);   // shapes that are one piece: never thinned
// combo colour (from the ball's own fx state) unless this item's "combo colour" switch is off
function cosCols(I,b){if(I.keep)return{c1:I.c1,c2:I.c2};const f=b&&b.fx;return f?COS.comboCols(f.h,f.sat,f.g):{c1:I.c1,c2:I.c2}}
function cosState(b){return b.cs||(b.cs={sp:2,ang:0,P:[],lz:0})}
function cosTrail(x,b,r,I,dt){
  const s=cosState(b),K=cosCols(I,b);
  x.save();x.globalCompositeOperation=I.k==='ink'?'source-over':'lighter';
  const H=b.ct||b.trail;if(H.length>1)COS.draw.TRAIL[I.k](x,H,r*1.15,K,time,s,b);
  for(let i=s.P.length-1;i>=0;i--){COS.draw.drawP(x,s.P[i],dt);if(s.P[i].l<=0)s.P.splice(i,1)}
  if(s.P.length>(SET.lowFx?12:80))s.P.length=SET.lowFx?12:80;
  x.restore();
}
function cosOrb(x,b,r,I,dt){
  const s=cosState(b),K=cosCols(I,b),T=BFX.target(combo,starT,time,SET.lowFx),ti=T.g>.5?7:T.k,R=r*1.15;
  if(!paused){s.sp+=(2-s.sp)*Math.min(1,dt*1.4);s.ang+=s.sp*dt}
  if(I.keep&&ti>0){x.save();x.globalCompositeOperation='lighter';const hr=R*(1.6+ti*.45),g=x.createRadialGradient(b.x,b.y,0,b.x,b.y,hr);g.addColorStop(0,COS.hexA(K.c1,.18+ti*.04));g.addColorStop(1,COS.hexA(K.c1,0));x.fillStyle=g;x.beginPath();x.arc(b.x,b.y,hr,0,6.283);x.fill();x.restore()}   // combo colour off: the tier still shows as a bigger glow
  x.save();x.translate(b.x,b.y);
  if(b.sq>0){const horiz=b.sqn===1||b.sqn===3,q=b.sq*.35;x.scale(horiz?1-q:1+q*.6,horiz?1+q*.6:1-q)}
  x.translate(-b.x,-b.y);COS.draw.ORB[I.k](x,{x:b.x,y:b.y,ang:s.ang,sp:s.sp,ti},R,K,time);x.restore();
}
function cosHit(b,lineX,dir){
  const I=COS.look().hit,K=cosCols(I,b);if(!hfx.length)hfxT=time;
  const n0=hfx.length;COS.draw.hit(I.k,hfx,lineX,b.y,K,dir);
  if(SET.lowFx)for(let i=hfx.length-1;i>=n0;i--)if(!COS_KEEP.has(hfx[i].k)&&i%3)hfx.splice(i,1);   // about 30% of the particles
  if(hfx.length>260)hfx.splice(0,hfx.length-260);
}
function drawHfx(x){
  if(!hfx.length)return;const dt=clamp(time-hfxT,0,.1);hfxT=time;
  x.save();x.globalCompositeOperation=COS.look().hit.k==='inkdrop'?'source-over':'lighter';
  for(let i=hfx.length-1;i>=0;i--){COS.draw.drawP(x,hfx[i],dt);if(hfx[i].l<=0)hfx.splice(i,1)}
  x.restore();
}
function drawBalls(x){
  for(const b of balls){
    // meteor gulp: drawn into the rock's centre, shrinking away; then out of the rock 1.4x big, popping back to size
    let gs=1,dA=0,dX=1,dY=1;const rx0=b.x,ry0=b.y;
    try{
    if(b.hold>0&&b.suck&&st==='play'){const s=b.suck,k=easeOut(1-b.hold/SUCK_T);   // drawn into the centre and shrinking away, on the rock's curve
      b.x=s.hx+(s.cx-s.hx)*k;b.y=s.hy+(s.cy-s.hy)*k;gs=1-.95*k}
    else if(b.em<1&&st==='play'){const w=1-b.em;gs=1+POP_S*w*w}   // spat out bigger (1.4x) at once, shrinking back to its size
    const sc=(b.pop<1?(1-Math.pow(1-b.pop,3)):1)*gs,r=BR*sc;
    if(!b.fx){b.fx=BFX.state();const q=BFX.target(combo,starT,time,SET.lowFx);b.fx.h=q.h;b.fx.sat=q.sat;b.fx.g=q.g;b.fx.t=time}
    const dt=paused?0:clamp(time-b.fx.t,0,.1);b.fx.t=time;
    if(b.arcTr)drawArcTrail(x,b);
    {const now=performance.now(),mv=b.fx.lx!==b.x||b.fx.ly!==b.y;b.fx.lx=b.x;b.fx.ly=b.y;   // a ball that stopped (song over) lets its trail shrink away instead of freezing into a line
      if(mv||paused)b.fx.st=now;else if(now-b.fx.st>40&&(b.trail.length||b.ct&&b.ct.length)){b.trail.shift();if(b.ct)b.ct.shift();b.fx.st=now}}
    const CL=COS?COS.look():null,cO=!!CL&&!CL.orb.def,cT=!!CL&&!CL.trail.def;   // equipped cosmetics; the default look runs exactly the code below
    if(cT)cosTrail(x,b,r,CL.trail,dt);
    BFX.draw(x,b.fx,b,r,{combo,starT},dt,time,SET.lowFx,!mlFull()&&mlv>=3,cO||cT?{noTrail:cT,noGlow:cO,fix:cO&&CL.orb.keep?cosFix(CL.orb):null}:null);
    if(cO)cosOrb(x,b,r,CL.orb,dt);
    else{x.save();x.translate(b.x,b.y);
    if(dX!==1){x.rotate(dA);x.scale(dX,dY);x.rotate(-dA)}
    if(b.sq>0){const horiz=b.sqn===1||b.sqn===3,s=b.sq*.35;x.scale(horiz?1-s:1+s*.6,horiz?1+s*.6:1-s)}
    x.fillStyle=b.fx.g>.5?'#fff8e0':'#fff';x.beginPath();x.arc(0,0,r*.7,0,6.283);x.fill();x.restore()}
    if(shield>0){x.strokeStyle=`hsla(165,100%,70%,${.5+.3*Math.sin(time*8)})`;x.lineWidth=2;x.beginPath();x.arc(b.x,b.y,BR*1.9,0,6.283);x.stroke()}
    if(b.ti>=0&&(st==='play'||st==='ready')){
      const tau=tT(b.ti)-G();
      if(b.win){   // inside the hit window: the beat ring has closed; colour shows how close to the beat
        const u=clamp((b.win.depth+LEAD(b.v))/(LEAD(b.v)+GRACE(b.v)),0,1);
        x.strokeStyle=`hsla(${120*(1-u)},100%,60%,.25)`;x.lineWidth=9;x.beginPath();x.arc(b.x,b.y,BR*2.2,0,6.283);x.stroke();
        x.strokeStyle=`hsl(${120*(1-u)},100%,60%)`;x.lineWidth=3.5;x.beginPath();x.arc(b.x,b.y,BR*2.2,0,6.283);x.stroke();
        x.strokeStyle='rgba(255,255,255,.18)';x.lineWidth=1.5;x.setLineDash([4,5]);x.beginPath();x.arc(b.x,b.y,HRe(),0,6.283);x.stroke();x.setLineDash([]);   // where to touch
      }else if(st==='play'){
        const k=clamp(tau/1.2,0,1);   // approach ring: shrinks onto the ball exactly on the beat
        x.strokeStyle=`hsla(${190+k*60},100%,75%,${.25+.5*(1-k)})`;x.lineWidth=2;
        x.beginPath();x.arc(b.x,b.y,BR*2.2+BR*8*k,0,6.283);x.stroke();
      }
    }
    }finally{b.x=rx0;b.y=ry0}
  }
}
/* ---- one-time tips (1.1.5): what the short tutorial leaves out is said in one line, about 3 s, beside the thing itself, the first time it happens in a normal run. The music and the ball go on.
   Only for players of the short tutorial (ppl-tut '2'); each tip once (ppl-tip-<k>). While one is showing, another waits for its next occasion. ---- */
const TIPS=TXO({met:'隕石：光球撞擊後將改變路線',life:'失誤將扣除生命值，歸零即挑戰失敗',shield:'護盾：可抵銷一次失誤',star:'星星：8 秒內得分加倍',big:'放大：9 秒內較易觸碰光球',small:'縮小：9 秒內觸碰須更加精準'}),TIP_S=PPLI18N.lang==='en'?4.5:3.4;   // the English lines are longer to read
let TIP=null;const TIPD={};   // TIPD: shown in this session (also when the storage cannot be written)
function tipOnce(k,x,y){if(TIP||mode!=='normal'||lsGet('ppl-tut')!=='2'||TIPD[k]||lsGet('ppl-tip-'+k))return;TIPD[k]=1;lsSet('ppl-tip-'+k,'1');TIP={k,x,y,t:time}}
function drawTip(x){
  if(!TIP)return;const e=time-TIP.t;if(e>TIP_S||st!=='play'){TIP=null;return}
  const s=TIPS[TIP.k],sa=SA,lo=sa.l+8,hi=W-sa.r-8;let fs=16,w;
  do{x.font='700 '+fs+'px '+FF;w=x.measureText(s).width+28}while(w>hi-lo&&--fs>=12);
  const px=clamp(TIP.x,lo+w/2,Math.max(lo+w/2,hi-w/2)),py=clamp(TIP.y,FR.y+20,FR.y+FR.h-20);
  x.save();x.globalAlpha=Math.max(0,Math.min(1,e/.18,(TIP_S-e)/.4));
  rr(x,px-w/2,py-17,w,34,17);x.fillStyle='rgba(14,18,48,.94)';x.fill();x.lineWidth=1.5;x.strokeStyle='rgba(255,211,107,.8)';x.stroke();
  x.fillStyle='#ffe7a8';x.textAlign='center';x.textBaseline='middle';x.fillText(s,px,py+.5);x.restore();
}
function drawFx(x){
  drawHfx(x);
  x.save();x.globalCompositeOperation='lighter';
  for(const r of rings){const a=r.life/r.max,rad=r.r0+(1-a)*BR*5;x.strokeStyle=`hsla(${r.hue},100%,70%,${a*.8})`;x.lineWidth=Math.max(.5,r.w*a);x.beginPath();x.arc(r.x,r.y,rad,0,6.283);x.stroke()}
  for(const p of parts){const a=p.life/p.max;x.fillStyle=`hsla(${p.hue},100%,70%,${a})`;x.beginPath();x.arc(p.x,p.y,p.r*(.5+a),0,6.283);x.fill()}
  for(const a of aims){const q=a.life/a.max;x.strokeStyle=`hsla(${a.hue},100%,75%,${q*.7})`;x.lineWidth=2;x.setLineDash([6,6]);x.beginPath();x.moveTo(a.x1,a.y1);x.lineTo(a.x2,a.y2);x.stroke();x.setLineDash([]);x.beginPath();x.arc(a.x2,a.y2,8*(2-q),0,6.283);x.stroke()}
  x.restore();
  x.textAlign='center';x.textBaseline='middle';
  for(const f of floats){
    const a=f.life/f.max;x.globalAlpha=Math.min(1,a*1.6);x.fillStyle=`hsl(${f.hue},100%,75%)`;
    x.font='800 '+Math.round(Math.max(13,BR*1.6)*(f.size||1))+'px '+FF;
    x.fillText(f.text,clamp(f.x,FR.x+70,FR.x+FR.w-70),clamp(f.y,FR.y+(f.dr?9:16),FR.y+FR.h-(f.dr?9:16))+(1-a)*(f.dr||-26));
  }
  x.globalAlpha=1;
}
function attractPos(t){const p=(t*.6)%2,u=p<1?p:2-p,e=u*u*(3-2*u);return[FR.x+BR+e*(FR.w-2*BR),FR.y+FR.h/2+Math.sin(t*2.1)*FR.h*.28]}
function drawAttract(x){
  const h=(200+time*12)%360;
  x.save();x.lineCap='round';
  gline(x,FR.x,FR.y,FR.x,FR.y+FR.h,h,.8,3);gline(x,FR.x+FR.w,FR.y,FR.x+FR.w,FR.y+FR.h,h,.8,3);
  x.globalAlpha=.25;x.strokeStyle='#96aaff';x.lineWidth=2;seg(x,FR.x,FR.y,FR.x+FR.w,FR.y);seg(x,FR.x,FR.y+FR.h,FR.x+FR.w,FR.y+FR.h);x.globalAlpha=1;
  x.globalCompositeOperation='lighter';
  for(let k=10;k>=0;k--){const q=attractPos(time-k*.028),a=k?(1-k/11)*.5:1,r=BR*3.6;x.globalAlpha=a;x.drawImage(sprite(h),q[0]-r,q[1]-r,r*2,r*2)}
  x.restore();x.fillStyle='#fff';const b=attractPos(time);x.beginPath();x.arc(b[0],b[1],BR*.7,0,6.283);x.fill();
}
/* ---- tutorial stops (mode 'tut') ----
   The full tutorial (tutFull) has eleven stops, each once per run, numbered in the order they normally come (the n / 11 on screen counts the ones that really happened; k10, the field's four edges, is numbered last but comes first,
   before the first ball nears the line): 1/2/3 the ball is ON the line (tau <= 0.02, v65) on beats
   1, 4 and 8 (touch it / above it / below it); 4 score, 0.4 s after beat 8 was settled; 5 the first meteor is on the field; 6-9 the four items (shield, star, grow, shrink), laid out one at
   a time by tutItem(); 10 the first miss (or, if there was none, 3 beats after the last item) explains life. A stop freezes the game clock, music (cutAll + the backing scheduler
   rewound, like the pause button), ball, meteors, effects and the animation clock; the canvas shows a dimmed screen with a spotlight and an explanation box.
   A touch that answers stop 1/2/3 is settled as a PERFECT hit at once, with the touch's up/down offset (the ball is already on the line). Before such a stop a touch is ignored (tutSoon). */
const TUT_ITEMS=['shield','star','big','small'];
function tutTexts(k){
  if(!tutFull)return k===0?{t:TX('光球觸及亮起的擊球線時，請點擊光球。'),s:''}
    :k===1?{t:TX('觸碰光球上方，光球將向下反彈。'),s:'',need:'up'}
    :{t:TX('觸碰光球下方，光球將向上反彈。'),s:'',need:'down'};
  const UD=TX('觸碰光球上方時，光球將向下反彈；觸碰下方時，光球將向上反彈。');
  return k===10?{t:TX('左右兩側的亮線為擊球線。光球觸及擊球線的瞬間，請點擊光球。'),s:TX('上下兩側為牆面，光球觸及後將反彈。'),btn:1}
    :k===0?{t:TX('光球觸及亮起的擊球線時，外圈將收縮至光球上，該瞬間即為節拍。'),s:TX('現在，請點擊光球。')}
    :k===1?{t:UD,s:TX('本拍請觸碰光球上方。'),need:'up'}
    :k===2?{t:UD,s:TX('本拍請觸碰光球下方。'),need:'down'}
    :k===3?{t:TX('判定越精準、球速越快、連擊越長，得分越高。'),s:'',btn:1}
    :k===4?{t:TX('光球撞擊隕石時將依入射角反彈；若將彈回，則從隕石另一側以相同角度彈出，並準時觸及擊球線。'),s:TX('距離節拍過近時，光球將直接穿過隕石。'),btn:1}
    :k===5?{t:TX('護盾：光球穿過即可取得，可抵銷一次失誤，並可累積。'),s:TX('持有護盾時，光球外圍將顯示一圈光環。'),btn:1}
    :k===6?{t:TX('星星：光球穿過即可取得，其後 8 秒內得分加倍。'),s:'',btn:1}
    :k===7?{t:TX('放大：光球穿過即可取得，其後 9 秒內點擊範圍擴大，較易觸碰。'),s:'',btn:1}
    :k===8?{t:TX('縮小：光球穿過即可取得，其後 9 秒內點擊範圍縮小，觸碰須更加精準。'),s:TX('入門與簡單難度不出現縮小道具。'),btn:1}
    :{t:TX('失誤將扣除生命值，生命值歸零即挑戰失敗；擊中可回復生命值。'),s:TX('入門至普通：完美 +2、極佳 +1、良好 +1；困難：良好不回復；專家：僅完美 +1。難度越高，失誤扣除的生命值越多。教學期間不扣除生命值。'),btn:1};
}
function tutStart(k,b,o){
  tutDn[k]=1;tutN++;tutLast=resolved;if(k===9)tutMiss=false;
  cutAll();freezeG=GB();
  const t=offset+(freezeG-LEADIN)*SPD;bi=bkList.findIndex(n=>n[0]/100>=t-.01);if(bi<0)bi=bkList.length;
  paused=true;resumeCD=0;runPaused=true;
  softSuspend();
  tutHold={k,n:tutN,b,o:o||null,menu:false,t0:performance.now(),err:0,tp:null,btn:null};
  return true;
}
function tutGo(){   // the stop is answered: one beat of count-in (the game clock is still frozen), then play goes on
  tutHold=null;resumeCD=.5;
  unlockAudio();acResume();
}
// lays the next tutorial item on the ball's own way: right after a beat is settled the ball has a whole beat ahead, so the item goes where the
// ball will be about half way (ballAt follows the top and bottom walls), away from the line, the walls and every meteor: it is always eaten
function tutItem(b,tau){
  if(tutIt>=4||!tutDn[4]||items.length||bumps.length||resolved<tutLast+3||tau<1.3||b.laps||b.away||b.ti<0)return;
  for(const m of[[.18,.3],[.08,.25],[0,.2]])   // the ball can be running along a wall: then the margins give way rather than the item
    for(const f of[.5,.46,.54,.42,.58,.38,.62]){
      const p=ballAt(b,tau*f);
      if(p.y<FR.y+FR.h*m[0]||p.y>FR.y+FR.h*(1-m[0])||p.x<FR.x+FR.w*m[1]||p.x>FR.x+FR.w*(1-m[1]))continue;
      items.push({x:p.x,y:p.y,type:TUT_ITEMS[tutIt],age:0,life:999,tut:tutIt,tb:resolved});tutIt++;return;
    }
}
const tutSoon=b=>{const k=tutAt().indexOf(b.ti);return k>=0&&!tutDn[k]};   // a beat that has a stop of its own and has not stopped yet: a touch before the ball is on the line must not settle it
function tutCheck(){   // called every sub-step while playing the tutorial; true = a stop has just begun
  const b=balls[0];if(!b)return false;
  const Gn=GB();
  if(b.ti<0)return false;
  for(let i=items.length-1;i>=0;i--){const it=items[i];if(it.tut!=null&&resolved>it.tb){items.splice(i,1);tutIt=it.tut}}   // an item the ball went past without eating (a miss changed its way): laid out again
  const tau=tT(b.ti)-Gn;
  if(tutFull&&!tutDn[10]&&b.ti===0&&tau>.3)return tutStart(10,b);   // first of all, before the first ball nears the line: the field's four edges
  if(tau<=.02){   // the ball is on the line (v65). The sub-steps are at most 1/120 s long, so tau cannot jump over this; the clock stops where it stands
    const k=tutAt().indexOf(b.ti);if(k>=0&&!tutDn[k])return tutStart(k,b);
  }
  if(!tutFull)return false;   // the short one ends here: meteors, items and life are explained the first time they come up (tipOnce)
  if(tau>.8){
    if(!tutDn[3]&&tutDn[2]&&tutHitAt>0&&Gn-tutHitAt>=.4)return tutStart(3,b);
    if(!tutDn[4]){const o=bumps.find(o=>o.age>=.6&&bumpH(o)>=o.Rm*.9);if(o)return tutStart(4,b,o)}
    for(const it of items)if(it.tut!=null&&!tutDn[5+it.tut]&&it.age>=.3&&(it.x-b.x)*b.dx>0)return tutStart(5+it.tut,b,it);
    if(!tutDn[9]&&(tutMiss||(tutDn[8]&&resolved>=tutLast+3)||resolved>=TUTN-4))return tutStart(9,b);   // the life step never goes missing: at the latest 4 beats before the end
  }
  tutItem(b,tau);
  return false;
}
function tutTap(x,y,e){
  const h=tutHold,T=tutTexts(h.k);
  if(T.btn){if(h.btn&&x>=h.btn.x&&x<=h.btn.x+h.btn.w&&y>=h.btn.y&&y<=h.btn.y+h.btn.h)tutGo();return}
  const b=h.b,R=HRe(),off=clamp((b.y-y)/R,-1,1);   // off>0: touched above the ball (it goes down), off<0: below it (it goes up)
  let ok=Math.hypot(b.x-x,b.y-y)<=R;
  if(ok&&T.need==='up')ok=off>.12;else if(ok&&T.need==='down')ok=off<-.12;
  if(!ok){h.err=performance.now()+1400;h.tp={x,y,t:performance.now()};return}
  tutE=0;try{bounce(b,b.x,b.y-off*R)}finally{tutE=null}   // settled as a PERFECT hit now: the ball is already on the line
  rings.push({x,y,r0:6,life:.3,max:.3,hue:hueNow(),w:1.5});
  tutGo();
}
document.addEventListener('keydown',e=>{if(tutOn()&&tutTexts(tutHold.k).btn&&(e.key==='Enter'||e.key===' ')){e.preventDefault();tutGo()}});
function tutWrap(x,s,mw){
  const out=[];let cur='';
  for(const tk of s.match(/[A-Za-z0-9'’.,:;!?+%\/-]+\s*|\s+|[^\sA-Za-z0-9]/g)||[]){
    if(cur&&x.measureText(cur+tk).width>mw&&!'，。、；：！？）」』,.;:!?)'.includes(tk.trim())){out.push(cur.trimEnd());cur=tk.trimStart()}else cur+=tk}
  if(cur)out.push(cur.trimEnd());return out;
}
// the box goes where it covers the spotlight least (then where it has to be pushed least); pref = sides to try first
function tutPlace(bw,bh,r,pref){
  const M=10,sa=SA,gap=14,top=FR.y+4,bot=H-M-24,cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,lo=M+sa.l,hi=Math.max(lo,W-M-sa.r-bw);   // the box stays out of the notch / island sides
  const C={L:[r.x0-gap-bw,cy-bh/2],R:[r.x1+gap,cy-bh/2],U:[cx-bw/2,r.y0-gap-bh],D:[cx-bw/2,r.y1+gap]};
  let best=[lo,top],bo=1e18;
  for(const k of pref){
    const px=C[k][0],py=C[k][1],qx=clamp(px,lo,hi),qy=clamp(py,top,Math.max(top,bot-bh));
    const ov=Math.max(0,Math.min(qx+bw,r.x1)-Math.max(qx,r.x0))*Math.max(0,Math.min(qy+bh,r.y1)-Math.max(qy,r.y0));
    const sc=ov*1000+Math.abs(qx-px)+Math.abs(qy-py);
    if(sc<bo){bo=sc;best=[qx,qy]}
  }
  return best;
}
function tutPill(x,px,py,text,hot){   // hot: true = gold, 2 = cyan (a line), else dim
  x.font='700 14px '+FF;const w=x.measureText(text).width+18,sa=SA;px=clamp(px,sa.l+6+w/2,Math.max(sa.l+6+w/2,W-sa.r-6-w/2));
  rr(x,px-w/2,py-12,w,24,12);x.fillStyle=hot===2?'rgba(110,231,255,.96)':hot?'rgba(255,211,107,.95)':'rgba(30,36,80,.9)';x.fill();
  x.lineWidth=1.5;x.strokeStyle=hot===2?'#d8f8ff':hot?'#fff3c4':'rgba(150,170,255,.5)';x.stroke();
  x.fillStyle=hot===2?'#08223a':hot?'#241a00':'#aab4e0';x.textAlign='center';x.textBaseline='middle';x.fillText(text,px,py+.5);
  return [px-w/2,py-12,px+w/2,py+12];
}
function tutFinger(x,tx,ty,now,mr){mr=mr||43;   // v65: a gold halo at the touch point: a small dot and three rings growing outwards and fading, one cycle 1.2 s, for as long as the stop lasts
  x.save();x.globalCompositeOperation='source-over';
  for(let i=0;i<3;i++){const p=((now/1200)+i/3)%1,r=7+p*(mr-7),a=(1-p)*(1-p*.3);
    x.lineWidth=5;x.strokeStyle='rgba(30,18,0,'+(.45*a)+')';x.beginPath();x.arc(tx,ty,r,0,6.2832);x.stroke();   // a dark edge keeps it readable on a bright ball
    x.lineWidth=2.6;x.strokeStyle='rgba(255,211,107,'+(.95*a)+')';x.beginPath();x.arc(tx,ty,r,0,6.2832);x.stroke()}
  x.fillStyle='rgba(255,211,107,.85)';x.strokeStyle='rgba(30,18,0,.6)';x.lineWidth=2;x.beginPath();x.arc(tx,ty,4.5,0,6.2832);x.fill();x.stroke();
  x.restore();
}
function tutField(x,pul){   // stop 10: the two hitting lines glow with a label, the two walls are dashed with a label
  x.save();x.lineCap='round';
  gline(x,FR.x,FR.y,FR.x,FR.y+FR.h,190,1,4+pul*2);gline(x,FR.x+FR.w,FR.y,FR.x+FR.w,FR.y+FR.h,190,1,4+pul*2);
  x.setLineDash([8,6]);x.lineWidth=2;x.strokeStyle='rgba(170,180,240,.8)';seg(x,FR.x,FR.y,FR.x+FR.w,FR.y);seg(x,FR.x,FR.y+FR.h,FR.x+FR.w,FR.y+FR.h);x.setLineDash([]);
  x.restore();
}
// v65 fix3: the labels of stop 10 (the two hit lines, the two walls). They sit at their usual place and move out of the way when the explanation box would cover them:
// a wall label slides sideways, a hit-line label moves up or down past the box
function tutK10Pills(x,box){const h=tutHold;h.wp=[];h.lp=[];
  const hit=(a,b)=>box&&box[1]<b[3]&&box[1]+box[3]>b[1]&&box[0]<b[2]&&box[0]+box[2]>b[0];
  x.font='700 14px '+FF;
  {const t=TX('擊球線'),w=x.measureText(t).width+18,cy=FR.y+FR.h/2;
    for(const px of [FR.x+12+w/2,FR.x+FR.w-12-w/2]){let py=cy;
      if(hit(0,[px-w/2,py-12,px+w/2,py+12])){
        const up=box[1]-6-12,dn=box[1]+box[3]+6+12;
        if(up>=FR.y+14)py=up;else if(dn<=FR.y+FR.h-14)py=dn}
      h.lp.push(tutPill(x,px,py,t,2))}}
  {const t=TX('牆面（反彈）'),w=x.measureText(t).width+18;
    for(const py of [FR.y+20,FR.y+FR.h-20]){
      let px=FR.x+FR.w/2;
      if(hit(0,[px-w/2-4,py-14,px+w/2+4,py+14])){
        const l0=FR.x+12,l1=box[0]-6,r0=box[0]+box[2]+6,r1=FR.x+FR.w-12,lw=l1-l0,rw=r1-r0;
        if(Math.max(lw,rw)>=w)px=lw>=rw?(l0+l1)/2:(r0+r1)/2}
      h.wp.push(tutPill(x,px,py,t,0))}}
}
function drawTutHold(x){
  const h=tutHold,b=h.b,T=tutTexts(h.k),now=performance.now(),pul=.5+.5*Math.sin(now/240),R=HRe();
  x.save();x.textAlign='center';x.textBaseline='alphabetic';
  // spotlight shape: a circle (ball / meteor) or a rounded rectangle (the life bar)
  let sp;
  if(h.k===10)sp={x:FR.x,y:FR.y,w:FR.w,h:FR.h,fld:1};   // the whole field
  else if(h.k<3)sp={c:1,x:b.x,y:b.y,r:R*1.08};
  else if(h.k===4)sp={c:1,x:h.o.x,y:h.o.y,r:h.o.Rm*1.5+8};
  else if(h.k>=5&&h.k<=8)sp={c:1,x:h.o.x,y:h.o.y,r:40};
  else{const el=$(h.k===3?'#score':'#lifeW'),q=el?el.getBoundingClientRect():null,pd=h.k===3?8:4;
    sp=q&&q.width>0?{x:q.left-pd,y:q.top-pd,w:q.width+pd*2,h:q.height+pd*2}:{x:W-190,y:6,w:176,h:30};}
  const box=sp.c?{x0:sp.x-sp.r,y0:sp.y-sp.r,x1:sp.x+sp.r,y1:sp.y+sp.r}:{x0:sp.x,y0:sp.y,x1:sp.x+sp.w,y1:sp.y+sp.h};
  x.fillStyle='rgba(4,5,13,.76)';x.beginPath();x.rect(0,0,W,H);
  if(sp.c){x.moveTo(sp.x+sp.r,sp.y);x.arc(sp.x,sp.y,sp.r,0,6.2832)}
  else{const r=10,X=sp.x,Y=sp.y,w=sp.w,hh=sp.h;x.moveTo(X+r,Y);x.arcTo(X+w,Y,X+w,Y+hh,r);x.arcTo(X+w,Y+hh,X,Y+hh,r);x.arcTo(X,Y+hh,X,Y,r);x.arcTo(X,Y,X+w,Y,r);x.closePath()}
  x.fill('evenodd');
  // spotlight rim
  x.lineWidth=2.5;x.strokeStyle='rgba(255,211,107,'+(.45+.35*pul)+')';
  if(sp.fld)tutField(x,pul);
  else if(sp.c){x.beginPath();x.arc(sp.x,sp.y,sp.r,0,6.2832);x.stroke()}else{rr(x,sp.x,sp.y,sp.w,sp.h,10);x.stroke()}
  // touch zones around the ball
  if(h.k<3){
    if(T.need){   // upper half = ball goes down, lower half = ball goes up
      const up=T.need==='up';
      x.beginPath();x.arc(b.x,b.y,R,Math.PI,2*Math.PI);x.closePath();x.fillStyle=up?'rgba(255,211,107,'+(.16+.1*pul)+')':'rgba(150,170,255,.06)';x.fill();
      x.beginPath();x.arc(b.x,b.y,R,0,Math.PI);x.closePath();x.fillStyle=!up?'rgba(255,211,107,'+(.16+.1*pul)+')':'rgba(150,170,255,.06)';x.fill();
      x.setLineDash([5,6]);x.lineWidth=1.5;x.strokeStyle='rgba(255,255,255,.5)';x.beginPath();x.moveTo(b.x-R,b.y);x.lineTo(b.x+R,b.y);x.stroke();
      x.beginPath();x.arc(b.x,b.y,R,0,6.2832);x.stroke();x.setLineDash([]);
    }else{x.setLineDash([5,6]);x.lineWidth=1.5;x.strokeStyle='rgba(255,255,255,.55)';x.beginPath();x.arc(b.x,b.y,R,0,6.2832);x.stroke();x.setLineDash([])}
    const ty=T.need==='up'?b.y-R*.45:T.need==='down'?b.y+R*.45:b.y,mr=T.need?Math.max(16,R*.39-13):43;
    tutFinger(x,b.x,ty,now-h.t0,mr);
    if(T.need){   // v65 fix3: a label is at least 4px clear of the outermost ring of the halo and never on the ball; near the top / bottom wall it moves to the side of the ball, towards the inside of the field
      const up=T.need==='up',Ro=mr+2.5+4.5,hy=up?ty:b.y-R*.45,hy2=up?b.y+R*.45:ty;   // hy: the upper half's touch point, hy2: the lower half's
      const lab=(txt,hot,dn)=>{const ay=dn?hy2:hy;x.font='700 14px '+FF;const w=x.measureText(txt).width+18;
        let py=dn?Math.max(ay+Ro+12,b.y+BR+16.5):Math.min(ay-Ro-12,b.y-BR-16.5);
        if(py-12<FR.y+2||py+12>FR.y+FR.h-2){const sx=b.x>FR.x+FR.w/2?-1:1;return tutPill(x,b.x+sx*(Math.max(Ro,BR)+4+w/2),clamp(ay,FR.y+14,FR.y+FR.h-14),txt,hot)}
        return tutPill(x,b.x,py,txt,hot)};
      h.pl=[lab(TX('觸碰此處↓'),up,false),lab(TX('觸碰此處↑'),!up,true)];h.halo=[b.x,ty,mr+2.5];for(const p of h.pl){box.x0=Math.min(box.x0,p[0]-6);box.y0=Math.min(box.y0,p[1]-6);box.x1=Math.max(box.x1,p[2]+6);box.y1=Math.max(box.y1,p[3]+6)}}   // the explanation box keeps clear of the labels too

  }
  if(h.tp){const k=(now-h.tp.t)/450;if(k<1){x.strokeStyle='rgba(255,140,140,'+(.9*(1-k))+')';x.lineWidth=3;x.beginPath();x.arc(h.tp.x,h.tp.y,8+k*26,0,6.2832);x.stroke()}}
  // explanation box
  const sa=SA;let bw=Math.min(h.k===4?330:390,W-20-sa.l-sa.r),K10=null;
  if(h.k===10){   // the box sits beside the ball (the side with room), else above / below it; never over the ball or its ring
    x.font='700 14px '+FF;const pw=x.measureText(TX('擊球線')).width+18+24,L=Math.max(FR.x+pw,sa.l+10),Rr=Math.min(FR.x+FR.w-pw,W-sa.r-10),gap=Math.max(BR*3+12,HR*2.5+4);   // clear of the ball and its static outer ring   // clear of the ball and its touch zone
    K10={L,Rr,gap,g0:gap,lw:b.x-gap-L,rw:Rr-(b.x+gap)}}
  const pad=14;let fs=1,mw=0,tl=[],sl=[],bh=0;
  const meas=()=>{mw=bw-pad*2;x.font='700 '+16*fs+'px '+FF;tl=tutWrap(x,T.t,mw);x.font=(T.need?'800 ':'400 ')+(T.need?15:14)*fs+'px '+FF;sl=tutWrap(x,T.s,mw);bh=pad+tl.length*22*fs+(sl.length?6+sl.length*20*fs:0)+(T.btn?48:0)+pad-4};
  meas();
  const err=h.k<3&&h.err>now;   // a wrong touch: a red "再試一次" tag shows for a moment
  let pos=null;
  if(K10){const{L,Rr}=K10;   // L / Rr: the free width between the two hit-line labels
    // keep clear of the ball and its static outer ring; if even the smallest text does not fit, keep clear of the ball and its touch zone only
    for(const gap of [K10.gap,Math.max(BR*3+12,HR+6)]){K10.gap=gap;const tight=gap!==K10.g0,L=tight?Math.max(FR.x+8,sa.l+10):K10.L,Rr=tight?Math.min(FR.x+FR.w-8,W-sa.r-10):K10.Rr,lw=b.x-gap-L,rw=Rr-(b.x+gap);   // the tight round may sit close to the hit lines (their labels move out of its way)
      for(const f of tight?[1,.92,.86,.78,.72]:[1,.92,.86]){fs=f;   // the first round keeps the small text at 12px or more (14 x .86); only the second (touch zone clear, outer ring covered) may go down to 10px
        for(const side of (rw>=lw?[1,-1]:[-1,1])){const av=side>0?rw:lw;if(av>=150){bw=Math.min(340,av);meas();if(bh<=FR.h-(tight?60:12)){pos=[side>0?b.x+gap:b.x-gap-bw,FR.y+FR.h/2-bh/2];break}}}
        if(pos)break;
        bw=Math.min(340,Rr-L);meas();const up=b.y-gap-FR.y-8,dn=FR.y+FR.h-8-(b.y+gap),ax=(L+Rr)/2-bw/2;
        if(bh<=up||bh<=dn){pos=[ax,(bh<=up&&(up>=dn||bh>dn))?b.y-gap-bh:b.y+gap];break}}
      if(pos)break}
    if(!pos){fs=.72;bw=Math.min(340,Rr-L);meas();pos=[(L+Rr)/2-bw/2,b.y-K10.gap-bh]}   // last resort: above the ball, but always inside the field
    pos[1]=clamp(pos[1],FR.y+4,Math.max(FR.y+4,FR.y+FR.h-4-bh));pos[0]=clamp(pos[0],sa.l+10,Math.max(sa.l+10,W-sa.r-10-bw))}
  if(!pos)pos=tutPlace(bw,bh,box,sp.c&&sp.x>W/2?['L','R','U','D']:sp.c?['R','L','D','U']:['D','L','R','U']);
  h.box=[pos[0],pos[1],bw,bh];   // for the overlap check in tests
  if(K10)tutK10Pills(x,h.box);
  if(K10&&PBT_ON){const nx=Math.max(pos[0],Math.min(b.x,pos[0]+bw)),ny=Math.max(pos[1],Math.min(b.y,pos[1]+bh)),d=Math.hypot(b.x-nx,b.y-ny);h.k10d=d;h.k10ok=d>=K10.gap-1;h.k10ring=d>=HR*2.5-1}   // test hook: the box must stay out of the ball + outer ring (read via __pb)
  let bx=pos[0],by=pos[1];if(err)bx+=Math.sin(now/28)*4*Math.max(0,(h.err-now)/1400);
  rr(x,bx,by,bw,bh,14);x.fillStyle='rgba(14,18,48,.97)';x.fill();x.lineWidth=1.5;x.strokeStyle='rgba(255,211,107,.6)';x.stroke();
  x.textAlign='left';x.textBaseline='alphabetic';let ly=by+pad+16*fs;
  x.font='700 '+16*fs+'px '+FF;x.fillStyle='#e8ecff';for(const l of tl){x.fillText(l,bx+pad,ly);ly+=22*fs}
  if(sl.length)ly+=4;
  x.font=(T.need?'800 ':'400 ')+(T.need?15:14)*fs+'px '+FF;x.fillStyle=T.need?'#ffd36b':'#aab4e0';
  for(const l of sl){x.fillText(l,bx+pad,ly);ly+=20*fs}
  if(err){x.font='800 15px '+FF;const ew=x.measureText(TX('請再試一次')).width+28,ex=bx+bw/2,ey=Math.max(16,by-20);   // a red tag on the box's top edge
    rr(x,ex-ew/2,ey-14,ew,28,14);x.fillStyle='#ff6b6b';x.fill();x.fillStyle='#2a0505';x.textAlign='center';x.textBaseline='middle';x.fillText(TX('請再試一次'),ex,ey+.5);x.textAlign='left';x.textBaseline='alphabetic'}
  if(T.btn){const bwd=Math.min(130,mw),bxx=bx+bw-pad-bwd,byy=by+bh-pad-38+4;h.btn={x:bxx,y:byy,w:bwd,h:38};
    rr(x,bxx,byy,bwd,38,19);x.fillStyle='#ffd36b';x.fill();x.fillStyle='#241a00';x.font='800 16px '+FF;x.textAlign='center';x.textBaseline='middle';x.fillText(TX('確定'),bxx+bwd/2,byy+19.5)}
  else h.btn=null;
  x.textAlign='right';x.textBaseline='alphabetic';x.font='700 14px '+FF;x.fillStyle='rgba(232,236,255,.85)';{const cw=62,cx0=W-14-sa.r-cw,cy0=H-10-sa.b-16;   // the n / 11 counter moves to the left corner when the spotlight circle would sit on it
    const hit=sp.c&&Math.hypot(sp.x-Math.max(cx0,Math.min(sp.x,cx0+cw)),sp.y-Math.max(cy0,Math.min(sp.y,cy0+18)))<sp.r+6;
    const tx0=hit?14+sa.l:W-14-sa.r,tw=x.measureText(h.n+' / '+(tutFull?11:3)).width;   // a dark chip under the number, so the wall's dashed line does not run through it (U-15)
    x.save();rr(x,hit?tx0-6:tx0-tw-6,H-10-sa.b-16,tw+12,22,8);x.fillStyle='rgba(5,6,16,.82)';x.fill();x.restore();x.fillStyle='rgba(232,236,255,.85)';
    if(hit){x.textAlign='left';x.fillText(h.n+' / '+(tutFull?11:3),tx0,H-10-sa.b)}else x.fillText(h.n+' / '+(tutFull?11:3),tx0,H-10-sa.b)}
  x.restore();
}
/* ================= the music leaves a sky (1.1.7) =================
   Every beat that is hit leaves one small, still dot of light behind the field: left to right with the song, high notes above the field, low notes below it. When the last beat has gone by,
   the dots gather into the song's star and its constellation lights up; the result card opens after that.
   Never in the way: painted on the lowest layer, never gold and never star-shaped (that is the ×2 item), away from the two hit lines, no beat-synchronous brightness, one canvas that is only added to.
   Nothing here touches timing, hits, score or the run's dice. Off with reduced effects, in the tutorial, in races and while watching. ---- */
function sdOn(){return!SET.lowFx&&!SP.on&&(mode==='normal'||mode==='try')}
function sdReset(){SDT=[];sdK='';sdN=0;GA=null;gaW=0;sdLo=127;sdHi=0;for(const t of tg){const p=melList[t.mi]?melList[t.mi][2]:60;sdLo=Math.min(sdLo,p);sdHi=Math.max(sdHi,p)}}
function sdH(i,k){const v=Math.sin((i+1)*127.1+k*311.7)*43758.5453;return v-Math.floor(v)}   // a fixed value 0..1 per beat, so a dot keeps its place when the screen is laid out again
function sdPos(ti){
  const F=FR,g=BR*4.5,u=tg.length>1?ti/(tg.length-1):.5,m=melList[tg[ti].mi],p=sdHi>sdLo&&m?(m[2]-sdLo)/(sdHi-sdLo):.5,a=sdH(ti,1),b=sdH(ti,2),c=sdH(ti,7);
  let x=W*(.02+.96*u)+(a-.5)*W*.12;
  if(sdH(ti,8)<.34){const l=F.x-g,r=W-F.x-F.w-g;x=sdH(ti,9)*(l+r);x=x<l?x:F.x+F.w+g+x-l}   // a third of them stand left and right of the field
  for(const l of[F.x,F.x+F.w])if(Math.abs(x-l)<g)x=l+(l===F.x?-1:1)*(g+a*BR*2);   // off the hit lines, outwards
  if(x<F.x||x>F.x+F.w)return[clamp(x,3,W-3),H*(.05+.9*(1-clamp(p*.6+c*.4,0,1)))];   // beside the field
  if(b<.2&&x>F.x+F.w*.28&&x<F.x+F.w*.72)return[x,F.y+F.h*(.12+.76*(1-p))+(c-.5)*F.h*.1];   // a few in the middle of the field, dimmed by its glass
  const top=Math.max(8,F.y-10),bot=Math.max(8,H-F.y-F.h-12);
  return p+(c-.5)*.6>=.5?[x,3+b*top]:[x,F.y+F.h+8+b*bot];
}
const SD_C=['#dbe6ff','#bcd0ff','#d9ccff'];
function sdDot(c,ti,al){const q=sdPos(ti);c.globalAlpha=al*(.4+.25*sdH(ti,4));c.fillStyle=SD_C[ti%3];c.beginPath();c.arc(q[0],q[1],.9+sdH(ti,3)*.9,0,6.283);c.fill()}
function drawSD(x){
  if(!SDT.length||GA||!sdOn()||st==='home'||st==='menu')return;
  const k=W+'x'+H+'/'+dpr+'/'+FR.x+','+FR.y+','+FR.w+','+FR.h;
  if(k!==sdK){sdK=k;sdN=0;if(!sdC)sdC=document.createElement('canvas');sdC.width=Math.round(W*dpr);sdC.height=Math.round(H*dpr)}
  if(sdN<SDT.length&&time-SDT[sdN][1]>=.7){const c=sdC.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);while(sdN<SDT.length&&time-SDT[sdN][1]>=.7)sdDot(c,SDT[sdN++][0],1)}
  if(sdN)x.drawImage(sdC,0,0,W,H);
  for(let i=sdN;i<SDT.length;i++)sdDot(x,SDT[i][0],clamp((time-SDT[i][1])/.7,0,1));   // the newest ones come up slowly
  x.globalAlpha=1;
}
const fullCb=()=>!runFrom&&tg.length>0&&maxCombo>=tg.length;
function gaStart(){
  if(GA||mode!=='normal'||!SDT.length||!sdOn())return;
  const fc=fullCb(),cx=FR.x+FR.w/2,cy=FR.y+FR.h*(fc?.6:.5),C=CHT?null:CON_OF[si],c=C?CONS[C[0]]:null,S0=c?SKY_SHAPE[c.sky]:null;let con=null,tx=cx,ty=cy;   // CHT: a challenge on a locked song lights nothing in the sky: one star, no constellation
  if(S0){   // the same figure as in the sky (skyBuild): north up, east to the left, songs on its stars in play order, brightest first
    const S=S0.map(a=>a.slice()),ra=S.map(a=>a[0]);if(Math.max(...ra)-Math.min(...ra)>12)S.forEach(a=>{if(a[0]<12)a[0]+=24});
    const cd=Math.cos(S.reduce((t,a)=>t+a[1],0)/S.length*Math.PI/180),P=S.map(a=>({x:-a[0]*15*cd,y:-a[1],m:a[2],i:-1})),xs=P.map(p=>p.x),ys=P.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    const k=Math.min(FR.w*.5/Math.max(.01,x1-x0),FR.h*(fc?.5:.62)/Math.max(.01,y1-y0));
    P.forEach(p=>{p.x=cx+(p.x-(x0+x1)/2)*k;p.y=cy+(p.y-(y0+y1)/2)*k});
    [...P].sort((a,b)=>a.m-b.m).slice(0,c.ii.length).forEach((p,j)=>{p.i=c.ii[j]});
    const me=P.find(p=>p.i===si);
    if(me){P.forEach(p=>{p.v=p.i>=0?starOf(p.i):null});con={P,me,E:(SKY_LINE[c.sky]||[]).map(([a,b])=>[P[a],P[b]]).filter(e=>e[0]&&e[1]),done:c.ii.every(i=>i===si||starOf(i).lit)};tx=me.x;ty=me.y}
  }
  const v=starOf(si),N=Math.max(1,tg.length-runFrom),rk=RANKS.indexOf(rankOf(bpOf(tierCount,N),missCount,tierCount[2],tierCount[3]));
  GA={t:0,T:fc?2.5:1.9,x:tx,y:ty,fc,con,rk:CHT?rk:Math.max(rk,v.r),d:CHT?LVL[di]:Math.max(LVL[di],v.d),pts:SDT.map(s=>{const q=sdPos(s[0]);return[q[0],q[1],sdH(s[0],5)*.3,(sdH(s[0],6)-.5)*FR.h*.5]})};
}
function drawGA(x){
  const g=GA,t=g.t,co=g.con;
  x.save();x.fillStyle='rgba(4,6,20,'+(.92*easeOut(clamp(t/.4,0,1))-.42*clamp((t-.4)/.6,0,1)).toFixed(3)+')';   // dark enough to let the balls go, then the sky comes back
  x.fillRect(-20,-20,W+40,H+40);
  const f=clamp((t-.3)/.5,0,1);
  if(co&&f>0){
    const l=clamp((t-1.05)/.4,0,1);
    x.lineCap='round';x.lineWidth=1.2;x.strokeStyle=co.done?'rgba(255,211,107,'+(.16*f+.34*l).toFixed(3)+')':'rgba(190,206,255,'+(.2*f).toFixed(3)+')';
    x.beginPath();for(const[a,b]of co.E){x.moveTo(a.x,a.y);x.lineTo(b.x,b.y)}x.stroke();
    for(const p of co.P){if(p===co.me)continue;
      if(p.v&&p.v.lit){const R=BR*1.5;x.globalAlpha=f*.8;x.drawImage(skySpr('g',SKY_C[p.v.d],.3),p.x-R,p.y-R,R*2,R*2);x.globalAlpha=f;x.fillStyle='#fff';x.beginPath();x.arc(p.x,p.y,BR*.2,0,6.283);x.fill()}
      else{x.globalAlpha=f*.55;x.fillStyle='#dfe6ff';x.beginPath();x.arc(p.x,p.y,BR*.17,0,6.283);x.fill()}}
    x.globalAlpha=1;
  }
  // the dots on their way: one path, one fill
  const dx=g.x,dy=g.y;let n=0;x.fillStyle='rgba(222,232,255,'+(.45+.45*clamp(t/.35,0,1)).toFixed(3)+')';x.beginPath();
  for(const p of g.pts){const k=clamp((t-p[2])/.8,0,1);if(k>=1){n++;continue}
    const e=k*k*(3-2*k),vx=dx-p[0],vy=dy-p[1],L=Math.hypot(vx,vy)||1,s=Math.sin(Math.PI*k)*p[3],px=p[0]+vx*e-vy/L*s,py=p[1]+vy*e+vx/L*s,r=1.1+.7*k;x.moveTo(px+r,py);x.arc(px,py,r,0,6.283)}
  x.fill();
  const u=n/g.pts.length;   // the star grows with every dot that arrives, swells once when the last one is in, then rests
  if(u>0){const z=clamp((t-1.1)/.5,0,1),r=BR*(.35+.65*u)*(1+(t>=1.1?.55*(1-z)*(1-z):0));skyStarB3(x,g.x,g.y,r,g.rk,SKY_C[g.d],.5+.5*u,3,t*1000,true);x.globalAlpha=1;
    if(t>=1.1&&z<1){x.globalCompositeOperation='lighter';x.strokeStyle='rgba(200,216,255,'+(.5*(1-z)).toFixed(3)+')';x.lineWidth=2*(1-z)+.4;x.beginPath();x.arc(g.x,g.y,BR*(1.5+8*easeOut(z)),0,6.283);x.stroke();x.globalCompositeOperation='source-over'}}
  if(g.fc){   // every beat in one combo
    const a=clamp((t-.1)/.18,0,1),fs=Math.round(clamp(FR.h*.15,26,60)),z=1+.35*Math.pow(1-clamp((t-.1)/.3,0,1),3),y=FR.y+FR.h*.16,s=TX('全連擊');
    x.save();x.globalAlpha=a;x.translate(FR.x+FR.w/2,y);x.scale(z,z);x.font='800 '+fs+'px '+FF;x.textAlign='center';x.textBaseline='middle';
    const w=x.measureText(s).width,sw=-w+(w*2.4)*clamp((t-.45)/.8,0,1),gr=x.createLinearGradient(-w/2,0,w/2,0),q=clamp((sw+w/2)/w,0,1);
    gr.addColorStop(0,'#ffd98a');gr.addColorStop(clamp(q-.18,0,1),'#ffd98a');gr.addColorStop(q,q>0&&q<1?'#fff':'#ffd98a');gr.addColorStop(clamp(q+.18,0,1),'#ffd98a');gr.addColorStop(1,'#ffd98a');
    x.fillStyle=gr;x.fillText(s,0,0,FR.w*.9);x.restore();
  }
  x.restore();
}
/* ---- the combo in the middle of the field: a large, faint number under everything that moves, from 10 on; at 25, 50, 100 and every further hundred it lights up for about a second ---- */
function cbReset(){cbL=0;cbN=0;cbT=-9;cbO=-9;cbM=null}
function cbNow(){return SP.on?SP.c|0:combo}
function drawCombo(x){
  if(mode==='tut'||(st!=='play'&&!SP.on)||GA)return;
  const c=cbNow(),low=SET.lowFx;
  if(c!==cbL){
    if(c>cbL){cbT=time;const m=c>=100&&Math.floor(c/100)>Math.floor(cbL/100)?Math.floor(c/100)*100:cbL<50&&c>=50?50:cbL<25&&c>=25?25:0;if(m&&(cbL>0||c===m))cbM={n:m,t:time}}
    else{if(cbL>=CB_MIN){cbN=cbL;cbO=time}cbM=null}
    cbL=c}
  const off=c<CB_MIN?1-(time-cbO)/.3:1;if(off<=0||c<CB_MIN&&!cbN)return;
  const n=c<CB_MIN?cbN:c,T=BFX.TIERS[BFX.tier(n)],hu=T.h,col=T.s&&hu>=0?`hsl(${hu},85%,80%)`:'#e8efff',cx=FR.x+FR.w/2,cy=FR.y+FR.h*.47,fs=Math.round(FR.h*.44);
  const u=cbM?(time-cbM.t)/1.1:1;if(cbM&&u>=1)cbM=null;
  const big=cbM?(cbM.n>=100?1:cbM.n>=50?.8:.6):0,env=cbM?(u<.1?u/.1:Math.pow(1-(u-.1)/.9,1.6)):0,pop=low?0:Math.max(0,1-(time-cbT)/.16);
  x.save();x.textAlign='center';x.textBaseline='middle';
  if(cbM&&!low){const r=FR.h*(.18+.5*easeOut(u));x.globalCompositeOperation='lighter';x.globalAlpha=.4*big*(1-u);x.strokeStyle=col;x.lineWidth=1+5*(1-u);
    x.save();x.beginPath();x.rect(FR.x,FR.y,FR.w,FR.h);x.clip();x.beginPath();x.arc(cx,cy,r,0,6.283);x.stroke();if(cbM.n>=100){x.globalAlpha*=.6;x.beginPath();x.arc(cx,cy,r*1.5,0,6.283);x.stroke()}x.restore();x.globalCompositeOperation='source-over'}
  x.globalAlpha=(.12+.36*big*env)*off;x.fillStyle=col;x.translate(cx,cy);const s=1+.05*pop+(low?0:.16*big*env);x.scale(s,s);x.font='800 '+fs+'px '+FF;x.fillText(String(n),0,0,FR.w*.8);
  if(cbM){x.globalAlpha=.85*env;x.font='800 '+Math.round(clamp(FR.h*.075,14,30))+'px '+FF;x.fillText(TX('連擊'),0,-fs*.56)}
  x.restore();
}
function draw(){
  if(SHA&&st==='play')shTick();
  ctx.setTransform(dpr,0,0,dpr,0,0);
  drawBG(ctx);drawSD(ctx);
  ctx.save();
  if(shake>0&&!SET.lowFx)ctx.translate(rand(-shake,shake)*.5,rand(-shake,shake)*.5);
  if(st==='home')drawAttract(ctx);
  else if(st!=='menu'){drawField(ctx);drawCombo(ctx);
    if(!GA||GA.t<.4){drawBumps(ctx);drawItems(ctx);if(SP.on){const c0=combo;combo=SP.c;drawBalls(ctx);combo=c0}else drawBalls(ctx);if(SHA)drawShade(ctx);drawFx(ctx);drawTip(ctx)}   // the gathering has the field to itself once it has darkened
    if(GA)drawGA(ctx)}
  ctx.restore();
  ctx.textAlign='center';ctx.textBaseline='alphabetic';
  const scx=(SA.l+W-SA.r)/2,smw=Math.max(120,W-SA.l-SA.r-24);   // centre and widest line of the free width between the safe areas (notch / island sides)
  if(st==='ready'&&mode==='duel'){const left=Math.max(0,(DU.startAt-duelNow())/1000);const cdTx=TX('{n} 人對戰・即將開始 {sec}',{n:DU.n,sec:Math.ceil(left)}),cdY=FR.y+22;   // v68: the count-in sits near the top of the field on a dark pill (in the middle the balls waiting there drew over the number)
    const ldTx=instLoad.busy?TX('載入樂器音色⋯ {pct}%',{pct:(instLoad.total?Math.round(instLoad.n/instLoad.total*100):0)}):'',cdH=ldTx?38:32,fs1=ldTx?17:22;   // loading: the pill keeps about the same height (two small lines) so it never reaches up into the HUD
    ctx.font='800 '+fs1+'px '+FF;const cdW=Math.min(FR.w-16,smw,ctx.measureText(cdTx).width+28),cdX=FR.x+FR.w/2-cdW/2;
    const hb=($('#hud').getBoundingClientRect().bottom||0)+2;   // never above the HUD's bottom edge
    let cdT=Math.max(hb,FR.y-cdH-4);   // the pill sits over the field's top edge when there is room; otherwise it takes the highest band inside the field that no ball (with its ring) touches
    {const pad=HRe()+10;let y=cdT;for(;y<=FR.y+FR.h-cdH-8;y+=4){if(!balls.some(b=>b.y>y-pad&&b.y<y+cdH+pad&&b.x>cdX-pad&&b.x<cdX+cdW+pad))break}cdT=y>FR.y+FR.h-cdH-8?Math.max(hb,FR.y-cdH-4):y}
    ctx.fillStyle='rgba(3,4,12,.72)';ctx.beginPath();if(ctx.roundRect)ctx.roundRect(cdX,cdT,cdW,cdH,16);else ctx.rect(cdX,cdT,cdW,cdH);ctx.fill();
    ctx.fillStyle='#e8ecff';ctx.fillText(cdTx,FR.x+FR.w/2,cdT+(ldTx?19:22),cdW-16);
    if(ldTx){ctx.fillStyle='#a9b2dc';ctx.font='400 11px '+FF;ctx.fillText(ldTx,FR.x+FR.w/2,cdT+33,cdW-16)}}
  else if(st==='ready'&&instLoad.busy){ctx.fillStyle='#e8ecff';ctx.font='700 19px '+FF;ctx.fillText(TX('載入樂器音色⋯ {pct}%',{pct:(instLoad.total?Math.round(instLoad.n/instLoad.total*100):0)}),scx,FR.y+FR.h/2+BR*6,smw)}
  else if(st==='ready'){ctx.fillStyle='#e8ecff';ctx.font='700 19px '+FF;ctx.fillText(TX('點擊畫面開始（含 3 拍預備）'),scx,FR.y+FR.h/2+BR*6,smw);ctx.fillStyle='#8a93c0';ctx.font='400 13px '+FF;ctx.fillText(TX('光球將於節拍時觸及亮起的擊球線，請於該瞬間點擊光球。'),scx,FR.y+FR.h/2+BR*6+24,smw)}
  if(st==='play'&&G()<LEADIN&&!paused){const n=Math.ceil((LEADIN-G())/.5);if(n<=3&&n>=1){ctx.fillStyle='rgba(232,236,255,.55)';ctx.font='800 '+Math.round(Math.min(FR.h*.3,90))+'px '+FF;ctx.fillText(String(n),scx,FR.y+FR.h*.62)}}
  if(st==='play'&&AC&&AC.state!=='running'&&!paused){ctx.fillStyle='#ffb86b';ctx.font='700 15px '+FF;ctx.fillText(TX('聲音未啟用：請點擊畫面，並確認裝置未開啟靜音。'),FR.x+FR.w/2,FR.y+FR.h-12,Math.max(120,Math.min(smw,FR.w-16)))}   // inside the field, not the whole screen: in a race the standings sit beside it (U-24)
  if(mode==='duel'&&(st==='play'||st==='over'||st==='done'))drawDuel(ctx);
  if(mlBan&&st==='play'&&!GA){const b=mlBan,k=b.t/b.max,fs=Math.round(Math.min(b.up?24:18,FR.h*(b.up?.08:.06))),y=mlBanY(b);   // music layer change
    ctx.globalAlpha=Math.min(1,k*2.5)*(b.up?1:.7);ctx.font=(b.up?'700 ':'400 ')+fs+'px '+FF;
    ctx.fillStyle=b.up?`hsl(${b.hue},100%,80%)`:'#8a93c0';if(b.up&&!SET.lowFx){ctx.shadowColor=`hsl(${b.hue},100%,60%)`;ctx.shadowBlur=14}
    const bx=b.lo?FR.x+FR.w/2:scx;ctx.fillText(b.text,bx,y,smw);ctx.shadowBlur=0;   // under the combo number: in line with it (in a race the field is not in the middle of the screen)
    if(b.tip){ctx.fillStyle='#8a93c0';ctx.font='400 '+Math.round(fs*.55)+'px '+FF;ctx.fillText(b.tip,bx,y+fs*.95,smw)}
    ctx.globalAlpha=1}
  if(tutOn())drawTutHold(ctx);
  else if(paused){ctx.fillStyle='rgba(4,5,13,.6)';ctx.fillRect(0,0,W,H);
    if(resumeCD>0){ctx.fillStyle='#e8ecff';ctx.font='800 '+Math.round(Math.min(FR.h*.3,90))+'px '+FF;ctx.fillText(String(Math.ceil(resumeCD/.5)),scx,FR.y+FR.h*.62)}}
}
let last=performance.now(),lastIdle=0,costEMA=0,fc=0,lastGs=0,lastNow=performance.now(),simG=null;
function frame(now){
  if(now-last<15){requestAnimationFrame(frame);return}                 // cap at ~60 fps (halves work on 120 Hz screens)
  const idle=!SP.on&&((paused&&!resumeCD&&!tutOn())||st==='menu'||(st==='done'&&!(GA&&GA.t<GA.T))||(st==='over'&&exitT<=0&&!floats.length&&!rings.length&&!parts.length));
  if(idle&&now-lastIdle<250){requestAnimationFrame(frame);return}        // menus / end cards: redraw rarely
  if(idle)lastIdle=now;
  const t0=performance.now();
  let dt=Math.min(.05,(now-last)/1000)*ts;last=now;
  // while playing, the ball advances by the music clock's real elapsed time, so a stalled frame never leaves it behind the beat
  let g0=null;
  if(st==='play'&&!paused&&useAC){const g=G();g0=lastGs;dt=clamp(g-lastGs,0,.3);lastGs=g0+dt}else if(st==='play'&&!paused)dt=Math.min(.3,(now-lastNow)/1000)*ts;
  if(!(st==='play'&&!paused&&useAC))lastGs=st==='play'?G():0;lastNow=now;
  try{
    if(fc%60===0&&AC&&AC.state==='running'){const w=performance.now();if(acWatch.t===AC.currentTime&&w-acWatch.w>800)acStale=true;if(acWatch.t!==AC.currentTime)acWatch={t:AC.currentTime,w}}
    if(++fc%30===0){const sz=viewSize();if(sz&&(Math.abs(sz[0]-W)>2||Math.abs(sz[1]-H)>2))layout()}   // missed resize events
    const n=Math.max(1,Math.ceil(dt/(1/120))),h=dt/n;      // sub-steps keep the motion smooth and collisions exact
    for(let i=0;i<n;i++){if(g0!=null)simG=g0+h*(i+1);update(h)}   // each sub-step sees its own point in time
    simG=null;
    if(pbF)pbF();
    if(DU.wn>0)spSend(now);
    draw();
  }catch(e){showErr(e)}                                     // one bad frame must never stop the loop
  costEMA=costEMA*.9+(performance.now()-t0)*.1;
  if(fc%90===0&&costEMA>10&&rscale>1){rscale=Math.max(1,rscale-.25);layout()}   // adaptive resolution if drawing is expensive
  requestAnimationFrame(frame);
}

/* ================= online multiplayer (2-8 players) ================= */
// v2 rooms: server/src/arena.js, protocol in docs/multiplayer-protocol.md. Everyone plays the same song with the same seed
// from the same server-timed start; only scores travel, so network delay never touches the feel of a hit.
// The server address is fixed. A ?duel= override is honoured only on a local dev page and only for a local server,
// so a shared link can never point players at someone else's server.
const DUEL_URL=(()=>{if(location.protocol!=='http:'||!/^(localhost|127\.0\.0\.1)$/.test(location.hostname))return 'https://pingponglight-duel.nick760930.workers.dev';
  try{const q=new URLSearchParams(location.search).get('duel');if(q&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(q))return q}catch(e){}
  return 'http://'+location.hostname+':8787'})();
// Everything from the network is untrusted: escape before HTML, clamp numbers, whitelist enums.
const esc=s=>String(s==null?'':s).replace(/[&<>"'`]/g,c=>'&#'+c.charCodeAt(0)+';');
const emo=s=>COS&&COS.emo?COS.emo(String(s==null?'':s)):esc(s);   // phrase text with 小光 stickers
const dInt=(v,lo,hi)=>{v=Math.floor(Number(v));return Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):lo};
// v65 nickname limit: width units, max NAME_MAX (16). Full-width (Chinese, Japanese, full-width symbols, emoji) = 2, half-width = 1, so 8 CJK or 16 alphanumerics. Same rule as server/src/names.js (cleanName).
const NAME_MAX=16,NAME_WIDE=/[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u231a-\u23ff\u25a0-\u27bf\u2b00-\u2bff]|\p{Extended_Pictographic}/u;
const nameCW0=c=>/[\u200d\ufe0f\u{1f3fb}-\u{1f3ff}\u20e3]/u.test(c)?0:NAME_WIDE.test(c)?2:1,nameCW=c=>{let w=0;for(const d of c.normalize('NFKC'))w+=nameCW0(d);return w};   // NFKC first, so a ligature such as the single-character kabushiki-gaisha sign counts as its four characters
const nameW=s=>Array.from(String(s==null?'':s)).reduce((n,c)=>n+nameCW(c),0);
// v65 fix3: letters are cut at grapheme boundaries (Intl.Segmenter; Array.from where it does not exist), so 1️⃣, 👁️‍🗨️, 👍🏽 and flags are never split
const nameSeg=(()=>{try{return typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null}catch(e){return null}})();
const nameGr=s=>{s=String(s==null?'':s);return nameSeg?Array.from(nameSeg.segment(s),x=>x.segment):Array.from(s)};
// zero-width parts cannot be stacked (same as server/src/names.js clipName): a grapheme of more than 12 code points keeps its first one; a skin tone stays only right after an emoji, a variation selector or keycap mark is not repeated, a grapheme that starts with a zero-width part is dropped
const nameFixG=g=>{g=g.replace(/(?<!\p{Extended_Pictographic})[\u{1f3fb}-\u{1f3ff}]/gu,'').replace(/([\ufe0f\u20e3])\1+/gu,'$1');if(Array.from(g).length>12)g=Array.from(g)[0];const f=Array.from(g)[0]||'';if(!f||/[\u200d\ufe0f\u20e3\u{1f3fb}-\u{1f3ff}]/u.test(f))return['',0];return[g,nameW(g)]};
function nameClip(s,max){max=max||NAME_MAX;let w=0,o='';for(const g0 of nameGr(String(s==null?'':s).slice(0,256))){const[g,cw]=nameFixG(g0);if(!g)continue;if(w+cw>max)break;w+=cw;o+=g}return o}
// live limit on a nickname input: no maxlength (it would cut IME composition); clip on input, and again when composition ends
function nameLimit(el,note){if(!el)return;let comp=false;const fix=()=>{if(comp)return;const v=el.value;if(v.length>64){el.value=nameClip(v);if(note)note(true);return}   // a long paste: cut it at once (the caret-keeping loop below is for normal typing)
  if(nameW(v)>NAME_MAX){
    // cut only what was just typed or pasted (the characters before the caret); what is after the caret stays
    const ch=nameGr(v);let ci=nameGr(v.slice(0,el.selectionStart==null?v.length:el.selectionStart)).length;
    while(ci>0&&nameW(ch.join(''))>NAME_MAX){ch.splice(ci-1,1);ci--}
    let nv=ch.join('');if(nameW(nv)>NAME_MAX){nv=nameClip(nv);ci=Math.min(ci,nameGr(nv).length)}
    el.value=nv;const p=nameGr(nv).slice(0,ci).join('').length;try{el.setSelectionRange(p,p)}catch(e){}if(note)note(true)}else if(note)note(false)};
  el.addEventListener('compositionstart',()=>{comp=true});el.addEventListener('compositionend',()=>{comp=false;fix()});el.addEventListener('input',fix);el.addEventListener('change',fix)}
// dName: clean a name (control characters, markup characters, spaces at the ends) and cap it by grapheme + width, never by code point. A name that comes from the server or from an older version may be longer than the 16 units now allowed (it is shown whole and the page ends it with …), so the cap is 32 units; what the player types and sends is cut by nameClip at NAME_MAX
const dName=(v,max)=>nameClip(String(v==null?'':v).replace(/[\u0000-\u001f\u007f-\u009f<>&"'`\\]/g,'').trim(),max||NAME_MAX*2);const dNameG=v=>{const s=dName(v),m=/^玩家([1-8])$/.exec(s);return m?TX('玩家{n}',{n:m[1]}):s};   // a name the server gave a guest in a room, for showing only (nicknames, leaderboards and friends keep dName; a room player's name as sent is nm0)
const dKey=v=>typeof v==='string'&&/^[a-z0-9]{2,16}$/.test(v)?v:'';
const dCode=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
const songIdx=k=>k?SONGS.findIndex(s=>s.key===k):-1;
const DRANKS=['SSS','SS','S','A','B','C','D','E','F','—'],DATK=['bump','shrink','fog'],MP_MAX=8;
// Inbound budget for the high-rate messages only (scoreboard / attacks): a flooding peer cannot stall the game loop.
// Control messages (room, start, res, left, pong) always pass, so a burst after the page was frozen never loses them.
const DIN={tok:60,t:0};
function dAllow(t){if(t!=='board'&&t!=='atk')return true;const now=performance.now();DIN.tok=Math.min(60,DIN.tok+(now-DIN.t)/1000*30);DIN.t=now;if(DIN.tok>=1){DIN.tok--;return true}return false}
const duelNow=()=>Date.now()+DU.off;
function dsend(o){try{if(DU.ws&&DU.ws.readyState===1)DU.ws.send(typeof o==='string'?o:JSON.stringify(o))}catch(e){}}
function dmsg(t){$('#dMsg').textContent=t||'';$('#rnote').textContent=t||'';$('#rnote').title=t||''}
const mpHost=()=>DU.you===DU.host&&!DU.cfg.qm;
const AIT='<em class="aitg">AI</em>';   // v67: every AI carries this tag next to its name (lobby, seats, scoreboard, results, star card, AI board)
const mpAiOf=i=>{const m=DU.raceAi&&mode==='duel'?DU.raceAi:DU.aiS;return m&&Object.prototype.hasOwnProperty.call(m,i)?m[i]:-1};   // seat -> aid, or -1 for a person
const mpBase=i=>{const p=DU.players.find(q=>q.i===i);return p?p.name:(DU.names&&DU.names[i])||TX('玩家')};
const SHT='<em class="aitg sh">'+TX('星影')+'</em>';   // v67: a starshade seat (another player's best run on this song, replayed by the server) is not an AI: its own tag
const mpShOf=i=>{const m=DU.raceSh&&mode==='duel'?DU.raceSh:DU.shS;return m&&Object.prototype.hasOwnProperty.call(m,i)?m[i]:-1};   // seat -> when the run was made (ms; 0 = unknown), or -1 for a person or an AI
const mpName=i=>mpBase(i)+(mpAiOf(i)>=0?' AI':mpShOf(i)>=0?' '+TX('星影'):'');
const mpNmHTML=i=>'<span class="nt">'+esc(mpBase(i))+'</span>'+(mpAiOf(i)>=0?AIT:mpShOf(i)>=0?SHT:'');
function shNote(anchor,name,ts){   // a tap on a starshade: whose best run it is and when it was made (not a star card, nothing to befriend)
  const m=document.createElement('div');m.className='frpop';const d=aiDate(ts,true);
  m.innerHTML='<div class="hint">'+(d?TX('{name} 的最佳紀錄（{date}）',{name:esc(name),date:esc(d)}):TX('{name} 的最佳紀錄',{name:esc(name)}))+'</div>';
  popAt(m,anchor,true);
}
async function mget(path){
  if(UPD)throw new Error('update');
  const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);let r;
  if(!/[?&]v=/.test(path))path+=(path.includes('?')?'&':'?')+'v='+MP_V;   // every request says which version this is (forced update)
  try{r=await fetch(DUEL_URL+path,{signal:c.signal})}finally{clearTimeout(t)}if(r.status===426){updateNeeded();throw new Error('update')}if(r.status===429)throw new Error('slow');if(!r.ok)throw new Error('http');
  const j=await r.json();if(!j||typeof j!=='object')throw new Error('bad');return j;
}
const MP_V=67;   // this page's version, also the one every multiplayer / AI request and the hello carry: the server answers 426 (or {t:'update'} on a connection) to an older one, and GET /v says minV
const APP_STORE_URL='https://apps.apple.com/app/id6833988456';   // the app's App Store page (https://apps.apple.com/app/id<Apple ID>); empty until known: the app's update button then loads the page again
// forced update: when this page is older than the server's minV (GET /v), or any request is answered 426 / {t:'update'}, nothing can be played any more:
// the game, the music and the room are stopped and a screen that cannot be closed covers everything (the rest of the page is inert; keys are swallowed)
function updateNeeded(){
  if(UPD)return;UPD=true;
  RUN=null;   // a run in progress sends no result
  try{if(DU.ws)duelClose(true)}catch(e){}
  try{hushAll()}catch(e){}
  try{setMedia(false);stopSilent()}catch(e){}
  try{softSuspend()}catch(e){}
  try{frDisconnect()}catch(e){}
  const o=document.createElement('div');o.id='updOv';o.setAttribute('role','alertdialog');o.setAttribute('aria-modal','true');o.setAttribute('aria-labelledby','updT');o.setAttribute('aria-describedby','updD');
  o.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#080a18;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px 24px;text-align:center;color:#e8ecff;touch-action:none';
  const store=APP&&APP_STORE_URL;
  o.innerHTML='<div id="updT" style="font-size:24px;font-weight:800">'+esc(TX('需要更新'))+'</div><div id="updD" style="font-size:16px;line-height:1.5;max-width:420px">'+esc(TX('有新版本可用，請更新後繼續遊玩。'))+'</div><button id="updGo" style="min-height:44px;min-width:160px;margin-top:6px;padding:0 28px;border:0;border-radius:10px;background:#7cf0ff;color:#0b1020;font-weight:700;font-size:16px">'+esc(store?TX('前往更新'):TX('重新整理'))+'</button>';
  document.body.appendChild(o);
  for(const el of document.body.children)if(el!==o){try{el.inert=true}catch(e){}el.setAttribute('aria-hidden','true')}
  const go=$('#updGo');
  go.onclick=()=>{
    if(store){location.href=APP_STORE_URL;return}
    (async()=>{try{if(!APP&&navigator.serviceWorker){const r=await navigator.serviceWorker.getRegistration();if(r)await r.update()}}catch(e){}location.reload()})();   // the service worker fetches the new files first (it takes over at once), then the page loads again
  };
  try{if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();go.focus()}catch(e){}
}
for(const t of['keydown','keyup','keypress'])addEventListener(t,e=>{if(UPD&&!(e.target&&e.target.closest&&e.target.closest('#updOv'))){e.stopImmediatePropagation();e.preventDefault()}},true);   // while the update screen is up, no key reaches the game
let verAt=0;
async function verCheck(force){   // force: the check always runs (start, foreground, every 10 minutes); without it one check per 30 s at most. GET /v (no version needed, never answered 426): {minV, latest}. A failed request does not block: the game stays playable offline
  if(UPD)return;const n=Date.now();if(!force&&n-verAt<30000)return;verAt=n;
  const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);
  try{const r=await fetch(DUEL_URL+'/v',{signal:c.signal,cache:'no-store'});if(r.status===426){updateNeeded();return}if(!r.ok)return;const j=await r.json();if(j&&+j.minV>MP_V)updateNeeded()}catch(e){}finally{clearTimeout(t)}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)verCheck(true)});setInterval(()=>verCheck(true),600000);verCheck(true);   // at start, back in the foreground, and every 10 minutes
const mpErr=e=>dmsg(e&&e.message==='slow'?TX('操作太頻繁，請稍等 1 分鐘後再次嘗試。'):TX('無法連線到對戰伺服器，請稍後再試。'));

/* ---- lobby: quick match + public rooms ---- */
function duelOpen(){if(!ME){nickOpen('duel');return}initAudio();$('#home').classList.add('hidden');$('#duel').classList.remove('hidden');$('#dName').value=ME.name;duelView()}
function duelView(){
  clearInterval(DU.roomsIv);
  if(DU.ws&&DU.code&&DU.joined){mpSelOpen();return}
  mpLobbyUI();mpRooms();mpStats();DU.roomsIv=setInterval(()=>{if(!$('#duel').classList.contains('hidden')&&!DU.ws&&!document.hidden){mpRooms();mpStats()}},10000);
}
const Q_MAX=[[4,TX('{n} 人',{n:4})],[6,TX('{n} 人',{n:6})],[8,TX('{n} 人',{n:8})]];
function mpLobbyUI(){
  const L=DU.lob;
  $('#qDi').innerHTML=[-1,...DORD].map(d=>'<button class="chip'+(d===L.di?' sel':'')+'" data-d="'+d+'">'+(d<0?TX('不限'):DIFFS[d].n)+'</button>').join('');
  QMAX.set(Q_MAX.map(([v,text])=>({v,text})),L.max);
  $('#qGo').textContent=DU.matching?TX('配對中⋯'):TX('開始配對');$('#qGo').disabled=!!DU.matching;
}
// v67: the line on top of the lobby: people online / AI online / rooms / plays today (a person count of 0 is not shown; AI numbers say AI)
async function mpStats(){
  const e=$('#dStat'),t=++DU.statTok;
  try{
    const j=await mget('/ai/stats');if(t!==DU.statTok)return;
    const n=v=>dInt(v,0,1e9).toLocaleString(),on=dInt(j.online,0,1e9),td=dInt(j.today,0,1e9),r=[];
    if(on>0)r.push(TX('線上玩家 {n}',{n:n(on)}));
    r.push(TX('線上 AI {n}',{n:n(j.aiOnline)}));r.push(TX('房間 {n}',{n:n(j.rooms)}));
    if(td>0)r.push(TX('今天 {n} 場',{n:n(td)}));
    e.textContent=r.join(' · ');e.hidden=false;
  }catch(err){if(t===DU.statTok){e.textContent='';e.hidden=true}}
}
async function mpRooms(){
  const box=$('#dRooms'),t=++DU.roomsTok;
  try{
    const j=await mget('/m/rooms?space=1&di='+DU.lob.di);if(t!==DU.roomsTok)return;
    const R=(Array.isArray(j.rooms)?j.rooms:[]).slice(0,30).filter(r=>r&&typeof r==='object').map(r=>({code:dCode(r.code),host:dNameG(r.ai&&r.name?r.name:r.host)||TX('玩家'),song:songIdx(dKey(r.song)),
      di:dInt(r.di,0,DIFFS.length-1),n:dInt(r.n,0,MP_MAX),max:dInt(r.max,2,MP_MAX),play:r.phase==='play',qm:r.qm===true,ai:r.ai===1||r.ai===true,aid:dInt(r.aid,0,1e9)})).filter(r=>r.code.length===4);
    R.sort((a,b)=>(a.ai?1:0)-(b.ai?1:0));   // people's rooms first, AI rooms after (stable)
    box.innerHTML=R.length?R.map(r=>'<button class="rm'+(r.play||r.n>=r.max?' off':'')+'" data-code="'+r.code+'"><span class="nm"><span class="nt">'+esc(r.qm?TX('快速配對房'):TX('{name} 的房間',{name:r.host}))+'</span>'+(r.ai?AIT:'')+'</span>'
      +'<span class="mt">'+(r.play?TX('比賽中'):r.song>=0?TX('《{song}》',{song:esc(SONGS[r.song].name)}):TX('選曲中'))+'</span><b style="color:'+SKY_C[LVL[r.di]]+'">'+DIFFS[r.di].n+'</b><span class="n">'+r.n+'/'+r.max+'</span></button>').join('')
      :'<div class="lbmsg">'+TX('目前沒有符合條件的公開房間。可以按「開始配對」，或自己建立房間。')+'</div>';
  }catch(e){if(t===DU.roomsTok&&!(e&&e.message==='slow'&&box.querySelector('.rm')))box.innerHTML='<div class="lbmsg">'+(e&&e.message==='slow'?TX('查詢太頻繁，稍後會自動更新。'):TX('目前無法連線至對戰伺服器。'))+'</div>'}
}
async function mpMatch(){
  initAudio();if(DU.matching)return;DU.matching=true;mpLobbyUI();dmsg(TX('尋找房間中⋯'));
  try{const j=await mget('/m/match?di='+DU.lob.di+'&max='+DU.lob.max);const c=dCode(j.code);if(c.length!==4)throw new Error('bad');duelJoin(c)}
  catch(e){mpErr(e)}
  DU.matching=false;mpLobbyUI();
}
function mpSongQ(){   // a new room starts on a song the host has unlocked (U-30): the server would otherwise draw any song at random
  const ok=[];for(let i=0;i<SONGS.length;i++)if(unlocked(i)&&!isRw(i))ok.push(i);
  return ok.length?'&song='+encodeURIComponent(SONGS[ok[Math.floor(Math.random()*ok.length)]].key):''}
// the song an invitation / a new room names: the one on the song page only when it is open to this player (it may be a locked one that was only being looked at), else any open song
function mpOpenKey(){if(SONGS[si]&&unlocked(si)&&!isRw(si)&&!fullLocked(si))return SONGS[si].key;const q=mpSongQ().replace(/^&song=/,'');return q?decodeURIComponent(q):SONGS[si].key}
async function duelCreate(){
  initAudio();if(DU.creating)return;DU.creating=true;dmsg(TX('建立房間中⋯'));   // one request at a time: a double tap would make two rooms
  try{const j=await mget('/m/new?pub=1&max=6&di='+(diPref??di)+mpSongQ());const c=dCode(j.code);if(c.length!==4)throw new Error('bad');duelJoin(c)}
  catch(e){mpErr(e)}
  DU.creating=false;
}
function duelJoin(code,onOpen,onFail){   // onFail: called instead of the usual message when the room could not be joined (gone, full, a game running)
  initAudio();code=dCode(code);
  if(code.length!==4){dmsg(TX('請輸入 4 碼房號。'));return}
  duelClose(true);dmsg(TX('連線中⋯'));
  let ws;try{ws=new WebSocket(DUEL_URL.replace(/^http/,'ws')+'/m/ws/'+code)}catch(e){dmsg(TX('無法連線到對戰伺服器。'));return}
  DU.ws=ws;DU.code=code;DU.left=false;DU.pings=[];DU.joined=false;DU.relGot=false;
  ws.onopen=()=>{dmsg('');DU.rel={};DU.says={};DU.relIds='';dsend({t:'hello',name:ME?ME.name:'',v:MP_V});if(ME)dsend({t:'auth',pk:pkey()});for(let k=0;k<6;k++)setTimeout(()=>dsend({t:'ping',c:Date.now()}),k*250);if(onOpen)onOpen()};
  ws.onmessage=e=>{if(DU.ws!==ws||typeof e.data!=='string'||e.data.length>8192)return;
    let d;try{d=JSON.parse(e.data)}catch(_){return}if(!d||typeof d!=='object'||Array.isArray(d)||typeof d.t!=='string'||!dAllow(d.t))return;
    try{duelOn(d)}catch(err){}};
  ws.onclose=ev=>{if(DU.ws!==ws)return;DU.ws=null;ddClose();mpCfgDrop();
    if(mode==='duel'&&st==='play'){DU.left=true;clearInterval(DU.pingIv);clearInterval(DU.autoIv);mpBanner('info',TX('與伺服器的連線中斷'),'','#ff6f95',true);return}
    const was=DU.joined;DU.code='';DU.players=[];DU.joined=false;clearInterval(DU.pingIv);clearInterval(DU.autoIv);
    if(!was&&onFail){onFail();return}
    const m=!was?TX('無法加入：房間不存在、已滿、比賽進行中，或操作太頻繁。'):TX('與房間的連線已中斷。');
    if(RSEL.on){mpSelBack(m);return}
    if(!$('#end').classList.contains('hidden')){if(mode==='duel'){duelResult();mpEndNote()}return}
    if(!$('#duel').classList.contains('hidden'))duelView();
    dmsg(m)};
  clearInterval(DU.pingIv);DU.pingIv=setInterval(()=>dsend({t:'ping',c:Date.now()}),5000);
}
function duelClose(silent){popClose();ddClose();mpCfgDrop();DU.note='';DU.wantReady=false;clearInterval(DU.autoIv);clearTimeout(DU.cfgT);
  clearInterval(DU.pingIv);DU.pushChk=null;const w=DU.ws;DU.ws=null;DU.code='';DU.players=[];DU.phase='lobby';DU.joined=false;
  try{if(w)w.close()}catch(e){}if(!silent)duelView();
}
function duelLeave(){if(SP.on)specOff(false);ddClose();mpLadOff();$('#end').classList.remove('duel');if(RSEL.on)mpSelOff();duelClose(true);clearInterval(DU.roomsIv);mpRestore();mode='normal';layout();$('#duel').classList.add('hidden');showHome()}

/* ---- messages ---- */
function duelOn(d){
  if(d.t==='update'){updateNeeded();return}
  if(d.t==='pong'){const now=Date.now(),c=+d.c,sv=+d.s,rtt=now-c;if(!Number.isFinite(c)||!Number.isFinite(sv)||rtt<0||rtt>10000)return;DU.pings.push({rtt,off:sv-(c+rtt/2)});DU.pings.sort((a,b)=>a.rtt-b.rtt);DU.pings=DU.pings.slice(0,8);
    const best=DU.pings.slice(0,3);DU.off=best.reduce((a,p)=>a+p.off,0)/best.length;return}   // clock offset from the fastest round trips
  if(d.t==='room'){if(!Array.isArray(d.players))return;DU.joined=true;
    DU.you=dInt(d.you,0,MP_MAX-1);DU.host=dInt(d.host,0,MP_MAX-1);
    const seen=new Set();DU.players=d.players.slice(0,MP_MAX).filter(p=>p&&typeof p==='object').map(p=>({i:dInt(p.i,0,MP_MAX-1),name:dNameG(p.name)||TX('玩家'),nm0:dName(p.name),ready:p.ready===true,back:p.back===true,vote:dKey(p.vote),av:dCos(p.avatar),pl:dCos(p.plate),ti:dCos(p.title),cmc:dInt(p.cmc,0,100000),ai:p.ai===1||p.ai===true,aid:dInt(p.aid,0,1e9),sh:p.sh===1||p.sh===true,sd:dInt(p.sd,0,1e12)}))
      .filter(p=>!seen.has(p.i)&&seen.add(p.i)).sort((a,b)=>a.i-b.i);
    DU.aiS={};DU.shS={};for(const p of DU.players){if(p.ai)DU.aiS[p.i]=p.aid;else if(p.sh)DU.shS[p.i]=p.sd}
    if(DU.pushChk){if(!DU.players.some(p=>p.i!==DU.you&&!p.ai&&!p.sh)){pushEmpty();return}DU.pushChk=null}   // joined from a notification: the first room message must show another player (an empty room stays joinable for 30 minutes)
    const cf=d.cfg&&typeof d.cfg==='object'?d.cfg:{};
    DU.cfg={song:dKey(cf.song),di:dInt(cf.di,0,DIFFS.length-1),pub:cf.pub===true,max:dInt(cf.max,2,MP_MAX),vote:cf.vote===true,qm:cf.qm===true,fill:cf.fill!==false};DU.srv={...DU.cfg};
    if(DU.cfgP){   // the host's own change not echoed yet: keep showing it (for up to 3 s, then the room's settings win)
      if(Date.now()-DU.cfgPT>3000||DU.host!==DU.you)DU.cfgP=null;
      else{for(const k of Object.keys(DU.cfgP)){if(DU.cfg[k]===DU.cfgP[k])delete DU.cfgP[k];else DU.cfg[k]=DU.cfgP[k]}if(!Object.keys(DU.cfgP).length)DU.cfgP=null}}
    DU.votes={};if(d.votes&&typeof d.votes==='object'&&!Array.isArray(d.votes))for(const k of Object.keys(d.votes).slice(0,60))if(dKey(k)&&songIdx(k)>=0)DU.votes[k]=dInt(d.votes[k],0,MP_MAX);
    const at=d.auto&&typeof d.auto==='object'?+d.auto.at:NaN;DU.auto=Number.isFinite(at)?at:0;
    DU.phase=d.phase==='play'?'play':'lobby';
    const me=DU.players.find(p=>p.i===DU.you);DU.ready=!!(me&&me.ready);
    const ids=DU.players.map(p=>p.i+':'+p.name).join();if(ids!==DU.relIds){DU.relIds=ids;for(const k of Object.keys(DU.rel))if(!DU.players.some(p=>p.i===+k))delete DU.rel[k];mpRelAsk()}
    clearInterval(DU.autoIv);if(DU.auto)DU.autoIv=setInterval(()=>{if(!DU.auto||!DU.ws)clearInterval(DU.autoIv);else{mpRoomMsg();mpEndNote()}},500);
    if(DU.wantReady&&DU.phase==='lobby'){DU.wantReady=false;if(!DU.ready&&!DU.cfg.qm)dsend({t:'ready',v:true})}
    if(RSEL.on)mpRoomUI();else if(!$('#duel').classList.contains('hidden'))duelView();
    mpEndNote();return}
  if(d.t==='rel'){DU.relGot=true;const r=d.r&&typeof d.r==='object'&&!Array.isArray(d.r)?d.r:{};DU.rel={};for(const k of Object.keys(r).slice(0,MP_MAX))if(['f','o','i','b','n'].includes(r[k]))DU.rel[dInt(k,0,MP_MAX-1)]=r[k];mpSeats();return}
  if(d.t==='fadd'){clearTimeout(DU.faddT);const i=dInt(d.i,0,MP_MAX-1),p=DU.players.find(x=>x.i===i);
    if(d.r==='f'||d.r==='o'){DU.rel[i]=d.r;toast(d.r==='f'?TX('您已和 {name} 成為好友',{name:p?p.name:TX('對方')}):TX('已送出好友邀請'))}else toast(TX('目前無法送出好友邀請，請稍後再試'));mpSeats();return}
  if(d.t==='say'){if(!Number.isInteger(d.k)||d.k<0||d.k>=SAY.length)return;const i=dInt(d.i,0,MP_MAX-1);
    DU.says[i]={k:d.k,until:Date.now()+3200};mpSeats();saysTick();mpSayFloat(i,d.k);return}
  if(d.t==='start'){
    DU.seatSet=Array.isArray(d.seats)?d.seats.filter(Number.isInteger):null;   // who is in this round; a quick match round starts without the one who stayed on the result screen: that one keeps its result
    if(DU.seatSet&&!DU.seatSet.includes(DU.you))return;
    dmClose();if(mode==='duel'&&(st==='play'||st==='ready'))return;
    const at=+d.at,now=duelNow(),k=songIdx(dKey(d.song));
    if(k<0){dsend({t:'fin',s:0,ok:false,acc:0,rank:'—',mc:0});dmsg(TX('房間選的曲目不在您目前的版本中，請更新遊戲後再加入。'));return}
    DU.lg=d.lg===1;   // only a server that says so takes the beat log (an older one would kick a message over 512 bytes)
    duelStart({at:Number.isFinite(at)&&Math.abs(at-now)<15000?at:now+4500,seed:dInt(d.seed,0,4294967295),song:k,di:dInt(d.di,0,DIFFS.length-1)});return}
  if(d.t==='board'){if(mode!=='duel'||!Array.isArray(d.p))return;
    for(const r of d.p.slice(0,MP_MAX)){if(!Array.isArray(r))continue;const i=dInt(r[0],0,MP_MAX-1);if(i===DU.you)continue;
      let b=DU.board.find(x=>x.i===i);if(!b){b={i,name:mpName(i),s:0,c:0,l:100,j:-1,jt:0,fin:0,gone:false};DU.board.push(b)}
      const s0=b.s;b.s=dInt(r[1],0,1e8);b.c=dInt(r[2],0,1e5);b.l=dInt(r[3],0,100);const j=dInt(r[4],-1,4);if(j>=0&&(j!==b.j||r[1]!==b.ls)){b.j=j;b.jt=performance.now();mpLadHit(i,j,b.s-s0)}b.ls=r[1];b.fin=r[5]?1:0;
      if(r.length>7&&Number.isInteger(r[7])&&r[7]>0&&DU.raceAi&&!(i in DU.raceAi)){DU.raceAi[i]=r[7]}
      b.out=b.l<=0||(b.fin&&r.length>6&&!r[6])}
    mpRankCheck();hud();specCheck();if(DU.myFin&&!DU.res)duelResult();return}
  if(d.t==='wcnt'){DU.wn=dInt(d.n,0,64);spK='';spEye();return}   // how many are watching me (a new watcher needs the look again)
  if(d.t==='v'){spFrame(d);return}
  if(d.t==='wend'){if(SP.on&&dInt(d.i,0,MP_MAX-1)===SP.i)specNext(1,true);return}
  if(d.t==='atk'){const now=performance.now();if(!DATK.includes(d.k)||now-(DU.atkT||0)<1500)return;DU.atkT=now;duelAttacked(d.k,mpName(dInt(d.from,0,MP_MAX-1)));return}
  if(d.t==='lv'){duelXpShow(d);return}   // my experience for this round, sent by the server after the results
  if(d.t==='res'){if(!Array.isArray(d.r))return;
    if(SP.on)specOff('res');
    const seen=new Set();DU.res=d.r.slice(0,MP_MAX).filter(x=>x&&typeof x==='object').map(x=>({i:dInt(x.i,0,MP_MAX-1),name:dNameG(x.name)||TX('玩家'),s:dInt(x.s,0,1e8),ok:x.ok===true,
      acc:Math.max(0,Math.min(100,+x.acc||0)),rank:DRANKS.includes(x.rank)?x.rank:'—',mc:dInt(x.mc,0,1e5),v:x.v===1?1:x.v===0?0:-1,ai:x.ai===1||x.ai===true||mpAiOf(dInt(x.i,0,MP_MAX-1))>=0,aid:dInt(x.aid,0,1e9)||Math.max(0,mpAiOf(dInt(x.i,0,MP_MAX-1))),sh:x.sh===1||x.sh===true||mpShOf(dInt(x.i,0,MP_MAX-1))>=0,sd:dInt(x.sd,0,1e12)||Math.max(0,mpShOf(dInt(x.i,0,MP_MAX-1))),...whoOf(x)})).filter(x=>!seen.has(x.i)&&seen.add(x.i));
    if(DU.myFin){duelResult();mpEndNote()}return}
  if(d.t==='ach'){if(window.PPLA&&typeof window.PPLA.sync==='function'){window.PPLA.sync();setTimeout(()=>{if(st!=='play'&&window.PPLA)window.PPLA.flush()},4500)}return}
  if(d.t==='left'){const i=dInt(d.i,0,MP_MAX-1),b=DU.board.find(x=>x.i===i);delete DU.says[i];if(b)b.gone=true;
    if(mode==='duel'&&st==='play'&&(!DU.seatSet||DU.seatSet.includes(i))){mpBanner('info',TX('{name} 已離線',{name:mpName(i)}),'','#9aa3c7');mpLad()}specCheck();if(DU.myFin&&!DU.res)duelResult();return}
}

/* ---- room: the single-player song page in "room mode" ---- */
// Same list, details, preview and difficulty buttons as single play. The room code and the host's settings sit on top,
// the seats and the ready button on the right. Tapping a song sets the room's song (host), casts a vote, or just previews.
var RSEL={on:false,song:''};   // var: read by showHome and the song page before this section has run
function mpLeadInfo(){   // the song the room would start with now, and whether that is a tie the server will draw from
  const C=DU.cfg;if(!C.vote)return{k:C.song,n:0,tie:[]};let n=0;
  for(const v of Object.values(DU.votes))n=Math.max(n,v);
  const top=n?Object.keys(DU.votes).filter(k=>DU.votes[k]===n):[];
  return{k:top[0]||C.song,n,tie:top.length>1?top:[]};
}
const mpLead=()=>mpLeadInfo().k;
function mpSelOpen(){
  if(RSEL.on){mpRoomUI();return}
  const C=DU.cfg,mine=(DU.players.find(p=>p.i===DU.you)||{}).vote,k=songIdx(C.vote&&mine?mine:mpLead());
  RSEL.on=true;RSEL.song=C.song;if(DU.prevDi==null){DU.prevDi=di;DU.prevSi=si}di=C.di;if(k>=0)si=k;
  $('#duel').classList.add('hidden');clearInterval(DU.roomsIv);$('#menu').classList.add('room');
  $('#bBack').innerHTML=ico('bk')+esc(TX('離開房間'));showSelect();mpRoomUI();
}
function mpRoomUI(){
  if(!RSEL.on)return;const C=DU.cfg,n=DU.players.length,host=mpHost();
  if(di!==C.di){di=C.di}
  if(!C.vote&&C.song!==RSEL.song){const k=songIdx(C.song);if(k>=0)si=k}   // the host picked a song: everyone's page follows
  RSEL.song=C.song;
  $('#selT').textContent=C.qm?TX('快速配對'):C.vote?TX('投票選曲'):host?TX('選擇遊玩曲目'):TX('遊玩曲目');
  $('#rhd').innerHTML=TX('房號<b>{code}</b>',{code:esc(DU.code)})+'<span class="rt">'+(C.qm?TX('快速配對'):C.pub?TX('公開'):TX('私人'))+' · '+TX('{n} / {max} 人',{n:n,max:C.max})+'</span>';$('#menu').classList.toggle('rh',host);   // v67.1: .rt (the mode and the head count) and, on the narrowest screens, the title give way in the host's crowded top bar
  for(const id of['dMax','dPub','dVote'])$('#'+id).hidden=!host;
  if(host){DMAX.set([2,3,4,5,6,7,8].filter(m=>m>=Math.max(2,n)).map(m=>({v:m,text:TX('上限 {n} 人',{n:m})})),C.max);
    $('#dPub').textContent=TX('公開');$('#dPub').classList.toggle('on',C.pub);$('#dVote').textContent=TX('投票選曲');$('#dVote').classList.toggle('on',C.vote)}
  {const fw=$('#fillW'),on=host&&!C.qm&&C.pub;fw.hidden=!on;   // the host of a public room of their own: the AI fill switch (a private room, a quick match and an AI room never fill)
    if(on){const h='<div class="ph"><span id="fillL">'+TX('AI 補位')+'</span><button class="tog'+(C.fill?' on':'')+'" id="fillT" role="switch" aria-checked="'+!!C.fill+'" aria-labelledby="fillL"></button></div>';if(fw.dataset.h!==h){fw.innerHTML=h;fw.dataset.h=h}}}
  mpSeats();
  const b=$('#bGo');b.hidden=C.qm;b.disabled=false;b.textContent=DU.ready?TX('取消準備'):TX('準備');b.classList.toggle('pri',!DU.ready);
  buildChips();mpRoomMsg();
  const k=songIdx(C.song);if(k>=0)preloadSong(SONGS[k]);
}
function mpDetail(){   // extra line on the song details: what the room is going to play
  const C=DU.cfg,L=mpLeadInfo(),k=songIdx(L.k),nm=k>=0?TX('《{song}》',{song:esc(SONGS[k].name)}):TX('尚未選曲'),me=(DU.players.find(p=>p.i===DU.you)||{}).vote;
  let t;
  if(C.vote)t=L.tie.length?TX('目前同票：{songs}（開始時抽選）',{songs:L.tie.map(x=>esc(SONGS[songIdx(x)].name)).join(TX('、'))}):L.n?TX('目前領先：{song}（{n} 票）',{song:nm,n:L.n}):TX('尚無人投票，未投票時以房主的曲目開始：{song}',{song:nm});
  else t=SONGS[si]&&SONGS[si].key===C.song?'':TX('遊玩曲目：{song}',{song:nm});   // on the song itself the list tag already says so
  $('#sK').textContent+=C.vote&&SONGS[si]&&SONGS[si].key===me?' · '+TX('您投的曲目'):'';
  if(t)$('#sM').insertAdjacentHTML('beforeend','<br><span style="color:#ffd36b">'+t+'</span>');
}
function mpTag(k){const v=DU.votes[k]||0,L=mpLeadInfo();
  return(k===DU.cfg.song&&!DU.cfg.vote?'<em class="rt">'+TX('遊玩曲目')+'</em>':'')+(DU.cfg.vote&&v?'<em class="rt">'+TX('{n} 票',{n:v})+(k===L.k&&!L.tie.length?' · '+TX('領先'):L.tie.includes(k)?' · '+TX('同票'):'')+'</em>':'')}
function mpVoters(k){if(!DU.cfg.vote)return'';const v=DU.players.filter(p=>p.vote===k).map(p=>esc(p.name));return v.length?'<span class="vt">'+v.join(TX('、'))+'</span>':''}
// ---- seats: friend tags, phrase bubbles, and a tap menu to add a player as a friend ----
// Room phrases: the server only relays an index, so this list is append-only (never reorder or delete; add new ones at the end).
const SAY=TXA(['大家好 👋','哈囉','新手請多指教 🙋','好久不見',
  '換一首？','這首可以','選難一點 🔥','選簡單一點的','我都可以 👌','投我一票 🙏',
  '我準備好了','等我一下 ⏳','請按準備','出發 🚀',
  '太好笑了 🤣','太誇張了','太厲害了 🙌','真的嗎','太意外了 😹','我太激動了 😭','甘拜下風','被這首曲子深深吸引了','失誤了 🫠','節奏感十足 🎵','您確定嗎',
  '對局愉快 👏','再一局吧','您最厲害 👍','下次我會贏','謝謝邀請','請加我為好友','我先離開了 👋',
  '還有進步空間 😏','請看我的表現 😎','歡迎挑戰','這一局我會全力以赴','不必緊張','輸的請喝飲料 🧋','請跟上我的手速','請別眨眼 👀']);
const SAY_G=[[TX('打招呼'),[0,1,2,3]],[TX('選曲'),[4,5,6,7,8,9]],[TX('準備'),[10,11,12,13]],[TX('反應'),[14,15,16,17,18,19,20,21,22,23,24]],[TX('友善挑戰'),[32,33,34,35,36,37,38,39]],[TX('結束'),[25,26,27,28,29,30,31]]];
const REL_TAG={f:['f',TX('好友@@tag')],o:['p',TX('已邀請@@friend')],i:['i',TX('邀請您')]};
const dCos=v=>typeof v==='string'&&/^[a-z]+\.[a-z0-9]+$/.test(v)&&v.length<=40?v:'';   // an equipped item id from the server (avatar / plate / title), or '' for the default
function seatCos(p){   // avatar (default one: coloured by the player's best combo), plate tint and title of one seat
  if(!COS)return{pl:' pl0',st:'',av:'',tl:''};
  const pl=p.pl&&COS.byId[p.pl]&&p.pl!=='plate.basic'?p.pl:'';
  return{pl:pl?'':' pl0',st:pl?COS.seatStyle(pl):'',av:'<span class="av">'+COS.avHTML(COS.avSpec(p.av,COS.tierOfCombo(p.cmc||0)),26)+'</span>',tl:'<span class="tl">'+(p.ti?COS.titleHTML(p.ti):'')+'</span>'}}
/* ---- avatar, name plate and title next to a name in lists (leaderboard 24 px, friends 28, podium 56, results 22): p = {av, pl, ti, cmc}; a missing field shows the default look ---- */
function whoAv(p,px,dot){return COS?COS.avHTML(COS.avSpec(p&&p.av,COS.tierOfCombo(p&&p.cmc||0)),px,dot):''}
function whoNm(p,label){return COS?COS.nameHTML(p&&p.pl,label,p&&p.ti):esc(label)}
const whoOf=x=>({av:dCos(x&&x.avatar),pl:dCos(x&&x.plate),ti:dCos(x&&x.title),cmc:dInt(x&&x.cmc,0,100000)});
function mpSeats(){
  if(!RSEL.on)return;const C=DU.cfg,now=Date.now();let h='';
  for(let k=0;k<C.max;k++){const p=DU.players[k];
    if(!p){h+='<div class="seat empty">'+TX('空位')+'</div>';continue}
    const rl=p.i!==DU.you&&REL_TAG[DU.rel[p.i]],sy=DU.says[p.i]&&DU.says[p.i].until>now?SAY[DU.says[p.i].k]:'';
    const sc=seatCos(p);
    h+='<div class="seat'+(p.i===DU.you?' me':'')+(p.ready&&!C.qm?' ok':'')+sc.pl+(p.ai||p.sh||p.i!==DU.you&&DU.rel[p.i]&&DU.rel[p.i]!=='b'?' tap':'')+(p.ai?' ai':p.sh?' sh':'')+'" data-i="'+p.i+'"'+(sc.st?' style="'+sc.st+'"':'')+'>'+sc.av+'<span class="nm"><span class="nt">'+esc(p.name)+'</span>'+(p.ai?AIT:p.sh?SHT:'')+'</span>'+sc.tl+(p.i===DU.host&&!C.qm?'<i>'+TX('房主')+'</i>':'')
      +(rl?'<span class="ft '+rl[0]+'">'+rl[1]+'</span>':'')+(sy?'<span class="bub">'+emo(sy)+'</span>':'')+'</div>'}
  $('#rseats').innerHTML=h;
}
function saysTick(){   // re-draw when the next bubble ends (each one lasts its own 3.2 s)
  clearTimeout(DU.sayT);const now=Date.now(),e=Object.values(DU.says).map(x=>x.until).filter(t=>t>now);
  if(e.length)DU.sayT=setTimeout(()=>{mpSeats();saysTick()},Math.min(...e)-now+50);else DU.says={};
}
// a phrase while the room is not on screen (AIs talk in the race and after it): a small bubble on that seat's row of the live standings, or of the result table, for about 2 s
function mpSayFloat(i,k){
  if(mode!=='duel'||!Number.isInteger(k)||k<0||k>=SAY.length)return;
  let host=null,full=false;
  if(LAD.on&&LAD.rows[i]){host=LAD.rows[i].el;full=true}
  else if(DU.res&&!$('#end').classList.contains('hidden')){   // the result row must still be the one sitting in that seat now: an AI row only when the seat holds the same AI (the room may have been filled again), a person's row when the same name is there
    const rr=DU.res.find(x=>x.i===i),cur=DU.players.find(p=>p.i===i);
    if(rr&&cur&&(rr.ai?cur.ai&&cur.aid===rr.aid&&DU.aiS[i]===rr.aid:!rr.sh&&!cur.ai&&!cur.sh&&cur.name===rr.name))host=document.querySelector('#deT .dtr[data-i="'+i+'"]');
  }
  if(!host)return;
  host.querySelectorAll('.sayb').forEach(e=>e.remove());
  const b=document.createElement('span');b.className='sayb';
  b.innerHTML=(full?'<span class="sn">'+mpNmHTML(i)+'</span>':'')+'<span class="sp">'+emo(SAY[k])+'</span>';
  host.appendChild(b);setTimeout(()=>b.remove(),2300);
}
function mpRelAsk(){clearTimeout(DU.relT);DU.relT=setTimeout(()=>dsend({t:'rel'}),900)}   // the server answers with a 'rel' message
function popClose(){document.querySelectorAll('.frpop,.qp').forEach(e=>e.remove())}
function popAt(el,anchor,above){   // a small floating menu next to anchor, kept on screen
  popClose();el.addEventListener('click',e=>e.stopPropagation());document.body.appendChild(el);
  const r=anchor.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;
  el.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left))+'px';
  el.style.top=(above&&r.top-h-8>4?r.top-h-8:Math.max(4,Math.min(innerHeight-h-8,r.bottom+8)))+'px';
}
$('#rseats').onclick=e=>{
  const s=e.target.closest('.seat[data-i]');if(!s)return;e.stopPropagation();
  const i=+s.dataset.i,rl=DU.rel[i],p=DU.players.find(x=>x.i===i);if(p&&p.ai){aiOpen(p.aid);return}   // an AI: its star card, nothing to befriend
  if(p&&p.sh){shNote(s,p.name,p.sd);return}   // a starshade: only whose best run it is
  if(i===DU.you||!rl||!p||rl==='b')return;
  const m=document.createElement('div');m.className='frpop';
  const nm='<b>'+esc(p.name)+'</b>';
  if(rl==='f')m.innerHTML=nm+'<div class="hint">'+TX('您與對方已是好友')+'</div>';
  else if(rl==='o')m.innerHTML=nm+'<div class="hint">'+TX('已送出好友邀請，請等候對方確認')+'</div>';
  else{m.innerHTML=nm+'<div class="r"><button class="pri" data-a="add">'+(rl==='i'?TX('接受邀請'):TX('加為好友'))+'</button><button data-a="no">'+TX('取消')+'</button></div><div class="hint">'+(rl==='i'?TX('對方已向您送出好友邀請'):TX('對方接受後，將加入您的好友名單'))+'</div>';
    m.querySelector('[data-a="add"]').onclick=()=>{dsend({t:'fadd',i});popClose();clearTimeout(DU.faddT);DU.faddT=setTimeout(()=>toast(TX('沒有收到回應，請再試一次')),4000)};m.querySelector('[data-a="no"]').onclick=popClose}
  popAt(m,s,true);
};
function sayOpen(){
  const q=document.createElement('div');q.className='qp';q.setAttribute('role','menu');q.setAttribute('aria-label',TX('快速發言'));
  q.innerHTML=SAY_G.map(([g,ks])=>'<div class="qh">'+g+'</div>'+ks.map(k=>'<button data-k="'+k+'" role="menuitem">'+emo(SAY[k])+'</button>').join('')).join('');
  q.onclick=e=>{const b=e.target.closest('button[data-k]');if(!b)return;const k=+b.dataset.k,now=Date.now();popClose();
    if(now-(DU.saidAt||0)<2700){toast(TX('發言過於頻繁，請稍候再試'));return}DU.saidAt=now;dsend({t:'say',k});evA('say')};
  popAt(q,$('#bSay'),true);
}
$('#bSay').onclick=e=>{e.stopPropagation();if(document.querySelector('.qp'))popClose();else sayOpen()};
document.addEventListener('click',e=>{if(!e.target.closest('.frpop,.qp'))popClose()});
function mpPick(i){   // a tap on a song row in a room
  if(fullLocked(i)){openFullShop();return}   // a locked song cannot be picked for the room
  const C=DU.cfg,key=SONGS[i].key;
  if(C.qm||DU.ready)return;   // once ready, the pick (or vote) is fixed: a tap only previews the song
  if(!unlocked(i)&&(C.vote||mpHost())){toast(TX('這首曲目尚未解鎖，無法選為遊玩曲目'));return}   // the host (or a voter) can only pick songs unlocked on their own account; guests play whatever the host chose (U-30)
  if(C.vote)dsend({t:'vote',song:key});else if(mpHost()&&key!==C.song)mpCfg({song:key});
}
function mpRoomMsg(){
  if(!RSEL.on)return;const C=DU.cfg,n=DU.players.length;
  if(DU.phase==='play'){dmsg(TX('比賽進行中，等其他玩家完成後一起開始下一局。'));return}
  if(C.qm){const s=DU.auto?Math.max(0,Math.ceil((DU.auto-duelNow())/1000)):0,nb=DU.players.filter(p=>p.back).length;dmsg(DU.auto?(nb>=C.max?TX('人數到齊，{sec} 秒後開始',{sec:s}):TX('已有 {n} 人，{sec} 秒後開始',{n:nb,sec:s})):n>nb?TX('等待其他玩家回到房間（{nb} / {n}）⋯',{nb:nb,n:n}):TX('快速配對中，等待其他玩家加入⋯'));return}
  const notReady=DU.players.filter(p=>!p.ready).length;
  dmsg(n<2?(DU.note||TX('等待其他玩家加入⋯ 可以按「邀請好友」邀請在線上的好友，或讓別人從公開房間加入。'))
    :notReady?TX('還有 {n} 人未準備',{n:notReady})+(DU.ready?' · '+TX('已準備，點選其他曲目僅供試聽'):C.vote?' · '+TX('按下準備以投票'):mpHost()?' · '+TX('點左側曲目即可更換'):'')
    :TX('全員準備，即將開始⋯'));
}
// the host's change shows at once (DU.cfgP over the room's settings until the server echoes it back); sends are spaced
// past the server's 400 ms limit, the latest choice wins, and one more send goes out if the room has not changed after 1.5 s
function mpCfgView(){if(RSEL.on)mpRoomUI();else if(!$('#duel').classList.contains('hidden'))duelView()}
function mpCfgDrop(){DU.cfgP=null;clearTimeout(DU.cfgSendT);clearTimeout(DU.cfgT);clearTimeout(DU.cfgXT)}
function mpCfg(o,again){
  if(!DU.ws||!mpHost()||DU.phase!=='lobby')return;   // only the host, between rounds: the server ignores anything else
  const now=Date.now();DU.cfgP={...(DU.cfgP||{}),...o};if(!again)DU.cfgPT=now;Object.assign(DU.cfg,o);mpCfgView();
  // not confirmed within 3 s (refused, or no answer): show the room's real settings again
  clearTimeout(DU.cfgXT);DU.cfgXT=setTimeout(()=>{if(!DU.cfgP)return;DU.cfgP=null;if(DU.srv)DU.cfg={...DU.srv};mpCfgView()},Math.max(0,3000-(now-DU.cfgPT))+50);
  clearTimeout(DU.cfgSendT);const wait=450-(now-(DU.cfgAt||0));
  const go=()=>{if(!DU.ws||!DU.cfgP)return;DU.cfgAt=Date.now();const C=DU.srv||DU.cfg;dsend({t:'cfg',song:C.song,di:C.di,pub:C.pub,max:C.max,vote:C.vote,...DU.cfgP})};
  if(wait>0)DU.cfgSendT=setTimeout(go,wait);else go();
  clearTimeout(DU.cfgT);if(!again)DU.cfgT=setTimeout(()=>{const P=DU.cfgP;if(DU.ws&&P&&Object.keys(P).some(k=>DU.srv&&DU.srv[k]!==P[k]))mpCfg({},true)},1500)}
$('#dPub').onclick=()=>mpCfg({pub:!DU.cfg.pub});
$('#dVote').onclick=()=>mpCfg({vote:!DU.cfg.vote});
$('#fillW').addEventListener('click',e=>{if(e.target.closest('#fillT'))mpCfg({fill:!DU.cfg.fill})});
function mpSelOff(){popClose();RSEL.on=false;$('#fillW').hidden=true;$('#menu').classList.remove('room');$('#bGo').hidden=false;$('#bGo').classList.add('pri');$('#bGo').textContent=TX('開始');$('#selT').textContent=TX('選擇曲目');$('#bBack').innerHTML=ico('bk')+esc(TX('返回'));$('#rnote').textContent='';pvEnd()}
function mpRestore(){if(DU.prevDi!=null){di=DU.prevDi;DU.prevDi=null}if(DU.prevSi!=null){si=DU.prevSi;DU.prevSi=null}}
function mpSelBack(msg){   // room closed under us: back to the lobby
  mpSelOff();$('#menu').classList.add('hidden');mpRestore();
  $('#duel').classList.remove('hidden');duelView();if(msg)dmsg(msg)}
function mpSelGo(){initAudio();if(!DU.cfg.qm)dsend({t:'ready',v:!DU.ready})}

/* ---- the race ---- */
function duelStart(d){
  if(SP.on)specOff(false);ddClose();DU.seed=d.seed>>>0||1;DU.startAt=d.at;if(DU.prevDi==null){DU.prevDi=di;DU.prevSi=si}
  if(RSEL.on)mpSelOff();
  DU.names={};for(const p of DU.players)DU.names[p.i]=p.name;DU.raceAi=Object.assign({},DU.aiS);DU.raceSh=Object.assign({},DU.shS);
  DU.board=DU.players.filter(p=>p.i!==DU.you&&(!DU.seatSet||DU.seatSet.includes(p.i))).map(p=>({i:p.i,name:p.name,s:0,c:0,l:100,j:-1,jt:0,fin:0,gone:false,out:false}));
  DU.n=DU.board.length+1;DU.res=null;DU.rank=0;DU.rankT=0;
  si=Math.max(0,Math.min(SONGS.length-1,d.song|0));di=d.di|0;mode='duel';
  for(const o of['#duel','#end','#menu'])$(o).classList.add('hidden');clearInterval(DU.roomsIv);
  layout();startRun(0);mpLadInit();
  const wait=()=>{if(mode!=='duel'||st!=='ready')return;const left=DU.startAt-duelNow();if(left<=12){launch();return}setTimeout(wait,Math.min(250,Math.max(1,left-10)))};
  wait();
}
// standings: everyone sorted by score, me included; players who are out drop to the bottom
function mpStand(){const me={i:DU.you,name:mpName(DU.you),s:score,c:combo,l:lifeP(),fin:DU.myFin?1:0,me:true,out:st==='over'||!!(DU.myFin&&!DU.myFin.ok)};
  return[me,...DU.board].sort((a,b)=>((a.out||a.gone)?1:0)-((b.out||b.gone)?1:0)||b.s-a.s||(a.me?-1:b.me?1:0))}
function mpRankCheck(){
  if(mode!=='duel')return;const S=mpStand(),r=S.findIndex(x=>x.me)+1;
  if(DU.rank&&r!==DU.rank&&st==='play'&&G()>LEADIN+2&&performance.now()-DU.rankT>1200){DU.rankT=performance.now();
    if(r<DU.rank){mpBanner('up',TX('第 {n} 名',{n:r}),'','#ffd36b');mpBurst();vib(15)}else mpBanner('down',TX('第 {n} 名',{n:r}),'','#8fb2ff')}
  DU.rank=r;mpLad();
}
const ATKN=TXO({bump:'隕石',shrink:'觸碰範圍縮小',fog:'迷霧'}),ATKS={bump:' · '+TX('{n} 秒',{n:4}),shrink:' · '+TX('{n} 秒',{n:5}),fog:' · '+TX('{n} 秒',{n:3})};
function duelHit(j){   // j: 0-3 tier, 4 miss
  const d=score-(DU.lastS||0);DU.lastS=score;
  dsend({t:'st',s:score,c:combo,l:lifeP(),r:resolved,j});
  mpLadHit(DU.you,j,d);
  if(j===0){if(++DU.pstreak>=10){DU.pstreak=0;const k=['bump','shrink','fog'][Math.floor(Math.random()*3)];dsend({t:'atk',k});
    const S=mpStand().filter(x=>x.me||!x.fin&&!x.gone&&mpAiOf(x.i)<0&&mpShOf(x.i)<0),r=S.findIndex(x=>x.me),tg2=r>0?S[r-1]:S[1];   // the server sends it to the person just ahead (or 2nd when leading); AIs and starshades are never a target
    if(tg2)mpBanner('atk',TX('牽制 {name}',{name:tg2.name||TX('玩家')}),ATKN[k],'#7cf0ff')}}
  else DU.pstreak=0;
  mpRankCheck();hud();
}
function duelAttacked(k,from){
  if(mode!=='duel'||st!=='play')return;
  if(shield>0){shield--;hud();mpBanner('info',TX('護盾擋下牽制'),from?TX('來自 {name}',{name:from}):'','#7cf0ff');return}
  vib([30,40,30],8);flash.a=.2;flash.hue=320;
  if(k==='bump'){
    // the laid out meteors and items never make room for this one, so it keeps clear of those on the field and those that come while it is there (first 12 tries)
    const g=G(),due=DU.plan?DU.plan.L.filter(o=>o.t<g+4.4&&o.t+o.life+.4>g).map(o=>({x:FR.x+FR.w*o.x,y:FR.y+FR.h*o.y})):[];
    for(let t=0;t<24;t++){const x=FR.x+FR.w*rand(.3,.7),y=FR.y+FR.h*rand(.2,.8);if(t<12&&due.some(o=>Math.hypot(o.x-x,o.y-y)<FR.h*.3))continue;if(balls.every(b=>Math.hypot(b.x-x,b.y-y)>FR.h*.3)){bumps.push({x,y,Rm:Math.min(FR.w,FR.h)*.11,age:0,life:4});if(DU.wn>0)spEv('bump',{x,y});break}}}
  else if(k==='shrink'){DU.shrinkT=5;if(DU.wn>0)evq.push('shrink')}else{DU.fogT=3.5;if(DU.wn>0)evq.push('fog')}
  mpBanner('atk',from?TX('來自 {name} 的牽制',{name:from}):TX('受到牽制'),ATKN[k]+ATKS[k],'#ff5fa2');
  const f=$('#mpFr');if(f.animate)f.animate([{opacity:1},{opacity:0}],{duration:600,easing:'ease-out'});hud();
}
function duelSub(){
  const S=mpStand(),r=S.findIndex(x=>x.me),me=S[r];let t;
  t=TX('第 {n} 名 / {total}',{n:r+1,total:S.length})+(r>0?TX('・前一名差 {diff}',{diff:(S[r-1].s-me.s).toLocaleString()}):S[1]?TX('・領先 {diff}',{diff:(me.s-S[1].s).toLocaleString()}):'');
  $('#sub').textContent=t+(DU.shrinkT>0?TX('・［範圍縮小］'):'');
}
/* ---- live standings (DOM, right of the field): energy bars with a sparkler tip, rank swaps, neighbour gaps ---- */
const MPC=['#ff9ad1','#8fb2ff','#7cffaa','#c58bff','#ffa86b','#7cf0ff','#ff6f95','#e6ecff'],RMO=matchMedia('(prefers-reduced-motion: reduce)');
const LAD={rows:{},on:false,geo:null,pool:[],pk:0,fz:0};
function mpLadInit(){
  const L=$('#mpLad');for(const k of Object.keys(LAD.rows))LAD.rows[k].el.remove();LAD.rows={};
  for(const e of L.querySelectorAll('.mpk,.mpsp'))e.remove();LAD.pool=[];
  LAD.on=true;L.hidden=!LAD.on;$('#mpBn').innerHTML='';
  if(!LAD.on){clearInterval(LAD.fz);mpLadPlace();return}
  LAD.link=document.createElement('div');LAD.link.className='mpk';L.append(LAD.link);
  for(let k=0;k<64;k++){const s=document.createElement('i');s.className='mpsp';L.appendChild(s);LAD.pool.push(s)}
  for(const p of[{i:DU.you,me:true},...DU.board])mpRow(p.i,!!p.me);
  mpLadPlace();mpLad();clearInterval(LAD.fz);if(!RMO.matches)LAD.fz=setInterval(mpFizz,80);
}
function mpRow(i,me){
  const r=document.createElement('div'),c=me?'#ffd36b':MPC[i%MPC.length];r.className='lrw'+(me?' me':'');r.dataset.i=i;r.style.setProperty('--c',c);r.style.setProperty('--pc',c);
  r.innerHTML='<span class="flash"></span><span class="rk"></span><span class="nm"></span><span class="ss">0</span><span class="jd"></span><span class="cb"></span>'+(me?'<span class="gp"></span>':'')+'<span class="bar"><i></i></span><span class="tip"></span>';
  r.querySelector('.nm').innerHTML=mpNmHTML(i);$('#mpLad').appendChild(r);
  return LAD.rows[i]={el:r,ss:r.querySelector('.ss'),c,prev:-1,pct:0,v:0,s:0,cb:-1,y:0};
}
function mpLadOff(){LAD.on=false;clearInterval(LAD.fz);$('#mpLad').hidden=true;$('#mpBn').innerHTML=''}
function mpLadPlace(){   // follows the field: called from layout()
  const sa=safeIns(),bn=$('#mpBn'),fr=$('#mpFr');
  Object.assign(bn.style,{left:FR.x+'px',width:FR.w+'px',top:(FR.y+8)+'px',height:'60px'});
  Object.assign(fr.style,{left:FR.x+'px',width:FR.w+'px',top:FR.y+'px',height:FR.h+'px'});spPlace();
  if(!LAD.on)return;
  const x0=FR.x+FR.w+12,w=Math.min(170,W-x0-Math.max(8,sa.r+4)),hb=$('#hud').getBoundingClientRect().bottom||0,top=Math.max(sa.t+4,FR.y-18,hb+2),avail=H-top-Math.max(8,sa.b+4)-18,n=Object.keys(LAD.rows).length||1;
  const RH=Math.max(30,Math.min(50,Math.floor(avail/n))),rh=RH-6;
  LAD.geo={RH,rh,w,BW:w-38,cmp:rh<40};
  const L=$('#mpLad');Object.assign(L.style,{left:x0+'px',top:top+'px',width:w+'px',height:(H-top)+'px'});L.classList.toggle('cmp',rh<40);
  for(const o of Object.values(LAD.rows)){o.el.style.width=w+'px';o.el.style.height=rh+'px'}
  mpLad();
}
// the compact ladder has room for one gap only: the chaser closing in matters most, then the gap to the one ahead
function mpGapOne(me,a,b,near){const sp=(c,t)=>'<span class="'+c+'">'+t+'</span>';return near?sp('hot',TX('逼近 {diff}',{diff:(me.s-b.s).toLocaleString()})):a?sp('cool',TX('差 {diff}',{diff:(a.s-me.s).toLocaleString()})):b?sp('cool',TX('後 {diff}',{diff:(me.s-b.s).toLocaleString()})):''}
// bar position: in the compact ladder (8 seats) the combo text sits left of the bar and the judgement right of it (index.html .mplad.cmp)
function mpTipX(o){const g=LAD.geo;if(!g.cmp)return 30+g.BW*o.pct/100;const l=o.el.classList.contains('me')?86:78;return l+(g.w-l-56)*o.pct/100}
function mpLad(){
  if(!LAD.on||!LAD.geo)return;const {RH,rh}=LAD.geo,Y0=18,S=mpStand();
  const live=S.filter(e=>!e.out&&!e.gone),top=live.length?Math.max(...live.map(e=>e.s)):0,lo=live.length?Math.min(...live.map(e=>e.s))*.8:0;
  const mi=S.findIndex(e=>e.me);
  S.forEach((e,k)=>{const o=LAD.rows[e.i]||mpRow(e.i,!!e.me),r=o.el,out=!!(e.out||e.gone);
    o.y=Y0+k*RH;r.style.top=o.y+'px';r.querySelector('.rk').textContent=k+1;o.s=e.s;
    o.pct=out?0:top>lo?Math.max(4,(e.s-lo)/(top-lo)*100):4;
    r.querySelector('.bar i').style.width=o.pct+'%';r.querySelector('.tip').style.left=mpTipX(o)+'px';
    r.classList.toggle('out',out);r.classList.toggle('fire',e.c>=20&&!out);r.classList.toggle('spw',SP.on&&e.i===SP.i);
    const cb=e.c>=10&&!out?e.c:0;if(cb!==o.cb){o.cb=cb;r.querySelector('.cb').textContent=cb?TX('連擊 {n}',{n:cb}):''}
    if(out)r.querySelector('.ss').textContent=e.gone?TX('離線@@gone'):TX('出局');
    if(o.prev>=0&&k!==o.prev&&r.animate&&!RMO.matches){const up=k<o.prev;
      r.animate([{boxShadow:up?'inset 0 0 0 2px #fff,0 0 22px 4px #ffcc4d':'inset 0 0 0 2px #ff4d7a,0 0 18px 3px #ff4d7a'},{boxShadow:'none'}],{duration:800,easing:'ease-out'});
      if(up)mpSparks(o,10)}
    o.prev=k});
  const me=S[mi],a=S[mi-1],b=S[mi+1]&&!S[mi+1].out&&!S[mi+1].gone?S[mi+1]:null,near=!!b&&!me.out&&me.s-b.s<800;
  const gp=LAD.rows[DU.you]&&LAD.rows[DU.you].el.querySelector('.gp');
  if(gp)gp.innerHTML=me.out?'':LAD.geo.cmp?mpGapOne(me,a,b,near):(a?'<span class="cool">'+TX('差 {diff}',{diff:(a.s-me.s).toLocaleString()})+'</span>':'')+(b?'<span class="'+(near?'hot':'cool')+'">'+(near?TX('逼近 {diff}',{diff:(me.s-b.s).toLocaleString()}):TX('後 {diff}',{diff:(me.s-b.s).toLocaleString()}))+'</span>':'');
  LAD.link.classList.toggle('on',near);if(near){LAD.link.style.top=(Y0+mi*RH+rh/2)+'px';LAD.link.style.height=RH+'px'}
  $('#mpHot').textContent=near?TX('· 纏鬥中'):'';
}
function mpLadFrame(){   // rolling numbers, every frame while racing
  if(!LAD.on)return;
  for(const o of Object.values(LAD.rows)){if(o.el.classList.contains('out')||o.v===o.s)continue;
    o.v+=(o.s-o.v)*.25;if(Math.abs(o.s-o.v)<1)o.v=o.s;o.ss.textContent=Math.round(o.v).toLocaleString()}
}
const JN=TXA(['完美','極佳','良好','尚可','失誤']),JC=['#ffd36b','#7cf0ff','#7cffaa','#9aa3c7','#ff6f95'];
function mpLadHit(i,j,d){
  const o=LAD.rows[i];if(!LAD.on||!o||j<0||j>4||!o.el.animate)return;
  const jd=o.el.querySelector('.jd');jd.textContent=j<4&&d>0&&!(LAD.geo&&LAD.geo.cmp)?'+'+d.toLocaleString()+' '+JN[j]:JN[j];jd.style.color=JC[j];
  jd.animate([{opacity:1,transform:'translateY(4px)'},{opacity:0,transform:'translateY(-6px)'}],{duration:600,easing:'ease-out'});
  const f=o.el.querySelector('.flash');f.style.background=JC[j];f.animate([{opacity:.2},{opacity:0}],{duration:350,easing:'ease-out'});
}
function mpSpark(x,y,dx,dy,c,ms,big){
  const s=LAD.pool[LAD.pk++%LAD.pool.length];if(!s||!s.animate)return;s.className='mpsp'+(big?' big':'');s.style.setProperty('--pc',c);s.style.left=x+'px';s.style.top=y+'px';
  s.animate([{opacity:1,transform:'translate(0,0)'},{opacity:0,transform:'translate('+dx+'px,'+dy+'px)'}],{duration:ms,easing:'ease-out'});
}
function mpFizz(){   // the sparkler: a few tiny sparks keep flying off every bar's tip
  if(!LAD.on||document.hidden||!LAD.geo||st!=='play')return;const {rh}=LAD.geo;
  for(const o of Object.values(LAD.rows)){if(o.el.classList.contains('out'))continue;const x=mpTipX(o),y=o.y+rh-7;
    const a=-Math.PI*(.15+Math.random()*.7),d=6+Math.random()*14;mpSpark(x,y,Math.cos(a)*d-Math.random()*6,Math.sin(a)*d,o.c,250+Math.random()*300)}
}
function mpSparks(o,n){if(!LAD.geo)return;for(let k=0;k<n;k++){const a=Math.random()*6.28;mpSpark(20+Math.random()*(LAD.geo.w-40),o.y+LAD.geo.rh/2,Math.cos(a)*40,Math.sin(a)*26,o.c,600,true)}}
function mpBurst(){const o=LAD.rows[DU.you];if(!LAD.on||!o||!o.el.animate||RMO.matches)return;
  const b=document.createElement('i');b.className='mpsp big';b.style.cssText='left:16px;top:'+(o.y+LAD.geo.rh/2)+'px;width:10px;height:10px;margin:-5px 0 0 -5px;background:none;border:2px solid #ffd36b;box-shadow:none';
  $('#mpLad').appendChild(b);b.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(14)'}],{duration:600,easing:'ease-out'}).onfinish=()=>b.remove()}
// neon banner on the field's top edge: rank up (gold, rises), rank down (blue, sinks), being slowed down / slowing someone
function mpBanner(kind,t,sub,c,long){
  const w=$('#mpBn');w.classList.toggle('long',!!long);
  w.innerHTML='<div class="'+kind+'" style="--c:'+c+'"><span class="line"></span><span class="t">'+esc(t)+'</span>'+(sub?'<span class="s">'+esc(sub)+'</span>':'')+'</div>';
  clearTimeout(DU.bnT);DU.bnT=setTimeout(()=>{w.innerHTML=''},long?2300:1500);
  if(w.animate&&!RMO.matches)w.animate([{transform:'translate(-3px,1px)'},{transform:'translate(3px,-1px)'},{transform:'translate(-1px,1px)'},{transform:'none'}],{duration:300});
}
function drawDuel(x){
  if(DU.fogT>0){   // fog covers the middle of the field; both lines stay visible
    const a=Math.min(1,DU.fogT/.5)*.82,g=x.createLinearGradient(FR.x,0,FR.x+FR.w,0);
    g.addColorStop(0,'rgba(40,30,70,0)');g.addColorStop(.18,`rgba(40,30,70,${a})`);g.addColorStop(.82,`rgba(40,30,70,${a})`);g.addColorStop(1,'rgba(40,30,70,0)');
    x.fillStyle=g;x.fillRect(FR.x,FR.y,FR.w,FR.h);
  }
  if(DU.sprint&&st==='play'){x.save();x.strokeStyle=`hsla(48,100%,60%,${.35+.25*Math.sin(time*8)})`;x.lineWidth=3;rr(x,FR.x-4,FR.y-4,FR.w+8,FR.h+8,12);x.stroke();x.restore()}
  mpLadFrame();
}

/* ---- spectate (docs/spectate-spec.md): live relay of one player's field ---- */
// Sender (someone watches me, wcnt.n>0): about every 66 ms {t:'v',g,b,e,s,c,l,k}. 't' stays the first key: the server tells frames apart by the start of the string.
//   g = my game clock, b = balls [x,y] in 0..1 of the field, e = events since the last frame (hit [0..3,x,y], miss [4,x,y], ['bump',x,y], 'fog', 'shrink'),
//   s c l = score, combo, life, k = [orb,trail,hit,frame,bg] ids ('' = default), sent when it changes, when someone new starts watching, and every 5 s.
// Viewer: frames are interpolated about 100 ms behind the newest one, the trail and the beat cues are made here (same song, level and clock),
// events replay the normal effects at the right place, the look comes from k through PPLC.look(). Nothing is ever sent to the watched player.
let spLast=0,spK='',spKT=0;
const n3=v=>Math.round(v*1000)/1000;
function spEv(c,b,ti,cents){if(evq.length<24){const o=[c,n3((b.x-FR.x)/FR.w),n3((b.y-FR.y)/FR.h)];if(ti>=0)o.push(ti,Math.round(cents||0));evq.push(o)}}   // a hit also carries the chart target index and the pitch offset (cents) so the viewer plays the same note; a miss is silent here and there
function spMyLook(){
  if(!COS||(window.PPLSHOP&&window.PPLSHOP.MODE==='web'))return['','','','',''];   // the live web version: what was taken in the test period is not shown to others
  return['orb','trail','hit','frame','bg'].map(sl=>{const id=COS.state.eq[sl];return id&&id!==COS.defaults[sl]?id:''})}
function spSend(now){
  if(mode!=='duel'||st!=='play'||paused||!DU.ws||now-spLast<62)return;spLast=now;
  const o={t:'v',g:n3(G()),b:balls.slice(0,8).map(b=>[n3((b.x-FR.x)/FR.w),n3((b.y-FR.y)/FR.h)]),e:evq.splice(0,10),s:score,c:combo,l:lifeP(),m:mlFull()?-1:mlv};
  const k=spMyLook(),kk=k.join('|');if(kk!==spK||now-spKT>5000){spK=kk;spKT=now;o.k=k}
  let j=JSON.stringify(o);if(j.length>900){o.e=[];j=JSON.stringify(o)}   // the server drops frames over 1000 bytes
  try{if(DU.ws.readyState===1)DU.ws.send(j)}catch(e){}
}
function spEye(){const on=mode==='duel'&&st==='play'&&DU.wn>0;$('#mpEye').hidden=!on;if(on)$('#mpEyeN').textContent=DU.wn}

const spNum=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const specAlive=()=>mpStand().filter(x=>!x.me&&!x.fin&&!x.gone&&!x.out&&mpAiOf(x.i)<0&&mpShOf(x.i)<0);   // in the order of the standings
function spLook(k){   // the watched player's equipment; anything missing or unknown is the default
  if(!COS)return;const sl=['orb','trail','hit','frame','bg'],tr={};
  for(let j=0;j<5;j++){const id=Array.isArray(k)?dCos(k[j]):'';tr[sl[j]]=id&&COS.byId[id]&&COS.byId[id].cat===sl[j]?id:COS.defaults[sl[j]]}
  COS.state.trial=tr;COS.bump()}
function spFrame(d){   // one frame from the server: every field is checked, nothing is trusted
  if(!SP.on||!d||dInt(d.i,-1,MP_MAX-1)!==SP.i||!spNum(d.g,-5,36000)||!Array.isArray(d.b)||d.b.length>8)return;
  const b=[];for(const q of d.b){if(!Array.isArray(q)||!spNum(q[0],-.5,1.5)||!spNum(q[1],-.5,1.5))return;b.push([q[0],q[1]])}
  const e=[];if(Array.isArray(d.e))for(const x of d.e.slice(0,16)){
    if(x==='fog'||x==='shrink')e.push(x);
    else if(Array.isArray(x)&&(x.length===3||x.length===5||(x.length===4&&x[0]==='arc'))&&spNum(x[1],-.5,1.5)&&spNum(x[2],-.5,1.5)&&(x[0]==='bump'||x[0]==='arc'||x[0]==='arcw'||(Number.isInteger(x[0])&&x[0]>=0&&x[0]<=4))){const o=[x[0],x[1],x[2]];   // 'arc' / 'arcw' (star arc start / won) are newer: an older viewer skips them   // old 3-item hits carry no note and stay silent
      if(x.length===5&&Number.isInteger(x[0])&&x[0]<=3&&Number.isInteger(x[3])&&x[3]>=0&&x[3]<1e5&&spNum(x[4],-30,30))o.push(x[3],x[4]);
      e.push(o)}}
  const f={g:d.g,b,e,s:dInt(d.s,0,1e8),c:dInt(d.c,0,1e5),l:dInt(d.l,0,100),m:Number.isInteger(d.m)&&d.m>=-1&&d.m<=3?d.m:-1,done:false},last=SP.fr[SP.fr.length-1];
  if(last&&f.g<=last.g)return;
  if(Array.isArray(d.k))spLook(d.k);
  SP.Dw.push((duelNow()-DU.startAt)/1000-f.g);if(SP.Dw.length>60)SP.Dw.shift();SP.D=Math.min(...SP.Dw);   // the shortest delay seen lately: the newest frame's age
  SP.fr.push(f);if(SP.fr.length>60)SP.fr.shift();
  if(SP.old){SP.old=false;$('#spNote').hidden=true}
}
function spCues(){const o=[];if(!tg.length)return o;for(let j=0;j<nb;j++){const ti=SP.pi+j;if(ti<tg.length)o.push({ti,side:sideOf(ti)})}return o}
function spDir(f,x,y){   // which way the watched ball leaves (as b.dy), from the next frame: keeps the words out of its way
  const q=f&&SP.fr[SP.fr.indexOf(f)+1];if(!q)return 0;
  let j=-1,m=1e9;f.b.forEach((p,k)=>{const d=Math.hypot(FR.x+FR.w*p[0]-x,FR.y+FR.h*p[1]-y);if(d<m){m=d;j=k}});
  const a=f.b[j],c=q.b[j];if(!a||!c)return 0;
  const dx=(c[0]-a[0])*FR.w,dy=(c[1]-a[1])*FR.h,h=Math.hypot(dx,dy);return h>1?clamp(dy/h,-.95,.95):0;
}
function specEv(e,f){
  if(e==='fog'){DU.fogT=3.5;return}
  if(e==='shrink'){DU.shrinkT=5;return}
  const x=FR.x+FR.w*e[1],y=FR.y+FR.h*e[2];
  if(e[0]==='bump'){if(bumps.length<10)bumps.push({x,y,Rm:Math.min(FR.w,FR.h)*.1,age:0,life:4});return}
  if(e[0]==='arc'){let q=null,qd=1e9;for(const c of balls){const dd=Math.abs(c.y-y);if(dd<qd){qd=dd;q=c}}if(q){q.arcV=time+1.6;q.arcTr={pts:[],end:0}}return}   // the ball's positions already carry the bend; this only lights its ribbon
  if(e[0]==='arcw'){arcTxt(x,y);flash.a=Math.max(flash.a,.1);flash.hue=272;return}
  const j=e[0],nx=x>FR.x+FR.w/2?-1:1,old=nx<0?1:3,lineX=old===1?FR.x+FR.w:FR.x,dir=spDir(f,x,y);
  let b=null,bd=1e9;for(const q of balls){const dd=Math.abs(q.y-y);if(dd<bd){bd=dd;b=q}}
  if(b){b.sq=1;b.sqn=old}
  if(j===4){hitTxt(x+nx*40,y,dir,[[TX('失誤'),1.2]],350,1);rings.push({x,y,r0:BR,life:.7,max:.7,hue:350,w:5});burst(x,y,350,24,BR*14,.8);
    if(!SET.lowFx){shake=Math.max(shake,4);flash.a=.1;flash.hue=350}return}
  const T=TIERS[j];hitTxt(x+nx*40,y,dir,[[T.n,j===0?1.5:j===1?1.25:1]],T.hue,.9);
  if(e.length===5&&e[3]<tg.length&&AC&&AC.state==='running')playMel(e[3],e[4],T.vol,SP.rg);   // the watched player's melody note, same voice and loudness as in their own game
  if(COS&&!COS.look().hit.def)cosHit({x,y,fx:b&&b.fx},lineX,nx);
  else{for(let i=0;i<T.ring;i++)rings.push({x,y,r0:BR*(1+i*.4),life:.5+i*.12,max:.5+i*.12,hue:T.hue+i*20,w:4-i*.8});burst(x,y,T.hue,T.part,BR*16,.8)}
  shake=Math.max(shake,T.shake*.6);edgeGlow[old]=j===0?1:j===1?.75:j===2?.5:.3;edgeHue[old]=T.hue;
  if(j===0)lineLit(lineX,nx,y,T.hue);
}
function specMusic(){   // the same backing track as in the race, on the shared clock
  const Gn=G(),L=latS();
  while(bi<bkList.length&&timeOf(bkList[bi][0]/100)-L<Gn+1){
    const n=bkList[bi++],t0=timeOf(n[0]/100),w=t0-Gn-L;if(t0>endAt-.8)continue;
    if(w>-.05){const k=n[3],full=mlFull();
      if(k===2){if(full||mlv>=1||n[2]===36)drum(n[2],Math.max(0,w))}
      else if(k===3){if(full||mlv>=2)cvoice(n[2],Math.max(0,w),n[1]/100/SPD,.12)}
      else voice(n[2],Math.max(0,w),n[1]/100/SPD,.16*bkV[bi-1]*(full||mlv>=1||n[2]<52?1:.45),0,false)}}
}
function specStep(dt){   // called from update() while spectating
  if(!DU.ws||mode!=='duel'){specOff(true);return}
  if(DU.fogT>0)DU.fogT-=dt;if(DU.shrinkT>0)DU.shrinkT-=dt;
  for(let i=bumps.length-1;i>=0;i--){const o=bumps[i];o.age+=dt;if(o.age>o.life+.4)bumps.splice(i,1)}
  const F=SP.fr,gref=(duelNow()-DU.startAt)/1000,rg=F.length?gref-SP.D-.1:gref-.1;SP.rg=rg;
  while(SP.pi<tg.length&&tT(SP.pi)<rg-.1)SP.pi++;
  if(F.length){
    for(const f of F){if(f.g>rg)break;if(!f.done){f.done=true;SP.s=f.s;SP.c=f.c;SP.l=f.l;SP.m=f.m;if(f.m>=0)mlv=f.m;for(const e of f.e)specEv(e,f)}}
    let a=F[0],c=F[0];
    for(let i=0;i<F.length;i++){if(F[i].g<=rg){a=F[i];c=F[i+1]||F[i]}else{if(i===0)a=c=F[0];break}}
    const u=c.g>a.g?clamp((rg-a.g)/(c.g-a.g),0,1):0,n=a.b.length,bl=SP.bl;
    while(bl.length<n)bl.push({x:0,y:0,dx:0,dy:0,v:0,pop:1,ti:-1,side:1,win:null,trail:[],sq:0,sqn:0,laps:0});bl.length=n;
    for(let j=0;j<n;j++){const p=a.b[j],q=c.b[j]||p,b=bl[j];b.x=FR.x+FR.w*(p[0]+(q[0]-p[0])*u);b.y=FR.y+FR.h*(p[1]+(q[1]-p[1])*u);trailStep(b);if(b.arcV>time)arcPush(b)}
    while(F.length>3&&F[1].g<rg-1)F.shift();
  }
  for(const b of balls)if(b.sq>0)b.sq=Math.max(0,b.sq-dt*6);
  if(!F.length&&!SP.old&&performance.now()-SP.t0>30000){SP.old=true;$('#spNote').hidden=false}   // no frame in 30 s: an older version that cannot relay
  if(useAC&&AC&&AC.state==='running')specMusic();
  const now=performance.now();if(now-(SP.ut||0)>120){SP.ut=now;spStat()}
}
function spStat(){
  const b=DU.board.find(x=>x.i===SP.i),f=SP.fr.length>0,s=f?SP.s:b?b.s:0,c=f?SP.c:b?b.c:0,l=f?SP.l:b?b.l:100;
  const t=s.toLocaleString()+(f?TX('・連擊 {combo}・生命 {life}%',{combo:c,life:l}):'');if(t!==SP.txt){SP.txt=t;$('#spSt').textContent=t}
}
function spUI(){
  if(!SP.on)return;const S=mpStand(),k=S.findIndex(x=>x.i===SP.i),al=specAlive();
  $('#spBar').hidden=false;$('#spNm').textContent=mpName(SP.i);$('#spRk').textContent=k>=0?TX('第 {n} 名',{n:k+1}):'';
  $('#spPrev').hidden=$('#spNext').hidden=al.length<2;spStat();
}
function specGo(i){
  if(mode!=='duel'||!DU.myFin||DU.res||!DU.ws)return;
  if(!SP.on){
    SP.on=true;$('#end').classList.add('hidden');
    balls=[];bumps=[];items=[];rings=[];floats=[];parts=[];aims=[];hfx=[];
    DU.fogT=0;DU.shrinkT=0;shield=0;starT=0;exitT=0;paused=false;resumeCD=0;
    SP.hv=$('#hud').style.visibility;$('#hud').style.visibility='hidden';
    cutAll();bi=bkList.findIndex(n=>timeOf(n[0]/100)-latS()>=G());if(bi<0)bi=bkList.length;
    mpLadInit();$('#mpLad').classList.add('sp');SP.pi=0;spPlace();
  }
  SP.i=i;SP.fr=[];SP.Dw=[];SP.D=0;SP.t0=performance.now();SP.old=false;SP.s=0;SP.c=0;SP.l=100;SP.m=-1;SP.txt='';SP.bl=balls=[];
  $('#spNote').hidden=true;spLook(null);dsend({t:'watch',i});spUI();mpLad();
}
// show: true = back to the settlement table, 'res' = just unhide it (the final results are on their way), false = leaving the race screen altogether
function specOff(show){
  if(!SP.on)return;SP.on=false;dsend({t:'watch',i:-1});
  balls=[];SP.bl=[];bumps=[];rings=[];floats=[];parts=[];hfx=[];DU.fogT=0;DU.shrinkT=0;cutAll();
  if(COS){COS.state.trial=null;COS.bump()}
  $('#hud').style.visibility=SP.hv||'';
  for(const o of['#spBar','#spPrev','#spNext','#spNote'])$(o).hidden=true;
  $('#mpLad').classList.remove('sp');mpLadOff();
  if(show){$('#end').classList.remove('hidden');if(show===true&&mode==='duel'&&DU.myFin)duelResult()}
}
function specNext(dir,ended){   // dir: next (1) / previous (-1) player still racing; ended: the watched one just finished, go on to the next
  const full=specAlive(),k=full.findIndex(x=>x.i===SP.i),L=ended?full.filter(x=>x.i!==SP.i):full;
  if(!L.length){specOff(true);return}
  if(ended)specGo(L[k>=0?Math.min(k,L.length-1):0].i);
  else if(L.length>1)specGo(L[(k+dir+L.length)%L.length].i)
}
function specCheck(){   // the scoreboard moved: the watched player may have finished or left
  if(!SP.on)return;const b=DU.board.find(x=>x.i===SP.i);
  if(b&&(b.fin||b.gone))specNext(1,true);else spUI();
}
function spBtn(){   // settlement table: the watch button, and the automatic entry 2 s after finishing
  const al=mode==='duel'&&DU.ws&&!DU.left?specAlive():[];$('#bWatch').hidden=!al.length;
  if(!DU.spAuto&&al.length&&!SP.on)DU.spAuto=setTimeout(()=>{if(mode==='duel'&&DU.myFin&&!DU.res&&!SP.on){const a=specAlive();if(a.length)specGo(a[0].i)}},2000);
}
function spPlace(){
  const set=(id,o)=>Object.assign($(id).style,o),my=FR.y+FR.h/2-20;
  set('#spBar',{left:FR.x+'px',width:FR.w+'px',top:(FR.y+6)+'px'});
  set('#spPrev',{left:(FR.x+6)+'px',top:my+'px'});set('#spNext',{left:(FR.x+FR.w-46)+'px',top:my+'px'});
  set('#spNote',{left:FR.x+'px',width:FR.w+'px',top:(FR.y+FR.h/2-14)+'px'});
}

/* ---- results: one screen. Left: my place, score, podium. Right: everyone, my judgments, buttons ---- */
// my beat log for the room, sent once just before 'fin': the whole log when I finished, else the beats settled so far (life ran out, left the screen).
// {t:'lg'} must be the first key (the server recognises it by its start); about 5 KB for the longest song, the server accepts 16 KB.
function duelLog(ok){
  const R=RUN;if(!R||!R.duel||!R.ok||R.sent||!DU.lg)return;R.sent=true;
  const len=ok?R.log.length:(R.seq.length?Math.max(...R.seq)+1:0);if(!(len>0&&len<=R.log.length))return;
  const m=JSON.stringify({t:'lg',log:R.log.slice(0,len),star:starRanges(R.star,len),seq:R.seq.slice()});
  if(m.length<=16000)dsend(m);
}
function duelFinish(ok,rank,acc){
  DU.myFin={s:score,ok,acc,rank:ok?rank:'—',mc:maxCombo};duelLog(ok);dsend({t:'fin',...DU.myFin});
  mpLadOff();DU.wn=0;evq.length=0;spEye();DU.spAuto=0;
  $('#deK').textContent=TX('{n} 人對戰',{n:DU.n});$('#deS').textContent=TX('《{song}》',{song:song.name})+' · '+D.n;
  $('#deXp').hidden=true;$('#deMe').innerHTML=TX('本局成績・完美<b>{t0}</b>・極佳<b>{t1}</b>・良好<b>{t2}</b>・尚可<b>{t3}</b>・失誤<b>{miss}</b>・最高連擊<b>{combo}</b>',{t0:tierCount[0],t1:tierCount[1],t2:tierCount[2],t3:tierCount[3],miss:missCount,combo:maxCombo});
  duelResult();
}
const mpPl=x=>{if(x.av||x.pl||x.ti)return x;const p=DU.players.find(q=>q.i===x.i);return p||x};   // the result rows carry what each one wears; others fall back to the room's seats
const mpIsAi=x=>!!x.ai||mpAiOf(x.i)>=0;
const mpIsSh=x=>!mpIsAi(x)&&(!!x.sh||mpShOf(x.i)>=0);   // a starshade row (v67): not a person, not an AI
const mpIsVirt=x=>mpIsAi(x)||mpIsSh(x);   // not a person: no place, not counted
const mpNm=x=>{const p=mpPl(x),a=mpIsAi(x),sh=mpIsSh(x),aid=a?(x.aid||Math.max(0,mpAiOf(x.i))):0;return '<span class="who'+(a?' aiw':sh?' aiw shn':'')+'"'+(a?' data-aid="'+aid+'" role="button" tabindex="0"':sh?' data-sh="'+(x.sd||Math.max(0,mpShOf(x.i)))+'" data-nm="'+esc(x.name)+'" role="button" tabindex="0"':'')+'>'+whoAv(p,22)+whoNm(p,x.name)+(a?AIT:sh?SHT:'')+'</span>'};
function mpEndBtns(on){$('#bAgain').disabled=!on;$('#bRoom').disabled=!on}
function duelResult(){
  const me=DU.myFin;if(!me)return;const R=DU.res,res=$('#deR'),sc=$('#deSc');
  const tr=(k,x,cls,c4,c5,c6)=>'<div class="dtr'+cls+'" data-i="'+x.i+'"><b>'+k+'</b><span>'+mpNm(x)+'</span><span class="r">'+x.s.toLocaleString()+'</span><span class="c">'+c4+'</span><span class="r">'+c5+'</span><span class="x">'+c6+'</span></div>';
  const hd='<div class="dtr hd"><span></span><span>'+TX('玩家')+'</span><span class="r">'+TX('分數')+'</span><span class="c">'+TX('評級')+'</span><span class="r">'+TX('最高連擊@@col')+'</span><span class="x">'+TX('差距')+'</span></div>';
  if(!R){
    const lost=DU.left||!DU.ws,done=1+DU.board.filter(b=>b.fin||b.gone).length;
    res.className='dres sm';res.style.setProperty('--c',lost?'#ff6f95':'#7cf0ff');res.textContent=lost?TX('連線中斷'):TX('等待其他玩家');
    sc.innerHTML='<b>'+me.s.toLocaleString()+'</b>'+(me.ok?TX('評級 {rank}',{rank:esc(me.rank)}):TX('出局'));$('#dePod').innerHTML='';
    const S=mpStand();
    $('#deT').innerHTML=hd+S.map((x,k)=>tr(k+1,x,(x.me?' me':'')+(x.gone||x.out?' out':''),x.me?(me.ok?esc(me.rank):TX('出局')):x.gone?TX('離線@@gone'):x.fin?(x.out?TX('出局'):TX('完成')):TX('比賽中@@row'),x.me?me.mc:x.fin?'':'—','')).join('');
    $('#deN').textContent=lost?TX('與伺服器的連線中斷，無法取得最終名次。'):TX('其他玩家完成後顯示最終名次（{done} / {n}）',{done:done,n:DU.n});
    mpEndBtns(false);spBtn();
    // if the results never arrive, allow going back to the room after a while (the server accepts it after 20 s)
    clearTimeout(DU.waitT);if(!lost)DU.waitT=setTimeout(()=>{if(DU.myFin===me&&!DU.res&&DU.ws)mpEndBtns(true)},22000);return}
  const hum=R.filter(x=>!mpIsVirt(x)),multi=hum.length<R.length&&hum.length>=2,L=multi?hum:R;   // v67: with 2+ people the place counts only the people; AI rows are shown without a place
  const pos=L.findIndex(x=>x.i===DU.you)+1,m=R.find(x=>x.i===DU.you)||{s:me.s,ok:me.ok,acc:me.acc,rank:me.rank};
  let t;
  t=pos===1?TX('冠軍'):pos>0?TX('第 {n} 名',{n:pos}):'—';
  const col=pos===1?'#ffd36b':pos===2||pos===3?'#cfe6ff':'#8fb2ff';
  res.className='dres';res.style.setProperty('--c',col);res.textContent=t;
  res.style.fontSize='';for(let fs=parseFloat(getComputedStyle(res).fontSize);res.offsetWidth>res.parentElement.clientWidth&&fs>16;){fs-=2;res.style.fontSize=fs+'px'}   // v67.1: a long headline (Champion!) shrinks to the column instead of running out of it
  sc.innerHTML='<b>'+m.s.toLocaleString()+'</b>'+(m.ok?TX('評級 {rank}',{rank:esc(m.rank)})+' · '+TX('精準度 {acc}',{acc:pct(Math.round(m.acc*10000))}):TX('出局'));
  const top=[[2,L[1]],[1,L[0]],[3,L[2]]].filter(x=>x[1]),av=innerHeight<=420?36:innerHeight<=480?44:innerHeight>=620?64:56;   // v67.1: only the pedestals that exist; the avatar shrinks on short screens
  $('#dePod').innerHTML=top.map(([pl,x])=>'<div class="pc p'+pl+'">'+whoAv(mpPl(x),av)+'<span class="pn">'+whoNm(mpPl(x),x.name)+'</span>'+(mpIsAi(x)||mpIsSh(x)?'<span class="pt">'+(mpIsAi(x)?AIT:SHT)+'</span>':'')+'<div class="bk">'+pl+'</div></div>').join('');
  const gone=new Set(DU.board.filter(b=>b.gone&&!b.fin).map(b=>b.i));
  $('#deT').innerHTML=hd+R.map((x,k)=>{const off=gone.has(x.i)&&!x.ok;return tr(multi?(mpIsVirt(x)?'·':hum.indexOf(x)+1):k+1,x,(x.i===DU.you?' me':'')+(x.ok?'':' out'),off?TX('離線@@gone'):x.ok?esc(x.rank):TX('出局'),x.mc,x.i===DU.you?'—':x.ok?(x.s-m.s>0?'+':'')+(x.s-m.s).toLocaleString():'')}).join('');
  $('#deN').textContent='';mpEndNote();
  mpEndBtns(!!DU.ws);$('#bWatch').hidden=true;
  if(pos===1)vib([20,40,20,40,60],7);
}
function duelXpShow(d){   // { lv: the settled state with gain, duel: { n, place, mult } }: one line under my score, and the level-up notice
  const s=d&&d.lv?lvClean(d.lv):null,e=$('#deXp');if(!s||s.gain==null||!e)return;
  lvSet(s);const D=d.duel&&typeof d.duel==='object'?d.duel:{},m=Math.round(Math.max(1,Math.min(10,+D.mult||1))*10)/10;
  e.innerHTML=lvBadge(s.lv)+'<b>+'+s.gain.toLocaleString()+'</b> '+TX('經驗')+(m>1?' · '+TX('對戰獎勵 ×{m}',{m}):'');e.hidden=false;
  if(s.ups&&s.ups.length&&!$('#end').classList.contains('hidden'))lvUpShow(s);
}
function mpAiNote(){   // v67: with AI in the round: "places count people only" (2+ people) or "no rank this round" (one person + AI)
  const R=DU.res;if(!R)return'';const n=R.filter(x=>!mpIsVirt(x)).length;
  return n<R.length?(n>=2?TX('名次僅計真人玩家'):TX('本場不計對戰名次與成就')):'';
}
function mpEndNote(){   // on the result screen: who already went back for another round (quick match counts down once 2 are back)
  if($('#end').classList.contains('hidden')||mode!=='duel'||!DU.res)return;
  const C=DU.cfg,racing=p=>DU.phase==='play'&&!!DU.seatSet&&DU.seatSet.includes(p.i),back=C.qm?DU.players.filter(p=>p.back&&p.i!==DU.you&&!p.ai&&!p.sh&&!racing(p)):[];   // one who is already in the next round is not "wanting another one"   // only quick match tracks who is back
  const mine=DU.res.find(x=>x.i===DU.you),an=mpAiNote(),nv0=ME&&mine&&mine.v===0?TX('這一局不計入對戰成就'):'',nv=[an,nv0].filter(Boolean).join(' · ');   // the server says this round does not count for me (a guest never gets the line)
  if(!DU.ws){$('#deN').textContent=(nv?nv+' · ':'')+TX('連線已中斷。');return}
  const s=DU.auto?Math.max(0,Math.ceil((DU.auto-duelNow())/1000)):0;
  const t=back.length?(back.length>3?TX('{names} 等 {n} 人 想再來一局',{names:back.map(p=>p.name).slice(0,3).join(TX('、')),n:back.length}):TX('{names} 想再來一局',{names:back.map(p=>p.name).slice(0,3).join(TX('、'))}))+(C.qm&&DU.auto?' · '+TX('{sec} 秒後開始',{sec:s}):''):'';
  $('#deN').textContent=nv?(t?nv+' · '+t:nv):t;
}
function duelAgain(ready){
  $('#end').classList.add('hidden');$('#end').classList.remove('duel');hudShow(false);st='menu';balls=[];mode='normal';layout();mpLadOff();
  DU.wantReady=!!ready&&!DU.cfg.qm;dsend({t:'again'});
  if(DU.ws&&DU.code)mpSelOpen();else{mpRestore();$('#duel').classList.remove('hidden');duelView()}
}
$('#bDuel').onclick=()=>duelOpen();
$('#dAiTop').onclick=()=>{const k=Math.max(0,Math.min(SONGS.length-1,si));lbOpen(k,DU.lob.di>=0?DU.lob.di:di,'ai')};
navTap('#dNew',duelCreate);
navTap('#dGo',()=>duelJoin($('#dCode').value));
$('#dCode').addEventListener('keydown',e=>{if(e.key==='Enter')duelJoin($('#dCode').value)});
navTap('#qGo',mpMatch);
$('#qDi').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b)return;DU.lob.di=+b.dataset.d;lsSet('ppl-qdi',String(DU.lob.di));mpLobbyUI();mpRooms()};
navTap('#rRef',()=>mpRooms());
$('#dRooms').onclick=e=>{const b=e.target.closest('button.rm');if(!b||b.classList.contains('off'))return;duelJoin(b.dataset.code)};
/* ---- game-styled dropdown: pill button + dark option panel (replaces the OS-drawn <select> list) ---- */
let DDopen=null;
function makeDD(host,label){
  const btn=document.createElement('button'),txt=document.createElement('span'),ar=document.createElement('i');
  btn.type='button';btn.className='ddb';btn.setAttribute('aria-haspopup','listbox');btn.setAttribute('aria-expanded','false');
  ar.innerHTML=ico('dn');ar.setAttribute('aria-hidden','true');btn.append(txt,ar);host.appendChild(btn);
  const D={value:0,items:[],disabled:false,onchange:null,label,btn,
    set(items,v){D.items=items;D.value=v;const it=items.find(o=>o.v===v);txt.textContent=it?it.text:'';btn.setAttribute('aria-label',label+TX('，')+(it?it.text:''));
      if(DDopen&&DDopen.D===D)ddPlace()},   // the card layout may have moved (e.g. the opponent joined)
    setDisabled(x){D.disabled=!!x;btn.disabled=!!x;if(x&&DDopen&&DDopen.D===D)ddClose()}};
  btn.onclick=()=>{if(DDopen&&DDopen.D===D)ddClose();else ddOpen(D)};
  btn.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();ddOpen(D)}});
  return D;
}
function ddOpen(D){
  ddClose();if(D.disabled||!D.items.length)return;
  const p=document.createElement('div');p.className='ddp';p.setAttribute('role','listbox');p.setAttribute('aria-label',D.label);
  for(const o of D.items){const b=document.createElement('div'),t=document.createElement('span');
    b.className='ddo'+(o.v===D.value?' on':'');b.setAttribute('role','option');b.setAttribute('aria-selected',String(o.v===D.value));b.tabIndex=-1;b.dataset.v=o.v;
    t.textContent=o.text;b.appendChild(t);if(o.note){const s=document.createElement('small');s.textContent=o.note;s.setAttribute('aria-label',TX('最佳評級 {rank}',{rank:o.note}));b.appendChild(s)}
    b.onclick=()=>ddPick(o.v);p.appendChild(b)}
  p.addEventListener('keydown',ddKey);document.body.appendChild(p);
  D.btn.classList.add('open');D.btn.setAttribute('aria-expanded','true');DDopen={D,p};ddPlace();
  const cur=p.querySelector('.on')||p.firstChild;cur.focus({preventScroll:true});p.scrollTop=cur.offsetTop-(p.clientHeight-cur.offsetHeight)/2;
}
function ddPlace(){   // below the button, or above it when there is more room there; always inside the screen
  const {D,p}=DDopen,r=D.btn.getBoundingClientRect(),vh=innerHeight,vw=innerWidth,m=8,below=vh-r.bottom-m-6,above=r.top-m-6,up=below<160&&above>below;
  p.style.maxHeight=Math.max(60,Math.min(260,up?above:below))+'px';
  const w=Math.min(Math.max(r.width,220),vw-2*m);p.style.width=w+'px';p.style.left=Math.max(m,Math.min(vw-m-w,r.left+r.width/2-w/2))+'px';
  if(up){p.style.top='auto';p.style.bottom=(vh-r.top+6)+'px'}else{p.style.bottom='auto';p.style.top=(r.bottom+6)+'px'}
}
function ddPick(v){const D=DDopen.D;ddClose();D.btn.focus({preventScroll:true});if(v!==D.value){D.set(D.items,v);if(D.onchange)D.onchange(v)}}
function ddClose(){if(!DDopen)return;const {D,p}=DDopen;DDopen=null;p.remove();D.btn.classList.remove('open');D.btn.setAttribute('aria-expanded','false')}
function ddKey(e){
  const o=[...DDopen.p.children],i=o.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();o[Math.max(0,Math.min(o.length-1,(i<0?0:i)+(e.key==='ArrowDown'?1:-1)))].focus()}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();o[e.key==='Home'?0:o.length-1].focus()}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(i>=0)ddPick(+o[i].dataset.v)}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();const b=DDopen.D.btn;ddClose();b.focus()}
  else if(e.key==='Tab'){DDopen.D.btn.focus({preventScroll:true});ddClose()}   // default Tab then moves on from the button
}
document.addEventListener('pointerdown',e=>{if(DDopen&&!DDopen.p.contains(e.target)&&!DDopen.D.btn.contains(e.target))ddClose()},true);
addEventListener('resize',ddClose);
document.addEventListener('scroll',e=>{if(DDopen&&!DDopen.p.contains(e.target))ddClose()},true);   // the card scrolled: the panel would drift off its button
const DMAX=makeDD($('#dMax'),TX('人數上限'));   // in the song page's top bar while in a room
DMAX.onchange=v=>mpCfg({max:v});
const QMAX=makeDD($('#qMax'),TX('人數上限'));   // quick match in the lobby
QMAX.onchange=v=>{if(![4,6,8].includes(v))return;DU.lob.max=v;lsSet('ppl-qmax',String(v));mpLobbyUI()};
// room: invite friends who are online (an in-game invite, not a share sheet)
DU.invited={code:'',ids:{}};
async function roomInviteOpen(){
  if(document.querySelector('.qp.iv')){popClose();return}
  const q=document.createElement('div');q.className='qp iv';q.setAttribute('role','menu');q.setAttribute('aria-label',TX('邀請好友'));
  const draw=()=>{
    if(!ME){q.innerHTML='<div class="qh">'+TX('邀請好友')+'</div><div class="em">'+TX('設定暱稱並加入好友後，就能邀請在線上的好友。')+'</div>';return}
    const L=FD.list;if(!L){q.innerHTML='<div class="qh">'+TX('邀請好友')+'</div><div class="em">'+TX('載入中⋯')+'</div>';return}
    const inRoom=new Set(DU.players.map(p=>p.nm0||p.name)),busy=f=>f.st==='play'||f.st==='duel';
    const fs=L.friends.slice().sort((a,b)=>(b.on-a.on)||(busy(a)-busy(b))||a.name.localeCompare(b.name,'zh-Hant'));
    let h='<div class="qh">'+TX('邀請好友')+'</div>';
    if(!fs.length)h+='<div class="em">'+TX('還沒有好友。可以在房間裡點其他玩家加為好友，或到「好友」頁面輸入好友碼。')+'</div>';
    else if(!fs.some(f=>f.on))h+='<div class="em">'+TX('目前沒有好友在線上。')+'</div>';
    for(const f of fs){
      const here=inRoom.has(f.name),sub=!f.on?TX('離線@@status'):here?TX('已在房間'):busy(f)?(f.st==='duel'?TX('對戰中'):TX('遊戲中')):TX('在線上'),sent=DU.invited.code===DU.code&&DU.invited.ids[f.id];
      h+='<div class="fi"><i class="dot'+(f.on?' on':'')+'"></i><span><b>'+esc(f.name)+'</b><small>'+esc(sub)+'</small></span>'
        +(f.on&&!here&&!busy(f)?'<button class="'+(sent?'':'acc')+'" data-iv="'+f.id+'"'+(sent?' disabled':'')+'>'+(sent?TX('已邀請'):TX('邀請'))+'</button>':!f.on&&f.push&&!here?'<button class="'+(sent?'':'acc')+'" data-iv="'+f.id+'"'+(sent?' disabled':'')+'>'+(sent?TX('已通知'):TX('通知邀請'))+'</button>':'')+'</div>';
    }
    h+='<div class="qb"><button class="sm" data-shl="1">'+TX('分享邀請連結')+'</button></div>';   // for someone who is not a friend yet: the room's link (with my invitation code when I have one)
    q.innerHTML=h;
  };
  draw();q.onclick=async e=>{if(e.target.closest('[data-shl]')){shareLink(SITE+'?room='+DU.code+((INV.d&&INV.d.code)||ivClean(lsGet('ppl-inv-code'))?'&inv='+((INV.d&&INV.d.code)||ivClean(lsGet('ppl-inv-code'))):''));return}const b=e.target.closest('button[data-iv]');if(!b||b.disabled)return;const id=+b.dataset.iv,f=FD.list&&FD.list.friends.find(x=>x.id===id);
    b.disabled=true;b.textContent=TX('傳送中⋯');const C=DU.cfg;
    const ask=!!(f&&f.push===1),j=await api('/fr/invite',Object.assign({pk:pkey(),id,room:DU.code,song:C.song||SONGS[si].key,d:C.di|0,v:2},ask?{push:true}:{}));
    if(j.ok&&j.delivered){if(DU.invited.code!==DU.code)DU.invited={code:DU.code,ids:{}};DU.invited.ids[id]=1;toast(TX('已邀請 {name}',{name:f?f.name:TX('好友@@person')}))}
    else if(j.ok&&ask){if(j.push==='sent'){if(DU.invited.code!==DU.code)DU.invited={code:DU.code,ids:{}};DU.invited.ids[id]=1}toast(pushNote(j,f.name,false))}
    else toast(j.ok?TX('{name} 目前離線',{name:f?f.name:TX('對方')}):j.error==='slow'?TX('邀請過於頻繁，請稍候再試'):j.error==='notfriend'?TX('您與對方已非好友'):TX('邀請未送出，請稍後再試'));
    if(q.isConnected)draw()};
  popAt(q,$('#dShare'),false);q.style.left=Math.max(8,$('#dShare').getBoundingClientRect().right-q.offsetWidth)+'px';
  if(ME){await frLoad();if(q.isConnected){draw();q.style.left=Math.max(8,$('#dShare').getBoundingClientRect().right-q.offsetWidth)+'px'}}
}
$('#dShare').addEventListener('click',e=>{e.stopPropagation();roomInviteOpen()});
navTap('#bWatch',()=>{const a=specAlive();if(a.length)specGo(a[0].i)});navTap('#spTab',()=>specOff(true));navTap('#spPrev',()=>specNext(-1));navTap('#spNext',()=>specNext(1));
$('#mpLad').addEventListener('click',e=>{const r=SP.on&&e.target.closest&&e.target.closest('.lrw');if(!r)return;const i=+r.dataset.i;if(i!==SP.i&&specAlive().some(x=>x.i===i))specGo(i)});
addEventListener('keydown',e=>{if(!SP.on||(e.target&&/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))return;if(e.key==='ArrowLeft'){e.preventDefault();specNext(-1)}else if(e.key==='ArrowRight'){e.preventDefault();specNext(1)}});
navTap('#bAgain',()=>duelAgain(true));navTap('#bRoom',()=>duelAgain(false));navTap('#bLeave',duelLeave);
// v70: where new web players come from. A shared link with ?src=tiktok (or ?utm_source=) is sent once per browser: 'new' when this browser had never played,
// 'back' when it had; then 'play' once a new browser finishes or fails its first song (srcPlay). Only the source name travels: no key, no id (server/src/visits.js). Never in the App.
(function(){try{if(APP)return;const u=new URL(location.href),raw=u.searchParams.get('src')||u.searchParams.get('utm_source');if(raw==null)return;
  u.searchParams.delete('src');u.searchParams.delete('utm_source');history.replaceState(null,'',u.pathname+u.search+u.hash);   // the address bar loses the tag, so a link copied from it does not count that source again
  const s=String(raw).toLowerCase().replace(/[^a-z0-9_-]/g,'').slice(0,20);if(!s||lsGet('ppl-src'))return;
  let old=false;try{for(let i=0;i<localStorage.length;i++){if(/^ppl-(tut$|sc-|cl-|lp-|first-)/.test(localStorage.key(i)||'')){old=true;break}}}catch(e){}   // (checked before the room link below marks the tutorial done)
  lsSet('ppl-src',s);if(old)lsSet('ppl-src-p','1');setTimeout(()=>api('/lb/src',{src:s,ev:old?'back':'new'}),1500)}catch(e){}})();
function srcPlay(){if(APP||lsGet('ppl-src-p'))return;const s=lsGet('ppl-src');if(!s)return;lsSet('ppl-src-p','1');api('/lb/src',{src:s,ev:'play'})}
(function(){try{const r=new URLSearchParams(location.search).get('room');if(r){lsSet('ppl-tut','1');DU.pend=r.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);setTimeout(()=>{duelOpen();if(ME){$('#dCode').value=DU.pend;DU.pend=''}},50)}}catch(e){}})();

/* ================= menu ================= */
const mmss=t=>{t=Math.round(t);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
/* ================= online: nickname, leaderboard, friends ================= */
// No account: one random key per install identifies the player; the server keeps only its hash.
// Everything that comes back from the server is treated like duel messages: clamped, whitelisted, escaped.
const NET=DUEL_URL,PF=APP?((window.Capacitor&&Capacitor.getPlatform&&Capacitor.getPlatform())==='android'?'android':'ios'):'web';
// The key also lives in the iOS Keychain (native plugin PPLKeychain; it survives a reinstall, so the player stays the same account). The web version keeps only localStorage.
// Start-up (kcInit): a Keychain value wins and is copied to localStorage; a key that exists only in localStorage (an older version) is moved into the Keychain. Both are written together and removed together.
const PKRE=/^[0-9a-f]{32}$/;
const kcCall=(m,o)=>capCall('PPLKeychain',m,Object.assign({key:'ppl-pk'},o||{}));
async function kcInit(){
  if(!APP)return;
  try{const r=await kcCall('get'),v=r&&typeof r.value==='string'?r.value:'',l=lsGet('ppl-pk')||'';
    if(PKRE.test(v)){if(v!==l)lsSet('ppl-pk',v)}
    else if(PKRE.test(l))await kcCall('set',{value:l})}
  catch(e){}   // no plugin (an older app build) or the Keychain is not readable: localStorage alone
}
function pkey(){let k=lsGet('ppl-pk');if(!PKRE.test(k||'')){const a=new Uint8Array(16);crypto.getRandomValues(a);k=Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');lsSet('ppl-pk',k);if(APP)kcCall('set',{value:k}).catch(()=>{})}return k}
let ME=(()=>{try{const m=JSON.parse(lsGet('ppl-me')||'null');return m&&Number.isInteger(m.id)&&typeof m.name==='string'&&m.name?{id:m.id,name:dName(m.name)}:null}catch(e){return null}})();
function setMe(m){const first=!ME&&!!m,prev=ME&&ME.id;ME=m;if((m&&m.id)!==prev){try{nmRead()}catch(e){}}if(m)lsSet('ppl-me',JSON.stringify(m));else{try{localStorage.removeItem('ppl-me');localStorage.removeItem('ppl-fc')}catch(e){}}
  if(first&&window.PPLG&&typeof window.PPLG.onMe==='function')setTimeout(window.PPLG.onMe,0)}   // a nickname now exists: shop.js sends up what was taken without one
var SHA=null,CHA=null,CHT=false,CHW=false,shadeOn=lsGet('ppl-shade')!=='0';   // SHA: the starshade of this run; CHA: the challenge being played; CHT: that challenge is on a song that is still locked (nothing local is written); CHW: the tutorial is running first; shadeOn: my records may be a starshade (server setting, cached)
var PUSH={can:false,on:lsGet('ppl-push')==='1',want:lsGet('ppl-push')==='1',busy:false,again:false,user:false,run:false,open:null,seen:[]};   // offline friend invites (iOS app): can = the native plugin answered; on = the switch as it is now; want = where the player put it (pushSync brings the server to it)
let RUN=null;   // this run's beat log: [timing error ms, base points] per beat, null = missed (cost life), 0 = missed but the shield held; star[i] = beat i was settled during star time
// the star-time beats as index ranges [[from,to),...] over the first len beats (what the server checks the base points against)
function starRanges(a,len){const o=[];let s=-1;for(let i=0;i<=len;i++){const on=i<len&&a[i]===1;if(on&&s<0)s=i;else if(!on&&s>=0){o.push([s,i]);s=-1}}return o.slice(0,50)}
// a run that did not finish (kind 'fail': life ran out, log up to and including that beat; 'quit': left or restarted). Fire and forget: only with a new-format
// (6-part) ticket, never waits and never changes the screen; what it earns shows up as notices like a result's.
function lbEnd(kind){
  const R=RUN;if(!R||R.duel||!R.ok||R.ended||!R.ticket)return;
  const len=kind==='fail'?(R.seq.length?Math.max(...R.seq)+1:0):0;if(kind==='fail'&&!(len>0&&len<=R.log.length))return;   // the log runs up to the highest beat settled so far
  R.ended=true;
  const body=kind==='fail'?{kind,log:R.log.slice(0,len),seq:R.seq.slice(),star:starRanges(R.star,len)}:{kind};
  R.endP=Promise.resolve(R.ticket).then(run=>typeof run==='string'&&run.split('.').length===6?api('/lb/end',Object.assign(body,{run,pk:pkey()})):null).catch(()=>null);   // the result screen of a failed run reads its experience from this
  R.endP.then(j=>{if(j&&j.ok&&Array.isArray(j.ach)&&window.PPLA)window.PPLA.fresh(j.ach.filter(x=>typeof x==='string').slice(0,40));if(j&&j.ok&&j.lv)lvApplyRes(j.lv)}).catch(()=>{});
}
async function api(path,body,ms){
  if(UPD)return{_s:0,error:'net'};   // forced update: no score, no request leaves
  const c=new AbortController(),t=setTimeout(()=>c.abort(),ms||8000);
  if(path.startsWith('/ai/'))body=Object.assign({v:MP_V},body);   // the AI endpoints want the app version (forced update)
  try{const r=await fetch(NET+path,{method:'POST',body:JSON.stringify(body),signal:c.signal});   // text body: no CORS preflight
    if(r.status===426)updateNeeded();
    let j=null;try{j=await r.json()}catch(e){}
    return j&&typeof j==='object'&&!Array.isArray(j)?Object.assign(j,{_s:r.status}):{_s:r.status,error:'net'}}
  catch(e){return{_s:0,error:'net'}}finally{clearTimeout(t)}
}
const pct=bp=>(dInt(bp,0,10000)/100).toFixed(2)+'%';
const KEY_AC=(i,d)=>'ppl-ac-'+SONGS[i].key+'-'+d;
const HIDE=new Set((()=>{try{const a=JSON.parse(lsGet('ppl-hide')||'[]');return Array.isArray(a)?a.filter(Number.isInteger).slice(0,500):[]}catch(e){return[]}})());
const saveHide=()=>lsSet('ppl-hide',JSON.stringify([...HIDE]));
function capCall(pl,m,o){return window.Capacitor&&Capacitor.nativePromise?Capacitor.nativePromise(pl,m,o):Promise.reject(new Error('no bridge'))}
async function shareText(text,url,say){
  if(APP){capCall('Share','share',{title:'PingPongLight',text,url}).catch(()=>{});return}   // a cancelled share sheet is not an error worth showing
  try{if(navigator.share){await navigator.share({title:'PingPongLight',text,url});return}}catch(e){if(e&&e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(text+' '+url);if(say)say(TX('已複製，可貼上分享。'))}catch(e){if(say)say(text+' '+url)}
}

/* ---- nickname: required before anything online; unique and filtered by the server ---- */
let nickMode='',nickAfter=null;   // nickAfter (v68): what to do once a nickname has been set (a purchase that asked for one)
function nickOpen(m,after){
  nickAfter=typeof after==='function'?after:null;nickMode=m||'first';$('#nkIn').value=ME?ME.name:(lsGet('ppl-name')||'');$('#nkMsg').textContent='';$('#nkGo').disabled=false;
  {const ok=lsGet('ppl-tos')==='1';$('#nkAgL').hidden=ok;$('#nkTos').checked=ok}   // the terms are agreed once, before the first nickname (Apple 1.2): the box stays away after that
  $('#nkK').textContent=nickMode==='first'?TX('歡迎來到 PingPongLight'):TX('暱稱');
  $('#nkT').textContent=nickMode==='rename'?TX('變更暱稱'):TX('請設定暱稱');
  const sk=$('#nkSkip');sk.hidden=false;sk.textContent=nickMode==='first'?TX('暫不設定，離線遊玩'):TX('取消');
  $('#nick').classList.remove('hidden');setTimeout(()=>{try{$('#nkIn').focus({preventScroll:true})}catch(e){}},60);
  $('#nkShop').hidden=true;nickInfo();if(nickMode==='rename')nmLoad();
}
async function nickGo(){
  const v=dName($('#nkIn').value,64).replace(/\s+/g,' '),msg=$('#nkMsg');   // v68: not cut to 16 here: a name that is too long is shown as too long and not sent
  if(!v){msg.textContent=TX('請輸入暱稱。');return}
  if(!$('#nkTos').checked){msg.textContent=TX('請先勾選同意服務條款與隱私權政策。');return}
  if(nickCheck())return;
  const b=$('#nkGo');b.disabled=true;msg.textContent=TX('確認中⋯');
  const j=await api('/lb/name',{pk:pkey(),name:v});b.disabled=false;
  if(j.ok){lsSet('ppl-tos','1');const before=nickMode==='rename'&&NM.known&&nmDays()===0&&!NM.hid?NM.cards:-1;NM.hid=0;setMe({id:dInt(j.id,1,1e12),name:dName(j.name)||v});nmSet(j);msg.textContent='';nickClose(true);lvLoad(true);if(before>0&&NM.cards<before)toast(TX('已使用 1 張改名卡'));return}
  if(j.error==='name'&&j.why==='card'){NM.known=true;NM.free=0;NM.cards=0;nmSet(j);nickInfo();msg.textContent=APP?TX('改名需使用 1 張改名卡，可於商城購買。'):TX('改名需使用 1 張改名卡（限 App 版購買）。');$('#nkShop').hidden=!APP;return}
  if(j.error==='name')msg.textContent=j.why==='taken'?(IOS&&!standalone?TX('此暱稱已有人使用，請更換。若這是您在主畫面遊戲使用的暱稱，請改從主畫面開啟遊戲。'):TX('此暱稱已有人使用，請更換。')):j.why==='empty'?TX('暱稱須包含至少一個文字或數字。'):TX('暱稱含有不當字詞，請更換。');
  else if(j.error==='slow')msg.textContent=TX('操作太頻繁，請稍等 1 分鐘後再次嘗試。');
  else{msg.textContent=nickMode==='first'?TX('目前無法連線至伺服器。您可以先離線遊玩單人模式，稍後再設定暱稱。'):TX('目前無法連線至伺服器，請稍後再試。');$('#nkSkip').hidden=false}
}
// v68: a nickname over the limit (16 width units: 8 Chinese characters or 16 letters, the v64 rule above) is no longer cut silently: it stays as typed, a message says how long it is, and OK is off until it fits
function nickCheck(){const el=$('#nkIn'),v=dName(el.value,64).replace(/\s+/g,' '),w=nameW(v),over=w>NAME_MAX;
  $('#nkMsg').textContent=over?TX('暱稱太長（{w} / {max}），最多 8 個中文字或 16 個英數字。',{w,max:NAME_MAX}):'';$('#nkGo').disabled=over||!$('#nkTos').checked;el.setAttribute('aria-invalid',over?'true':'false');return over}
/* ---- v68: before any purchase: (1) a nickname (none yet: the nickname dialog opens and the purchase goes on when it is set), (2) the consent to digital content delivered at once (one checkbox, the same state for every paid item) ---- */
const consentTxt=()=>TX('我同意購買後立即提供數位內容，因此不適用 7 天解除權（退款依 Apple 的政策辦理）');
function needNick(cb){if(ME){cb();return}nickOpen('buy',cb)}
let agFn=null;
function needAgree(cb){   // every purchase asks again: the box always starts empty and OK stays off until it is ticked (v68; it is not the light page's own box)
  agFn=cb;$('#agTx').textContent=consentTxt();$('#agL').innerHTML='<a href="terms.html">'+TX('服務條款')+'</a>'+(isJP()?' · <a href="tokushoho.html">'+TX('日本法規標示（特定商取引法・資金決済法）')+'</a>':'');$('#agCk').checked=false;$('#agGo').disabled=true;$('#agDlg').classList.remove('hidden');try{$('#agCk').focus()}catch(e){}}
function agClose(){$('#agDlg').classList.add('hidden');agFn=null}
$('#agCk').onchange=()=>{$('#agGo').disabled=!$('#agCk').checked};
$('#agNo').onclick=agClose;$('#agDlg').addEventListener('click',e=>{if(e.target.id==='agDlg')agClose()});
$('#agGo').onclick=()=>{if(!$('#agCk').checked)return;const f=agFn;agClose();if(f)f()};
// "working" cover: a payment (StoreKit, then the server) is in progress: a turning ring and a word, and no tap goes through to the buttons underneath
let busyN=0;
function busy(on,txt){busyN=Math.max(0,busyN+(on?1:-1));$('#busyTx').textContent=txt||TX('處理中⋯');$('#busyOv').classList.toggle('hidden',busyN===0);if(on)$('#busyOv').focus&&0}
// a plain confirm dialog (title, text, a danger button)
let cfFn=null;
function cfAsk(title,text,goTxt,fn){$('#cfT').textContent=title;$('#cfP').textContent=text;$('#cfGo').textContent=goTxt;$('#cfNo').textContent=TX('取消');cfFn=fn;$('#cfDlg').classList.remove('hidden');try{$('#cfNo').focus()}catch(e){}}
function cfClose(){$('#cfDlg').classList.add('hidden');cfFn=null}
$('#cfNo').onclick=cfClose;$('#cfGo').onclick=()=>{const f=cfFn;cfClose();if(f)f()};$('#cfDlg').addEventListener('click',e=>{if(e.target.id==='cfDlg')cfClose()});
function nickClose(done){
  $('#nick').classList.add('hidden');const m=nickMode,NA=nickAfter;nickMode='';nickAfter=null;syncSet();
  if(CHP)setTimeout(chOpen,0);   // (a challenge link waits for the nickname page)
  if(!done)return;
  if(NA)setTimeout(NA,80);   // v68: the purchase that asked for a nickname goes on from where it stopped
  LBC.clear();frConnect();invAuto();
  if(m==='duel'){duelOpen();if(DU.pend){$('#dCode').value=DU.pend;DU.pend=''}}
  else if(m==='friends')frOpen();
  else if(m==='result')$('#rlb').hidden=true;
}
$('#nkGo').onclick=nickGo;$('#nkTos').onchange=nickCheck;
for(const ev of['input','change','compositionend'])$('#nkIn').addEventListener(ev,nickCheck);nameLimit($('#dName'));
$('#nkIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();nickGo()}});
$('#nkSkip').onclick=()=>nickClose(false);
async function netBoot(){
  let back=false;
  if(!ME&&APP&&PKRE.test(lsGet('ppl-pk')||'')){   // R-1: a key came back from the Keychain (reinstall) but this copy has no nickname: ask the server whose key it is before going on without one. A failed call keeps the key (nothing is cleared)
    const j=await api('/lb/me',{pk:pkey()});
    if(j&&j.me&&typeof j.me==='object'&&typeof j.me.name==='string'){setMe({id:dInt(j.me.id,1,1e12),name:dName(j.me.name)||'?'});nmSet(j);back=true;lvLoad(true)}
  }
  if(FD.pend&&!ME){if(IOS&&!standalone){$('#fcC').textContent=fcode(FD.pend);$('#fcM').textContent='';$('#fcv').classList.remove('hidden')}else nickOpen('friends');return}
  if(!ME)return;   // 1.1.5: no nickname page at launch: it opens where a nickname is needed (result card, online play, friends, purchases, star card)
  if(back){frConnect();frBadge(true);invAuto();if(FD.pend)frOpen();return}
  const j=await api('/lb/me',{pk:pkey()});
  if(j.me===null){setMe(null);return}   // the server no longer knows this key (records deleted)
  if(j.me&&typeof j.me==='object'&&typeof j.me.name==='string')setMe({id:dInt(j.me.id,1,1e12),name:dName(j.me.name)||ME.name});
  nmSet(j);
  frConnect();frBadge(true);invAuto();
  if(FD.pend)frOpen();
}

/* ---- leaderboard ---- */
const LBC=new Map();   // board -> {t, v}; kept 30 s so browsing songs does not hit the server on every tap
function lbClean(j){
  const row=r=>({r:dInt(r.r,0,1e9),id:dInt(r.id,0,1e12),name:dName(r.name)||TX('玩家'),acc:dInt(r.acc,0,10000),err:dInt(r.err,0,999),combo:dInt(r.combo,0,1e5),score:dInt(r.score,0,1e9),hidden:r.hidden===true,...whoOf(r)});
  return{top:Array.isArray(j.top)?j.top.slice(0,100).filter(r=>r&&typeof r==='object').map(row):[],total:dInt(j.total,0,1e9),me:j.me&&typeof j.me==='object'?row(j.me):null};
}
async function lbGet(key,d,fresh){
  const k=key+'-'+d,c=LBC.get(k);if(!fresh&&c&&performance.now()-c.t<30000)return c.v;
  const j=await api('/lb/board',ME?{song:key,d,pk:pkey()}:{song:key,d});if(j.error)return null;
  const v=lbClean(j);LBC.set(k,{t:performance.now(),v});return v;
}
var LBP=null;   // the last run's /lb/submit or /lb/end: a new ticket waits for it (briefly), since a new ticket voids the experience of an unsettled one
// the first clear ever (ppl-first-clear): a card over the result. The server lifts a level-1 player to level 2 with that clear (level.js settle); the card names the level the server answered
let FCP=false,fcAt=0,fcTm=0;const FC_WAIT=2600;   // fcAt: when the result card opened
function fcShow(s){
  if(!FCP)return;const tk=lastRes,w=fcAt+FC_WAIT-performance.now();
  if($('#end').classList.contains('hidden')){FCP=false;return}   // the player has moved on: the window never comes up over another page or run
  if(w>0||[...document.querySelectorAll('.ov:not(.hidden)')].some(o=>o.id!=='end')){clearTimeout(fcTm);fcTm=setTimeout(()=>{if(lastRes===tk)fcShow(s)},Math.max(w,400));return}   // the rank and the star first; never on top of another window
  FCP=false;
  const up=!!(s&&s.from&&s.lv>s.from.lv),nx=nextUp();
  $('#fcK').textContent=TX('首次通關');$('#fcB').textContent=up?TX('升到 {lv}',{lv:lvTxt(s.lv)}):TX('恭喜完成首次通關。');$('#fcB').hidden=false;$('#fcB').classList.toggle('msg',!up);   // without level data the card still says something (U-26)
  $('#fcGo').textContent=nx>=0?nextTxt(nx,TX('前往下一關')):TX('確定');$('#fcl').classList.remove('hidden');
}
$('#fcGo').onclick=()=>{$('#fcl').classList.add('hidden');lvUpClose();
  const n=nextUp();if(!$('#end').classList.contains('hidden')&&n>=0){initAudio();si=n;diSync();startRun(0)}};
$('#fcl').addEventListener('click',e=>{if(e.target.id==='fcl')$('#fcl').classList.add('hidden')});
async function lbSubmit(R){
  const t=$('#rlbT'),b=$('#rlbB'),tok=lastRes;if(ME){const rl=$('#rlb');rl.hidden=false;b.hidden=true;rl.classList.add('hold');rl.style.minWidth=rl.style.minHeight='';
    t.innerHTML=TX('排行榜 <b>第 {r} 名</b>／共 {n} 人',{r:888,n:8888})+' '+TX('<span class="dim">（未超越您的最佳紀錄）</span>');   // the longest answer, measured once: the box then keeps that size when the real answer replaces "uploading" (no jump)
    rl.style.minWidth=Math.min(rl.offsetWidth,rl.parentNode.clientWidth)+'px';rl.style.minHeight=rl.offsetHeight+'px';t.textContent=TX('成績上傳中⋯')}   // without a nickname there is nothing to upload: only the experience row is shown
  lvPending();
  const run=R.ticket?await R.ticket:{e:'net'};
  const j=typeof run==='string'?await api('/lb/submit',{run,pk:pkey(),log:R.log,seq:R.seq,star:starRanges(R.star,R.log.length),pf:PF}):{error:run.e};
  if(lastRes!==tok)return;
  lvResult(j,{ok:true,R});
  if(j.ok&&j.inv===1)invGot();
  fcShow(j&&j.lv?lvClean(j.lv):null);
  if(j.ok&&Array.isArray(j.ach)&&window.PPLA)window.PPLA.fresh(j.ach.filter(x=>typeof x==='string').slice(0,40));   // what this run earned on the server: shown as notices
  if(j.ok&&j.sus===1){t.textContent=TX('本次成績待審核，審核通過前不會列入排行榜');b.hidden=true}   // the server kept the run for a person to look at (it answers ok + sus:1, no experience): not the "nickname reported" case below
  else if(j.ok&&j.me&&typeof j.me==='object'&&!j.me.hidden){
    const k='ppl-lr-'+R.key+'-'+R.d,prev=dInt(lsGet(k),0,1e9),r=dInt(j.me.r,1,1e9);lsSet(k,String(r));LBC.delete(R.key+'-'+R.d);
    t.innerHTML=TX('排行榜 <b>第 {r} 名</b>／共 {n} 人',{r:r,n:dInt(j.total,1,1e9)})+(prev&&r<prev?TX('<em>↑ 上升 {n} 名</em>',{n:prev-r}):'')+(j.improved===false?' '+TX('<span class="dim">（未超越您的最佳紀錄）</span>'):'');
    b.textContent=TX('查看排行榜');b.hidden=false;
  }else if(j.ok)t.textContent=TX('您的暱稱遭多人檢舉，暫時不會顯示於排行榜');
  else if(!ME){$('#rlb').hidden=false;t.textContent=TX('設定暱稱後，通關成績將列入排行榜');b.textContent=TX('設定暱稱');b.hidden=false}
  else{if(j.error==='noname')setMe(null);
    t.textContent=j.error==='noname'?TX('找不到您的暱稱，請至「設定」重新設定暱稱'):j.error==='slow'?TX('操作太頻繁，本次成績未上傳'):j.error==='net'||j._s===0||j._s>=500?TX('目前無法連線至伺服器，本次成績未列入排行榜'):TX('本次成績無法驗證，未列入排行榜')}
}
/* ================= batch 2: starshade (星影), invitations, challenge links, star card image ================= */
// ---- starshade: another player's stored best run on the same song and difficulty, replayed beside my own run ----
// The server (/lb/shade) sends { name, lv, score, log }; log is the beat log of that run ([timing error ms, base points] per beat, null / 0 = a miss).
// The run itself is an ordinary single run (leaderboard, experience, light): the starshade only adds a score race and a translucent ball on the field.
// Nothing about a starshade race is sent to a room: no duel record and no duel or social achievements.
function shClean(j){
  if(!j||j.none||!Array.isArray(j.log)||!j.log.length||j.log.length>4000)return null;
  const log=j.log.map(x=>x===null?null:x===0?0:Array.isArray(x)&&x.length===2?[dInt(x[0],-400,400),dInt(x[1],0,1e6)]:null);
  return{name:dName(j.name)||TX('玩家'),lv:dInt(j.lv,1,1e6),score:dInt(j.score,0,1e9),log};
}
let shShown=false;
function bt2Start(from){   // every startRun (a challenge on a Full Version song was already refused at the top of startRun): the starshade's timeline, and whether a challenge applies to this run (CHT: it does, on a song that is still locked)
  if(SHA&&!(mode==='normal'&&SHA.si===si&&SHA.di===di))SHA=null;
  if(CHA&&!CHW&&!(mode==='normal'&&songIdx(CHA.k)===si&&CHA.d===di))CHA=null;
  CHT=!!CHA&&!CHW&&mode==='normal'&&!unlocked(si);
  const S=SHA;
  if(S){
    const n=tg.length,L=S.log;
    if(L.length!==n)SHA=null;
    else{   // when each beat of the starshade settled (prefix maximum: several balls can settle out of order) and its score after it (the combo follows the beat order, like the server)
      const tm=new Array(n),cum=new Array(n);let c=0,sc=0,mx=-1e9;
      for(let i=0;i<n;i++){
        const x=L[i];let t=tT(i);
        if(Array.isArray(x)){const e=x[0]/1000;t+=e;c=tierOf(Math.abs(e))<=2?c+1:0;sc+=x[1]+c*5}
        else{t+=.25;c=0}
        mx=Math.max(mx,t);tm[i]=mx;cum[i]=sc}
      S.tm=tm;S.cum=cum;S.k=0;S.sc=0;
    }
  }
  const on=!!SHA;$('#shHud').hidden=!on;
  if(on){$('#shNm').textContent=SHA.name+' '+lvTxt(SHA.lv);$('#shSc').textContent='0';$('#shMe').textContent='0'}
  if(on!==shShown){shShown=on;layout()}
}
function shTick(){
  const S=SHA;if(!S||!S.tm)return;
  const g=GB();let k=S.k;const n=S.tm.length;
  while(k<n&&S.tm[k]<=g)k++;
  if(k!==S.k){S.k=k;S.sc=k?S.cum[k-1]:0;$('#shSc').textContent=S.sc.toLocaleString()}
}
function drawShade(x){   // the starshade's ball: translucent, bounces between the two lines on the beats it hit
  const S=SHA;if(!S||!S.tm||st!=='play'||SP.on)return;
  const n=S.tm.length,k=S.k,g=GB(),xl=i=>sideOf(i)===1?FR.x+FR.w:FR.x,mid=FR.x+FR.w/2;
  let px,py,al=.4;
  if(k>=n){px=xl(n-1);py=FR.y+FR.h/2;al=Math.max(0,.4-(g-S.tm[n-1])*.4)}
  else{
    const tp=k>0?S.tm[k-1]:S.tm[0]-1.2,u=Math.max(0,Math.min(1,(g-tp)/Math.max(.05,S.tm[k]-tp))),to=xl(k),fr=k>0?xl(k-1):mid;
    if(k>0&&fr===to)px=to+(mid-to)*Math.sin(u*Math.PI);else px=fr+(to-fr)*u;
    py=FR.y+FR.h*(.5+.28*Math.sin(k*2.3+u*2.2));
  }
  if(al<=0)return;
  x.save();x.globalAlpha=al;
  const gr=x.createRadialGradient(px-BR*.3,py-BR*.3,0,px,py,BR*1.2);gr.addColorStop(0,'#ffffff');gr.addColorStop(.5,'#d9ccff');gr.addColorStop(1,'#8f6bff');
  x.shadowColor='#b7a2ff';x.shadowBlur=SET.lowFx?0:14;x.fillStyle=gr;x.beginPath();x.arc(px,py,BR,0,Math.PI*2);x.fill();x.restore();
}
function rchSet(ok){   // the line at the top of the result: a challenge, or the race against the starshade
  const e=$('#rch');let t='',no=false;
  if(CHA&&mode==='normal'&&songIdx(CHA.k)===si&&CHA.d===di){const win=ok&&score>CHA.s;t=win?TX('挑戰成功'):TX('挑戰未成功（目標 {score} 分）',{score:CHA.s.toLocaleString()});no=!win}
  else if(SHA&&mode==='normal'){const win=ok&&score>SHA.score;t=win?TX('勝利・超越星影 {name}（{score} 分）',{name:SHA.name,score:SHA.score.toLocaleString()}):TX('落敗・星影 {name}（{score} 分）',{name:SHA.name,score:SHA.score.toLocaleString()});no=!win}
  e.hidden=!t;e.textContent=t;e.classList.toggle('no',no);
}
// v67: the old waiting card (alone for 12 seconds -> play a starshade) is gone: the server fills the quick-match seats with AI instead
async function shadeLoad(){   // the settings: what the server has for "my records may be a starshade"
  if(!ME)return;const j=await api('/lb/shadeset',{pk:pkey()});
  if(j.ok){shadeOn=j.shade!==0;lsSet('ppl-shade',shadeOn?'1':'0');syncSet()}
}
$('#tShade').onclick=async()=>{
  if(!ME)return;const v=!shadeOn;shadeOn=v;syncSet();
  const j=await api('/lb/shadeset',{pk:pkey(),v:v?1:0});
  if(j.ok)shadeOn=j.shade!==0;else{shadeOn=!v;toast(TX('目前無法連線至伺服器，請稍後再試。'))}
  lsSet('ppl-shade',shadeOn?'1':'0');syncSet();
};

// ---- invitations (邀請碼, 同行星芒) ----
const INV={d:null,busy:false,auto:false,draft:'',err:false};   // err: the last /lb/inv failed (shown instead of "loading"; reopening the page tries again)
const ivCleared=()=>SONGS.some((_,i)=>cleared(i));   // this device already has a clear: the server would refuse the code (it looks at the scores), so nothing is sent
const IVCODE=/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/;
const ivClean=v=>{const c=String(v==null?'':v).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);return IVCODE.test(c)?c:''};
const ivLink=c=>SITE+'?inv='+c;
try{const u=new URL(location.href),c=ivClean(u.searchParams.get('inv'));   // ?inv=CODE: kept until a nickname exists, then entered by itself
  if(c)lsSet('ppl-inv-pend',c);
  if(u.searchParams.has('inv')){u.searchParams.delete('inv');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}
const lvpOn=()=>!$('#lvp').classList.contains('hidden');
async function invLoad(){
  if(!ME||INV.busy||INV.auto)return;INV.busy=true;   // (a code is being entered: invAuto loads the page's data itself when the answer is in)
  const j=await api('/lb/inv',{pk:pkey()});INV.busy=false;
  if(j.ok&&IVCODE.test(String(j.code))){
    INV.err=false;INV.d={code:j.code,n:dInt(j.n,0,1e6),m:dInt(j.m,0,1e6),used:j.used===true,done:j.done===true};lsSet('ppl-inv-code',j.code);
    const r=lsGet('ppl-inv-res')||'';if(INV.d.used){if(r!=='ok')lsSet('ppl-inv-res','ok')}else if(r==='ok')lsSet('ppl-inv-res','')   // what this device remembers follows the server: an entered code is kept only while the server has it
  }
  else if(j.error==='noname')setMe(null);
  else INV.err=true;
  ivRefresh();
}
async function invAuto(){   // a code that came with the link: tried once the player has a nickname; a failure is silent (the invite page shows the result)
  const c=ivClean(lsGet('ppl-inv-pend'));if(!c||!ME||INV.auto)return;
  if(ivCleared()){lsSet('ppl-inv-pend','');return}   // a player who has cleared a song cannot use a code
  INV.auto=true;const again=()=>{if(!ivOn())return;if(INV.busy)setTimeout(again,300);else invLoad()};   // the page is open: what it shows is read after the code went in, never before
  const j=await api('/lb/redeem',{pk:pkey(),code:c});INV.auto=false;
  if(j.error==='slow'||j.error==='net'||j.error==='noname'||j._s===0||j._s>=500){again();return}   // try again at the next start
  lsSet('ppl-inv-pend','');lsSet('ppl-inv-res',j.ok?'ok':String(j.error||'bad'));INV.d=null;
  ivRefresh();again();
}
function invGot(){   // my first clear finished an invitation: the effect is in the collection now
  INV.d=null;toast(TX('「同行星芒」已加入收藏'));
  try{if(window.PPLSHOP&&window.PPLSHOP.sync)window.PPLSHOP.sync()}catch(e){}
}

const ivErr=e=>{const o=TXO({self:'這是您自己的邀請碼。',nocode:'找不到這個邀請碼。',already:'您已經輸入過邀請碼。',cleared:'邀請碼限尚未通關任何曲目的新玩家使用。',code:'邀請碼是 6 個英數字。',noname:'請先設定暱稱。',slow:'操作太頻繁，請稍後再試。'});return typeof e==='string'&&Object.prototype.hasOwnProperty.call(o,e)?o[e]:TX('目前無法輸入邀請碼，請稍後再試。')};   // e is the server's text: only the keys above count (not 'constructor' and the like)
async function invRedeem(){
  const inp=$('#ivIn'),m=$('#ivMsg');if(!inp||!m)return;
  const c=ivClean(inp.value);if(!c){m.textContent=ivErr('code');return}
  if(ivCleared()){m.textContent=TX('邀請碼限尚未通關任何曲目的新玩家使用。');return}
  m.textContent=TX('確認中⋯');$('#ivOk').disabled=true;
  const j=await api('/lb/redeem',{pk:pkey(),code:c});
  if(j.ok){lsSet('ppl-inv-res','ok');INV.draft='';INV.d=null;await invLoad();ivRender();return}
  const m2=$('#ivMsg');if(m2){m2.textContent=ivErr(j.error);const b=$('#ivOk');if(b)b.disabled=false}
}
const lvInvCount=()=>INV.d?'<span class="nw">'+esc(TX('已邀請 {n} 人，其中 {m} 人已完成',{n:INV.d.n,m:INV.d.m})).replace(/([，、,])\s?/,'$1</span><wbr><span class="nw">')+'</span>':esc(INV.err?TX('目前無法連線，請稍後再試。'):TX('讀取中⋯'));   // at the right end of the tab row
function lvInvHTML(){
  if(!ME)return '<div class="ivB ivNo"><p>'+TX('設定暱稱後，才能使用邀請碼。')+'</p><button class="sm" id="ivNick">'+TX('設定暱稱')+'</button></div>';
  const I=INV.d,code=I?I.code:ivClean(lsGet('ppl-inv-code')),res=lsGet('ppl-inv-res')||'';
  const used=I?I.used:res==='ok';   // once the server has answered, its word counts
  const note=res==='ok'?TX('已輸入好友的邀請碼。')+(PPLI18N.lang==='en'?' ':'')+(I&&I.done?TX('雙方皆已完成。'):TX('首次通關後，雙方皆可獲得「同行星芒」。')):res?'<span style="color:#ffb86b">'+esc(ivErr(res))+'</span>':'';
  return '<div class="ivB"><div class="ivL"><span class="dim">'+TX('您的邀請碼')+'</span>'
    +'<div class="ivCode"><b>'+(code||'······')+'</b><button class="sm" id="ivCopy"'+(code?'':' disabled')+'>'+TX('複製邀請連結')+'</button><button class="sm" id="ivShare"'+(code?'':' disabled')+'>'+TX('分享邀請連結')+'</button></div>'
    +'<p>'+TX('好友以邀請碼加入並首次通關任一曲目後，雙方皆可獲得限定外觀「同行星芒」。')+'</p></div>'
    +'<div class="ivR">'
    +(used?'<span class="dim">'+note+'</span>'
      :ivCleared()?'<span class="dim">'+TX('邀請碼限尚未通關任何曲目的新玩家使用。')+'</span>'
      :'<span class="dim">'+TX('輸入好友的邀請碼')+'</span><div class="ivIn"><input id="ivIn" maxlength="6" placeholder="'+TX('邀請碼')+'" autocomplete="off" autocapitalize="characters" spellcheck="false" value="'+esc(INV.draft)+'"><button class="sm" id="ivOk">'+TX('確定')+'</button></div><div class="ivMsg" id="ivMsg">'+(note||'<span class="dim">'+TX('邀請碼限尚未通關任何曲目的新玩家使用。')+'</span>')+'</div>')
    +'</div></div>';
}
$('#ivBody').addEventListener('click',e=>{
  if(e.target.closest('#ivNick')){nickOpen('set');return}
  if(e.target.closest('#ivOk')){invRedeem();return}
  if(e.target.closest('#ivShare')&&INV.d){shareLink(ivLink(INV.d.code));return}
  if(e.target.closest('#ivCopy')&&INV.d){
    const url=ivLink(INV.d.code);
    try{navigator.clipboard.writeText(url).then(()=>toast(TX('已複製邀請連結')),()=>toast(url))}catch(err){toast(url)}}
});
$('#ivBody').addEventListener('input',e=>{if(e.target.id==='ivIn'){const v=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);if(v!==e.target.value)e.target.value=v;INV.draft=v}});
$('#ivBody').addEventListener('keydown',e=>{if(e.target.id==='ivIn'&&e.key==='Enter'){e.preventDefault();invRedeem()}});

// the invitation page (v1.1: it moved from the star card to the friends page): my code and the people invited, copy / share the link, and entering a friend's code
const ivOn=()=>!$('#ivDlg').classList.contains('hidden');
function ivRender(){const b=$('#ivBody');if(!b)return;const iv=$('#ivIn');if(iv)INV.draft=iv.value;b.innerHTML=lvInvHTML()+(ME?'<p class="ivCnt">'+lvInvCount()+'</p>':'')}
const ivRefresh=()=>{if(ivOn())ivRender()};
function ivOpen(){if(!ME){nickOpen('set');return}$('#ivDlg').classList.remove('hidden');INV.err=false;ivRender();invLoad();try{$('#ivX').focus()}catch(e){}}
function ivClose(){$('#ivDlg').classList.add('hidden')}
$('#frInv').onclick=ivOpen;$('#ivX').onclick=ivClose;$('#ivDlg').addEventListener('click',e=>{if(e.target.id==='ivDlg')ivClose()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ivOn()&&$('#docv').classList.contains('hidden'))ivClose()});
async function shareLink(url){   // the system share sheet (the app, or a browser that has one); otherwise the link is copied
  if(APP){try{await capCall('Share','share',{title:'PingPongLight',url})}catch(e){}return}   // cancelling the sheet rejects: nothing more to do
  try{
    if(navigator.share){await navigator.share({title:'PingPongLight',url});return}}catch(e){if(e&&e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(url);toast(TX('已複製邀請連結'))}catch(e){toast(url)}}

// ---- challenge links: ?ch=<base64url JSON {k: song key, d: difficulty, s: score, n: name}>; only shown, never a reward ----
var CHP=null;   // a challenge link waiting to be answered
const b64u={enc:s=>btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),dec:s=>decodeURIComponent(escape(atob(s.replace(/-/g,'+').replace(/_/g,'/'))))};
// Anyone can write a challenge link, so a name the server would not have allowed (a web address, a long number, posing as the staff: server/src/names.js) is not shown.
// The same rule as the download page (get.js chName).
function chFake(n){
  const c=n.normalize('NFKC'),f=c.replace(/[\s._\-\u2010-\u2015\u2022\u30fb\u00b7|*~!()\[\]{}\u3008-\u3011\u3014-\u301b]/g,'');
  return /[\/]|www\.|[a-z0-9-][.\u3002][a-z]{2,}|\d{8,}/i.test(c)||/\d{8,}/.test(f)||/(^|[^a-z])(apple|staff)([^a-z]|$)/i.test(c)
    ||/官方|官網|官网|管理[員员者人]|客服|[開开][發发]者|系[統统]|公告|公式|運営|サポート|スタッフ|admin|official|support|moderator|pingpong/i.test(f);
}
function chDecode(c){
  try{
    if(typeof c!=='string'||c.length>600||!/^[A-Za-z0-9_-]+$/.test(c))return null;
    const o=JSON.parse(b64u.dec(c));
    if(!o||typeof o!=='object'||!dKey(o.k)||songIdx(o.k)<0||!Number.isInteger(o.d)||o.d<0||o.d>=DIFFS.length||!Number.isInteger(o.s)||o.s<1||o.s>999999999)return null;
    const f=fixDi(songIdx(o.k));if(f!=null&&f!==o.d)return null;   // a reward song is played at its own level only: a link with another level is ignored
    const n=typeof o.n==='string'?dName(o.n):'';return{k:o.k,d:o.d,s:o.s,n:n&&!chFake(n)?n:TX('玩家')};
  }catch(e){return null}
}
try{const u=new URL(location.href),c=u.searchParams.get('ch');
  if(c!==null){u.searchParams.delete('ch');history.replaceState(null,'',u.pathname+u.search+u.hash);const o=chDecode(c);if(o){CHP=o;setTimeout(chOpen,50)}}}catch(e){}
// What a challenge link may open: a Full Version song only shows the card (its button leads to the shop, no run); a reward song that has not risen yet is ignored;
// any other song that is merely not unlocked yet can be played for this one run (CHT).
const chBlock=k=>k<0||!shown(k)?'gone':fullLocked(k)?'full':'';
const chMode=()=>{const S=window.PPLSHOP;return S&&S.modeState?S.modeState():'known'};   // 'known' | 'wait' (the shop has not answered yet) | 'fail' (no usable answer): the 30% lock cannot be decided unless 'known'
function chRender(){   // the card's texts and button: follows the shop's mode (ppl-mode) and the Full Version state
  const o=CHP;if(!o)return;
  const k=songIdx(o.k),bl=chBlock(k),ms=chMode(),g=$('#chGo');if(bl==='gone'){CHP=null;$('#chv').classList.add('hidden');return}
  $('#chK').textContent=TX('{name} 向您發出挑戰',{name:o.n});
  $('#chS').textContent=TX('{song}・{d}・{score} 分',{song:SONGS[k].name,d:DIFFS[o.d].n,score:o.s.toLocaleString()});
  $('#chT').hidden=ms!=='known'||bl==='full'||tutDone();
  g.disabled=ms!=='known';g.textContent=ms==='wait'?TX('讀取中⋯'):ms==='fail'?TX('目前無法連線，請稍後再試。'):bl==='full'?TX('解鎖完整版'):TX('接受挑戰');
}
window.addEventListener('ppl-mode',()=>{if(!CHP)return;if(!$('#chv').classList.contains('hidden'))chRender();else if(chMode()==='known')chOpen()});   // a card closed while offline comes back once the answer is in
function chOpen(){   // called whenever something that was in the way closes (the nickname page, the settings, the home screen coming back); no polling
  if(!CHP)return;
  if(!$('#nick').classList.contains('hidden')||st!=='home'||$('#home').classList.contains('hidden')||!$('#set').classList.contains('hidden')||!$('#chv').classList.contains('hidden'))return;
  if(chBlock(songIdx(CHP.k))==='gone'){CHP=null;return}
  chRender();$('#chv').classList.remove('hidden');
  if(chMode()!=='known'){try{window.PPLSHOP.sync()}catch(e){}}   // ask the shop again (the answer comes as ppl-mode)
}
function chStart(o){   // the run itself: the song is open for this one run (a locked song writes nothing local, see CHT)
  const k=songIdx(o.k);if(chBlock(k)){CHA=null;CHW=false;showHome();return}   // checked again right before the run (startRun checks it too)
  CHP=null;CHA=o;CHW=false;if(diPref==null)diPref=di;si=k;di=o.d;mode='normal';startRun(0);   // the link is used up only now that the run really starts
}
$('#chGo').onclick=()=>{
  const o=CHP;if(!o||chMode()!=='known')return;
  $('#chv').classList.add('hidden');
  const bl=chBlock(songIdx(o.k));
  if(bl==='full'){CHP=null;openFullShop();return}   // the Full Version song: to the shop, no run
  if(bl){CHP=null;return}
  initAudio();goFs();
  if(!tutDone()){CHA=o;CHW=true;startTut();return}   // never played: the tutorial first, and its end card leads straight into the challenge (CHP stays until the run starts, so leaving the tutorial brings the card back)
  chStart(o);
};
$('#chNo').onclick=()=>{if(chMode()==='known')CHP=null;$('#chv').classList.add('hidden')};   // while the mode cannot be decided (offline) the link is kept: the card comes back with the home screen or when the connection returns
window.addEventListener('online',()=>{if(CHP&&chMode()!=='known'){try{window.PPLSHOP.sync()}catch(e){}}});
$('#bChal').onclick=()=>{
  const r=lastRes;if(!r||!r.key||!r.score)return;
  const nm=ME?ME.name:TX('玩家'),k=songIdx(r.key);if(k<0)return;
  const code=b64u.enc(JSON.stringify({k:r.key,d:r.d,s:r.score,n:nm})),url=SITE+'?ch='+code;
  shareText(TX('{name} 在 PingPongLight《{song}》・{d} 取得 {score} 分，歡迎接受挑戰。',{name:nm,song:SONGS[k].name,d:DIFFS[r.d].n,score:r.score.toLocaleString()}),url,toast);
};

// ---- star card image (1080 x 1350): everything from what this device already knows; what is not known shows "–" ----
function starCardImg(code){
  const c=document.createElement('canvas');c.width=1080;c.height=1350;const x=c.getContext('2d');
  const F=PPLI18N.lang==='zh'?'"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif':FF,DASH='–';
  const rr=(a,b,w,h,r)=>{x.beginPath();if(x.roundRect)x.roundRect(a,b,w,h,r);else x.rect(a,b,w,h)};
  const bg=x.createRadialGradient(540,260,40,540,520,1100);bg.addColorStop(0,'#2a2f7a');bg.addColorStop(.55,'#12173f');bg.addColorStop(1,'#04050d');x.fillStyle=bg;x.fillRect(0,0,1080,1350);
  for(let i=0;i<90;i++){const a=(Math.sin(i*91.7)*.5+.5),b=(Math.sin(i*37.3+1)*.5+.5);x.fillStyle='rgba(200,215,255,'+(.15+.35*((i*7)%5)/5)+')';x.beginPath();x.arc(a*1080,b*1350,1+((i*3)%3)*.6,0,Math.PI*2);x.fill()}
  x.strokeStyle='rgba(150,160,230,.45)';x.lineWidth=3;rr(30,30,1020,1290,36);x.stroke();
  const col=(()=>{try{return lvpColor()}catch(e){return'#7cf0ff'}})();
  let av=false;   // the picture in the middle: the avatar this player wears (the one on the star card page); a glowing orb only when it cannot be drawn
  try{if(COS&&COS.avDraw&&COS.avSpec){
    x.save();x.shadowColor=col;x.shadowBlur=60;x.fillStyle='#12173f';x.beginPath();x.arc(540,290,134,0,Math.PI*2);x.fill();x.shadowBlur=0;
    x.translate(540-130,290-130);COS.avDraw(x,COS.avSpec(COS.state.eq.avatar,2),260);x.restore();av=true;
    x.strokeStyle=col;x.lineWidth=6;x.beginPath();x.arc(540,290,136,0,Math.PI*2);x.stroke()}}catch(e){try{x.restore()}catch(e2){}}
  if(!av){const og=x.createRadialGradient(505,255,10,540,290,150);og.addColorStop(0,'#ffffff');og.addColorStop(.35,col);og.addColorStop(1,'#162058');
    x.shadowColor=col;x.shadowBlur=60;x.fillStyle=og;x.beginPath();x.arc(540,290,130,0,Math.PI*2);x.fill();x.shadowBlur=0}
  x.textAlign='center';x.fillStyle='#e8ecff';
  const nm=ME?ME.name:DASH;let lvT=DASH;try{if(LV.st)lvT=lvTxt(LV.st.lv)}catch(e){}
  x.font='800 72px '+F;const nw=Math.min(560,x.measureText(nm).width),sh=lvT===DASH?0:70;x.fillText(nm,540-sh,520,560);
  if(lvT!==DASH){x.font='800 38px '+F;const bw=x.measureText(lvT).width+36,bx=540-sh+nw/2+22;x.fillStyle='#ffffff';rr(bx,470,bw,56,14);x.fill();x.fillStyle='#0b0f2a';x.textAlign='left';x.fillText(lvT,bx+18,511);x.textAlign='center'}
  let tt='';try{const id=lvTitleId();if(id&&COS.byId[id])tt=COS.byId[id].name}catch(e){}
  if(tt){x.fillStyle='#9aa3d6';x.font='500 38px '+F;x.fillText(TX('稱號：{title}',{title:tt}),540,600,900)}   // no title: the line is left out
  let sk=null;try{sk=skyCount()}catch(e){}
  let ag=null;try{const A=window.PPLA;if(A&&A.list&&A.earned)ag=A.list.filter(a=>A.earned(a.id)).length}catch(e){}
  const cmc=parseInt(lsGet('ppl-ach-cmc')||'0',10),
    fourth=cmc>0?[TX('最高連擊'),String(cmc)]:sk?[TX('SSS 評級'),String(sk.sss)]:ag!=null?[TX('已達成成就'),String(ag)]:[TX('最高連擊'),DASH],   // the same sources as the star card page
    stats=[[TX('通關'),sk?String(sk.lit):DASH],[TX('S 評級'),sk?String(sk.s+sk.ss+sk.sss):DASH],[TX('完整星座'),sk?sk.full+'/'+sk.cn:DASH],fourth];
  stats.forEach(([l,v],i)=>{const cx=70+(i%2)*470,cy=700+Math.floor(i/2)*210;
    x.fillStyle='rgba(18,24,56,.96)';x.strokeStyle='rgba(150,160,230,.4)';x.lineWidth=2;rr(cx,cy,450,190,26);x.fill();x.stroke();
    x.textAlign='left';x.fillStyle='#9aa3d6';x.font='500 34px '+F;x.fillText(l,cx+34,cy+66);x.fillStyle='#ffffff';x.font='800 84px '+F;x.fillText(v,cx+34,cy+150,380)});
  x.textAlign='center';x.fillStyle='#8a93c0';x.font='400 30px '+F;
  const host=new URL(SITE).host||'pingponglight.vercel.app';
  x.fillText(host+(code?' '+TX('邀請碼 {code}',{code}):''),540,1262,980);
  return c;
}
async function starCardShare(save){   // save: the "save image" button (a plain download on the web; in the app the share sheet is the only way to keep a picture)
  const bs=[$('#lvShare'),$('#lvSave')].filter(Boolean);bs.forEach(b=>b.disabled=true);
  let code=INV.d?INV.d.code:ivClean(lsGet('ppl-inv-code'));
  if(!code&&ME){try{await invLoad();code=INV.d?INV.d.code:''}catch(e){}}
  const c=starCardImg(ME?code:''),text=TX('我的 PingPongLight 星卡');
  bs.forEach(b=>b.disabled=false);
  if(APP){const data=c.toDataURL('image/png').split(',')[1];capCall('Filesystem','writeFile',{path:'pingponglight-card.png',data,directory:'CACHE'}).then(r=>capCall('Share','share',{title:'PingPongLight',text,files:[r.uri]})).catch(()=>{});return}
  c.toBlob(bl=>{
    if(!bl)return;
    try{const f=new File([bl],'pingponglight-card.png',{type:'image/png'});
      if(!save&&navigator.canShare&&navigator.canShare({files:[f]})){navigator.share({files:[f],title:'PingPongLight',text}).catch(()=>{});return}}catch(e){}
    const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download='pingponglight-card.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  },'image/png');
}
$('#lvSide').addEventListener('click',e=>{if(e.target.closest('#lvShare'))starCardShare(false);else if(e.target.closest('#lvSave'))starCardShare(true)});
if(!APP&&/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))window.__ppl2={starCardImg,res:(ok,msg)=>showResult(ok,msg),chDecode,chBlock,chTest:c=>{const o=chDecode(c);if(o){CHP=o;chOpen()}return !!o},st:()=>({st,mode,CHP:!!CHP,CHA:!!CHA,CHW,CHT,si,di})};   // (local preview checks read the picture from here)

/* ================= level and light ================= */
// The server (server/src/level.js) decides every number; the phone shows them and estimates the experience of a full-accuracy run for the
// multiplier row. The constants are the ones level.js exports. Offline, the last answer is shown from the cache (localStorage ppl-lvc) and only x1 can be chosen.
const LV={st:null,t:0,off:false,busy:0,m:(v=>v>=1&&v<=4?v:null)(parseInt(lsGet('ppl-lvm')||'',10)),tab:'rw',agree:false,buying:false,msg:'',msgT:0,row:null,upT:0};
const LV_XP=[30,45,70,20,105],LV_COST=[0,0,5,10,15],LV_MS=360000;
const LI='<svg class="li" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.4" fill="currentColor"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const lvDay=t=>Math.floor((t+4*3600e3)/86400e3);   // the game day turns over at 04:00 Taiwan time
const lvTier=lv=>Math.min(9,Math.floor(lv/10));
const lvTxt=lv=>lv>100?TX('星輝 {k}',{k:lv-100}):'Lv '+lv;
const lvBadge=(lv,cls)=>'<span class="lvb t'+lvTier(lv)+(cls?' '+cls:'')+'">'+lvTxt(lv)+'</span>';
const lvTierName=()=>TXA(['白色','青色','綠色','藍色','紫色','粉色','橙色','金色','彩虹','星輝']);
function lvClean(j){
  if(!j||typeof j!=='object'||!Number.isInteger(j.lv)||!(j.need>0))return null;
  const L=j.light&&typeof j.light==='object'?j.light:{},o={lv:dInt(j.lv,1,1e6),xp:dInt(j.xp,0,1e12),cur:dInt(j.cur,0,1e9),need:Math.max(1,dInt(j.need,1,1e9)),star:dInt(j.star,0,1e6),
    title:typeof j.title==='string'&&/^title\./.test(j.title)&&j.title.length<60?j.title:'',
    light:{nat:dInt(L.nat,0,1e7),sub:dInt(L.sub,0,1e7),paid:dInt(L.paid,0,1e7),cap:Math.max(1,dInt(L.cap,1,1e4)),next:dInt(L.next,0,LV_MS),spent:dInt(L.spent,0,1e5),dayCap:Math.max(1,dInt(L.dayCap,1,1e5)),pday:dInt(L.pday,0,3650)},
    pass:dInt(j.pass,0,1e14),dsec:dInt(j.dsec,0,1e6),half:j.half===true,mult:dInt(j.mult,1,4)};
  if(Number.isFinite(j.gain)){   // the state that comes with a settled run
    const fr=j.from&&typeof j.from==='object'?j.from:{};
    o.whole=j.whole===true;o.gain=dInt(j.gain,0,1e9);o.base=dInt(j.base,0,1e9);o.used=dInt(j.used,1,4);o.cost=dInt(j.cost,0,15);
    o.from={lv:dInt(fr.lv,1,1e6),cur:dInt(fr.cur,0,1e9),need:Math.max(1,dInt(fr.need,1,1e9))};
    o.ups=Array.isArray(j.ups)?j.ups.slice(0,200).filter(Number.isInteger):[];
    o.rewards=Array.isArray(j.rewards)?j.rewards.slice(0,60).filter(x=>typeof x==='string'&&x.length<60&&COS&&COS.byId[x]):[];
  }
  return o;
}
// the light as it is now: the natural pool refills one point per 6 minutes up to its cap (the pool is read at LV.t)
function lvLight(){
  const s=LV.st;if(!s)return null;const L=s.light,now=Date.now(),el=Math.max(0,now-LV.t),same=lvDay(now)===lvDay(LV.t);
  let nat=L.nat,next=0;
  if(nat<L.cap){
    if(L.next>0&&el<L.next)next=L.next-el;
    else{const k=1+Math.floor((el-L.next)/LV_MS);nat=Math.min(L.cap,nat+k);next=nat>=L.cap?0:LV_MS-((el-L.next)%LV_MS)}
  }
  return{nat,sub:L.sub,paid:L.paid,extra:L.sub+L.paid,total:nat+L.sub+L.paid,cap:L.cap,next,full:nat>=L.cap,spent:same?L.spent:0,dayCap:L.dayCap};
}
const lvHalf=()=>!!(LV.st&&LV.st.half&&lvDay(Date.now())===lvDay(LV.t));
const lvCan=(m,L)=>LV_COST[m]<=L.total&&L.spent+LV_COST[m]<=L.dayCap;
// the multiplier a run would start with: the chosen one, or the highest the light and the day's limit allow; offline always x1
function lvEffM(){
  const L=lvLight();if(!L||LV.off)return 1;
  let m=LV.m||(LV.st&&LV.st.mult)||1;while(m>1&&!lvCan(m,L))m--;return m;
}
function lvSet(s){
  LV.st=s;LV.t=Date.now();LV.off=false;if(LV.m==null)LV.m=s.mult;
  const c=Object.assign({},s);delete c.gain;delete c.base;delete c.used;delete c.whole;delete c.cost;delete c.from;delete c.ups;delete c.rewards;
  lsSet('ppl-lvc',JSON.stringify({t:LV.t,s:c}));lvRefresh();
}
function lvApplyRes(j){const s=lvClean(j);if(s)lvSet(s);return s}
function lvFrom(o){   // an /iap/verify or /shop/state answer: it carries the whole state (lv) or at least the light
  if(!o||typeof o!=='object')return;
  if(o.lv&&lvApplyRes(o.lv))return;
  if(o.light&&LV.st){const s=lvClean(Object.assign({},LV.st,{light:o.light}));if(s)lvSet(s)}
}
async function lvLoad(force){
  if(LV.busy)return;const now=Date.now();if(!force&&LV.t&&!LV.off&&now-LV.t<20000)return;
  LV.busy=1;
  try{const j=await api('/lv/me',{pk:pkey()});const s=j&&!j.error&&j.lv?lvClean(j.lv):null;if(s)lvSet(s);else LV.off=true;nmSet(j)}
  catch(e){LV.off=true}
  finally{LV.busy=0;lvRefresh()}
}
function lvReset(){LV.st=null;LV.t=0;LV.m=null;LV.off=false;lvRefresh()}
function lvBoot(){
  try{const c=JSON.parse(lsGet('ppl-lvc')||'null'),s=c&&lvClean(c.s);if(s){LV.st=s;LV.t=dInt(c.t,0,4e12)||Date.now()}}catch(e){}
  lvPlateRender();lvLoad(true);setInterval(lvTick,1000);
}
let lvKey='';
function lvTick(){
  const L=lvLight(),k=L?L.nat+'/'+L.total+'/'+Math.ceil(L.next/1000):'';if(k===lvKey)return;lvKey=k;lvRefresh(true);
}
function lvRefresh(tick){
  if(!tick&&!$('#home').classList.contains('hidden'))lvPlateRender();   // the home page shows no light any more: the countdown tick does not touch it
  if(!$('#menu').classList.contains('hidden'))lvMulRender();
  if(!$('#lvp').classList.contains('hidden'))lvpRender(tick);
}
const lvLgt=L=>LI+L.nat+' / '+L.cap+(L.extra>0?' +'+L.extra:'')+' <em>'+(L.full?TX('已滿'):TX('{t} 後回復 1 點',{t:mmss(L.next/1000)}))+'</em>';
const lvPassTxt=s=>s&&s.pass>Date.now()?Math.ceil((s.pass-Date.now())/86400e3):0;   // days left including today (the pass ends at 04:00 after its last pay day; the raised cap lasts until then); 0 = no pass

/* ---- home: the star card button (v66: level, experience and light live only on the star card page) ---- */
function lvTitleId(){
  const e=COS&&COS.state.eq.title;if(e&&COS.byId[e])return e;
  const s=LV.st;return s&&s.title&&COS&&COS.byId[s.title]?s.title:'';
}
function lvAvatar(px){return COS?COS.avHTML(COS.avSpec(COS.state.eq.avatar,2),px):''}
const LV_USER='<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c0-4 3.4-6.4 7.5-6.4s7.5 2.4 7.5 6.4"/></svg>';   // the plain icon: no nickname yet, or offline
// what is new since the player last looked: more achievements earned / more items owned than at the last visit to that page (the first time only sets the baseline)
function lvCounts(){
  let ag=null,own=null;
  try{const A=window.PPLA;if(A&&A.list&&A.earned)ag=A.list.filter(a=>A.earned(a.id)).length}catch(e){}
  try{if(COS)own=[...COS.state.own].filter(id=>{const it=COS.byId[id];return it&&it.how!=='default'}).length}catch(e){}
  return{ag,own};
}
function lvNewSt(){
  const c=lvCounts(),r={ach:false,coll:false};
  for(const [k,v,f] of [['ppl-seen-ach',c.ag,'ach'],['ppl-seen-own',c.own,'coll']]){
    if(v==null)continue;const n=parseInt(lsGet(k)||'',10);
    if(Number.isFinite(n))r[f]=v>n;else lsSet(k,String(v));
  }
  return r;
}
function lvSeen(w){const c=lvCounts(),v=w==='ach'?c.ag:c.own;if(v!=null)lsSet(w==='ach'?'ppl-seen-ach':'ppl-seen-own',String(v))}
function lvPlateRender(){
  const a=$('#bCardAv');if(a){const h=ME&&!LV.off&&COS?lvAvatar(24):LV_USER;if(a.dataset.h!==h){a.dataset.h=h;a.innerHTML=h}}
  const d=$('#bCardDot');if(d){const n=lvNewSt(),nw=!!(n.ach||n.coll);d.hidden=!nw;const b=$('#bCard');if(b)b.setAttribute('aria-label',nw?TX('{name}（有新內容）',{name:TX('我的星卡')}):TX('我的星卡'))}
}
navTap('#bCard',()=>{initAudio();lvpOpen()});

/* ---- song select: the multiplier row ---- */
function lvMulRender(){
  const w=$('#mulW');if(!w)return;const room=RSEL&&RSEL.on;w.hidden=!!room||!unlocked(si);if(w.hidden)return;
  const L=lvLight(),off=LV.off||!L,eff=lvEffM(),s=SONGS[si];
  $('#mulL').innerHTML=off?'<span class="off" style="color:#ffb86b">'+TX('離線')+'</span>':LI+L.total;
  const mh=[1,2,3,4].map(m=>'<button data-m="'+m+'" class="'+(m===eff?'on':'')+(m>1&&(off||!lvCan(m,L))?' off':'')+'">×'+m+'<small>'+(m===1?TX('免費'):TX('{n} 點',{n:LV_COST[m]}))+'</small></button>').join('');
  const ms=$('#mulS');if(ms.dataset.h!==mh){ms.innerHTML=mh;ms.dataset.h=mh}   // the clock redraws every second: leave the buttons alone unless they changed, so a tap is not lost
  let h;
  if(off)h='<span class="w">'+TX('離線時僅可使用 ×1，且不計經驗。')+'</span>';
  else{
    const lenF=Math.max(.6,Math.min(1.5,(s.dur||0)/(DIFFS[di].spd||1)/120)),half=lvHalf()&&LV_COST[eff]<=L.nat?.5:1,base=Math.round(LV_XP[di]*lenF*half),n=Math.round(LV_XP[di]*lenF*eff*half);
    h=(eff>1?TX('精準度 100% 時約 <b>+{n} 經驗</b>（基本 {b} ×{m}）',{n,b:base,m:eff}):TX('精準度 100% 時約 <b>+{n} 經驗</b>',{n}))+'<br>'+TX('僅於通關時消耗光能。');
    const why=LV.msg||([2,3,4].some(m=>L.spent+LV_COST[m]>L.dayCap)?TX('今日光能用量 {x} / {y}，超過每日上限的倍率無法選擇。',{x:L.spent,y:L.dayCap}):[2,3,4].some(m=>LV_COST[m]>L.total)?TX('光能不足時無法選擇該倍率（光能每 6 分鐘回復 1 點）。'):'');
    if(why)h+='<br><span class="w">'+esc(why)+'</span>';
  }
  $('#mulX').innerHTML=h;
}
$('#mulS').addEventListener('click',e=>{
  const b=e.target.closest('button[data-m]');if(!b)return;const m=+b.dataset.m,L=lvLight();
  if(b.classList.contains('off')){
    LV.msg=!L||LV.off?TX('離線時僅可使用 ×1。'):L.spent+LV_COST[m]>L.dayCap?TX('今日光能已達使用上限（{x} / {y}）。',{x:L.spent,y:L.dayCap}):TX('光能不足：×{m} 需 {c} 點，目前持有 {n} 點。',{m,c:LV_COST[m],n:L.total});
    clearTimeout(LV.msgT);LV.msgT=setTimeout(()=>{LV.msg='';lvMulRender()},4000);lvMulRender();return;
  }
  LV.m=m;lsSet('ppl-lvm',String(m));LV.msg='';lvMulRender();
});

/* ---- result: experience row, then the level-up card ---- */
function lvRowOff(){const r=$('#xpr');r.hidden=true;r.style.visibility='';r.style.minHeight='';r.innerHTML='';LV.row=null;clearTimeout(LV.upT)}
function lvPending(fail){const r=$('#xpr');r.hidden=false;r.style.visibility='';r.style.minHeight='';   // a hidden copy of the finished row (so the box is its final size at once) with "calculating" laid over it; the answer then fills the same box
  const L=LV.st?LV.st.lv:1;
  r.innerHTML='<div class="sk" aria-hidden="true"><div class="h"><span>'+lvBadge(L)+'</span><span class="g">+888 '+TX('經驗')+'</span></div><div class="xbar"></div><div class="f"><span>88,888 / 88,888</span><span>'+TX('距 {lv} 尚需 {n} 經驗',{lv:lvTxt(L+1),n:'88,888'})+'</span></div><div class="n">'+(fail?TX('未通關：經驗依完成度計算，不套用倍率，不消耗光能。'):'&nbsp;')+'</div></div><div class="pd" role="status">'+TX('經驗計算中⋯')+'</div>';
  r.style.minHeight=r.offsetHeight+'px'}   // the same rows as the result (heading, bar, numbers), so the box does not grow when the numbers arrive (2026-12-06)
function lvFail(R){   // a run that ended in failure: what /lb/end answered
  const tok=lastRes;lvPending(true);
  R.endP.then(j=>{if(lastRes!==tok)return;lvResult(j||{error:'net'},{ok:false,R})});
}
function lvResult(j,o){
  const r=$('#xpr');if(!r)return;
  const s=j&&j.lv?lvClean(j.lv):null;
  if(!s||s.gain==null){
    if(!j||j.error==='net'||j._s===0||j._s>=500){r.hidden=false;r.innerHTML='<div class="h"><span class="s" style="color:#ffb86b">'+TX('離線，本次經驗未計入')+'</span></div>';if(j&&j.error==='net')LV.off=true}
    else{r.style.visibility='hidden';r.innerHTML=''}   // no experience for this run: the box stays (empty), nothing below it moves
    return;
  }
  lvSet(s);
  const f=s.from,ups=s.ups,lv1=s.lv,last=lastRes||{},clear=o.ok;
  const notes=[];
  if(!clear)notes.push(TX('未通關：經驗依完成度計算，不套用倍率，不消耗光能。'));
  if(clear&&s.gain===0)notes.push(TX('本場與另一場遊玩時間重疊，不計經驗，不消耗光能。'));
  else if(clear){   // a failed run never takes the multiplier or the hour rule (U-01)
    if(o.R&&o.R.m>s.used)notes.push(TX('光能不足或已達每日上限，本場以 ×{n} 計算。',{n:s.used}));
    if(s.whole)notes.push(TX('本場使用購買或朔望之光發放的光能，經驗不減半。'));
    const sg=SONGS.find(x=>x.key===(o.R&&o.R.key)),d=o.R?o.R.d:di;
    if(sg&&last.bp!=null){const full=Math.round(LV_XP[d]*(.5+.5*last.bp/10000)*Math.max(.6,Math.min(1.5,sg.dur/DIFFS[d].spd/120)));if(s.base>0&&s.base<=Math.round(full*.5)+1&&full>=2)notes.push(TX('今日遊玩時間已超過 1 小時，經驗減半。'))}
  }
  const need2=s.need-s.cur,ap=f.cur/f.need*100,bp2=s.cur/s.need*100;
  r.hidden=false;
  r.innerHTML='<div class="h"><span id="xpB">'+lvBadge(f.lv)+'</span><span class="g">+<span id="xpG">0</span> '+TX('經驗')+'</span>'
    +(clear&&s.used>1?'<span class="s">'+TX('基本 {b} × 光能 ×{m}',{b:s.base,m:s.used})+'</span>':'')
    +(s.cost>0?'<span class="lc lgt">'+LI+'−'+s.cost+'</span>':'')+'</div>'
    +'<div class="xbar"><i class="g" style="width:'+ap.toFixed(1)+'%"></i><i class="b" style="width:'+ap.toFixed(1)+'%"></i></div>'
    +'<div class="f"><span id="xpA">'+f.cur.toLocaleString()+' / '+f.need.toLocaleString()+'</span><span>'+TX('距 {lv} 尚需 {n} 經驗',{lv:lvTxt(lv1+1),n:need2.toLocaleString()})+'</span></div>'
    +(notes.length?'<div class="n'+(clear?'':'')+'">'+notes.map(esc).join('<br>')+'</div>':'');
  // the animation: about a second; the gain bar runs ahead of the base bar, a level-up fills it, then continues in the new level
  const G=$('#xpG'),gb=r.querySelector('i.g'),bb=r.querySelector('i.b'),still=matchMedia('(prefers-reduced-motion:reduce)').matches,T=still?1:1000;
  const wrap=ups.length>0,t0=performance.now();let wrapped=false;LV.row=o;
  const setBar=(a,g)=>{bb.style.width=a.toFixed(1)+'%';gb.style.width=g.toFixed(1)+'%'};
  (function fr(n){
    if(!r.isConnected||r.hidden||LV.row!==o)return;
    const k=Math.min(1,(n-t0)/T),e=k*(2-k);
    G.textContent=Math.round(s.gain*e).toLocaleString();
    if(!wrap)setBar(ap,ap+(bp2-ap)*e);
    else if(e<.55)setBar(ap,ap+(100-ap)*(e/.55));
    else{if(!wrapped){wrapped=true;const b=$('#xpB');if(b)b.innerHTML=lvBadge(lv1);$('#xpA').textContent=s.cur.toLocaleString()+' / '+s.need.toLocaleString()}setBar(0,bp2*((e-.55)/.45))}
    if(k<1)requestAnimationFrame(fr);else{G.textContent=s.gain.toLocaleString();setBar(wrap?0:ap,bp2);const a=$('#xpA');if(a)a.textContent=s.cur.toLocaleString()+' / '+s.need.toLocaleString()}
  })(t0);
  if(ups.length)LV.upT=setTimeout(()=>{if(lastRes===last)lvUpShow(s)},still?300:1300);
}

/* ---- level-up: a card when the new levels bring rewards, otherwise a small notice ---- */
const lvCatTxt=(it)=>it.cat==='title'?TX('稱號「{n}」',{n:it.name}):it.name;   // cosmetics are named 類別：名稱 already
const lvShortTxt=it=>({'avatar.lv10':TX('銅框'),'avatar.lv30':TX('銀框'),'avatar.lv50':TX('金框'),'avatar.lv70':TX('白金框'),'avatar.lv90':TX('星輝框')})[it.id]||lvCatLbl(it.cat)||it.name;   // v70: a node with several rewards names each briefly (稱號＋銅框); the pictures show which, the collection has the full names
const lvCatLbl=cat=>({title:TX('稱號'),orb:TX('光球'),trail:TX('尾跡'),hit:TX('打擊特效'),frame:TX('框線'),bg:TX('背景'),plate:TX('名牌框'),avatar:TX('頭像'),emote:TX('表情'),theme:TX('限定主題')}[cat]||'');
// the items a card can equip: not emote packs, and not the parts of a theme that is in the same list (the theme sets them)
function lvEquipable(ids){
  const its=ids.map(id=>COS.byId[id]).filter(Boolean),th=its.find(i=>i.cat==='theme'),parts=th&&th.parts?th.parts:[];
  return its.filter(i=>i.cat!=='emote'&&i.cat!=='share'&&!(parts.indexOf(i.id)>=0));
}
let lvUp=null;
function lvUpShow(s){
  const lvTo=s.lv,lvOld=s.from.lv,ids=s.rewards||[];
  if(!ids.length||!COS){
    const t=$('#lvTip');t.innerHTML=lvBadge(lvTo)+'<span>'+TX('升級了')+'</span>';t.hidden=false;clearTimeout(lvUp&&lvUp.tm);
    lvUp={tm:setTimeout(()=>{t.hidden=true},3200)};return;
  }
  const its=lvEquipable(ids),shown=its.concat(ids.map(id=>COS.byId[id]).filter(i=>i&&i.cat==='emote'));
  $('#luD').innerHTML=lvBadge(lvOld)+'<span class="ar">'+ico('fwd')+'</span>'+lvBadge(lvTo,'big');
  const tn=lvTier(lvTo)!==lvTier(lvOld)?lvTierName()[lvTier(lvTo)]:'';
  $('#luN').textContent=tn?TX('徽章變成{c}',{c:tn}):'';
  $('#luG').innerHTML='<div class="gt">'+TX('獲得')+'</div><div class="lvg">'+shown.map(it=>{
    const nm=esc(String(it.name).replace(/^[^：:]*[：:]\s*/,'')),vis=it.cat==='title'?COS.titleHTML(it.id):it.cat==='avatar'?COS.avHTML(COS.avSpec(it.id,2),30)+'<b>'+nm+'</b>':'<b>'+nm+'</b>';   // the small label above already names the category
    return '<div><small>'+esc(lvCatLbl(it.cat))+'</small>'+vis+'</div>'}).join('')+'</div>'
    +(ME?'':'<p class="nt">'+TX('設定暱稱後，這些獎勵會自動補發給您')+'</p>');
  const eq=$('#luEq');eq.hidden=ME?!its.length:false;eq.disabled=false;eq.textContent=ME?TX('立即裝備'):TX('設定暱稱');
  lvUp={ids:its.map(i=>i.id)};
  $('#lvup').classList.remove('hidden');
}
function lvUpClose(){$('#lvup').classList.add('hidden');lvUp=null}
$('#luOk').textContent=TX('繼續@@level');$('#luOk').onclick=lvUpClose;
$('#luEq').onclick=async()=>{
  const u=lvUp;if(!u)return;
  if(!ME){lvUpClose();nickOpen('result');return}
  const b=$('#luEq');b.disabled=true;const S=window.PPLSHOP;let n=0;
  if(S&&COS){
    try{await S.sync()}catch(e){}
    const its=u.ids.map(id=>COS.byId[id]).filter(Boolean),th=its.find(i=>i.cat==='theme');
    for(const it of its){if(!COS.state.own.has(it.id))continue;if(it.cat==='theme')S.equipTheme(it);else if(!(th&&th.parts&&th.parts.indexOf(it.id)>=0))S.equip(it.cat,it.id);n++}
  }
  lvUpClose();toast(n?TX('已裝備'):TX('已放入收藏，可到「我的星卡」裝備'));lvPlateRender();
};

/* ---- the level page: profile, light, level rewards and (in the app) buying light ---- */
const LV_LOCK='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',LV_CHECK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const lvCanBuy=()=>!!(APP&&window.PPLIAP&&typeof window.PPLIAP.buy==='function');
function lvpOpen(){initAudio();LV.tab='rw';LV.pk=true;$('#home').classList.add('hidden');$('#lvp').classList.remove('hidden');lvpRender();lvLoad(true)}
function lvpClose(){$('#lvp').classList.add('hidden');showHome()}
navTap('#lvBk',lvpClose);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#lvp').classList.contains('hidden')&&$('#lvup').classList.contains('hidden')&&$('#docv').classList.contains('hidden'))lvpClose()});
function lvRewardRows(){   // [[level, [items]]] from the catalogue (how = 'lv:N'), the parts of a theme left out
  const m=new Map(),skip=new Set();
  if(!COS)return[];
  for(const it of COS.items)if(it.cat==='theme'&&/^lv:/.test(it.how||'')&&it.parts)for(const p of it.parts)skip.add(p);
  for(const it of COS.items){const x=/^lv:(\d{1,4})$/.exec(it.how||'');if(!x||skip.has(it.id))continue;const n=+x[1];if(!m.has(n))m.set(n,[]);m.get(n).push(it)}
  return[...m.entries()].sort((a,b)=>a[0]-b[0]);
}
// the star card: the experience ring around the avatar; its colour follows what the player wears (orb, trail, else the avatar's accent)
const lvHexA=(h,a)=>{const n=parseInt(h.slice(1),16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'};
function lvpColor(){
  try{const E=COS.state.eq,o=COS.byId[E.orb],t=COS.byId[E.trail],a=COS.avSpec(E.avatar,2),c=(o&&o.c1)||(t&&t.c1)||(a&&a.acc)||'#7cf0ff';return/^#[0-9a-f]{6}$/i.test(c)?c:'#7cf0ff'}catch(e){return'#7cf0ff'}
}
function lvCardHTML(s){
  const c=lvpColor(),tid=lvTitleId(),r=47,cc=2*Math.PI*r,p=s?Math.min(1,s.cur/s.need):0;
  const ring='<svg class="rg" viewBox="0 0 104 104" aria-hidden="true"><circle class="rb" cx="52" cy="52" r="'+r+'"/><circle class="rf" cx="52" cy="52" r="'+r+'" stroke-dasharray="'+(cc*p).toFixed(1)+' '+cc.toFixed(1)+'" transform="rotate(-90 52 52)"/></svg>';
  const nm=ME?'<span class="nn">'+esc(ME.name)+'</span>':'<span class="nn no">'+TX('尚未設定暱稱')+'</span><button class="sm" id="lvNick">'+TX('設定暱稱')+'</button>';
  const tt=tid?COS.titleHTML(tid):'';
  const info=s?nm+tt+'<span class="xp">'+TX('經驗 {a} / {b}',{a:s.cur.toLocaleString(),b:s.need.toLocaleString()})+'</span><span class="up">'+TX('距 {lv} 尚需 {n} 經驗',{lv:lvTxt(s.lv+1),n:(s.need-s.cur).toLocaleString()})+'</span>'
    :nm+tt+'<span class="up off">'+TX('離線中，暫時無法顯示等級')+'</span>';
  return '<div class="lvCard" style="--pc:'+c+';--pa:'+lvHexA(c,.3)+';--pb:'+lvHexA(c,.55)+';--pg:'+lvHexA(c,.22)+'"><div class="lvAv">'+ring+'<span class="av">'+(COS?COS.avHTML(COS.avSpec(COS.state.eq.avatar,2),76):'')+'</span><span class="bd">'+(s?lvBadge(s.lv):'<span class="lvb">Lv –</span>')+'</span></div><div class="lvInfo">'+info+'</div>'+lvRecHTML()+'</div><div class="lvShRow"><button class="sm lvShare" id="lvShare">'+TX('分享星卡')+'</button><button class="sm lvShare" id="lvSave">'+TX('儲存圖片')+'</button></div>';
}
// six records, all from what this device already knows (no server call)
function lvRecHTML(){
  let sk=null;
  try{sk=skyCount()}catch(e){}
  const {ag,own}=lvCounts(),nw=lvNewSt();
  const c=(v,l)=>'<div><b>'+(v==null?'–':v)+'</b><small>'+l+'</small></div>';
  const g=(v,l,go,dot)=>'<button class="lk" data-go="'+go+'"'+(dot?' aria-label="'+esc(TX('{name}（有新內容）',{name:l}))+'"':'')+'><b>'+(v==null?'–':v)+'</b><small>'+l+ico('fwd')+'</small>'+(dot?'<i class="ndot"></i>':'')+'</button>';
  return '<div class="lvRec">'+c(sk?sk.lit+'/'+sk.n:null,TX('通關曲目'))+c(sk?sk.full+'/'+sk.cn:null,TX('完整星座'))+g(ag,TX('已達成成就'),'ach',nw.ach)+c(sk?sk.sss:null,TX('SSS 評級'))+c(sk?sk.ss:null,TX('SS 評級'))+g(own,TX('已解鎖外觀'),'coll',nw.coll)+'</div>';
}
// the light: a small glowing vial (the liquid is nat / cap), the numbers, and a button that opens the long explanation
function lvLightTick(lt,h){   // every second: only the numbers and the vial level change, so focus and a press in progress survive
  const t=document.createElement('div');t.innerHTML=h;
  const nt=t.querySelector('.tx'),ot=lt.querySelector('.tx'),nv=t.querySelector('.vial'),ov=lt.querySelector('.vial');
  if(nt&&ot&&nv&&ov&&ov.firstChild&&nv.firstChild){if(ot.innerHTML!==nt.innerHTML)ot.innerHTML=nt.innerHTML;ov.className=nv.className;ov.firstChild.style.height=nv.firstChild.style.height}
  else if(lt.innerHTML!==h)lt.innerHTML=h;
}
function lvLightHTML(s,L){
  if(!s||!L)return '<span class="off">'+TX('離線中，暫時無法顯示等級')+'</span>';
  const pct=Math.min(100,L.nat/L.cap*100);
  return (lvCanBuy()?'<button class="vial'+(L.full?' full':'')+'" data-xb="1" aria-label="'+TX('光能')+'"><i class="vf" style="height:'+pct.toFixed(0)+'%"></i></button>':'<span class="vial'+(L.full?' full':'')+'" role="img" aria-label="'+TX('光能')+'"><i class="vf" style="height:'+pct.toFixed(0)+'%"></i></span>')   // the web version cannot buy light: the vial is only a picture
    +'<span class="tx"><b class="lgt">'+LI+L.total+' <em>'+TX('可用光能')+'</em></b>'   // v69: the big number is all the light that can be spent; where it comes from is the line below (no "+90" beside it)
    +'<span class="lsub"><i>'+(L.paid+L.sub>0?TX('{a} / {b}（{c}）',{a:L.nat,b:L.cap,c:L.paid+L.sub}):L.nat+' / '+L.cap)+'</i>'+(L.full?'':'<i>'+TX('{t} 後回復 1 點',{t:mmss(L.next/1000)})+'</i>')   // natural / cap, then (bought + pass) only when there is any; natural light is spent first
    +'<span>'+TX('今日光能用量 {x} / {y}',{x:L.spent,y:L.dayCap})+(LV.off?' · <span class="off">'+TX('離線')+'</span>':'')+'</span></span></span>'
    +(lvCanBuy()?'<button class="sm hp" data-xb="1">'+TX('補充光能')+ico('fwd')+'</button>':'');   // light is sold in the shop only: this opens it on the light page (back comes here)
}
// what the player wears now, eight cells in two rows: theme (the background), orb, trail, hit effect / name plate (two cells wide: the whole frame and the nickname), avatar, title;
// a tap on a cell opens the collection
const lvLbl=s=>esc(s).replace(/(ヒット)(エフェクト)|(テーマ)(セット)/g,(m,a,b,c,d)=>(a||c)+'<wbr>'+(b||d));   // v65 fix3: ja labels break only at the word boundary (ヒット/エフェクト, テーマ/セット)
function lvEqHTML(o){   // o (v67, the AI star card): {E, tc, tid, name} = what that AI wears; cells are then read-only
  const E=o?o.E:COS.state.eq,B=id=>COS.byId[id]||null,no='<span class="no">'+TX('未設定')+'</span>',ro=!!o,D=COS.defaults||{};
  // v69: no cell says 未裝備 any more: a slot that was never changed shows the default look with a small 預設 tag (the same in all eight cells)
  const t=(cls,key,lbl,id,vis,dft)=>'<button '+(ro?'tabindex="-1" aria-disabled="true" class="ro ':'data-eq="'+key+'" class="')+cls+'" title="'+esc((B(id)||{}).name||'')+'"><span class="pv">'+(vis||no)+'</span><small>'+lvLbl(lbl)+(dft?'<i class="dft">'+TX('預設@@裝備格標籤')+'</i>':'')+'</small></button>';   // v70: the 預設 tag always sits on its own line under the slot name
  const isD=k=>!E[k]||E[k]===D[k];
  // v65: each cell is a close-up of just that part (orb enlarged, a trail stretch, the hit burst); the theme cell is the whole scene
  const th=id=>{const it=B(id);return it?'<img class="sw" alt="" src="'+COS.thumb(Object.assign(COS.previewT(it),{nb:1}),128,80,2)+'">':''};   // the theme: the whole scene, without the combo badge
  // v69: orb, trail and hit are live (lvMini): the orb alone and spinning, the worn orb carrying the trail, the hit effect on its own; no dark box behind them
  const mv=(id,kind)=>B(id)?'<canvas class="mv" data-mv="'+kind+'" data-id="'+esc(id)+'"'+(kind==='trail'?' data-orb="'+esc(E.orb||D.orb)+'"':'')+'></canvas>':'';
  const tc=o?o.tc:COS.state.themeCol,tcI=tc?B(tc):null;
  const tid=o?o.tid:lvTitleId(),nm=o?o.name:ME?ME.name:'Aa',pb=B('plate.basic');
  const plate=E.plate&&E.plate!=='plate.basic'&&B(E.plate)?COS.nameHTML(E.plate,nm):'<span class="cx-plate np" style="'+((pb&&pb.css)||'')+'"><span class="wn">'+esc(nm)+'</span></span>';   // the default plate is drawn too (it used to say 未裝備)
  const bgId=E.bg||D.bg;   // no theme: the background in use stands for it
  return '<small class="eh">'+TX('目前裝備')+'</small><div class="eq8">'+t('thm','theme',TX('主題套組@@裝備格'),tc||bgId,th(tc)||th(bgId),!tc&&bgId===D.bg)+t('','orb',TX('光球'),E.orb,mv(E.orb||D.orb,'orb'),isD('orb'))+t('','trail',TX('尾跡'),E.trail,mv(E.trail||D.trail,'trail'),isD('trail'))+t('','hit',TX('打擊特效@@裝備格'),E.hit,mv(E.hit||D.hit,'hit'),isD('hit'))
    +t('','avatar',TX('頭像'),E.avatar,COS.avHTML(COS.avSpec(E.avatar,2),26),isD('avatar'))
    +t('w13','plate',TX('名牌框'),E.plate,'<span class="fit">'+plate+'</span>',isD('plate'))+t('w7','title',TX('稱號'),tid,tid?'<span class="fit">'+COS.titleHTML(tid)+'</span>':'')+'</div>';
}
// v69: one animation loop for the live cells on screen; it stops by itself when none is shown (a closed page is .ov.hidden, which keeps its layout box, so that is checked too: it never runs during play), and a new render starts it again
var LVMV={raf:0,list:[],last:0};
function lvMini(root){
  if(!COS||!COS.mini||!root)return;
  LVMV.list=LVMV.list.filter(m=>m.cv.isConnected);
  root.querySelectorAll('canvas[data-mv]').forEach(cv=>{const it=COS.byId[cv.dataset.id];if(!it)return;const T=COS.previewT(it);
    if(cv.dataset.orb){const o=COS.byId[cv.dataset.orb];if(o&&o.k&&o.cat==='orb')T.orb=o.k}
    const m=COS.mini(cv,T,cv.dataset.mv);
    if(SET.lowFx){try{if(m.kind==='hit'){m.cd=0;for(let i=0;i<5;i++)COS.miniStep(m,1/30)}else for(let i=0;i<36;i++)COS.miniStep(m,1/30)}catch(e){}return}   // reduced effects: one still frame (a hit effect is caught just after it starts, while it is biggest)
    LVMV.list.push(m)});
  if(LVMV.list.length&&!LVMV.raf){LVMV.last=performance.now();LVMV.raf=requestAnimationFrame(lvMvLoop)}}
function lvMvLoop(ts){
  const dt=Math.max(0,Math.min(.05,(ts-LVMV.last)/1000||.016));LVMV.last=ts;
  LVMV.list=LVMV.list.filter(m=>m.cv.isConnected);
  let on=0;for(const m of LVMV.list)if(m.cv.offsetParent&&!m.cv.closest('.ov.hidden')){on++;try{COS.miniStep(m,dt)}catch(e){m.cv.removeAttribute('data-mv');m.cv=document.createElement('canvas')}}   // a cell that fails is dropped, the others go on
  LVMV.raf=on?requestAnimationFrame(lvMvLoop):0}
// fit: shrink the font until the text fits on one line (nickname, plate, title); never cut with an ellipsis
function lvFit(){document.querySelectorAll('#lvSide .nn, #lvSide .cx-tt, #lvTop .fit, #lvTop .eq8 small, #aiSide .nn, #aiSide .cx-tt, #aiTop .fit, #aiTop .eq8 small').forEach(el=>{
  const box=el.parentNode,sm=el.tagName==='SMALL';el.style.fontSize='';const wn=el.querySelector('.wn'),tt=el.querySelector('.cx-tt')||(el.classList.contains('cx-tt')?el:null);
  for(const t of [wn,tt])if(t){t.style.maxWidth='';t.style.overflow='';t.style.textOverflow=''}
  let f=parseFloat(getComputedStyle(el).fontSize)||12;const lim=10,bw=()=>box.clientWidth-(sm?2:0),over=()=>el.scrollWidth>bw()+.5;
  for(let n=0;n<40&&f>lim&&over();n++){f-=.5;el.style.fontSize=f+'px'}
  const cut=t=>{if(!t)return false;const extra=el.scrollWidth-t.scrollWidth;t.style.display='inline-block';t.style.overflow='hidden';t.style.textOverflow='ellipsis';t.style.verticalAlign='bottom';t.style.whiteSpace='nowrap';t.style.maxWidth=Math.max(20,bw()-extra-4)+'px';return true};
  if(over()&&!sm){if(!cut(wn))cut(tt)}})}   // shrink first (never under 10px), then end with … (never a hard cut)
window.addEventListener('resize',()=>{try{lvFit();const p=$('#lvList .lvPath');if(p)lvPathEnds(p)}catch(e){}});try{document.fonts&&document.fonts.ready.then(()=>{try{lvFit()}catch(e){}})}catch(e){}
var NAVRET=null;   // the screen to return to when the shop (or another page) was opened from somewhere other than the home screen and the star card (a function that shows it again); showHome clears it
function navBack(){const f=NAVRET;NAVRET=null;if(f){try{f();return}catch(e){}}showHome()}
var LVRET=false,LVWHO='',LVFOC='';   // v66: collection or achievements opened from the star card: closing them comes back here
function lvBack(){if(LVRET){LVRET=false;if(LVWHO)lvSeen(LVWHO);$('#lvp').classList.remove('hidden');LV.pk=true;lvpRender();lvLoad();if(LVFOC){const f=$('#lvp').querySelector(LVFOC);if(f)try{f.focus({preventScroll:true})}catch(e){}}}else navBack()}
function lvOpenAch(){const A=window.PPLA;if(!A||!A.open)return;LVRET=true;LVWHO='ach';LVFOC='[data-go="ach"]';lvSeen('ach');$('#lvp').classList.add('hidden');A.open()}
function lvOpenShop(){const S=window.PPLSHOP;if(!S||!S.openCat)return;LVRET=true;LVWHO='';LVFOC='.hp[data-xb]';$('#lvp').classList.add('hidden');S.openCat('light')}
function lvOpenColl(k){const S=window.PPLSHOP;if(!S||!S.open)return;LVRET=true;LVWHO='coll';LVFOC=k?'[data-eq="'+k+'"]':'[data-go="coll"]';lvSeen('coll');
  const M={theme:['theme'],orb:['single','orb'],trail:['single','trail'],hit:['single','hit'],avatar:['vis','avatar'],plate:['vis','plate'],title:['vis','title']}[k];   // R4: open on the matching collection tab
  if(M&&S.UI){S.UI.cat=M[0];if(M[1])S.UI.sub[M[0]]=M[1]}
  if(M&&S.UI&&S.UI.sel){const E=COS.state.eq,id={theme:COS.state.themeCol,orb:E.orb,trail:E.trail,hit:E.hit,avatar:E.avatar,plate:E.plate,title:lvTitleId()}[k];if(id)S.UI.sel[M[1]||M[0]]=id}   // the preview on the right starts on the piece in use
  $('#lvp').classList.add('hidden');S.open('coll')}
function lvpRender(tick){
  const s=LV.st,L=lvLight();
  $('#lvp').dataset.tab='rw';
  const lt=$('#lvLight');
  if(tick&&lt){lvLightTick(lt,lvLightHTML(s,L));return}   // the countdown only touches the light numbers: the road keeps its scroll position and focus
  $('#lvSide').innerHTML=lvCardHTML(s);$('#lvp').style.setProperty('--pg2',lvHexA(lvpColor(),.16));
  $('#lvTop').innerHTML='<div class="lvLt" id="lvLight">'+lvLightHTML(s,L)+'</div>'+(COS?'<div class="lvEq">'+lvEqHTML()+'</div>':'');lvFit();lvMini($('#lvTop'));
  const tabs='<button data-t="rw" class="on">'+TX('星途')+'</button>';   // the star card keeps only the road; invitations and light moved out (light: shop)
  $('#lvTabs').innerHTML=tabs+'<span class="lvHn">'+TX('達到該等級後自動獲得')+'</span>';$('#lvTabs').hidden=false;
  const list=$('#lvList'),old=list.querySelector('.lvPath'),keepX=old?old.scrollLeft:0,keep=list.scrollTop;
  list.innerHTML=lvRewardsHTML(s);
  list.className='lvList lvPW';
  const p=list.querySelector('.lvPath'),n=p&&p.querySelector('.lvN.next');
  if(!p)return;
  if(LV.pk&&s){   // opened (or came back to this tab): scroll to the next reward to get
    if(n)p.scrollLeft=Math.max(0,n.offsetLeft-(p.clientWidth-n.offsetWidth)/2);else if(!p.querySelector('.lvN.lock'))p.scrollLeft=p.scrollWidth;
    LV.pk=false;
  }else p.scrollLeft=keepX;
  p.onscroll=()=>lvPathEnds(p);lvPathEnds(p);
}
function lvPathEnds(p){   // v70: which sides of the road have more nodes (fade and arrow on that side only)
  const m=p.scrollWidth-p.clientWidth,l=m>2&&p.scrollLeft>4,r=m>2&&p.scrollLeft<m-4,box=p.parentNode;
  p.classList.toggle('mL',l);p.classList.toggle('mR',r);if(box){box.classList.toggle('mL',l);box.classList.toggle('mR',r);box.classList.toggle('still',!!SET.lowFx);const v=p.querySelector('.lvN .pv');if(v)box.style.setProperty('--arY',Math.round(v.getBoundingClientRect().top-box.getBoundingClientRect().top+v.offsetHeight/2)+'px')}   // the arrows sit at the height of the node pictures
}
function lvPvHTML(it){   // one small picture of a reward: the real thumbnail, avatar, title or plate
  const E=COS.state.eq;let v='';
  switch(it.cat){
    case'orb':case'trail':case'hit':case'bg':case'frame':case'theme':v='<img class="sw" alt="" src="'+COS.thumb(COS.previewT(it),128,80,2)+'">';break;
    case'avatar':v=COS.avHTML(COS.avSpec(it.id,2),38);break;
    case'title':v=COS.titleHTML(it.id);break;
    case'plate':v=COS.plateHTML(it.id,E.avatar,'Aa','',14);break;
    case'emote':{const e=(it.list&&it.list[0]||'').split(' ')[0];v=e?COS.emo(e):'';break}
  }
  return '<span class="pv'+(it.cat==='title'?' ttp':'')+'">'+v+'</span>';   // v65 fix3: a title thumbnail is wider, so the whole title shows
}
function lvRewardsHTML(s){
  const lv=s?s.lv:0;let nextDone=false;
  const nodes=lvRewardRows().map(([n,its])=>{
    const got=lv>=n,nx=!got&&!nextDone;if(nx)nextDone=true;
    return'<div class="lvN'+(got?' got':nx?' next':' lock')+'"><div class="lvDot"><b>Lv '+n+'</b></div><div class="pvs">'+its.map(lvPvHTML).join('')+'</div><div class="nm">'+(its.length>1?its.map(i=>esc(lvShortTxt(i))).join(PPLI18N.lang==='en'?' + ':'＋'):esc(its[0].cat==='avatar'?its[0].name:lvCatTxt(its[0])))+'</div><div class="st">'+(got?LV_CHECK+TX('已獲得'):nx?TX('尚差 {n} 級',{n:n-lv}):LV_LOCK)+'</div></div>'}).join('');
  return'<div class="lvPath">'+nodes+'</div>';
}
$('#lvSide').addEventListener('click',e=>{if(e.target.closest('#lvNick')){nickOpen('set');return}const g=e.target.closest('[data-go]');if(g){if(g.dataset.go==='ach')lvOpenAch();else lvOpenColl('')}});
$('#lvTop').addEventListener('click',e=>{
  if(e.target.closest('[data-xb]')){lvOpenShop();return}   // the top-up button (and the vial) open the shop's light page
  {const q=e.target.closest('[data-eq]');if(q)lvOpenColl(q.dataset.eq)}
});
$('#lvList').addEventListener('wheel',e=>{const p=e.target.closest('.lvPath');if(!p||!e.deltaY||e.deltaX)return;if(p.scrollWidth>p.clientWidth){p.scrollLeft+=e.deltaY;e.preventDefault()}},{passive:false});
$('#rlbB').onclick=()=>{if(!ME)nickOpen('result');else lbOpen(si,di)};
const LBV={i:0,d:0,open:-1,v:null,tab:'p'};let lbTok=0;
const LB0={col:$('.lbcol').innerHTML,note:$('#lbN').innerHTML};   // the player board's header row and footnote (the AI board swaps them)
function lbTabs(){$('#lbTab').innerHTML=[['p',TX('玩家榜')],['ai',TX('AI 榜')]].map(([k,t])=>'<button class="sm'+(LBV.tab===k?' on':'')+'" data-k="'+k+'">'+t+'</button>').join('');
  const ai=LBV.tab==='ai';$('#lbv').classList.toggle('ai',ai);
  $('.lbcol').innerHTML=ai?'<span>'+TX('名次')+'</span><span>'+TX('AI')+'</span><span>'+TX('實力')+'</span><span>'+TX('等級')+'</span><span>'+TX('地區')+'</span><span></span>':LB0.col;
  $('#lbN').innerHTML=ai?TX('AI 對手的實力排行，每日更新，與玩家排行榜分開計算。'):LB0.note;
  $('#lbT').textContent=ai?TX('AI 榜 · 前 100 名'):TX('《{song}》',{song:SONGS[LBV.i].name})}
function lbOpen(i,d,tab){LBV.i=i;LBV.d=d;LBV.open=-1;LBV.tab=tab||'p';lbTabs();lbSeg();$('#lbv').classList.remove('hidden');lbLoad()}
function lbSeg(){$('#lbD').innerHTML=DORD.map(k=>'<button data-d="'+k+'" class="'+(k===LBV.d?'on':'')+'">'+DIFFS[k].n+'</button>').join('')}
async function lbLoad(){
  if(LBV.tab==='ai')return aiBoardLoad();
  const t=++lbTok,L=$('#lbL');L.innerHTML='<div class="lbmsg">'+TX('載入中⋯')+'</div>';$('#lbMe').hidden=true;
  const v=await lbGet(SONGS[LBV.i].key,LBV.d);if(t!==lbTok)return;
  if(!v){L.innerHTML='<div class="lbmsg">'+TX('目前無法連線至伺服器，請稍後再試。')+'</div>';return}
  LBV.v=v;lbRender();
}
const lbCells=(r,mine)=>'<span class="'+(r.r<=3?'m'+r.r:'')+'"><b>'+r.r+'</b></span><span class="nmc"><span class="who">'+whoAv(r,24)+(mine?'<span class="wn">'+TX('您（{name}）',{name:esc(r.name)})+'</span>':whoNm(r,r.name))+'</span></span><span><b>'+pct(r.acc)+'</b></span><span>'+r.score.toLocaleString()+'</span><span>'+r.combo+'</span>';
function lbRender(){
  const v=LBV.v,L=$('#lbL'),rows=v.top.filter(r=>!HIDE.has(r.id)||(ME&&r.id===ME.id));
  L.innerHTML=rows.length?rows.map(r=>{const mine=ME&&r.id===ME.id;
    return '<div class="lbrow">'+lbCells(r,mine)+(mine?'<span></span>':'<button class="more" data-id="'+r.id+'" aria-label="'+TX('檢舉或隱藏 {name}',{name:esc(r.name)})+'">'+ico('more')+'</button>')+'</div>'
      +(LBV.open===r.id?'<div class="opt"><button data-rep="'+r.id+'">'+TX('檢舉不雅暱稱')+'</button><button data-hide="'+r.id+'">'+TX('隱藏這位玩家')+'</button><button data-x="1">'+TX('取消')+'</button></div>':'')}).join('')
    :'<div class="lbmsg">'+TX('目前尚無紀錄。')+'</div>';
  const M=$('#lbMe'),note=t=>'<span class="mnote">'+t+'</span>';
  M.hidden=false;
  M.innerHTML=!ME?note(TX('設定暱稱後，通關成績將列入排行榜')):!v.me?note(TX('通關此難度後，即會列入排行榜')):v.me.hidden?note(TX('您的暱稱遭多人檢舉，暫時不會顯示')):lbCells(v.me,true)+'<span style="font-size:11px;color:#8a93c0">/'+v.total+'</span>';
}
$('#lbD').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b)return;LBV.d=+b.dataset.d;LBV.open=-1;lbSeg();lbLoad()};
$('#lbTab').onclick=e=>{const b=e.target.closest('button[data-k]');if(!b||b.dataset.k===LBV.tab)return;LBV.tab=b.dataset.k;LBV.open=-1;lbTabs();lbLoad()};
$('#lbL').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const D=b.dataset;
  if(D.id){const id=+D.id;LBV.open=LBV.open===id?-1:id;lbRender();return}
  if(D.x){LBV.open=-1;lbRender();return}
  if(D.hide){HIDE.add(+D.hide);saveHide();LBV.open=-1;lbRender();return}
  if(D.rep){const id=+D.rep;if(!ME){b.textContent=TX('設定暱稱後才能檢舉');return}b.disabled=true;b.textContent=TX('送出中⋯');const j=await api('/lb/report',{id,pk:pkey()});b.textContent=j.ok?TX('已送出檢舉，感謝回報'):TX('送出失敗');
    setTimeout(()=>{if(LBV.open===id){LBV.open=-1;lbRender()}},1300)}
};
function lbClose(){$('#lbv').classList.add('hidden');if(!$('#menu').classList.contains('hidden'))selDetail()}
$('#lbX').onclick=lbClose;
$('#lbv').addEventListener('click',e=>{if(e.target.id==='lbv')lbClose()});

/* ================= v67: AI star card, AI board, rename card ================= */
// The server (server/src/ai.js) decides everything about an AI; these pages only show it. Every AI carries the AI tag (AIT).
const AIC=new Map();   // 'p-aid-di' / 'top-di' -> {t, v}; kept 30 s
const AI_RG={ja:'JP',ko:'KR',es:'ES',fr:'FR',de:'DE',th:'TH',id:'ID',vi:'VN',fil:'PH',ms:'MY',pt:'BR',en:'US',zh:'TW'};
const aiRg=tag=>{const m=/^([a-z]{2,3})(?:-([A-Za-z]{2}))?$/.exec(String(tag||''));return m?(m[2]||AI_RG[m[1]]||'').toUpperCase():''};
let aiDN=null;
function aiRegion(tag){const rg=aiRg(tag);if(!rg)return'';try{aiDN=aiDN||new Intl.DisplayNames([document.documentElement.lang||'en'],{type:'region'});return aiDN.of(rg)||rg}catch(e){return rg}}
const aiDate=(d,full)=>{d=+d;if(!Number.isFinite(d)||d<=0)return'';try{return new Date(d>1e11?d:d*86400e3).toLocaleDateString(document.documentElement.lang||undefined,full?{year:'numeric',month:'numeric',day:'numeric'}:{month:'numeric',day:'numeric'})}catch(e){return''}};
const aiAcc=v=>{v=+v;if(!Number.isFinite(v)||v<=0)return'–';return pct(v)};   // the server sends basis points: 9868 = 98.68 %
const aiCos=v=>{const c=dCos(v);return c&&COS&&COS.byId[c]?c:''};
const aiPick=o=>{const r={};if(o&&typeof o==='object'&&!Array.isArray(o))for(let d=0;d<DIFFS.length;d++)if(o[d]!=null&&o[d]!==''&&Number.isFinite(+o[d]))r[d]=+o[d];return r};
function aiClean(j){
  if(!j||typeof j!=='object'||j.error||!Number.isFinite(+j.aid))return null;
  const q=j.eq&&typeof j.eq==='object'?j.eq:{};
  return{aid:dInt(j.aid,0,1e9),name:dName(j.name)||TX('玩家'),region:typeof j.region==='string'?j.region.slice(0,8):'',lv:dInt(j.lv,1,1e6),joined:+j.joined||0,
    rank:aiPick(j.rank),peak:aiPick(j.peak),acc:aiPick(j.acc),fav:(Array.isArray(j.fav)?j.fav:[]).slice(0,8).map(dKey).filter(k=>songIdx(k)>=0),
    eq:{orb:aiCos(q.orb),trail:aiCos(q.trail),hit:aiCos(q.hit),theme:aiCos(q.theme),avatar:aiCos(q.avatar),plate:aiCos(q.plate),title:aiCos(q.title)},own:dInt(j.own,0,1e6),
    recent:(Array.isArray(j.recent)?j.recent:[]).slice(0,10).filter(r=>r&&typeof r==='object').map(r=>({vs:dName(r.vs)||TX('玩家'),ai:r.ai===1||r.ai===true,win:r.win===true||r.win===1,di:dInt(r.di,0,DIFFS.length-1),song:dKey(r.song),day:+r.day||0})),
    vs:j.vsMe&&typeof j.vsMe==='object'?{w:dInt(j.vsMe.w,0,1e6),l:dInt(j.vsMe.l,0,1e6)}:null};
}
const AIV={aid:0,d:0,tab:'rk',v:null,tok:0,err:false};
const aiOn=()=>!$('#aip').classList.contains('hidden');
function aiOpen(aid,d){
  aid=dInt(aid,0,1e9);AIV.aid=aid;AIV.d=d!=null?d:(!$('#lbv').classList.contains('hidden')?LBV.d:mode==='duel'?DU.cfg.di:di);AIV.tab='rk';AIV.v=null;AIV.err=false;popClose();
  $('#aip').classList.remove('hidden');aiRender();aiLoad();
}
async function aiLoad(){
  const t=++AIV.tok,k='p-'+AIV.aid+'-'+AIV.d+(ME?'m':''),c=AIC.get(k);
  if(c&&performance.now()-c.t<30000){AIV.v=c.v;aiRender();return}
  try{
    const j=await api('/ai/p',ME?{aid:AIV.aid,di:AIV.d,pk:pkey()}:{aid:AIV.aid,di:AIV.d});if(t!==AIV.tok)return;
    const v=aiClean(j);if(!v)throw new Error('bad');AIV.v=v;AIC.set(k,{t:performance.now(),v});AIV.err=false;
  }catch(e){if(t!==AIV.tok)return;AIV.err=true}
  aiRender();
}
function aiColor(E){try{const o=COS.byId[E.orb],t=COS.byId[E.trail],c=(o&&o.c1)||(t&&t.c1)||'#7cf0ff';return/^#[0-9a-f]{6}$/i.test(c)?c:'#7cf0ff'}catch(e){return'#7cf0ff'}}
function aiRender(){
  const v=AIV.v,side=$('#aiSide'),top=$('#aiTop'),list=$('#aiList'),tabs=$('#aiTabs');
  if(!v){
    side.innerHTML='';top.innerHTML='';tabs.hidden=true;list.className='lvList';
    list.innerHTML='<div class="lbmsg">'+(AIV.err?TX('無法取得 AI 資料，請稍後再試。')+' <button class="sm" id="aiRetry">'+TX('重試')+'</button>':TX('載入中⋯'))+'</div>';return}
  const E=v.eq,c=aiColor(E),r=47,cc=2*Math.PI*r,peaks=Object.values(v.peak).filter(x=>x>0),best=peaks.length?Math.min(...peaks):0;
  const ring='<svg class="rg" viewBox="0 0 104 104" aria-hidden="true"><circle class="rb" cx="52" cy="52" r="'+r+'"/><circle class="rf" cx="52" cy="52" r="'+r+'" stroke-dasharray="'+cc.toFixed(1)+' '+cc.toFixed(1)+'" transform="rotate(-90 52 52)" style="opacity:.55"/></svg>';
  const rg=aiRegion(v.region),jd=aiDate(v.joined,true);
  const cell=(b,l)=>'<div><b>'+b+'</b><small>'+l+'</small></div>';
  side.innerHTML='<div class="lvCard" style="--pc:'+c+';--pa:'+lvHexA(c,.3)+';--pb:'+lvHexA(c,.55)+';--pg:'+lvHexA(c,.22)+'"><div class="lvAv">'+ring+'<span class="av">'+(COS?COS.avHTML(COS.avSpec(E.avatar,2),76):'')+'</span><span class="bd">'+lvBadge(v.lv)+'</span></div>'
    +'<div class="lvInfo"><span class="nn">'+esc(v.name)+AIT+'</span>'+(E.title&&COS?COS.titleHTML(E.title):'')+'<span class="xp">'+esc(rg)+'</span>'+(jd?'<span class="up">'+TX('加入於 {date}',{date:esc(jd)})+'</span>':'')+'</div>'
    +'<div class="lvRec">'+cell(v.own,TX('已解鎖外觀'))+cell(best?best.toLocaleString():'–',TX('歷來最佳名次'))+cell(v.vs?v.vs.w+'-'+v.vs.l:'–',TX('與我的勝敗'))+'</div></div>';
  $('#aip').style.setProperty('--pg2',lvHexA(c,.16));
  top.innerHTML=COS?'<div class="lvEq">'+lvEqHTML({E,tc:E.theme,tid:E.title,name:v.name})+'</div>':'';lvMini(top);
  tabs.hidden=false;tabs.innerHTML=[['rk',TX('名次與精準度')],['fav',TX('擅長曲目')],['rec',TX('最近 10 場')]].map(([k,t])=>'<button data-t="'+k+'" class="'+(AIV.tab===k?'on':'')+'">'+t+'</button>').join('');
  let h='';
  if(AIV.tab==='rk'){
    h='<div class="aiT"><div class="aiTr hd"><span>'+TX('難度')+'</span><span>'+TX('目前名次')+'</span><span>'+TX('歷來最佳名次')+'</span><span>'+TX('近期精準度')+'</span></div>'
      +DORD.map(d=>'<div class="aiTr"><span><b style="color:'+SKY_C[LVL[d]]+'">'+DIFFS[d].n+'</b></span><span>'+(v.rank[d]?TX('第 {n} 名',{n:v.rank[d].toLocaleString()}):'–')+'</span><span>'+(v.peak[d]?TX('第 {n} 名',{n:v.peak[d].toLocaleString()}):'–')+'</span><span>'+aiAcc(v.acc[d])+'</span></div>').join('')+'</div>';
  }else if(AIV.tab==='fav'){
    h=v.fav.length?'<div class="aiFv">'+v.fav.map(k=>'<span>'+TX('《{song}》',{song:esc(SONGS[songIdx(k)].name)})+'</span>').join('')+'</div>':'<div class="lbmsg">'+TX('尚無資料。')+'</div>';
  }else{
    h=v.recent.length?'<div class="aiT">'+v.recent.map(x=>{const k=songIdx(x.song);
      return'<div class="aiRc"><b class="'+(x.win?'w':'l')+'">'+(x.win?TX('勝'):TX('負'))+'</b><span class="vs"><span class="nt">'+esc(x.vs)+'</span>'+(x.ai?AIT:'')+'</span><span class="mt">'+(k>=0?TX('《{song}》',{song:esc(SONGS[k].name)})+' · ':'')+DIFFS[x.di].n+'</span><span class="dt">'+esc(aiDate(x.day))+'</span></div>'}).join('')+'</div>':'<div class="lbmsg">'+TX('尚無對戰紀錄。')+'</div>';
  }
  list.className='lvList';list.innerHTML=h;
  try{lvFit()}catch(e){}
}
$('#aiTabs').addEventListener('click',e=>{const b=e.target.closest('button[data-t]');if(!b)return;AIV.tab=b.dataset.t;aiRender();$('#aiList').scrollTop=0});
$('#aiList').addEventListener('click',e=>{if(e.target.closest('#aiRetry')){AIV.err=false;AIV.v=null;aiRender();aiLoad()}});
function aiClose(){$('#aip').classList.add('hidden');AIV.tok++}
navTap('#aiBk',aiClose);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&aiOn()){aiClose();e.stopPropagation()}},true);
// a tap on an AI's name in the results or on the AI board opens its card
document.addEventListener('click',e=>{const a=e.target.closest('[data-aid]');if(a&&a.closest('#deT,#dePod,#lbL')){e.preventDefault();aiOpen(a.dataset.aid)}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.matches&&e.target.matches('[data-aid][role=button]')){e.preventDefault();aiOpen(e.target.dataset.aid)}});
// a tap on a starshade's name in the results: a small note (whose best run, which day), no star card
document.addEventListener('click',e=>{const a=e.target.closest('[data-sh]');if(a&&a.closest('#deT,#dePod')){e.preventDefault();shNote(a,a.dataset.nm||'',+a.dataset.sh||0)}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.matches&&e.target.matches('[data-sh][role=button]')){e.preventDefault();shNote(e.target,e.target.dataset.nm||'',+e.target.dataset.sh||0)}});

/* ---- AI board: the leaderboard page's second tab (top 100 per difficulty, and "you are about rank N") ---- */
async function aiBoardLoad(){
  const t=++lbTok,L=$('#lbL'),d=LBV.d;L.innerHTML='<div class="lbmsg">'+TX('載入中⋯')+'</div>';$('#lbMe').hidden=true;
  let v=null;const c=AIC.get('top-'+d);
  if(c&&performance.now()-c.t<30000)v=c.v;
  else try{
    const j=await mget('/ai/top?di='+d);
    v={day:+j.day||0,list:(Array.isArray(j.list)?j.list:[]).slice(0,100).filter(r=>r&&typeof r==='object'&&Number.isFinite(+r.aid)).map(r=>({rank:dInt(r.rank,1,1e9),aid:dInt(r.aid,0,1e9),name:dName(r.name)||TX('玩家'),region:typeof r.region==='string'?r.region.slice(0,8):'',lv:dInt(r.lv,1,1e6),rating:dInt(Math.round(+r.rating),0,3000),...whoOf(r)}))};
    AIC.set('top-'+d,{t:performance.now(),v});
  }catch(e){if(t===lbTok)L.innerHTML='<div class="lbmsg">'+(e&&e.message==='slow'?TX('查詢太頻繁，稍後會自動更新。'):TX('目前無法連線至伺服器，請稍後再試。'))+'</div>';return}
  if(t!==lbTok)return;
  L.innerHTML=v.list.length?v.list.map(r=>'<div class="lbrow aib" data-aid="'+r.aid+'" role="button" tabindex="0"><span class="'+(r.rank<=3?'m'+r.rank:'')+'"><b>'+r.rank+'</b></span><span class="nmc"><span class="who">'+whoAv(r,24)+whoNm(r,r.name)+AIT+'</span></span><span><b>'+r.rating.toLocaleString()+'</b></span><span>'+lvTxt(r.lv)+'</span><span>'+esc(aiRg(r.region))+'</span><span class="gt">'+ico('fwd')+'</span></div>').join(''):'<div class="lbmsg">'+TX('目前尚無紀錄。')+'</div>';
  const M=$('#lbMe'),note=x=>'<span class="mnote">'+x+'</span>';
  M.hidden=false;
  if(!ME){M.innerHTML=note(TX('設定暱稱後顯示相當名次'));return}
  M.innerHTML=note(TX('載入中⋯'));
  const j=await api('/ai/me',{pk:pkey(),di:d});if(t!==lbTok)return;
  M.innerHTML=j&&!j.error&&Number.isFinite(+j.rank)&&+j.rank>0?note((j.below===1?TX('相當名次：所有 AI 之後'):TX('相當名次：第 {n} 名',{n:dInt(j.rank,1,1e9).toLocaleString()}))+(+j.acc>0?' · '+TX('近期精準度 {acc}',{acc:aiAcc(j.acc)}):'')):note(j&&!j.error?TX('通關此難度後顯示相當名次'):TX('無法取得相當名次'));
}

/* ---- rename: free for 7 days after the first nickname, then one rename card per change (the server decides; these are the numbers it last sent) ---- */
const NM={free:0,cards:0,known:false,hid:0};   // hid: the nickname is hidden after reports, so the next rename is free
const nmKey=()=>'ppl-nm'+(ME&&ME.id?'-'+ME.id:'');   // kept per account: a second nickname on this device must not show the first one's cards
function nmRead(){NM.free=0;NM.cards=0;NM.known=false;NM.hid=0;try{const o=JSON.parse(lsGet(nmKey())||'null');if(o&&typeof o==='object'){NM.free=dInt(o.f,0,4e12);NM.cards=dInt(o.c,0,1e6);NM.hid=o.h===1?1:0;NM.known=true}}catch(e){}}
nmRead();
function nmSet(j){   // an answer of /lb/me, /lv/me, /lb/name or /iap/verify: {nfree, rncard} at the top or inside .me
  if(!j||typeof j!=='object')return;const m=j.me&&typeof j.me==='object'?j.me:null;let ch=false;
  if(m&&m.id!=null){const h=m.hid===1?1:0;if(h!==NM.hid){NM.hid=h;ch=true}}
  for(const src of[j,m])if(src){if(src.nfree!=null&&Number.isFinite(+src.nfree)){NM.free=dInt(src.nfree,0,4e12);ch=true}if(src.rncard!=null&&Number.isFinite(+src.rncard)){NM.cards=dInt(src.rncard,0,1e6);ch=true}}
  if(!ch)return;NM.known=true;lsSet(nmKey(),JSON.stringify({f:NM.free,c:NM.cards,h:NM.hid}));
  if(nickMode==='rename')nickInfo();
  if(!$('#set').classList.contains('hidden'))syncSet();
  if(window.PPLSHOP&&PPLSHOP.render)try{PPLSHOP.render()}catch(e){}
}
async function nmLoad(){if(!ME)return;const j=await api('/lb/me',{pk:pkey()});if(!j.error)nmSet(j)}
const nmDays=()=>NM.free>Date.now()?Math.ceil((NM.free-Date.now())/86400e3):0;
function nickInfo(){
  const e=$('#nkInfo'),b=$('#nkShop');b.hidden=true;e.classList.remove('warn');
  if(nickMode!=='rename'||!ME||!NM.known){e.hidden=true;return}
  const d=nmDays();let t='';
  if(NM.hid)t=TX('暱稱因被檢舉而隱藏，這次改名免費。');
  else if(d>0)t=TX('免費改名期間剩餘 {n} 天',{n:d});
  else if(NM.cards>0)t=TX('持有改名卡 {n} 張，每次改名使用 1 張',{n:NM.cards});
  else{e.classList.add('warn');t=APP?TX('免費改名期已結束，改名需使用 1 張改名卡。'):TX('免費改名期已結束，改名需使用 1 張改名卡（限 App 版購買）。');b.hidden=!APP}
  e.hidden=false;e.textContent=t;
}
$('#nkShop').onclick=()=>{nickClose(false);$('#set').classList.add('hidden');const S=window.PPLSHOP;if(S&&S.openCat){initAudio();S.openCat('rename');NAVRET=()=>{syncSet();$('#home').classList.add('hidden');$('#set').classList.remove('hidden')}}};   // back from the shop returns to the settings

/* ---- song select ---- */
let selF=0,selTok=0,selTm=0;
const rkOf=(i,d)=>{const r=lsGet(KEY_RK(i,d));return RANKS.includes(r)?r:''};
const durTxt=s=>{const t=Math.round(s.dur||0);return TX('{m} 分 {s} 秒',{m:Math.floor(t/60),s:String(t%60).padStart(2,'0')})};
function buildChips(){
  if(!(RSEL&&RSEL.on))diSync();
  const vis=SONGS.map((_,i)=>shown(i)),nv=vis.filter(Boolean).length,done=SONGS.map((_,i)=>vis[i]&&!!rkOf(i,di)),n2=done.filter(Boolean).length,cnt=[nv,nv-n2,n2];
  document.querySelectorAll('#sTabs button').forEach((b,k)=>{b.classList.toggle('on',k===selF);b.setAttribute('aria-selected',String(k===selF));b.querySelector('b').textContent=cnt[k]});
  let h='';
  for(const C of CONS){
    if(!rwOpen(C))continue;
    const ii=C.ii.filter(i=>!selF||(RSEL&&RSEL.on)||(selF===2)===done[i]);if(!ii.length)continue;
    h+='<div class="era"><span class="enm">'+esc(C.name)+'</span>'+(C.rw!=null?'<em class="rwt">'+TX('獎勵 · {d}',{d:DIFFS[C.rdi].n})+'</em>':'')+'<small>'+C.ii.filter(i=>done[i]).length+' / '+C.ii.length+'</small><span class="eh"><span class="ehd">'+TX('難度')+'</span>'+TX('評級')+'</span></div>';
    for(const i of ii){const s=SONGS[i];
    const ul=unlocked(i),rk=rkOf(i,di);
    h+='<button class="sr'+(i===si?' on':'')+(fullLocked(i)||!ul&&!(RSEL&&RSEL.on&&!DU.cfg.vote&&!mpHost())?' lock':'')+'" data-i="'+i+'"><span class="no">'+(CON_OF[i][1]+1)+'</span>'
      +'<span class="tx"><span class="nm">'+esc(s.name)+(isSig(i)?'<em class="sg">'+TX('精選')+'</em>':'')+'</span><span class="mt">'+esc(s.year+' · '+s.composer)+'<i>'+starTxt(STARS[i])+'</i>'+(RSEL&&RSEL.on?mpTag(s.key):'')+'</span></span>'
      +(RSEL&&RSEL.on?mpVoters(s.key):'')+'<span class="pips" aria-label="'+TX('已通關難度')+'">'+DORD.map(d=>'<i class="'+(rkOf(i,d)?'l'+LVL[d]:'')+'"></i>').join('')+'</span>'
      +(fullLocked(i)?'<span class="rk fl">'+TX('完整版')+'</span>':'<span class="rk'+rsssCls(rk)+'"'+(rk?rkColorAttr(rk):'')+'>'+(rk||'—')+'</span>')+'</button>';
  }}
  $('#chips').innerHTML=h||'<div class="sempty">'+(selF===1?TX('此難度的曲目皆已通關，可改選其他難度挑戰。'):TX('此難度尚無已通關的曲目。'))+'</div>';
  selDetail();
}
function selScroll(){const on=$('#chips .sr.on');if(on)try{on.scrollIntoView({block:'center'})}catch(e){}}
function selDetail(){
  const i=si,s=SONGS[i];if(!s)return;
  const room=RSEL&&RSEL.on;if(!room)diSync();const fx=room?null:fixDi(i);lvMulRender();
  $('#sK').textContent=CONS[CON_OF[i][0]].name+' · '+TX('第 {n} 首',{n:CON_OF[i][1]+1})+' · '+s.year;$('#sN').textContent=s.name;
  $('#sM').innerHTML=esc(s.composer+' · '+durTxt(s))+'<i>'+starTxt(STARS[i])+'</i>';
  $('#sT').textContent=s.tip||'';$('#sT').hidden=!s.tip;
  $('#diffs').innerHTML=DORD.map(k=>{const df=DIFFS[k];return'<button data-d="'+k+'" class="'+(k===di?'on':'')+'"'+(fx!=null&&k!==fx?' disabled title="'+TX('獎勵曲固定難度')+'"':'')+'>'+df.n+'<small>'+BALLS[df.nb]+(df.spd>1.05?TX('·快'):df.spd<1?TX('·慢'):'')+'</small></button>'}).join('');
  const rk=rkOf(i,di),sc=parseInt(lsGet(KEY_SC(i,di))||'0',10)||0,ac=parseInt(lsGet(KEY_AC(i,di))||'0',10)||0;
  $('#sB').innerHTML=rk?'<span class="bk'+rsssCls(rk)+'"'+rkColorAttr(rk)+'>'+rk+'</span><span>'+(ac?'<span class="nw">'+TX('精準度 <b>{acc}</b>',{acc:pct(ac)})+'</span><span class="sep"> · </span>':'')+'<span class="nw">'+TX('最高分 <b>{score}</b>',{score:sc.toLocaleString()})+'</span><br><span id="sRank"></span></span>'
    :'<span class="bk" style="color:#3c4370">—</span><span>'+TX('此難度尚未通關')+'<br><span id="sRank"></span></span>';
  $('#sLock').hidden=true;$('#bTry').hidden=true;$('#bLb').hidden=false;$('#bGo').classList.remove('buy');
  if(RSEL&&RSEL.on){mpDetail();return}   // a room: no personal leaderboard here
  const ul=unlocked(i),fl=!ul&&fullLocked(i),lk=$('#sLock');   // a song that is not open yet has its page too (1.1.6): listen to it, try the first 30 seconds, and only then decide
  lk.hidden=ul;if(!ul){const c=CON_OF[i];lk.textContent=fl?TX('本曲為完整版曲目，可先試聽，並免費試玩前 30 秒。購買完整版後，完整版曲目立即全部開放。'):TX('在「{con}」再通過 {n} 首曲目後開放。',{con:CONS[c[0]].name,n:Math.max(1,c[1]-conCleared(c[0]))})}
  $('#bTry').hidden=!fl;$('#bLb').hidden=fl;$('#bGo').classList.toggle('buy',fl);
  $('#bGo').disabled=!ul&&!fl;$('#bGo').textContent=fl?TX('取得完整版'):TX('開始');
  const t=++selTok,mini=$('#sMini');mini.innerHTML='<p>'+TX('排行榜載入中⋯')+'</p>';
  clearTimeout(selTm);selTm=setTimeout(async()=>{   // wait for the player to settle on a song
    const v=await lbGet(s.key,di);if(t!==selTok)return;const r=$('#sRank');
    if(!v){mini.innerHTML='<p>'+TX('離線中，暫時無法顯示排行榜')+'</p>';return}
    const top=v.top.filter(x=>!HIDE.has(x.id)).slice(0,3);
    mini.innerHTML=top.length?top.map(x=>'<div><b class="m'+x.r+'">'+x.r+'</b><span>'+esc(x.name)+'</span><span>'+pct(x.acc)+'</span></div>').join(''):'<p>'+TX('目前尚無紀錄')+'</p>';
    if(r)r.innerHTML=v.me&&!v.me.hidden?TX('排行榜 <b style="color:#ffd36b">第 {r} 名</b>／共 {n} 人',{r:v.me.r,n:v.total}):'';
  },250);
}
$('#chips').onclick=e=>{const b=e.target.closest('.sr');if(!b)return;const i=+b.dataset.i,room=RSEL&&RSEL.on;if(room&&fullLocked(i)){openFullShop();return}   // a locked song opens its page like any other (1.1.6); only in a room it cannot be picked
  if(room)mpPick(i);const f0=di;si=i;if(!room)diSync();if(di!==f0){buildChips();selScroll();initAudio();preloadSong(SONGS[i]);pvPlay(SONGS[i]);return}document.querySelectorAll('#chips .sr.on').forEach(x=>x.classList.remove('on'));b.classList.add('on');initAudio();preloadSong(SONGS[i]);selDetail();pvPlay(SONGS[i])};
$('#sTabs').onclick=e=>{const b=e.target.closest('button[data-f]');if(!b)return;selF=+b.dataset.f;buildChips();$('#chips').scrollTop=0};
$('#diffs').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b||(RSEL&&RSEL.on&&!mpHost()))return;   // guests in a room see the room's level
  if(RSEL&&RSEL.on){if(+b.dataset.d!==DU.cfg.di)mpCfg({di:+b.dataset.d});return}if(fixDi(si)!=null)return;di=+b.dataset.d;lsSet('pmb6-di',String(di));buildChips()};
$('#bLb').onclick=()=>lbOpen(si,di);

/* ---- friends: presence socket, list, invites ---- */
const FD={code:/^[A-Z0-9]{8}$/.test(lsGet('ppl-fc')||'')?lsGet('ppl-fc'):'',ws:null,iv:0,back:0,retry:0,last:'',list:null,poll:0,inv:null,open:-1,bt:-1e9,pend:''};
try{const u=new URL(location.href),c=(u.searchParams.get('fc')||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(c.length===8){FD.pend=c;lsSet('ppl-tut','1')}
  if(u.searchParams.has('fc')){u.searchParams.delete('fc');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const frIsOpen=()=>!$('#frv').classList.contains('hidden');
const busyNow=()=>st==='play'||st==='ready'||st==='starting';
function frConnect(){
  if(!ME||FD.ws||document.hidden)return;clearTimeout(FD.retry);
  let ws;try{ws=new WebSocket(NET.replace(/^http/,'ws')+'/fr/ws')}catch(e){return}
  FD.ws=ws;FD.last='';
  ws.onopen=()=>{try{ws.send(JSON.stringify({t:'auth',pk:pkey(),v:2}))}catch(e){}};   // v2: understands 'fmsg'
  ws.onmessage=e=>{if(FD.ws!==ws||typeof e.data!=='string'||e.data.length>2048)return;let d;try{d=JSON.parse(e.data)}catch(_){return}
    if(!d||typeof d!=='object'||Array.isArray(d)||typeof d.t!=='string')return;try{frOn(d)}catch(err){}};
  ws.onclose=e=>{if(FD.ws!==ws)return;FD.ws=null;if(!ME||document.hidden||e.code===1008)return;   /* 1008: unknown key, replaced by another device, or flooding */FD.back=Math.min(60000,(FD.back||2000)*2);FD.retry=setTimeout(frConnect,FD.back)};
}
function frDisconnect(){clearTimeout(FD.retry);const w=FD.ws;FD.ws=null;try{if(w)w.close()}catch(e){}}
function frSend(o){try{if(FD.ws&&FD.ws.readyState===1)FD.ws.send(JSON.stringify(o))}catch(e){}}
function frStatus(force){   // what friends see: home / choosing a song / playing / in a duel
  if(!FD.ws)return;const playing=busyNow()||st==='done'||st==='over';
  const s=mode==='duel'?'duel':playing?'play':!$('#duel').classList.contains('hidden')?'duel':!$('#menu').classList.contains('hidden')?'menu':'home';
  const sg=s==='play'&&mode!=='tut'&&mode!=='try'&&song?song.key:null,k=s+'|'+sg;if(!force&&k===FD.last)return;FD.last=k;frSend({t:'st',s,song:sg});
}
document.addEventListener('visibilitychange',()=>{if(document.hidden||UPD)frDisconnect();else{frConnect();pushOpened();if(LK.on)lkOpened()}});   // a closed or backgrounded game shows as offline
setInterval(()=>{frSend({t:'ping'})},30000);
setInterval(()=>{frStatus();if(FD.inv)invShow();else if($('#invT').dataset.k==='inv')$('#invT').hidden=true;if(PUSH.open)pushRun();if(LK.q)lkRun();if($('#invT').dataset.k==='end'&&pushBusy()){$('#invT').hidden=true;FD.end=null}if(!$('#home').classList.contains('hidden'))frBadge()},1000);
function frOn(d){
  if(d.t==='hi'){FD.back=0;frStatus(true);return}
  const who=f=>dName(f&&typeof f==='object'?f.name:'')||TX('好友');
  if(d.t==='inv'){if(d.v!==2){const f=d.from&&typeof d.from==='object'?d.from:{};toast(TX('{name} 邀請您對戰，但對方的遊戲版本較舊，請對方更新後再邀請',{name:who(f)}));return}const room=String(d.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);if(room.length!==4)return;
    const f=d.from&&typeof d.from==='object'?d.from:{};
    FD.inv={id:dInt(f.id,0,1e12),name:who(f),room,song:SONGS.findIndex(x=>x.key===d.song),d:dInt(d.d,0,DIFFS.length-1),exp:Date.now()+55000};invShow();return}
  if(d.t==='invno'){toast(TX('{name} 目前無法接受邀請',{name:who(d.from)}));return}
  if(d.t==='req'){toast(TX('{name} 想加您為好友',{name:who(d.from)}));frBadge(true);if(frIsOpen())frLoad();if(RSEL&&RSEL.on)mpRelAsk();return}
  if(d.t==='fmsg'){dmGot(d);return}
  if(d.t==='fsay'){fsayGot(d);return}
  if(d.t==='friend'){toast(TX('您已和 {name} 成為好友',{name:dName(d.name)}));frBadge(true);if(frIsOpen())frLoad();if(RSEL&&RSEL.on)mpRelAsk();return}
}
let toastTm=0;
function toast(text){
  const T=$('#invT');if((FD.inv&&!(FD.inv.push&&(T.hidden||T.dataset.k!=='inv')))||(T.dataset.k==='end'&&!T.hidden))return;T.dataset.k='note';$('#invA').textContent=text;$('#invB').textContent='';$('#invNo').hidden=true;$('#invOk').textContent=TX('確定');
  T.hidden=busyNow();clearTimeout(toastTm);toastTm=setTimeout(()=>{if(T.dataset.k==='note')T.hidden=true},4500);
}
function invShow(){   // never over a run in progress: it appears when the run ends
  const v=FD.inv,T=$('#invT');if(!v)return;
  if(Date.now()>v.exp){FD.inv=null;T.hidden=true;return}
  if(v.push?pushBusy():busyNow()){if(T.dataset.k==='inv')T.hidden=true;return}
  T.dataset.k='inv';$('#invA').innerHTML=TX('<b>{name}</b> 邀請您對戰',{name:esc(v.name)});
  $('#invB').textContent=(v.song>=0?TX('《{song}》',{song:SONGS[v.song].name})+' · '+DIFFS[v.d].n+' · ':'')+TX('還有 {n} 秒',{n:Math.ceil((v.exp-Date.now())/1000)});
  $('#invNo').hidden=false;$('#invNo').textContent=TX('稍後');$('#invOk').textContent=TX('加入');T.hidden=false;
}
$('#invOk').onclick=()=>{const T=$('#invT');T.hidden=true;if(T.dataset.k==='end'){const e=FD.end;FD.end=null;if(e)pushBack(e.id);return}if(T.dataset.k!=='inv')return;const v=FD.inv;FD.inv=null;
  if(v&&Date.now()<=v.exp){if(v.push){if(!pushJoin(v))FD.inv=v}else frJoin(v)}   // a notification's invitation never just vanishes: when the join cannot start it stays
  else if(v&&v.push)pushEnded(v.id,v.name)};
$('#invNo').onclick=()=>{const v=FD.inv;FD.inv=null;$('#invT').hidden=true;if(v&&!v.push)api('/fr/decline',{pk:pkey(),id:v.id})};   // (a notification's invitation is not declined: the sender is not waiting live)
function frJoin(v,onFail){   // false = nothing was started (a duel is on): the caller keeps the invitation
  initAudio();if(mode==='duel'&&busyNow())return false;
  for(const o of['#set','#cal','#frv','#lbv','#pause','#nick','#duel'])$(o).classList.add('hidden');
  if(DU.ws)duelClose(true);showHome();duelOpen();duelJoin(v.room,null,onFail);return true;
}
/* ---- offline friend invites (iOS app only; native side: app/ios/App/App/PPLPush.swift, server: server/src/push.js) ----
   The switch in the settings (and the one question after the first invitation) asks the phone for permission, takes its APNs token and gives it to the
   server (/fr/push/reg). From then on a friend who invites this player while they are offline makes the server send one notification.
   A tap brings the page here (PPLPush.takeOpened). Nothing in a notification is trusted before it is checked below. What happens to it:
   - something is running (a run, its result, a duel, the tutorial, the calibration, or a trial): it waits; when that ends a card offers 加入 / 稍後,
     it never pulls the player into a room by itself after they were busy;
   - older than 10 minutes, or the room is empty when joined: the "邀請已結束" card with an invitation back;
   - the sender is no longer a friend: nothing happens (a toast says so). No network: a toast says so.
   The switch is a wish (PUSH.want); pushSync brings the server and the phone to it, one step at a time, and goes round again when it was moved meanwhile. */
const pushCall=(m,o)=>capCall('PPLPush',m,o||{});
const pushStatus=()=>pushCall('status').then(r=>r&&typeof r.status==='string'?r.status:'').catch(()=>'');
const pushAllowed=s=>s==='authorized'||s==='provisional'||s==='ephemeral';
async function pushUnreg(tk){   // tell the server to forget one token; when it cannot be told now, the next start does
  if(!tk||!ME)return false;
  const j=await api('/fr/push/unreg',{pk:pkey(),token:tk});
  if(j.ok){if(lsGet('ppl-push-un')===tk)lsSet('ppl-push-un','');if(lsGet('ppl-push-tok')===tk)lsSet('ppl-push-tok','');return true}
  lsSet('ppl-push-un',tk);return false;
}
async function pushReg(){   // tell the server this phone's token; true when the server has it and the switch is still on
  if(!ME||!PUSH.can)return false;
  try{const t=await pushCall('token'),tk=t&&typeof t.token==='string'?t.token:'';if(!/^[0-9a-f]{64,200}$/.test(tk))return false;
    lsSet('ppl-push-un',tk);   // until the answer arrives: if it is lost while the server kept the token, a start with the switch off tells the server to forget it
    const j=await api('/fr/push/reg',{pk:pkey(),token:tk,lang:PPLI18N.lang,env:t.env==='dev'?'dev':'prod'});
    if(!j.ok)return false;
    lsSet('ppl-push-tok',tk);if(lsGet('ppl-push-un')===tk)lsSet('ppl-push-un','');
    if(!PUSH.want){await pushUnreg(tk);return false}   // the switch went off while this was on its way: undone at once (when the server cannot be told, the next start does)
    return true}catch(e){return false}
}
async function pushOff(){   // the server forgets this phone's token; the phone stops receiving
  const tk=lsGet('ppl-push-tok')||lsGet('ppl-push-un')||'';
  await pushUnreg(tk);
  try{await pushCall('unregister')}catch(e){}
}
async function pushEnable(user){   // permission (asked only after the player pressed the switch), token, server: 'ok' | 'denied' | 'net'
  if(!pushAllowed(await pushStatus())){
    if(!user)return 'denied';
    let r=null;try{r=await pushCall('request')}catch(e){}
    if(!(r&&(r.granted===true||pushAllowed(r.status))))return 'denied';
  }
  if(await pushReg())return 'ok';
  return pushAllowed(await pushStatus())?'net':'denied';
}
async function pushSync(user){   // one at a time; a press while it runs makes it go round again, so the last position of the switch always wins
  if(user)PUSH.user=true;
  if(PUSH.busy){PUSH.again=true;return}
  PUSH.busy=true;
  try{
    for(let n=0;n<12;n++){
      PUSH.again=false;const w=PUSH.want;
      if(w){
        const r=await pushEnable(PUSH.user);
        if(PUSH.want!==w||PUSH.again)continue;   // the switch was touched meanwhile (a registration made for a switch that went off was already undone): judge by where it is now, not by this pass
        if(r==='ok'){PUSH.on=true;lsSet('ppl-push','1')}
        else if(r==='denied'||PUSH.user){PUSH.want=PUSH.on=false;lsSet('ppl-push','0');if(PUSH.user){if(r==='denied')pushDenied();else toast(TX('目前無法連線至伺服器，請稍後再試。'))}}   // (a start with no network leaves it on: tried again at the next start)
      }else await pushOff();
      if(!PUSH.again&&PUSH.want===w)break;
    }
  }finally{PUSH.busy=false;PUSH.user=false;syncSet()}
}
function pushDenied(){   // the phone's permission is off: a card with a button that opens this app's page in the iPhone Settings (native PPLPush.openSettings; an older build without it gets the plain hint)
  cfAsk(TX('通知尚未允許'),TX('請到 iPhone 的「設定」允許本 App 的通知，才能在離線時收到好友邀請。'),TX('前往設定'),()=>{pushCall('openSettings').catch(()=>toast(TX('請到 iPhone 設定允許通知')))});
}
function pushTurnOn(){   // the question after the first invitation
  if(!PUSH.can||PUSH.want)return;
  if(!ME){toast(TX('請先設定暱稱。'));return}
  PUSH.want=true;return pushSync(true);
}
$('#tPush').onclick=()=>{
  if(!PUSH.can)return;
  if(PUSH.want){PUSH.want=false;PUSH.on=false;lsSet('ppl-push','0');syncSet();pushSync(true);return}   // off: the switch moves at once
  pushTurnOn();
};
function pushAsk(){   // once, after the first invitation sent from the friends page in the app
  if(!PUSH.can||PUSH.on||lsGet('ppl-push-ask'))return;lsSet('ppl-push-ask','1');
  setTimeout(()=>{cfAsk(TX('要在離線時收到好友邀請嗎？'),TX('開啟後，好友在您離線時邀請您對戰，會以通知提醒您。可隨時在設定中關閉。'),TX('開啟'),()=>{pushTurnOn()});$('#cfNo').textContent=TX('不用')},1500);
}
async function pushBoot(){   // every start: a token (or the account) may have changed, so a switch that is on registers again
  if(!ME||!PUSH.can)return;
  PUSH.want=PUSH.on;
  if(PUSH.want||lsGet('ppl-push-un'))pushSync(false);   // off with an "off" the server did not hear: told now
}
const PUSH_ROOM=/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/,PUSH_TTL=600000;
// busy = anything the player is in the middle of (busyNow() alone does not cover the result screen, a duel, the tutorial, ...). busyNow() itself is not changed.
function pushBusy(){
  return busyNow()||st==='done'||st==='over'||mode==='tut'||mode==='try'||mode==='duel'||!!CHW
    ||!$('#end').classList.contains('hidden')||!$('#cal').classList.contains('hidden')||!$('#duel').classList.contains('hidden')||!!(SP&&SP.on);
}
function pushOpened(){   // ask the phone whether a notification was tapped (once: it forgets it)
  if(!PUSH.can)return;
  pushCall('takeOpened').then(r=>{const o=r&&r.open;if(o&&typeof o==='object'&&!Array.isArray(o))pushGot(o)}).catch(()=>{});
}
function pushFg(o){   // a notification arrived while the game is on the screen (no system banner): with the friends socket connected the live invitation has covered it
  if(!o||typeof o!=='object'||Array.isArray(o)||(FD.ws&&FD.ws.readyState===1))return;
  pushGot(o,true);
}
function pushGot(o,fg){   // only id, room, from, song, d and ts are read, and each must be exactly what the server (or the phone) sends
  const now=Date.now();
  if(typeof o.room!=='string'||!PUSH_ROOM.test(o.room)||!Number.isInteger(o.from)||o.from<1||o.from>2**40||!Number.isInteger(o.d)||o.d<0||o.d>=DIFFS.length)return;
  if(typeof o.song!=='string'||!/^[a-z0-9]{1,24}$/.test(o.song)||typeof o.ts!=='number'||!Number.isFinite(o.ts))return;
  const id=typeof o.id==='string'&&o.id.length<=100?o.id+'|'+o.ts:'';   // the phone's identifier is the collapse-id (the same for every invitation of one friend): the send time tells them apart
  if(id){if(PUSH.seen.includes(id))return;PUSH.seen.push(id);if(PUSH.seen.length>20)PUSH.seen.shift()}   // the same notification arrives once only (tap, scene start, foreground)
  if(UPD||!ME||!tutDone())return;   // no nickname or no tutorial yet: nothing to join, and nothing breaks
  PUSH.open={room:o.room,from:o.from,song:SONGS.findIndex(x=>x.key===o.song),d:o.d,ts:Math.min(o.ts,now),late:!!fg};   // a time in the future (a wrong clock) counts as just now; one over 24 hours old ends up on the "ended" card like any other old one
  pushRun();
}
async function pushRun(){
  const o=PUSH.open;if(!o||PUSH.run)return;
  if(pushBusy()){o.late=true;return}   // stays in PUSH.open, tried again every second
  if(o.late&&FD.inv&&!FD.inv.push)return;   // a live invitation is on the screen: it goes first
  PUSH.run=true;
  try{
    const fresh=await frLoad();   // fresh: the friend may be new since the list was loaded
    if(PUSH.open!==o)return;      // a newer notification took its place
    if(pushBusy()){o.late=true;return}   // something started while the list was loading: the invitation waits (it is still in PUSH.open)
    if(o.late&&FD.inv&&!FD.inv.push)return;
    PUSH.open=null;
    if(!fresh){toast(TX('目前無法連線至伺服器，請稍後再試。'));return}
    const f=FD.list&&FD.list.friends.find(x=>x.id===o.from);
    if(!f){toast(TX('您與對方已非好友'));return}   // an old notification from someone who is not a friend (any more)
    const v={id:o.from,name:f.name,room:o.room,song:o.song,d:o.d,exp:o.ts+PUSH_TTL,push:true};
    if(Date.now()>v.exp){pushEnded(v.id,v.name);return}
    if(o.late){FD.inv=v;invShow();return}   // it came while the player was busy: they decide
    if(!pushJoin(v))PUSH.open=o;
  }finally{PUSH.run=false}
}
function pushJoin(v){   // true when the join started. The room not being there any more is found out the way every failed join is (the connection closes before the room is shown); a room with nobody in it (it stays joinable for 30 minutes) is left again at its first message
  const fail=()=>{duelLeave();pushEnded(v.id,v.name)};
  if(!frJoin({room:v.room},fail))return false;
  DU.pushChk={fail};return true;
}
function pushEmpty(){const c=DU.pushChk;DU.pushChk=null;if(c)c.fail()}   // called by duelOn when the first room message shows nobody but me (and AIs / recorded opponents)
function pushEnded(id,name){   // the "邀請已結束" card with an invitation back (a live invitation on the screen is left alone and wins)
  const T=$('#invT');if(FD.inv)return;FD.end={id,name};T.dataset.k='end';$('#invA').textContent=TX('邀請已結束');$('#invB').textContent=TX('{name} 的邀請已過期。要回邀對方嗎？',{name});
  $('#invNo').hidden=false;$('#invNo').textContent=TX('關閉');$('#invOk').textContent=TX('回邀');T.hidden=pushBusy();
}
async function pushBack(id){
  if(mode==='duel'&&busyNow())return;
  await frLoad();   // fresh: the friend may be new since the list was loaded
  if(!(FD.list&&FD.list.friends.some(x=>x.id===id))){toast(TX('您與對方已非好友'));return}
  for(const o of['#set','#cal','#frv','#lbv','#pause','#nick','#duel'])$(o).classList.add('hidden');
  if(DU.ws)duelClose(true);showHome();frInvite(id,{});
}
const pushNote=(j,name,tail)=>tail
  ?(j.push==='sent'?TX('已發出通知給 {name}，等待對方加入⋯',{name}):j.push==='limited'?TX('目前無法再通知 {name}，請稍後再試，或將房號提供給對方。',{name}):j.push==='fail'?TX('通知送不出去，請將房號提供給對方。'):TX('{name} 未開啟通知，或目前無法通知，請將房號提供給對方。',{name}))
  :(j.push==='sent'?TX('已發出通知給 {name}',{name}):j.push==='limited'?TX('目前無法再通知 {name}，請稍後再試',{name}):j.push==='fail'?TX('通知送不出去，請稍後再試'):TX('{name} 未開啟通知，或目前無法通知',{name}));   // what the server said about the notification (no push key = an older server = no notification)
try{const cap=window.Capacitor;if(APP&&PF==='ios'){
  if(cap&&cap.addListener){cap.addListener('PPLPush','open',pushOpened);cap.addListener('PPLPush','push',pushFg)}else if(cap&&cap.Plugins&&cap.Plugins.PPLPush&&cap.Plugins.PPLPush.addListener){cap.Plugins.PPLPush.addListener('open',pushOpened);cap.Plugins.PPLPush.addListener('push',pushFg)}
  pushCall('status').then(()=>{PUSH.can=true;syncSet();pushOpened();pushBoot()}).catch(()=>{})}}catch(e){}   // an app without the native plugin simply has no switch
/* ---- links that open the app (Universal Links, iOS app only; native side: app/ios/App/App/PPLLink.swift) ----
   A shared link (?room= / ?fc= / ?inv= / ?ch=) tapped on an iPhone with the app opens the app instead of the download page. The page takes the address here
   (PPLLink.takeOpened: once) and does what the address did on the web version: fills in the code, or shows the challenge card. Nothing is joined, sent or played by itself.
   While something is running (a run, its result, a room, the tutorial, a payment) the link waits, with a toast, until that has ended. */
const LK={q:null,t:0,on:false},LK_TX=TX('已收到連結，將於目前的畫面結束後開啟。');
const lkBusy=()=>busyNow()||st==='done'||st==='over'||mode==='tut'||mode==='try'||mode==='duel'||!!CHW||!!(SP&&SP.on)||!!(RSEL&&RSEL.on)||!!DU.ws||!!DU.matching||!!DU.creating||busyN>0
  ||['#end','#cal','#agDlg','#cfDlg','#nick','#shDlg','#bugv'].some(q=>!$(q).classList.contains('hidden'));   // (the lobby itself is not busy: a friend's room code often arrives while waiting there)
function lkRead(url){   // only this site's two addresses, and only one of the four things it can carry (a room link: also the invitation code); anything else is null (the app has simply been opened)
  let u;try{u=new URL(url)}catch(e){return null}
  if(typeof url!=='string'||url.length>1000||u.protocol!=='https:'||u.host!==new URL(SITE).host||!/^\/(get)?$/.test(u.pathname))return null;
  const q=u.searchParams,cl=k=>(q.get(k)||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(PUSH_ROOM.test(cl('room')))return{k:'room',v:cl('room'),inv:ivClean(q.get('inv'))};   // a room link carries the host's invitation code as well
  if(cl('fc').length===8)return{k:'fc',v:cl('fc')};
  if(ivClean(q.get('inv')))return{k:'inv',v:ivClean(q.get('inv'))};
  const o=q.get('ch')?chDecode(q.get('ch')):null;return o?{k:'ch',v:o}:null;
}
function lkOpened(){capCall('PPLLink','takeOpened',{}).then(r=>{if(r&&typeof r.url==='string')lkGot(r.url)}).catch(()=>{})}   // (an app without the native plugin: nothing)
function lkGot(url){
  const q=lkRead(url);if(!q||UPD||(q.k==='room'&&DU.ws&&DU.code===q.v))return;   // (already in that room)
  LK.q=q;LK.t=Date.now();
  if(!lkBusy()){lkRun();return}
  toast(LK_TX);if($('#invT').dataset.k==='note')$('#invT').hidden=false;   // toasts stay hidden during a run, but the player has just come back from another app (the run is paused): without a word the link would seem dead
}
function lkRun(){   // also tried again every second while a link waits
  const q=LK.q;if(!q||UPD||lkBusy())return;
  LK.q=null;if($('#invT').dataset.k==='note'&&$('#invA').textContent===LK_TX)$('#invT').hidden=true;   // it opens now: the "will open" note is over
  if(Date.now()-LK.t>1800000&&q.k==='room')return;   // a room lives 30 minutes at most without players
  if(!$('#duel').classList.contains('hidden')){clearInterval(DU.roomsIv);mpRestore();$('#duel').classList.add('hidden')}
  dmClose();aiClose();lvUpClose();for(const i of['#fcl','#set','#chv'])$(i).classList.add('hidden');showHome();   // everything that could lie over the page the link opens
  if(q.k==='ch'){CHP=q.v;chOpen();return}
  if(q.k==='room'){if(q.inv&&!ivCleared()){lsSet('ppl-inv-pend',q.inv);if(ME)invAuto()}DU.pend=q.v;duelOpen();if(ME){$('#dCode').value=DU.pend;DU.pend=''}return}   // the code is filled in; joining is the player's tap
  if(q.k==='fc'){FD.pend=q.v;frOpen();return}   // the same: filled in, sent by the player
  if(ivCleared()){toast(TX('邀請碼限尚未通關任何曲目的新玩家使用。'));return}
  lsSet('ppl-inv-pend',q.v);if(ME){invAuto();ivOpen()}else nickOpen('set',ivOpen);   // entered by itself once there is a nickname; the invitation page shows the result
}
function lkBoot(){   // after the network start: a reinstalled app may just have got its nickname back
  if(!APP||PF!=='ios'||LK.on)return;LK.on=true;
  try{const cap=window.Capacitor;if(cap&&cap.addListener)cap.addListener('PPLLink','open',lkOpened);else if(cap&&cap.Plugins&&cap.Plugins.PPLLink&&cap.Plugins.PPLLink.addListener)cap.Plugins.PPLLink.addListener('open',lkOpened)}catch(e){}
  lkOpened();
}
const fcode=c=>c.slice(0,4)+'-'+c.slice(4);
const ago=ms=>{if(!ms)return '';const s=(Date.now()-ms)/1000;return s<3600?TX('{n} 分鐘前',{n:Math.max(1,Math.round(s/60))}):s<86400?TX('{n} 小時前',{n:Math.round(s/3600)}):TX('{n} 天前',{n:Math.round(s/86400)})};
function frOpen(){
  if(!ME){nickOpen('friends');return}
  initAudio();$('#home').classList.add('hidden');$('#frv').classList.remove('hidden');$('#frMsg').textContent='';FD.open=-1;
  $('#frCode').textContent=FD.code?fcode(FD.code):'⋯';
  api('/fr/me',{pk:pkey()}).then(j=>{if(typeof j.code==='string'&&/^[A-Z0-9]{8}$/.test(j.code)){FD.code=j.code;lsSet('ppl-fc',j.code);$('#frCode').textContent=fcode(j.code)}else if(!FD.code)$('#frCode').textContent=j.error==='noname'?TX('請先設定暱稱'):TX('離線中')});
  if(FD.pend){$('#frIn').value=fcode(FD.pend);FD.pend='';$('#frMsg').textContent=TX('已帶入好友碼，請按「送出」。')}
  frLoad();clearInterval(FD.poll);FD.poll=setInterval(()=>{if(frIsOpen()&&!document.hidden)frLoad()},15000);
}
function frClose(){clearInterval(FD.poll);dmClose();ivClose();showHome()}
async function frLoad(){
  const j=await api('/fr/list',{pk:pkey()});
  if(j.error){if(frIsOpen()&&!FD.list)$('#frList').innerHTML='<div class="lbmsg">'+(j.error==='noname'?TX('請先設定暱稱。'):TX('目前無法連線至伺服器，請稍後再試。'))+'</div>';return false}
  const P=a=>Array.isArray(a)?a.slice(0,300).filter(x=>x&&typeof x==='object').map(x=>({...whoOf(x),id:dInt(x.id,0,1e12),name:dName(x.name)||TX('玩家'),on:x.on===1||x.on===true,
    st:['home','menu','play','duel'].includes(x.st)?x.st:null,song:typeof x.song==='string'?x.song:null,seen:Number.isFinite(+x.seen)?+x.seen:0,lm:dmMsg(x.lm),push:x.push===1?1:0})):[];
  for(const f of P(j.friends))if(f.lm&&(!FD.dm[f.id]||FD.dm[f.id].id<=f.lm.id))FD.dm[f.id]=f.lm;
  FD.list={friends:P(j.friends),incoming:P(j.incoming),outgoing:P(j.outgoing),blocked:P(j.blocked)};frBadgeSet();if(frIsOpen())frRender();return true;
}
function frBadge(force){if(!ME)return;if(!force&&performance.now()-FD.bt<30000)return;FD.bt=performance.now();frLoad()}
function frBadgeSet(){const L=FD.list;if(!L)return;const on=L.friends.filter(f=>f.on).length,inc=L.incoming.length,nw=L.friends.filter(f=>dmUnread(f.id)).length;
  $('#frN').textContent=[on?String(on):'',inc?TX('{n} 個邀請',{n:inc}):'',nw?TX('{n} 則新訊息',{n:nw}):''].filter(Boolean).join(' · ')}
// ---- friend chat: free text, friends only, filtered and kept 7 days by the server; reports keep a copy for review ----
// FSAY: the old preset phrases. Older app versions still send them (as 'fsay' with an index), so the list stays append-only;
// here they are the quick chips above the input.
const FSAY=['要一起玩嗎？','現在有空嗎？','已開房，等您加入 🎮','好的，我過去','等我 5 分鐘 ⏳','今天不方便 🙏','再一局？','晚點再約','剛才那一局很精彩 👍','我先下線了 👋'];const FSAY_OLD=['要一起玩嗎？','現在有空嗎？','開房等你 🎮','好啊來！','等我 5 分鐘 ⏳','今天不行 🙏','再一局？','晚點再約','剛剛那把好強 👍','先下線囉 👋'];const fsayT=t=>FSAY.includes(t)?TX(t):FSAY_OLD.includes(t)?TX(FSAY[FSAY_OLD.indexOf(t)]):t;   // messages sent with the earlier wording (kept up to 7 days) show as the current phrase   // FSAY stays Chinese (it is what the server stores and what old versions send); a message that is one of the phrases is shown translated
const DM_MAX=60,CHAT_SVG='<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h14a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-8l-4.5 3.5V17H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z"/><path d="M8 10.8h.01M12 10.8h.01M16 10.8h.01" stroke-width="2.6"/></svg>';
FD.dm={};   // last message with each friend: {id:{id, me, text, ts}}
function dmMsg(x){if(!x||typeof x!=='object'||typeof x.text!=='string')return null;
  return {id:dInt(x.id,0,1e15),me:x.me===1||x.me===true?1:0,text:Array.from(x.text).slice(0,DM_MAX).join(''),ts:Number.isFinite(+x.ts)?dInt(x.ts,0,4e12):Date.now()}}
function dmReadMap(){try{const o=JSON.parse(lsGet('ppl-dmr')||'{}');return o&&typeof o==='object'?o:{}}catch(e){return {}}}
function dmMarkRead(fid){const l=FD.dm[fid];if(!l||!l.id)return;const o=dmReadMap();if((o[fid]||0)>=l.id)return;o[fid]=l.id;
  const k=Object.keys(o);if(k.length>200)delete o[k.reduce((a,b)=>o[a]<=o[b]?a:b)];lsSet('ppl-dmr',JSON.stringify(o));frBadgeSet()}
function dmUnread(fid){const l=FD.dm[fid];return !!(l&&!l.me&&l.id&&l.id>(+dmReadMap()[fid]||0))}
function dmFriend(id){return FD.list&&FD.list.friends.find(x=>x.id===id)}
function dmSub(f){if(!f)return '';if(!f.on)return TX('離線@@status');return f.st==='play'?TX('遊戲中'):f.st==='duel'?TX('對戰中'):f.st==='menu'?TX('選曲中'):TX('在線上')}
const hm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
function dmDay(t){const d=new Date(t),n=new Date(),z=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime(),k=Math.round((z(n)-z(d))/864e5);
  return k===0?TX('今天'):k===1?TX('昨天'):PPLI18N.lang==='en'?d.toLocaleDateString(PPLI18N.locale,{month:'short',day:'numeric'}):TX('{m} 月 {d} 日',{m:d.getMonth()+1,d:d.getDate()})}   // English: 'Nov 19' or '19 Nov', as the reader's own locale writes it
function dmClose(){const w=document.querySelector('.dmw');if(w)w.remove();FD.chat=null;popClose()}
function dmNote(t,id){const C=FD.chat;if(C&&(id===undefined||C.id===id)){C.msgs.push({sys:t});dmDraw()}else toast(t)}   // inside the chat: a line in the chat (a toast would be under it)
function dmOpen(id,name){
  dmClose();popClose();const f=dmFriend(id);
  const w=document.createElement('div');w.className='dmw';
  w.innerHTML='<div class="dmv" role="dialog" tabindex="-1" aria-modal="true" aria-label="'+TX('與 {name} 的訊息',{name:esc(name)})+'"><div class="dh"><button class="bk" aria-label="'+TX('返回')+'">'+ico('bk')+'</button>'+(COS?whoAv(f,24,!!(f&&f.on)):'<span class="dot'+(f&&f.on?' on':'')+'"></span>')+'<b>'+esc(name)+'</b><small>'+esc(dmSub(f))+'</small><button class="mo" aria-label="'+TX('檢舉或封鎖')+'" aria-haspopup="menu">'+ico('more')+'</button></div>'
    +'<div class="dl"><div class="dd">'+TX('載入中⋯')+'</div></div><div class="sr" aria-live="polite"></div>'
    +'<div class="qs">'+FSAY.map((t,k)=>'<button data-q="'+k+'">'+emo(TX(t))+'</button>').join('')+'</div>'
    +'<div class="di"><input placeholder="'+TX('輸入訊息')+'" enterkeyhint="send" autocomplete="off" aria-label="'+TX('輸入訊息')+'"><span class="cn">0/'+DM_MAX+'</span><button class="pri">'+TX('送出')+'</button></div>'
    +'<div class="dn">'+TX('僅限好友傳送 · 訊息保存 7 天 · 系統將過濾不當用語 · 點選 ⚑ 可檢舉訊息').replace('⚑',ico('flag','in')+'<span class="vh">'+TX('旗子圖示')+'</span>')+'</div></div>';
  document.body.appendChild(w);
  const C=FD.chat={id,name,msgs:[],w,warned:0},inp=w.querySelector('input'),cn=w.querySelector('.cn');
  w.addEventListener('click',e=>{if(e.target===w)dmClose()});
  w.querySelector('.bk').onclick=dmClose;
  w.querySelector('.mo').onclick=e=>{e.stopPropagation();dmMenu(e.currentTarget)};
  w.querySelector('.qs').onclick=e=>{const b=e.target.closest('button[data-q]');if(b)dmSend(id,name,FSAY[+b.dataset.q],+b.dataset.q)};
  {const q=w.querySelector('.qs'),fd=()=>{q.style.setProperty('--fl',q.scrollLeft>2?'28px':'0px');q.style.setProperty('--fr',q.scrollLeft+q.clientWidth<q.scrollWidth-2?'28px':'0px')};   // a fade at an edge with more chips behind it
    q.addEventListener('scroll',fd,{passive:true});if(window.ResizeObserver)new ResizeObserver(fd).observe(q);requestAnimationFrame(fd)}
  const go=()=>{const t=inp.value.trim();if(!t)return;dmSend(id,name,t).then(ok=>{if(ok&&inp.value.trim()===t){inp.value='';cn.textContent='0/'+DM_MAX}})};   // keep what was typed meanwhile
  w.querySelector('.di button').onclick=go;
  inp.addEventListener('input',()=>{const a=Array.from(inp.value);if(a.length>DM_MAX)inp.value=a.slice(0,DM_MAX).join('');cn.textContent=Math.min(a.length,DM_MAX)+'/'+DM_MAX});
  let compEnd=0;inp.addEventListener('compositionend',()=>{compEnd=performance.now()});
  // Enter that picks a candidate in an IME (Zhuyin etc.) must not send: WebKit fires compositionend before that keydown
  inp.addEventListener('keydown',e=>{if(e.key!=='Enter')return;if(e.isComposing||e.keyCode===229||performance.now()-compEnd<80)return;e.preventDefault();go()});
  w.querySelector('.dmv').focus({preventScroll:true});
  if(lsGet('ppl-dmok')!=='1'){   // community rules, agreed once before the first chat (App Store guideline 1.2)
    const k=document.createElement('div');k.className='dmok';
    k.innerHTML='<b>'+TX('聊天前請先閱讀社群規範')+'</b><ul><li>'+TX('禁止辱罵、人身攻擊或騷擾')+'</li><li>'+TX('禁止仇恨、歧視、性相關或暴力內容')+'</li><li>'+TX('禁止詐騙、索取個人資料或引導至其他平台')+'</li><li>'+TX('禁止廣告與大量重複發送訊息')+'</li></ul>'
      +'<p>'+TX('不當用語會被自動過濾。被檢舉的訊息由 AI 審查，確認違規時會刪除該訊息，並暫停傳送訊息 1 天、7 天或 30 天（依違規次數）。對本遊戲違規內容零容忍。')+'</p>'
      +'<div class="r"><button class="pri" data-a="y">'+TX('同意並開始聊天')+'</button><button data-a="n">'+TX('取消')+'</button></div>';
    k.querySelector('[data-a="y"]').onclick=()=>{lsSet('ppl-dmok','1');k.remove()};
    k.querySelector('[data-a="n"]').onclick=dmClose;
    w.querySelector('.dmv').appendChild(k);
  }
  w.querySelector('.dl').onclick=e=>{const b=e.target.closest('button[data-rp]');if(b){e.stopPropagation();dmReportAsk(b,+b.dataset.rp)}};
  w.addEventListener('keydown',e=>{if(e.key==='Escape')dmClose()});
  api('/fr/msgs',{pk:pkey(),id}).then(j=>{if(FD.chat!==C)return;
    if(j.error==='notfriend'){dmClose();toast(TX('您與對方已非好友，無法傳送'));return}
    const got=Array.isArray(j.msgs)?j.msgs.map(dmMsg).filter(Boolean):[],live=C.msgs;if(j.error)C.err=1;
    C.msgs=got.concat(live.filter(m=>m.sys||!m.id||!got.some(x=>x.id===m.id)));   // pushes that arrived while loading
    const ids=C.msgs.filter(m=>m.id);if(ids.length){const l=ids[ids.length-1];if(!FD.dm[id]||FD.dm[id].id<=l.id)FD.dm[id]=l}
    dmDraw();if(!j.error)dmMarkRead(id);if(frIsOpen())frRender()});
}
function dmDraw(){
  const C=FD.chat;if(!C)return;const L=C.w.querySelector('.dl');let h='',day='';
  if(C.err&&!C.msgs.length)h='<div class="dd">'+TX('目前無法載入訊息，請稍後再試')+'</div>';
  else if(!C.msgs.length)h='<div class="dd">'+TX('還沒有訊息，向對方問候吧')+'</div>';
  for(const m of C.msgs){
    if(m.sys){h+='<div class="sys">'+esc(m.sys)+'</div>';continue}
    const dy=dmDay(m.ts);if(dy!==day){day=dy;h+='<div class="dd">'+dy+'</div>'}
    h+='<div class="m '+(m.me?'me':'o')+'"><span>'+emo(fsayT(m.text))+'</span>'+(!m.me&&m.id?'<button class="rp" data-rp="'+m.id+'" aria-label="'+TX('檢舉這則訊息')+'">'+ico('flag')+'</button>':'')+'<time>'+hm(m.ts)+'</time></div>';
  }
  L.innerHTML=h;L.scrollTop=L.scrollHeight;
}
function dmMenu(anchor){
  const C=FD.chat;if(!C)return;if(document.querySelector('.frpop.dmm')){popClose();return}
  const m=document.createElement('div');m.className='frpop dmm';m.setAttribute('role','menu');
  const main=()=>{m.innerHTML='<button class="ln" data-a="rp" role="menuitem">'+ico('flag')+TX('檢舉「{name}」',{name:esc(C.name)})+'</button><button class="ln warn" data-a="bl" role="menuitem">'+ico('block')+TX('封鎖「{name}」',{name:esc(C.name)})+'</button><div class="hint">'+TX('封鎖後，對方將無法傳送訊息或對戰邀請給您')+'</div>'};
  main();
  m.onclick=e=>{const b=e.target.closest('button[data-a]');if(!b)return;const a=b.dataset.a;
    if(a==='rp'){popClose();dmReport(C.id,0);return}
    if(a==='bl'){m.innerHTML='<b>'+TX('確定要封鎖「{name}」嗎？',{name:esc(C.name)})+'</b><div class="r"><button class="pri" data-a="bly">'+TX('封鎖')+'</button><button data-a="no">'+TX('取消')+'</button></div><div class="hint">'+TX('好友關係將移除，聊天紀錄將無法再查看；可在好友頁面解除封鎖')+'</div>';return}
    if(a==='no'){popClose();return}
    if(a==='bly'){popClose();const id=C.id;api('/fr/block',{pk:pkey(),id}).then(j=>{if(j.ok){dmClose();delete FD.dm[id];toast(TX('已封鎖'));frLoad()}else toast(TX('目前無法封鎖，請稍後再試'))})}};
  popAt(m,anchor,false);m.style.left=Math.max(8,anchor.getBoundingClientRect().right-m.offsetWidth)+'px';
}
function dmReportAsk(anchor,mid){
  const C=FD.chat;if(!C)return;const m=document.createElement('div');m.className='frpop';
  m.innerHTML='<b>'+TX('檢舉這則訊息？')+'</b><div class="r"><button class="pri" data-a="y">'+TX('檢舉')+'</button><button data-a="n">'+TX('取消')+'</button></div><div class="hint">'+TX('訊息內容將提供給管理人員審查')+'</div>';
  m.querySelector('[data-a="y"]').onclick=()=>{popClose();dmReport(C.id,mid)};m.querySelector('[data-a="n"]').onclick=popClose;
  popAt(m,anchor,true);
}
async function dmReport(id,mid){
  let j=await api('/fr/report',mid?{pk:pkey(),id,mid}:{pk:pkey(),id});
  if(j.error==='nomsg'&&mid)j=await api('/fr/report',{pk:pkey(),id});   // that message has expired: report the player instead
  dmNote(j.ok?TX('已收到您的檢舉，我們將盡快處理'):j.error==='nomsg'?TX('沒有可檢舉的內容'):TX('目前無法送出檢舉，請稍後再試'),id);
}
async function dmSend(id,name,text,k){
  const C=FD.chat&&FD.chat.id===id?FD.chat:null;
  if(k===undefined&&lsGet('ppl-dmok')!=='1'){dmNote(TX('請先同意社群規範'),id);return false}
  if(Array.from(text).length>DM_MAX){dmNote(TX('訊息最多 {n} 個字',{n:DM_MAX}),id);return false}
  if(FD.sending)return false;FD.sending=1;let j;try{j=await api('/fr/msg',k===undefined?{pk:pkey(),id,text}:{pk:pkey(),id,text,k})}finally{FD.sending=0}
  if(j.ok){const m=dmMsg(j.m)||{id:0,me:1,text,ts:Date.now()};m.me=1;FD.dm[id]=m;
    if(C){if(!C.msgs.some(x=>x.id&&x.id===m.id))C.msgs.push(m);if(!j.delivered&&!C.warned){C.warned=1;C.msgs.push({sys:TX('對方目前離線，將於上線後傳送')})}dmDraw()}
    else toast(j.delivered?TX('訊息已送達 {name}',{name:name}):TX('對方目前離線，將於上線後傳送'));
    if(frIsOpen())frRender();return true}
  if(j.error==='muted'){const u=new Date(+j.until||Date.now());dmNote(TX('您因違反社群規範，暫時無法傳送訊息（至 {date}）。如有疑問，請來信隱私權政策所列信箱',{date:(u.getMonth()+1)+'/'+u.getDate()+' '+hm(u)}),id);return false}
  if(j.error==='filtered'){dmNote(j.why==='link'?TX('訊息不可包含連結或聯絡方式'):TX('訊息含有不當用語'),id);return false}
  if(j.error==='notfriend'){if(C)dmClose();delete FD.dm[id];toast(TX('您與對方已非好友，無法傳送'));frLoad();return false}
  dmNote(j.error==='slow'?TX('傳送過於頻繁，請稍候再試'):TX('目前無法傳送，請稍後再試'),id);return false;
}
function dmGot(d){   // a message pushed by the server
  const f=d.from&&typeof d.from==='object'?d.from:{},id=dInt(f.id,0,1e12),name=dName(f.name)||TX('好友'),m=dmMsg(d.m);
  if(!id||!m||!m.text)return;m.me=0;dmShow(id,name,m);
}
function fsayGot(d){   // a preset phrase from an older app version (not stored, nothing to report by message)
  const f=d.from&&typeof d.from==='object'?d.from:{},id=dInt(f.id,0,1e12),name=dName(f.name)||TX('好友');
  if(!Number.isInteger(d.k)||d.k<0||d.k>=FSAY.length||!id)return;
  dmShow(id,name,{id:0,me:0,text:FSAY[d.k],ts:Date.now()});
}
function dmShow(id,name,m){
  if(!FD.dm[id]||!m.id||FD.dm[id].id<=m.id)FD.dm[id]=m;   // an old app's phrase has no id: still the last thing said
  const C=FD.chat;
  if(C&&C.id===id){if(!m.id||!C.msgs.some(x=>x.id===m.id)){C.msgs.push(m);dmDraw();const sr=C.w.querySelector('.sr');if(sr)sr.textContent=name+TX('：')+fsayT(m.text)}dmMarkRead(id);return}
  frBadgeSet();if(frIsOpen())frRender();
  if(st==='play'||st==='ready'||st==='starting'){toast(name+TX('：')+fsayT(m.text));return}   // during a run: a plain toast, no buttons
  const p=document.createElement('div');p.className='frpop fin';p.setAttribute('role','alert');
  p.innerHTML='<b><span class="dot on"></span>'+esc(name)+'</b><div class="say">'+emo(fsayT(m.text))+'</div><div class="r"><button class="pri" data-a="re">'+TX('回覆')+'</button><button data-a="ok">'+esc(TX(FSAY[3]))+'</button></div><button class="xbtn" data-a="x" aria-label="'+TX('關閉')+'">'+ico('x')+'</button>';
  p.querySelector('[data-a="re"]').onclick=()=>{popClose();dmOpen(id,name)};
  p.querySelector('[data-a="ok"]').onclick=()=>{popClose();dmSend(id,name,FSAY[3],3)};
  p.querySelector('[data-a="x"]').onclick=popClose;
  popClose();p.addEventListener('click',e=>e.stopPropagation());document.body.appendChild(p);
  clearTimeout(FD.finT);FD.finT=setTimeout(()=>{if(p.isConnected)p.remove()},12000);
}
function frAv(f,cls){return '<span class="fav">'+(COS?whoAv(f,28,cls==='on'||cls==='busy').replace('class="on"','class="on'+(cls==='busy'?' busy':'')+'"'):'<span class="dot '+cls+'"></span>')+'</span>'}
function frRender(){
  const L=FD.list;if(!L)return;const busy=f=>f.st==='play'||f.st==='duel';
  const on=L.friends.filter(f=>f.on).length;$('#frOn').textContent=on?TX('{n} 位在線上',{n:on}):'';
  const fs=L.friends.slice().sort((a,b)=>(b.on-a.on)||(busy(a)-busy(b))||a.name.localeCompare(b.name,'zh-Hant'));
  let h=fs.length?'':'<div class="lbmsg">'+TX('尚無好友。請將左側的好友碼提供給朋友，或輸入朋友的好友碼。')+'</div>';
  for(const f of fs){
    const sn=f.song?SONGS.find(x=>x.key===f.song):null,cls=!f.on?'':busy(f)?'busy':'on';
    const sub=!f.on?TX('離線@@status')+(f.seen?' · '+ago(f.seen):''):f.st==='duel'?TX('對戰中 · 結束後即可邀請'):f.st==='play'?TX('遊戲中')+(sn?' · '+TX('《{song}》',{song:sn.name}):'')+' · '+TX('結束後即可邀請'):f.st==='menu'?TX('在線上 · 選曲中'):TX('在線上');
    const ls=FD.dm[f.id],nw=dmUnread(f.id),lt=ls&&Date.now()-ls.ts<7*864e5?'<span class="last'+(nw?' nw':'')+'">'+(ls.me?TX('您'):esc(f.name))+TX('：')+esc(fsayT(ls.text))+' · '+esc(ago(ls.ts))+'</span>':'';
    h+='<div class="fr'+(f.on?'':' off')+'">'+frAv(f,cls)+'<span class="tx"><span class="nm">'+whoNm(f,f.name)+'</span><span class="mt '+cls+'">'+esc(sub)+'</span>'+lt+'</span>'
      +(f.on&&!busy(f)?'<button class="acc inv" data-inv="'+f.id+'">'+TX('邀請對戰')+'</button>':!f.on&&f.push?'<button class="acc inv" data-inv="'+f.id+'">'+TX('通知邀請')+'</button>':'')
      +'<button class="dm'+(nw?' nw':'')+'" data-dm="'+f.id+'" aria-label="'+(nw?TX('有新訊息，傳訊息給 {name}',{name:esc(f.name)}):TX('傳訊息給 {name}',{name:esc(f.name)}))+'">'+CHAT_SVG+'</button>'
      +'<button class="more" data-more="'+f.id+'" aria-label="'+TX('{name} 的更多選項',{name:esc(f.name)})+'">'+ico('more')+'</button></div>';
    if(FD.open===f.id)h+='<div class="fopt"><button data-rm="'+f.id+'">'+TX('刪除好友')+'</button><button class="warn" data-bl="'+f.id+'">'+TX('封鎖')+'</button><button data-x="1">'+TX('取消')+'</button></div>';
  }
  if(L.outgoing.length){h+='<div class="fsec">'+TX('等待對方接受')+'</div>';for(const f of L.outgoing)h+='<div class="fr off">'+frAv(f,'')+'<span class="tx"><span class="nm">'+whoNm(f,f.name)+'</span><span class="mt">'+TX('已送出好友邀請')+'</span></span><button data-rm="'+f.id+'">'+TX('取消')+'</button></div>'}
  if(L.blocked.length){h+='<div class="fsec">'+TX('已封鎖')+'</div>';for(const f of L.blocked)h+='<div class="fr"><span class="dot"></span><span class="tx"><span class="nm">'+esc(f.name)+'</span></span><button data-ub="'+f.id+'">'+TX('解除封鎖')+'</button></div>'}
  $('#frList').innerHTML=h;frFit();
  const R=$('#frReq');R.hidden=!L.incoming.length;
  R.innerHTML=L.incoming.map(f=>'<div><span>'+whoAv(f,24)+' '+TX('<b>{name}</b> 想加您為好友',{name:esc(f.name)})+'</span><button class="acc" data-acc="'+f.id+'">'+TX('接受')+'</button><button data-dec="'+f.id+'">'+TX('略過')+'</button></div>').join('');
}
// v65 fix3: a title that does not fit whole in a friend row is hidden (the nickname keeps the room)
function frFit(){const L=$('#frList');if(!L||!L.clientWidth)return;L.querySelectorAll('.fr .nm>.cx-tt').forEach(t=>{t.style.display='';if(t.scrollWidth>t.clientWidth+1||t.getBoundingClientRect().width<44)t.style.display='none'})}
window.addEventListener('resize',()=>{try{frFit()}catch(e){}});
async function frAct(path,body){const j=await api(path,Object.assign({pk:pkey()},body));$('#frMsg').textContent=j.error?(j.error==='net'?TX('目前無法連線至伺服器。'):TX('操作失敗，請稍後再試。')):'';FD.open=-1;await frLoad()}
$('#frList').onclick=e=>{const b=e.target.closest('button');if(!b)return;const D=b.dataset;
  if(D.dm){e.stopPropagation();const f=FD.list&&FD.list.friends.find(x=>x.id===+D.dm);if(f)dmOpen(f.id,f.name);return}
  if(D.more){const id=+D.more;FD.open=FD.open===id?-1:id;frRender();return}
  if(D.x){FD.open=-1;frRender();return}
  if(D.rm){frAct('/fr/remove',{id:+D.rm});return}
  if(D.bl){frAct('/fr/block',{id:+D.bl});return}
  if(D.ub){frAct('/fr/unblock',{id:+D.ub});return}
  if(D.inv)frInvite(+D.inv,b)};
$('#frReq').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.acc)frAct('/fr/respond',{id:+b.dataset.acc,accept:true});else if(b.dataset.dec)frAct('/fr/respond',{id:+b.dataset.dec,accept:false})};
$('#frAdd').onclick=async()=>{
  const c=$('#frIn').value.toUpperCase().replace(/[^A-Z0-9]/g,''),m=$('#frMsg');
  if(c.length!==8){m.textContent=TX('好友碼是 8 個英文字母和數字。');return}
  m.textContent=TX('送出中⋯');const j=await api('/fr/add',{pk:pkey(),code:c});
  m.textContent=j.friends?TX('已成為好友。'):j.pending?TX('已送出邀請，等待對方接受。'):TXO({nocode:'找不到這個好友碼。',self:'這是您自己的好友碼。',already:'雙方已是好友。',full:'好友或待確認的邀請已達上限。',slow:'操作太頻繁，請稍等 1 分鐘後再次嘗試。',net:'目前無法連線至伺服器。'})[j.error]||TX('送出失敗，請稍後再試。');
  if(j.ok){$('#frIn').value='';frLoad()}
};
$('#frIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#frAdd').click()}});
// feedback on the button itself, at once: the message line below can be off screen, and the share sheet takes a moment to open
function btnSay(b,t){b=$(b);clearTimeout(b._sayT);if(b._txt==null)b._txt=b.textContent;b.textContent=t;b._sayT=setTimeout(()=>{b.textContent=b._txt},1600)}
navTap('#frCopy',async()=>{if(!FD.code){btnSay('#frCopy',TX('載入中⋯'));return}const t=fcode(FD.code);btnSay('#frCopy',TX('複製中⋯'));try{await navigator.clipboard.writeText(t);btnSay('#frCopy',TX('已複製'));$('#frMsg').textContent=TX('已複製好友碼。')}catch(e){btnSay('#frCopy',TX('無法複製'));$('#frMsg').textContent=TX('無法複製，請直接提供給朋友：{code}',{code:t})}});
navTap('#frSend',()=>{if(!FD.code){btnSay('#frSend',TX('載入中⋯'));return}btnSay('#frSend',TX('開啟分享⋯'));shareText(TX('邀請您在 PingPongLight 加我為好友，好友碼：{code}',{code:fcode(FD.code)}),SITE+'?fc='+FD.code,t=>{$('#frMsg').textContent=t})});
$('#frPaste').hidden=!(navigator.clipboard&&navigator.clipboard.readText);
$('#frPaste').onclick=async()=>{const m=$('#frMsg');let t='';try{t=await navigator.clipboard.readText()}catch(e){m.textContent=TX('無法讀取剪貼簿，請手動輸入好友碼。');return}
  const c=(String(t).toUpperCase().match(/\b([A-Z0-9]{4})-?([A-Z0-9]{4})\b/)||[]);if(!c[0]){m.textContent=TX('剪貼簿中沒有好友碼。');return}
  $('#frIn').value=c[1]+'-'+c[2];m.textContent=TX('已貼上好友碼，請按「送出」。')};
navTap('#fcCopy',async()=>{const t=fcode(FD.pend||'');try{await navigator.clipboard.writeText(t);$('#fcM').textContent=TX('已複製。請從主畫面開啟遊戲，至「好友」頁按「貼上」。')}catch(e){$('#fcM').textContent=TX('無法複製，請記下好友碼：{code}',{code:t})}});
$('#fcWeb').onclick=()=>{$('#fcv').classList.add('hidden');if(ME)frOpen();else nickOpen('friends')};
$('#frX').onclick=frClose;
$('#bFr').onclick=frOpen;
async function frInvite(id,b){
  const f=FD.list&&FD.list.friends.find(x=>x.id===id),name=f?f.name:TX('好友@@person'),ask=!!(f&&f.push===1);b.disabled=true;b.textContent=TX('建立房間⋯');
  let code=null;try{const j=await mget('/m/new?pub=0&max=6&di='+(diPref??di)+mpSongQ());code=dCode(j.code);if(code.length!==4)code=null}catch(e){}
  if(!code){b.disabled=false;b.textContent=TX('邀請對戰');$('#frMsg').textContent=TX('無法建立房間，請稍後再試。');if(!b.tagName)toast(TX('無法建立房間，請稍後再試。'));return}   // (an invitation back from the card has no button and the friends page is not open: a toast)
  clearInterval(FD.poll);$('#frv').classList.add('hidden');duelOpen();
  // R-7: the server only knows the seat as the inviter's once its login (auth) has been handled: the room message and then the first 'rel' message come after that. The invitation waits for them (at most 3 s), and a 'noroom' answer is tried once more
  const waitSeat=(ws0,cb)=>{let n=0;const iv=setInterval(()=>{if(DU.ws!==ws0){clearInterval(iv);return}if((DU.joined&&DU.relGot)||++n>=30){clearInterval(iv);cb()}},100)};
  const okKey=mpOpenKey();
  duelJoin(code,()=>{dsend({t:'cfg',song:okKey,di,pub:false,max:6,vote:false});DU.note=TX('邀請送出中⋯');
    const ws0=DU.ws;
    const send=again=>api('/fr/invite',Object.assign({pk:pkey(),id,room:code,song:okKey,d:di,v:2},ask?{push:true}:{})).then(async j=>{
      if(DU.ws!==ws0)return;
      if(j.error==='noroom'&&!again){await new Promise(r=>setTimeout(r,1200));if(DU.ws!==ws0)return;return send(true)}
      DU.note=j.ok?(j.delivered?TX('已邀請 {name}，等待對方加入⋯',{name:name}):ask?pushNote(j,name,true):TX('{name} 目前離線，請將房號提供給對方。',{name:name})):j.error==='notfriend'?TX('雙方已不是好友。'):j.error==='noroom'?TX('房間尚未就緒，請再試一次，或將房號提供給對方。'):TX('邀請未送出，請將房號提供給對方。');
      if(DU.ws){duelView();if(RSEL.on)mpRoomMsg()}if(j.ok)pushAsk()});
    waitSeat(ws0,()=>{if(DU.ws===ws0)send(false)})})}
/* ================= star map ================= */
// A night sky with no lines. Each constellation copies the bright-star pattern of a real one ([RA hours, Dec degrees,
// magnitude]); its songs sit on the pattern's brightest stars, first song on the brightest, so the shape reads by
// brightness alone and players see it themselves. Drag to pan, pinch or wheel to zoom, tap a constellation to fly in,
// tap a star for its song. Star sizes are in screen pixels and grow only a little when zooming, like a real sky.
const SKY_SHORT=Object.assign({k545:'K.545'},TXO({auld:'驪歌',nocturne:'夜曲'}));
const SKY_C=['#7ee89a','#5fa8ff','#b07cff','#ff8a3d','#ff4d5e'];   // by difficulty rank (LVL): 入門 簡單 普通 困難 專家 (green blue purple orange red); a star's colour is always its difficulty's
const SKY_RA=[.5,.58,.66,.74,.82,.9,1,1,1],SKY_AMP=[.12,.18,.24,.3,.36];   // brightness by rank F..SSS; how far an SSS star's glow swells, by difficulty
const skySprs=new Map();
// soft discs drawn once (unit radius = half the canvas) and scaled with drawImage: no gradient is made per star per frame
function skySpr(kind,col,ha){
  const key=kind+(col||'')+(ha||''),o=skySprs.get(key);if(o)return o;
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),rg=g.createRadialGradient(64,64,0,64,64,64);
  if(kind==='u'){rg.addColorStop(0,'rgba(225,232,255,.35)');rg.addColorStop(1,'rgba(200,215,255,0)')}          // a star not cleared yet
  else if(kind==='w'){rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(1,'rgba(255,255,255,0)')}       // the white heart of SS / SSS
  else if(kind==='e'){rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(.12,'rgba(255,250,240,.7)');rg.addColorStop(.35,col+'66');rg.addColorStop(.7,col+'1a');rg.addColorStop(1,col+'00')}   // soft beam: squashed into a long ellipse, it fades at both ends (no point)
  else if(kind==='b'){rg.addColorStop(0,'rgba(255,246,232,.55)');rg.addColorStop(.35,col+'52');rg.addColorStop(1,col+'00')}   // warm-white bloom around the core
  else if(kind==='h'){rg.addColorStop(0,col+'00');rg.addColorStop(.4,col+'00');rg.addColorStop(.76,col);rg.addColorStop(1,col+'00')}   // SSS outer ring (hard, expert)
  else{rg.addColorStop(0,col);rg.addColorStop(.25,col+Math.round(255*ha).toString(16).padStart(2,'0'));rg.addColorStop(1,col+'00')}   // the glow: ha is its mid-stop alpha
  g.fillStyle=rg;g.fillRect(0,0,128,128);skySprs.set(key,c);return c}
// a cleared star (2026-12-19 design "B3"): real starlight with soft beams that fade out instead of sharp rays; white-hot core, warm bloom,
// coloured halo, a hair of red/blue fringe; from SS on, faint diagonal beams and a diffraction ring; from S on, a few twinkling dust grains
function skyBeam(g,x,y,L,w,a,col,al){if(al<=0)return;g.save();g.translate(x,y);g.rotate(a);g.scale(L,w);g.globalAlpha=al;g.drawImage(skySpr('e',col),-1,-1,2,2);g.restore()}
function skyStarB3(g,x,y,r,rk,col,al,hr,t,motion,cr,ca,bl){   // r/al: the breathing outer light; cr/ca: the steady core; bl: beam length
  const q=rk/8,sc=motion?.9+.06*Math.sin(t/430+x*.9)+.04*Math.sin(t/195+y*1.7):.95,   // scintillation, 80 % to 100 %
    core=r*.62,L=r*(3.4+3*q)*sc*(bl||1),w=r*(.34+.1*q),op=g.globalCompositeOperation;
  g.globalCompositeOperation='lighter';
  { const R=r*hr*1.7;g.globalAlpha=al*.5;g.drawImage(skySpr('g',col,.2),x-R,y-R,R*2,R*2) }   // wide coloured halo
  { const R=core*4.2;g.globalAlpha=al*.7;g.drawImage(skySpr('b',col),x-R,y-R,R*2,R*2) }          // warm bloom
  skyBeam(g,x,y,L,w,0,col,al*.6);skyBeam(g,x,y,L*.92,w,1.5708,col,al*.6);
  skyBeam(g,x,y,L*.8,w*1.6,0,'#ffd27a',al*.08);skyBeam(g,x,y,L*.75,w*1.6,1.5708,'#8ab4ff',al*.08);   // a touch of rainbow in the beams
  if(rk>=7){skyBeam(g,x,y,L*.5,w*.85,.7854,col,al*.25);skyBeam(g,x,y,L*.5,w*.85,-.7854,col,al*.25);
    const R=core*5.8*(1+.03*Math.sin(t/770));g.globalAlpha=al*.3;g.drawImage(skySpr('h',col),x-R,y-R,R*2,R*2)}   // diffraction ring
  { const dx=core*.5,R=core*2.4;g.globalAlpha=al*.3;g.drawImage(skySpr('g','#ff7a8c',.35),x+dx-R,y-R,R*2,R*2);g.drawImage(skySpr('g','#7ab8ff',.35),x-dx-R,y-R,R*2,R*2) }   // fringe
  if(rk>=6){g.fillStyle='#fff';for(let i=0,n=4+(rk-5)*2;i<n;i++){const a=i*2.399+x,rr=core*(3+((i*37)%11)*.55),tw=motion?.5+.5*Math.sin(t/(650-i*40)+i):.5;
    g.globalAlpha=al*(.08+.22*tw);g.beginPath();g.arc(x+Math.cos(a)*rr,y+Math.sin(a)*rr,core*.16*(.6+.4*tw),0,6.28);g.fill()}}   // star dust
  { const c0=(cr||r)*.62,a0=ca==null?al:ca,R=c0*1.4;g.globalAlpha=a0*.52;g.drawImage(skySpr('w'),x-R,y-R,R*2,R*2);g.globalAlpha=a0*.55;g.fillStyle='#fff';g.beginPath();g.arc(x,y,c0*.29,0,6.28);g.fill() }   // white-hot core
  g.globalCompositeOperation=op}
const skyHsl=(h,a)=>'hsla('+(((h%360)+360)%360)+',100%,72%,'+(a==null?1:a)+')';
function skyRR(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
const SKY_BADGE=['','S','SS','SSS',TX('專家 SSS')];
// real constellations: the stars of their usual stick figure (Stellarium "modern" sky culture; positions and magnitudes from the HIP stars
// in d3-celestial stars.6.json), [right ascension h, declination °, magnitude], brightest first. A theme has as many songs as its pattern has stars.
const SKY_SHAPE={
  lyra:[[18.616,38.78,.03],[18.982,32.69,3.25],[18.835,33.36,3.52],[18.908,36.9,4.22],[18.746,37.61,4.34]],
  cas:[[.945,60.72,2.15],[.675,56.54,2.24],[.153,59.15,2.28],[1.43,60.24,2.66],[1.907,63.67,3.35]],
  boo:[[14.261,19.18,-.05],[14.75,27.07,2.35],[13.911,18.4,2.68],[14.535,38.31,3.04],[15.258,33.31,3.46],[15.032,40.39,3.49],[14.53,30.37,3.57],[14.686,13.73,3.78],[13.825,15.8,4.05]],
  crb:[[15.578,26.71,2.22],[15.464,29.11,3.66],[15.712,26.3,3.81],[15.549,31.36,4.14],[15.96,26.88,4.14],[15.827,26.07,4.59],[16.024,29.85,4.98]],
  per:[[3.405,49.86,1.79],[3.136,40.96,2.09],[3.902,31.88,2.84],[3.964,40.01,2.9],[3.08,53.51,2.91],[3.715,47.79,3.01],[3.086,38.84,3.32],[2.845,55.9,3.77],[3.739,32.29,3.84],[3.983,35.79,3.98],[2.843,38.32,4.22]],
  col:[[5.661,-34.07,2.65],[5.849,-35.77,3.12],[6.369,-33.44,3.85],[5.52,-35.47,3.86],[5.986,-42.82,3.96],[5.959,-35.28,4.36],[6.276,-35.14,4.37]],
  phe:[[.438,-42.31,2.4],[1.101,-46.72,3.32],[1.473,-43.32,3.41],[.157,-45.75,3.88],[.437,-43.68,3.93],[1.521,-49.07,3.93],[1.14,-55.25,3.94],[1.894,-46.3,4.39]],
  tri:[[2.159,34.99,3],[1.885,29.58,3.42],[2.289,33.85,4.03]],
  del:[[20.626,14.6,3.64],[20.661,15.91,3.77],[20.554,11.3,4.03],[20.778,16.12,4.27],[20.724,15.07,4.43]],
  aur:[[5.278,46,.08],[5.438,28.61,1.65],[5.992,44.95,1.9],[5.995,37.21,2.65],[4.95,33.17,2.69],[5.041,41.08,3.69]],
  sge:[[19.979,19.49,3.51],[19.79,18.53,3.68],[19.684,17.48,4.39],[19.668,18.01,4.39],[20.086,19.99,5.09]],
  cep:[[21.31,62.59,2.45],[23.656,77.63,3.21],[21.478,70.56,3.23],[22.181,58.2,3.39],[22.828,66.2,3.5]],
  lib:[[15.283,-9.38,2.61],[14.848,-16.04,2.75],[15.068,-25.28,3.25],[15.592,-14.79,3.91],[15.897,-16.73,4.13]],
  sct:[[18.587,-8.24,3.85],[18.786,-4.75,4.22],[18.487,-14.57,4.67],[18.912,-15.6,5.08],[18.791,-5.71,5.38]],
  com:[[13.198,27.88,4.23],[13.166,17.53,4.32],[12.449,28.27,4.35]],
  cmi:[[7.655,5.22,.4],[7.453,8.29,2.89]],
  leo:[[10.14,11.97,1.36],[10.333,19.84,2.01],[11.818,14.57,2.14],[11.235,20.52,2.56],[9.764,23.77,2.97],[11.237,15.43,3.33],[10.278,23.42,3.43],[10.122,16.76,3.48],[9.879,26.01,3.88]],
  psa:[[22.961,-29.62,1.17],[22.678,-27.04,4.18],[22.932,-32.54,4.2],[22.525,-32.35,4.29],[22.169,-32.55,4.94],[21.796,-30.9,5.02],[22.014,-28.45,5.43]]};
// the figure lines of each pattern, as pairs of indexes into SKY_SHAPE[key]
const SKY_LINE={lyra:[[0,4],[2,4],[1,2],[1,3],[3,4]],cas:[[3,4],[0,3],[0,1],[1,2]],boo:[[0,7],[0,1],[1,4],[4,5],[3,5],[3,6],[0,6],[0,2],[2,8]],crb:[[1,3],[0,1],[0,2],[2,5],[4,5],[4,6]],per:[[2,8],[2,9],[3,9],[3,5],[0,5],[0,4],[4,7],[0,1],[1,6],[6,10]],col:[[2,6],[5,6],[1,5],[1,4],[0,1],[0,3]],phe:[[1,6],[1,4],[4,6],[1,5],[5,7],[1,7],[1,2],[2,4],[0,4],[0,3],[3,4]],tri:[[0,2],[0,1],[1,2]],del:[[0,2],[0,1],[1,3],[3,4],[0,4]],aur:[[2,3],[0,2],[0,5],[4,5],[1,4],[1,3]],sge:[[1,2],[1,3],[0,1],[0,4]],cep:[[3,4],[2,4],[0,2],[0,3],[1,4],[1,2]],lib:[[3,4],[0,3],[0,1],[1,2],[2,3]],sct:[[1,4],[3,4],[2,3],[0,2],[0,1]],com:[[0,1],[0,2]],cmi:[[0,1]],leo:[[2,5],[0,5],[0,7],[1,7],[1,3],[2,3],[1,6],[6,8],[4,8],[3,5]],psa:[[0,1],[1,6],[5,6],[4,5],[3,4],[2,3]]};
// which real pattern each constellation takes (songs = stars: every constellation has as many songs as its pattern has stars, no two share a pattern,
// and node tools/build-songs.mjs refuses a constellation that is not listed here or does not fit)
const SKY_PICK={'古老旋律座':'lyra','歌劇與名歌座':'cas','童謠民謠座':'boo','巴洛克座':'crb','古典座':'leo','浪漫座':'per','聖詩座':'col','晚浪漫與印象座':'psa','聖誕座':'phe','霓虹座':'tri','海風座':'del','故鄉座':'aur','初聲座':'sct','鄉謠座':'lib','名曲座':'cep','疾風座':'sge','炫技座':'com','至高座':'cmi'};
// the real constellation each theme borrows, and its name: '古老旋律座' becomes '古老旋律 天琴座' wherever it is shown
const SKY_REAL=TXO({lyra:'天琴座',cas:'仙后座',boo:'牧夫座',crb:'北冕座',per:'英仙座',col:'天鴿座',phe:'鳳凰座',tri:'三角座',del:'海豚座',aur:'御夫座',sge:'天箭座',cep:'仙王座',lib:'天秤座',sct:'盾牌座',com:'后髮座',cmi:'小犬座',leo:'獅子座',psa:'南魚座'});
(()=>{   // every constellation (also a locked one) takes the real pattern SKY_PICK names for it
  const used=new Set([...LK_CONS,...CONS].map(c=>SKY_PICK[c.name]).filter(Boolean));
  const pat=c=>SKY_PICK[c.name]||Object.keys(SKY_SHAPE).filter(k=>!used.has(k)).sort((x,y)=>SKY_SHAPE[y].length-SKY_SHAPE[x].length)[0];   // only a name build-songs would have refused
  for(const c of LK_CONS)c.sky=pat(c);
  for(const c of CONS){const s=pat(c);used.add(s);
    c.sky=s;c.theme=c.name;c.name=PPLI18N.lang==='zh'?c.name.replace(/座$/,'')+' '+SKY_REAL[s]:TX('{theme} {sky}@@constellation',{theme:TX(c.theme),sky:SKY_REAL[s]})}})();
const SKY_OUT=3;   // how many times farther than the overview the player may pull back
let SKY=null,skyBack='home';
function skyBuild(){
  let sd=11;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
  // each constellation sits where its real pattern is in the sky (right ascension / declination, east to the left);
  // only its own size is evened out, so small patterns can still be tapped. Only the constellations in play are drawn.
  const mkD=(c,key)=>{
    let S=SKY_SHAPE[key].map(a=>a.slice());const ras=S.map(a=>a[0]);if(Math.max(...ras)-Math.min(...ras)>12)S.forEach(a=>{if(a[0]<12)a[0]+=24});
    const d0=S.reduce((t,a)=>t+a[1],0)/S.length,r0=S.reduce((t,a)=>t+a[0],0)/S.length,cd=Math.cos(d0*Math.PI/180);
    const Q=S.map(([ra,de,mg])=>({x:-(ra-r0)*15*cd,y:-(de-d0),m:mg}));   // sky-chart orientation: north up, east to the left
    const qx=Q.map(p=>p.x),qy=Q.map(p=>p.y),bx0=Math.min(...qx),bx1=Math.max(...qx),by0=Math.min(...qy),by1=Math.max(...qy);
    while(Q.length<c.ii.length)Q.push({x:bx0+rnd()*(bx1-bx0),y:by0+rnd()*(by1-by0),m:4.2});   // more songs than the pattern has stars: faint extras inside it
    const R=Math.sqrt(Q.length)*46,ext=Math.max(...Q.map(p=>Math.max(Math.abs(p.x)/1.25,Math.abs(p.y)/.85)))||1;
    return{c,Q,R,f:R/ext,ra:(r0%24+24)%24,de:d0};
  };
  // a reward constellation not found yet is drawn like any unknown one (its size still counts its songs, so the layout never moves)
  const D=CONS.map(c=>mkD(rwOpen(c)?c:Object.assign({},c,{unk:true,hint:rwNeed(c)}),c.sky));
  // the real patterns no theme uses yet are already in the sky, dim and named '？？？': constellations still to be found
  // a constellation locked as a whole: the same dark '？？？', told apart by its hint (尚未開放)
  for(const c of LK_CONS)D.push(mkD({name:'？？？',ii:c.ii,unk:true,lock:true,hint:TX('尚未開放'),sky:c.sky},c.sky));
  const usedK=new Set([...CONS,...LK_CONS].map(c=>c.sky));
  for(const key of Object.keys(SKY_SHAPE))if(!usedK.has(key))D.push(mkD({name:'？？？',ii:[],unk:true,sky:key},key));
  // the map is cut open at one right ascension (the seam), where no pattern lies, so no constellation is cut in two
  // fixed at 17h15m, between Corona Borealis and Scutum, the widest gap between the patterns in SKY_SHAPE (16.02h … 18.49h)
  const seam=17.25;
  const unw=r=>((r-seam)%24+24)%24;   // hours east of the seam
  const dx=(p,q)=>(unw(p.ra)-unw(q.ra))*15,dy=(p,q)=>p.de-q.de;
  // map units per degree: enough that no two constellations overlap (and never tighter than 11)
  let K=11;for(const p of D)for(const q of D)if(p!==q){const d=Math.hypot(dx(p,q),dy(p,q));if(d<1)continue;K=Math.max(K,(p.R*1.35+q.R*1.35+40)/d)}
  const PAD=230,raM=Math.max(...D.map(d=>unw(d.ra))),deM=Math.max(...D.map(d=>d.de));
  const RA_X=r=>PAD+(raM-unw(r))*15*K,DE_Y=d=>PAD+40+(deM-d)*K;
  const C=D.map(({c,Q,R,f,ra,de},k)=>{
    const x0=RA_X(ra),y0=DE_Y(de);
    const P=Q.map(p=>({x:x0+p.x*f,y:y0+p.y*f,m:p.m,i:-1}));
    // nudge very close pairs apart so each star can be tapped and labelled; the shape stays the same
    for(let it=0;it<40;it++)for(const p of P)for(const o of P){if(p===o)continue;const dx=o.x-p.x,dy=o.y-p.y,d=Math.hypot(dx,dy)||1;if(d<28){const u=(28-d)/2/d;p.x-=dx*u;p.y-=dy*u;o.x+=dx*u;o.y+=dy*u}}
    P.forEach(p=>{p.mag=clamp(1+(2.6-p.m)*.5,.4,2.3)});
    [...P].sort((a,b)=>a.m-b.m).slice(0,c.unk?0:c.ii.length).forEach((p,j)=>{p.i=c.ii[j]});   // songs in play order, brightest star first
    const SP=P.filter(p=>p.i>=0);SP.forEach(p=>{p.nn=Math.min(...SP.filter(o=>o!==p).map(o=>Math.hypot(o.x-p.x,o.y-p.y)),999)});   // room for a name, among song stars
    // the lines of a finished constellation: the minimum spanning tree of its song stars
    const E=[];if(SP.length===P.length&&SKY_LINE[c.sky])for(const [a,b] of SKY_LINE[c.sky])E.push([P[a],P[b],0]);else if(SP.length>1){const used=new Set([SP[0]]);while(used.size<SP.length){let bst=null;for(const a of used)for(const b of SP)if(!used.has(b)){const dd=Math.hypot(a.x-b.x,a.y-b.y);if(!bst||dd<bst[2])bst=[a,b,dd]}E.push(bst);used.add(bst[1])}}
    const px=P.map(p=>p.x),py=P.map(p=>p.y),b0=Math.min(...px),b1=Math.max(...px),t0=Math.min(...py),t1=Math.max(...py);
    return{k:c.unk?-1:k,sky:c.sky,unk:!!c.unk,lock:!!c.lock,E,st:0,hint:c.hint||'',name:c.unk?'？？？':c.name,th:c.unk?'？？？':PPLI18N.lang==='zh'?c.theme.replace(/座$/,''):TX(c.theme),rl:c.unk?'':SKY_REAL[c.sky],P,x:(b0+b1)/2,y:(t0+t1)/2,top:t0,bw:b1-b0,bh:t1-t0,R};
  });
  const W=Math.max(...C.map(c=>c.x+c.bw/2))+PAD,H=Math.max(...C.map(c=>c.y+c.bh/2))+PAD;
  // the 音符座 (shown once every regular constellation is complete) takes the emptiest spot among them
  let NT=null;{let bd=0;for(let x=PAD;x<=W-PAD;x+=40)for(let y=PAD;y<=H-PAD;y+=40){const d=Math.min(...C.map(c=>Math.hypot(c.x-x,c.y-y)-c.R*1.25));if(d>bd){bd=d;NT={x,y,r:clamp(d*.75,80,320)}}}}
  // the milky way follows the real galactic plane: for each right ascension, the declination where it crosses
  const GP=[192.86*Math.PI/180,27.13*Math.PI/180];
  const bandY=x=>{const ra=((seam+raM-(x-PAD)/(15*K))%24+24)%24*15*Math.PI/180;return DE_Y(Math.atan(-Math.cos(GP[1])*Math.cos(ra-GP[0])/Math.sin(GP[1]))*180/Math.PI)};
  // background: a milky-way band, faint nebulae and field stars, batched by colour, brightness and twinkle phase
  // the field reaches MX / MY beyond the constellations on every side, so the sky can be dragged past its edge
  // the field is SKY_OUT times wider than the constellations' own view, so the player can pull far back and see them as
  // small groups in a large sky; the view never shows the field's edge (skyFit / skyClampV)
  const FW=Math.round(SKY_OUT*1.1*Math.max(W,H*2.4)),FH=Math.round(SKY_OUT*Math.max(H*1.35,W*.6)),MX=Math.round((FW-W)/2),MY=Math.round((FH-H)/2);
  // the same density as the overview had before (band stars per length of the band, field stars per area)
  const fb=new Map(),BL=360*K,nb=Math.round(.55*2600*1.9*H/4.8e6*BL),nf=Math.round(.45*2600*FW*FH/4.8e6*Math.min(1,(11/K)**2)),cnt=nb+nf,cx0=W/2;
  // the band is one full turn of the sky (360 degrees), thinning out towards its ends, so pulling far back shows the
  // galactic plane once instead of repeating
  // the band is kept light so it never buries the song stars: 60% of its stars at 80% brightness, and 70% fewer (nebulae at 40%) inside a constellation
  const inC=(x,y)=>C.some(c=>Math.hypot(c.x-x,c.y-y)<c.R*1.25);
  for(let i=0;i<cnt;i++){let band=rnd()<nb/cnt,   // mixed at random, so any first part of a batch is an even sample
    x=band?cx0+(rnd()-.5)*BL:rnd()*FW-MX,wide=1+Math.abs(x-cx0)/W*.6,y=band?bandY(x)+(rnd()+rnd()+rnd()-1.5)*230*wide:rnd()*FH-MY,m=Math.pow(rnd(),3.2)*(band?Math.min(1,(1-Math.abs(x-cx0)/(BL/2))*8):1);
    if(band&&(rnd()>.6||(inC(x,y)&&rnd()<.7)))continue;if(band)m*=.8;
    const h=rnd()<.15?'#ffd9b0':rnd()<.25?'#b9ccff':'#ffffff',a=Math.min(2,Math.floor(m*3.5)),g=Math.floor(rnd()*16),key=h+a+g;
    if(!fb.has(key))fb.set(key,{h,a:[.22,.42,.7][a],ai:a,g,p:[]});fb.get(key).p.push([x,y,.3+m*1.0])}
  const neb=[];for(let i=0;i<Math.round(70*BL/3200);i++){const x=cx0+(rnd()-.5)*BL*.8;{const ny=bandY(x)+(rnd()-.5)*260;neb.push({x,y:ny,r:120+rnd()*260,c:rnd()<.5?'90,110,200':'150,90,170',a:(.025+rnd()*.035)*(inC(x,ny)?.4:1)})}}
  const cv=$('#skyCv');
  SKY={W,H,NT,noteOn:false,MX,MY,FW,FH,C,fb:[...fb.values()],neb,cv,cx:cv.getContext('2d'),vw:0,vh:0,dpr:1,s:1,ox:0,oy:0,minS:1,fitS:1,anim:null,raf:0,dirty:true,focus:-2,cache:new Map(),lt:0};
  skyA11y();
}
function skyFit(){
  const S=SKY,r=S.cv.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height),first=!S.vw;
  S.dpr=Math.min(2,window.devicePixelRatio||1);S.cv.width=Math.round(w*S.dpr);S.cv.height=Math.round(h*S.dpr);
  const z=first?1:S.s/S.fitS,cxw=first?S.W/2:(S.vw/2-S.ox)/S.s,cyw=first?S.H/2:(S.vh/2-S.oy)/S.s;   // keep the same spot centred on resize
  // fitS: every constellation in view (the overview); minS: as far out as the player may pinch, the field still covering the screen
  // U-06: the overview fits the constellations' own box into the space between the top bar and the legend, leaving room for the names
  // (side 34 px, above and below 38 px); the names are then held inside that same box (skyNamePlace)
  const q=S.cv.getBoundingClientRect(),tb=$('.skytop').getBoundingClientRect(),lg=$('.skyleg').getBoundingClientRect(),tH=Math.max(0,tb.bottom-q.top)+4,bH=Math.max(0,q.bottom-lg.top)+4,NA=38,SA=34;
  const bx0=Math.min(...S.C.map(c=>c.x-c.bw/2)),bx1=Math.max(...S.C.map(c=>c.x+c.bw/2)),by0=Math.min(...S.C.map(c=>c.top)),by1=Math.max(...S.C.map(c=>c.top+c.bh));
  const oS=Math.max(.005,Math.min((w-2*SA)/(bx1-bx0),(h-tH-bH-2*NA)/(by1-by0))),cys=(tH+NA+h-bH-NA)/2;
  S.ovC={x:(bx0+bx1)/2,y:(by0+by1)/2,cys};S.ov={s:oS,ox:w/2-S.ovC.x*oS,oy:cys-S.ovC.y*oS};S.safe={x0:(4-S.ov.ox)/oS,x1:(w-4-S.ov.ox)/oS,y0:(tH-S.ov.oy)/oS,y1:(h-bH+NA-S.ov.oy)/oS};
  S.vw=w;S.vh=h;S.fitS=oS;S.minS=Math.max(S.fitS/SKY_OUT,w/S.FW,h/S.FH);if(S.minS>S.fitS)S.fitS=S.minS;S.s=S.fitS*z;S.ox=first?S.ov.ox:w/2-cxw*S.s;S.oy=first?S.ov.oy:h/2-cyw*S.s;skyClampV();S.dirty=true;
}
function skyClampV(){
  const S=SKY;S.s=clamp(S.s,S.minS,skyZmax());
  // the view may wander into the open field around the constellations, but never past its edge
  const mx=S.MX*S.s,my=S.MY*S.s,ww=S.FW*S.s,hh=S.FH*S.s;
  S.ox=ww<S.vw?(S.vw-ww)/2+mx:clamp(S.ox,S.vw-ww+mx,mx);
  S.oy=hh<S.vh?(S.vh-hh)/2+my:clamp(S.oy,S.vh-hh+my,my);
}
function skyZoomAt(f,px,py){const S=SKY,ns=clamp(S.s*f,S.minS,skyZmax());S.ox=px-(px-S.ox)*ns/S.s;S.oy=py-(py-S.oy)*ns/S.s;S.s=ns;S.anim=null;skyClampV();S.dirty=true}
const skyZmax=()=>Math.max(SKY.fitS*10,SKY.vw/280);   // the map grew with real positions, so the cap also has a floor by screen size
const skyZoomFor=C=>Math.min(skyZmax(),SKY.vw*.8/(C.bw+60),(SKY.vh-120)/(C.bh+70));
function skyFly(x,y,ns,instant){
  const S=SKY,s0=S.s,ox0=S.ox,oy0=S.oy;
  const end=()=>{S.s=ns;S.ox=S.vw/2-x*ns;S.oy=(S.vh+10)/2-y*ns;skyClampV()};
  if(instant||RM||SET.lowFx){end();S.anim=null;S.dirty=true;return}
  end();const ox1=S.ox,oy1=S.oy;S.s=s0;S.ox=ox0;S.oy=oy0;const t0=performance.now();
  S.anim=t=>{const k=Math.min(1,(t-t0)/450),e=1-Math.pow(1-k,3);S.s=s0+(ns-s0)*e;S.ox=ox0+(ox1-ox0)*e;S.oy=oy0+(oy1-oy0)*e;if(k>=1)S.anim=null};
}
const skyFlyTo=(C,instant)=>{const ns=skyZoomFor(C);skyFly(C.x,C.y-14/ns,ns,instant)};
const skyOverview=instant=>{const S=SKY,k=S.fitS;skyFly(S.ovC.x,S.ovC.y+((S.vh+10)/2-S.ovC.cys)/k,k,instant)};
const skyDone=c=>c.ii.every(i=>starOf(i).lit);
const regDone=()=>CONS.every(c=>c.rw!=null||skyDone(c));   // every regular constellation complete: the 音符座 appears
function skyCount(){
  let lit=0,s=0,ss=0,sss=0,n=0;for(let i=0;i<SONGS.length;i++){if(!shown(i))continue;n++;const v=starOf(i);if(v.lit)lit++;if(v.r===6)s++;else if(v.r===7)ss++;else if(v.r===8)sss++}
  const cs=CONS.filter(rwOpen);return{lit,s,ss,sss,n,full:cs.filter(skyDone).length,cn:cs.length};
}
// top bar: the whole sky, or the constellation the view is zoomed into
function skyHead(){
  const S=SKY,zl=S.s/S.fitS;let f=-1;
  if(zl>=2){const wx=(S.vw/2-S.ox)/S.s,wy=(S.vh/2-S.oy)/S.s;let bd=1e9;for(const C of S.C){const d=Math.hypot(C.x-wx,C.y-wy);if(d<C.R*1.4&&d<bd){bd=d;f=C.unk?(C.lock?'l':'u'):C.k}}}
  if(f===S.focus)return;S.focus=f;
  if(f==='u'||f==='l'){$('#skyT').textContent='？？？';$('#skyStat').textContent=f==='l'?TX('尚未開放'):TX('尚未發現的星座');return}
  if(f<0){const n=skyCount();$('#skyT').textContent=TX('星空');$('#skyStat').innerHTML=TX('點亮 <em>{lit}</em> / {n}',{lit:n.lit,n:n.n})+' · '+TX('完整星座 <em>{full}</em> / {n}',{full:n.full,n:n.cn})+' · <em>S</em> '+n.s+' · <em style="color:#e8f8ff">SS</em> '+n.ss+' · <em class="rsss">SSS</em> '+n.sss}
  else{const c=CONS[f],lit=c.ii.filter(i=>starOf(i).lit).length;$('#skyT').textContent=c.name;$('#skyStat').innerHTML=TX('點亮 <em>{lit}</em> / {n}',{lit:lit,n:c.ii.length})+(lit===c.ii.length?' · '+TX('<em>星座完成</em>'):'')}
}
const skyKE=LVL.indexOf(4);   // the difficulty index of 專家
// how far a constellation is done, for its lines and badge: 0 lit (or not all) · 1 every song S+ · 2 SS+ · 3 SSS · 4 every song SSS at 專家
function skyState(C){
  if(C.unk)return 0;const vs=C.P.filter(p=>p.i>=0).map(p=>skyStar(p.i).v);
  if(!vs.length||!vs.every(v=>v.lit))return 0;
  if(vs.every(v=>{const q=v.per[skyKE];return !!q&&q.r==='SSS'}))return 4;
  const m=Math.min(...vs.map(v=>v.r));return m>=8?3:m>=7?2:m>=6?1:0}
const skyStar=i=>{const c=SKY.cache;if(!c.has(i))c.set(i,{v:starOf(i),ul:unlocked(i)});return c.get(i)};   // nothing changes while the sky is open
const skyNameFs=(s,zl)=>(zl<1?10+4*clamp((zl-.6)/.4,0,1):14)*clamp(innerHeight/480,.75,1)/s;   // v71: smaller on a short phone, where the groups sit closer together on screen (names ran into the next group)   // a fixed size on screen: zooming in does not make the names bigger, so they never grow over each other
// where each name goes: above its stars, or below them when it would cover a name already placed (real positions put
// some constellations side by side). Sets C.nt, the line the name sits on top of, for drawing and tapping alike.
// names are two lines (the theme, then the real constellation), with the count of lit stars under them
const SKY_LEN=PPLI18N.lang==='ja'?10:8;
const skyWord=(h,nx)=>{if(nx!==' '){const k=h.lastIndexOf(' ');if(k>=6)h=h.slice(0,k)}return h.replace(/[\s,.:;'’(&–-]+$/,'')};   // English: stop at the end of a word, not in the middle of one
const skyCut=s=>{const a=Array.from(s);return PPLI18N.lang==='en'?(a.length>18?skyWord(a.slice(0,17).join(''),a[17])+'…':s):a.length>SKY_LEN?a.slice(0,SKY_LEN-1).join('')+'…':s};   // a song's name under its star: 8 Chinese characters, 10 kana, or 18 Latin letters (a language may give its own short name: "sky" in songs.json)
const skySp=s=>PPLI18N.lang==='en'?s:s.split('').join(' ');const SKY_NW=new Map();const skyNameW=(C,fs)=>{const k=C.th+'|'+C.rl;let w=SKY_NW.get(k);if(w==null){const g=SKY.cx;if(!g)return (PPLI18N.lang==='en'?Math.max(C.th.length,C.rl.length*.72)*.6:Math.max(C.th.length*1.3-.3,C.rl.length*.72*1.3))*fs/2;g.save();g.font='600 100px system-ui';w=g.measureText(C.unk?'？ ？ ？':skySp(C.th)).width;g.font='600 72px system-ui';w=Math.max(w,g.measureText(skySp(C.rl||'')).width)/200;g.restore();SKY_NW.set(k,w)}return w*fs};   // v72: half the width the name really takes on screen (measured once at 100 px, then scaled): the old estimate by letter count was too narrow for English and kana, and names ran into each other
function skyNamePlace(s,zl){const fs=skyNameFs(s,zl),done=[],Z=SKY.safe,pad=5/s;
  const inZ=(hw,[x,y])=>Z?[Math.max(Z.x0+hw,Math.min(Z.x1-hw,x)),Math.max(Z.y0+fs*3.1,Math.min(Z.y1,y))]:[x,y];   // a name never leaves the overview's box: not under the top bar or the legend, not past the sides (U-06)
  const box=SKY.C.map(D=>[D.x-D.bw/2-pad,D.top-pad,D.x+D.bw/2+pad,D.top+D.bh+pad]);   // every group's stars, with their glow
  const ar=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
  for(const C of SKY.C){const hw=skyNameW(C,fs)+6/s,rc=(x,y)=>[x-hw,y-fs*2.95,x+hw,y+fs*.15];   // the name block: theme, real name and count, with nt at its foot
    const cost=(x,y)=>{const r=rc(x,y);return done.reduce((a,o)=>a+3*ar(r,o),0)+box.reduce((a,o,i)=>a+(SKY.C[i]===C?0:SKY.C[i].unk?.3:1)*ar(r,o),0)};   // v72: covering another name counts three times as much as covering stars; a dim locked group counts less
    const b=C.top+C.bh+fs*3.4,m=C.y+fs*1.4,sd=C.bw/2+hw+14/s;
    const cand=[[C.x,C.top],[C.x,b],[C.x+sd,m],[C.x-sd,m],[C.x+sd,C.top],[C.x-sd,C.top],[C.x+sd,b],[C.x-sd,b],[C.x,C.top-fs*1.6],[C.x,b+fs*1.6]].map(q=>inZ(hw,q));   // above, below, right, left, the four corners, then a little farther; each kept inside the box before it is tested (v72: clamping after the test put names back onto each other)
    let at=null,bo=1/0;for(const q of cand){const v=cost(q[0],q[1]);if(v<bo-1e-6){bo=v;at=q;if(!v)break}}at=at||cand[0];   // the first free place, else the one that covers the least
    C.nx=at[0];C.nt=at[1];done.push(rc(at[0],at[1]))}}
function skyNameHit(c,wx,wy){const s=SKY.s,zl=s/SKY.fitS;if(zl<.4)return false;const fs=skyNameFs(s,zl),t=c.nt??c.top;return Math.abs((c.nx??c.x)-wx)<skyNameW(c,fs)+12/s&&wy>t-fs*3.1&&wy<t+4/s}   // same size and place as the drawn name
function skyPaint(t){
  const S=SKY,g=S.cx,s=S.s,zl=s/S.fitS,motion=!SET.lowFx&&!RM;
  g.setTransform(S.dpr,0,0,S.dpr,0,0);
  const bg=g.createLinearGradient(0,0,0,S.vh);bg.addColorStop(0,'#070a1f');bg.addColorStop(.6,'#04061a');bg.addColorStop(1,'#020309');g.fillStyle=bg;g.fillRect(0,0,S.vw,S.vh);
  g.save();g.translate(S.ox,S.oy);g.scale(s,s);
  const X0=-S.ox/s-40,Y0=-S.oy/s-40,X1=(S.vw-S.ox)/s+40,Y1=(S.vh-S.oy)/s+40,vis=(x,y,r)=>x+r>X0&&x-r<X1&&y+r>Y0&&y-r<Y1;
  for(const n of S.neb){if(n.r*s<5||!vis(n.x,n.y,n.r))continue;const rg=g.createRadialGradient(n.x,n.y,0,n.x,n.y,n.r);rg.addColorStop(0,'rgba('+n.c+','+n.a+')');rg.addColorStop(1,'rgba('+n.c+',0)');g.fillStyle=rg;g.fillRect(n.x-n.r,n.y-n.r,n.r*2,n.r*2)}
  const fr=.9*Math.pow(Math.min(zl,10),.2)/s;   // field stars: screen-pixel sizes, dimmer than any constellation star
  const part=Math.min(1,zl);   // pulled back: a share of them, so the screen fills with more stars (as in a dark sky) without drawing all of them
  // (field stars are spread at random, so the first part of each batch is an even sample)
  // breathing: 16 groups, each with its own phase and a period of 2.5 to 5 s; brightness swings between 35% and 100%, and the brighter stars swell and shrink by about 8%
  // (one sine per group per frame; the stars of a group are one path, so nothing is rebuilt per star). Still when motion is off.
  const BR=S.br||(S.br=Array.from({length:16},(_,i)=>({w:2*Math.PI/((2.5+(i*5%16)/15*2.5)*1000),ph:i*Math.PI/8})));
  for(const b of S.fb){const q=BR[b.g&15],sn=motion?Math.sin(t*q.w+q.ph):0,gs=b.ai>0?1+.08*sn:1;g.globalAlpha=b.a*(motion?.675+.325*sn:1);
    g.fillStyle=b.h;g.beginPath();
    const pn=Math.ceil(b.p.length*part);for(let j=0;j<pn;j++){const p=b.p[j];if(p[0]<X0||p[0]>X1||p[1]<Y0||p[1]>Y1)continue;const r=p[2]*fr*gs;g.moveTo(p[0]+r,p[1]);g.arc(p[0],p[1],r,0,6.28)}g.fill()}
  g.globalAlpha=1;
  skyNamePlace(s,zl);
  if(S.noteOn&&vis(S.NT.x,S.NT.y,S.NT.r*1.5)){const N=S.NT,gl=motion?.75+.25*Math.sin(t/1400):.9;   // the 音符座: a golden eighth note
    g.save();g.font='700 '+(N.r*2)+'px system-ui';g.textAlign='center';g.textBaseline='middle';g.shadowColor='rgba(255,211,107,.8)';g.shadowBlur=N.r*.35*s;
    g.globalAlpha=.85*gl;g.fillStyle='#ffd36b';g.fillText('♪',N.x,N.y);g.restore();
    const na=clamp((zl-.4)/.35,0,1);if(na>0){const fs=skyNameFs(s,zl);g.globalAlpha=na*gl;g.font='600 '+fs+'px system-ui';g.textAlign='center';g.fillStyle='rgba(255,211,107,.95)';g.fillText(skySp(TX('音符座')),N.x,N.y+N.r*1.15+fs);g.globalAlpha=1}}
  const k=Math.pow(Math.max(zl,.6),.3)/s;   // pulled back, constellation stars keep their size so they stand out from the field
  for(const C of S.C){
    if(!vis(C.x,C.y,C.R*1.6))continue;
    if(C.unk){   // not found yet: faint grey-white stars and a faint '？？？'
      g.fillStyle='rgba(200,206,226,.45)';g.beginPath();for(const p of C.P){const r=(.4+p.mag*.6)*k;g.moveTo(p.x+r,p.y);g.arc(p.x,p.y,r,0,6.28)}g.fill();
      const na=clamp((zl-.4)/.35,0,1);if(na>0){const fs=skyNameFs(s,zl);g.font='600 '+fs+'px system-ui';g.textAlign='center';g.globalAlpha=na*.45;g.fillStyle='#aab2d7';g.fillText('？ ？ ？',C.nx,C.nt-fs*1.3);g.globalAlpha=1}
      continue}
    const c=CONS[C.k];let lit=0;
    if(C.st>0&&C.E.length){   // a finished constellation: lines between its song stars (S gold, SS platinum, SSS breathing platinum, expert SSS rainbow)
      const br=motion?.5+.5*Math.sin(t/700):.5;g.save();g.lineCap='round';
      C.E.forEach(([a,b],n)=>{
        if(C.st===1){g.strokeStyle='rgba(255,211,107,.36)';g.globalAlpha=1;g.lineWidth=.8/s}
        else if(C.st===2){g.strokeStyle='rgba(235,248,255,.42)';g.globalAlpha=1;g.lineWidth=.8/s}
        else if(C.st===3){g.strokeStyle='rgb(235,248,255)';g.globalAlpha=.3+.32*br;g.lineWidth=.95/s}
        else{const gr=g.createLinearGradient(a.x,a.y,b.x,b.y),hu=motion?t*.05:0;gr.addColorStop(0,skyHsl(hu+n*40));gr.addColorStop(1,skyHsl(hu+n*40+60));g.strokeStyle=gr;g.globalAlpha=.72;g.lineWidth=1.15/s}
        g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()});
      g.restore()}
    for(const p of C.P){
      const br=motion?.5+.5*Math.sin(t/(820+(p.i<0?0:p.i%5)*90)+p.x*.37+p.y*.21):.5,tw=.86+.28*br,ba=motion?.62+.38*br:1;   // breathing: size and brightness
      if(p.i<0){const r=(.35+p.mag*.6)*k*tw;g.globalAlpha=ba;g.fillStyle='rgba(220,228,255,.5)';g.beginPath();g.arc(p.x,p.y,r*.75,0,6.28);g.fill();g.globalAlpha=1;continue}   // part of the shape, no song
      const {v,ul}=skyStar(p.i);
      if(v.lit){lit++;
        const rk=v.r,sss=rk>=8,d=v.d,col=SKY_C[d],r0=(.9+p.mag*1.25+rk*.1)*k,a0=SKY_RA[rk],bo=motion?.5+.5*Math.sin(t/510+p.x*.37+p.y*.21):.5,r=r0*(.85+.3*bo),al=a0*(motion?.55+.45*bo:1);   // 1.1.4: the outer light breathes (~3.2 s), the core stays put
        let hr=3,ph=.5;   // halo radius (in r) and breathing phase: SSS swells with its difficulty; still at the middle value when motion is off
        if(sss){if(motion)ph=bo;hr=3*(1+SKY_AMP[d]*ph)}
        skyStarB3(g,p.x,p.y,r,rk,col,al,hr,motion?t:0,motion,r0,a0,.88+.24*bo);
        g.globalAlpha=1}
      else{const r=(.45+p.mag*.95)*k*tw,R=r*3.2;g.globalAlpha=(ul?1:.45)*ba;   // not cleared: plain white, still brighter than the background
        g.drawImage(skySpr('u'),p.x-R,p.y-R,R*2,R*2);
        g.fillStyle='rgba(248,250,255,.95)';g.beginPath();g.arc(p.x,p.y,r*.75,0,6.28);g.fill();g.globalAlpha=1}
      const la=clamp((p.nn*s-40)/12,0,1)*clamp((zl-1.5)/.5,0,1);   // a song's name appears once its star has room around it on screen
      if(la>0){const tr=PPLI18N.song(SONGS[p.i].key);let lab=tr&&tr.sky?tr.sky:skyCut(SKY_SHORT[SONGS[p.i].key]||SONGS[p.i].name);
        g.globalAlpha=la*(ul?1:.6);g.font=(11/s)+'px system-ui';g.textAlign='center';g.fillStyle=v.lit?'rgba(220,228,255,.92)':isSig(p.i)?'rgba(255,211,107,.95)':'rgba(160,170,215,.85)';const up=isSig(p.i)&&!v.lit;g.fillText(lab,p.x,p.y+(up?-12:18)/s);if(up){g.font=(8.5/s)+'px system-ui';g.fillStyle='rgba(255,211,107,.8)';g.fillText(TX('精選'),p.x,p.y-24/s);g.strokeStyle='rgba(255,211,107,.6)';g.lineWidth=.9/s;g.beginPath();g.arc(p.x,p.y,7/s,0,7);g.stroke()}   // open from the start, out of order: say why
       g.globalAlpha=1}
    }
    // pulled back past the overview the names shrink, then fade out, so the groups of stars read as tiny in a wide sky
    const na=clamp((zl-.4)/.35,0,1);if(na<=0)continue;
    const done=lit===c.ii.length,fs=skyNameFs(s,zl),cs=C.st|0;g.font='600 '+fs+'px system-ui';g.textAlign='center';
    g.globalAlpha=na;let fc=done?'rgba(255,211,107,.95)':'rgba(200,208,245,'+(zl>2.2?.55:.9)+')';
    if(cs===2)fc='#eaf8ff';else if(cs===3)fc='#ffffff';
    else if(cs===4){const hw=skyNameW(C,fs),gr=g.createLinearGradient(C.nx-hw,0,C.nx+hw,0),hu=motion?t*.06:0;gr.addColorStop(0,skyHsl(hu));gr.addColorStop(.5,skyHsl(hu+120));gr.addColorStop(1,skyHsl(hu+240));fc=gr}
    g.fillStyle=fc;g.fillText(skySp(C.th),C.nx,C.nt-fs*1.95);g.font='600 '+(fs*.72)+'px system-ui';g.fillText(skySp(C.rl),C.nx,C.nt-fs*1.05);
    if(cs>0){   // the badge under the name: a fixed size on screen like the name, fading out with it
      const lab=SKY_BADGE[cs];g.font='900 '+(fs*.6)+'px system-ui';const bw=g.measureText(lab).width+fs*.7,bh=fs*.76,bx=C.nx-bw/2,by=C.nt-fs*.92;let bc;
      if(cs===1)bc='#ffd36b';else if(cs===2)bc='#eaf8ff';
      else if(cs===3){bc=g.createLinearGradient(bx,0,bx+bw,0);bc.addColorStop(0,'#ffffff');bc.addColorStop(1,'#ffe8a8')}
      else{const hu=motion?t*.06:0;bc=g.createLinearGradient(bx,0,bx+bw,0);bc.addColorStop(0,skyHsl(hu));bc.addColorStop(.5,skyHsl(hu+90));bc.addColorStop(1,skyHsl(hu+180))}
      g.fillStyle=bc;skyRR(g,bx,by,bw,bh,bh*.3);g.fill();g.fillStyle=cs===4?'#1a0a2a':'#141433';g.fillText(lab,C.nx,by+bh*.77)}
    else if(zl<=2.2&&zl>=.8){g.font=(fs*.62)+'px system-ui';g.fillStyle='rgba(140,150,200,.8)';g.fillText(lit+' / '+c.ii.length,C.nx,C.nt-fs*.25)}
    g.globalAlpha=1
  }
  g.restore();
}
function skyLoop(t){
  const S=SKY;if(!S||!skyOn()){if(S)S.raf=0;return}
  if(S.anim){S.anim(t);S.dirty=true}
  if(S.dirty||(!SET.lowFx&&!RM&&t-S.lt>=33)){skyPaint(t);skyHead();S.dirty=false;S.lt=t}   // twinkling needs only ~30 fps
  S.raf=requestAnimationFrame(skyLoop);
}
// screen readers and keyboards: an invisible list of every song; focusing one flies the view to its star
function skyA11y(){
  const box=$('#skyList');box.textContent='';
  for(const C of SKY.C)for(const p of C.P){if(p.i<0)continue;const b=document.createElement('button');b.textContent=TX('{con}：{song}',{con:C.name,song:SONGS[p.i].name});
    b.addEventListener('focus',()=>{const ns=Math.max(skyZoomFor(C),SKY.fitS*3);skyFly(p.x,p.y,ns)});b.onclick=e=>{e.stopPropagation();evA('skyq',{id:C.sky});skyCardShow(p.i,C.name);const f=$('#skyCard button');if(f){f.focus();$('#skyCard').dataset.back=String(p.i)}};box.appendChild(b)}
}
(()=>{   // gestures: one finger pans, two fingers pinch around their midpoint, wheel zooms, a tap picks a star or a constellation
  const cv=$('#skyCv'),pts=new Map();let last=null,moved=0;
  cv.addEventListener('pointerdown',e=>{if(!SKY)return;try{cv.setPointerCapture(e.pointerId)}catch(_){}pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===1)moved=0;SKY.anim=null});
  cv.addEventListener('pointermove',e=>{if(!SKY||!pts.has(e.pointerId))return;const S=SKY,prev=pts.get(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size===1){S.ox+=e.clientX-prev[0];S.oy+=e.clientY-prev[1];moved+=Math.abs(e.clientX-prev[0])+Math.abs(e.clientY-prev[1]);skyClampV();S.dirty=true}
    else if(pts.size===2){const r=cv.getBoundingClientRect(),[a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),m=[(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top];
      if(last){skyZoomAt(d/last.d,m[0],m[1]);S.ox+=m[0]-last.m[0];S.oy+=m[1]-last.m[1];skyClampV()}last={d,m};moved=99}});
  const up=e=>{pts.delete(e.pointerId);if(pts.size<2)last=null};
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('click',e=>{
    if(!SKY)return;if(moved>=8){e.stopPropagation();return}   // the end of a drag is not a tap
    const S=SKY,r=cv.getBoundingClientRect(),sx=e.clientX-r.left,sy=e.clientY-r.top,wx=(sx-S.ox)/S.s,wy=(sy-S.oy)/S.s;
    let best=null,bd=26;for(const C of S.C)for(const p of C.P){if(p.i<0)continue;const d=Math.hypot(p.x*S.s+S.ox-sx,p.y*S.s+S.oy-sy);if(d<bd){bd=d;best=[p,C]}}   // finger-sized reach in screen pixels
    let C=S.C.find(c=>skyNameHit(c,wx,wy))||null,cd=1e9;   // a tapped name wins; otherwise the nearest shape
    if(!C)for(const c of S.C){const d=Math.hypot(c.x-wx,c.y-wy);if(d<Math.max(c.R*1.15,30/S.s)&&d<cd){cd=d;C=c}}
    // 觀星: every constellation the player taps counts once, by its pattern key (c.sky: stable when songs are added; an index would not be)
    if(best&&S.s>=skyZoomFor(best[1])*.7){e.stopPropagation();evA('skyq',{id:best[1].sky});skyCardShow(best[0].i,best[1].name)}
    else if(C&&S.s<skyZoomFor(C)*.7){e.stopPropagation();evA('skyq',{id:C.sky});$('#skyCard').hidden=true;skyFlyTo(C)}
    else if(best){e.stopPropagation();evA('skyq',{id:best[1].sky});skyCardShow(best[0].i,best[1].name)}
    else if(S.noteOn&&Math.hypot(wx-S.NT.x,wy-S.NT.y)<S.NT.r*1.2){e.stopPropagation();toast(TX('音符座：所有星座都點亮了，謝謝您一路彈到這裡'))}
    else if(C&&C.unk){e.stopPropagation();evA('skyq',{id:C.sky});toast(C.lock?TX('尚未開放'):C.hint?TX('這裡還有一個尚未發現的星座。{hint}後現身',{hint:C.hint}):TX('這裡還有一個尚未發現的星座'))}});
  cv.addEventListener('wheel',e=>{if(!SKY)return;e.preventDefault();const r=cv.getBoundingClientRect();skyZoomAt(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});
  addEventListener('resize',()=>{if(SKY&&skyOn())skyFit()});
})();
// the shop mode or the full version changed (shop.js): draw the song list and the sky again
let lockSeen='false|false';   // the full-version lock as the pages last drew it: the first answer of the shop (no cached mode yet) must redraw an open song page / sky, which ppl-full (change events only) does not
window.addEventListener('ppl-mode',()=>{try{const S=window.PPLSHOP,k=S&&S.lockOn?S.lockOn()+'|'+S.ownsFull():'';if(k!==lockSeen)window.dispatchEvent(new Event('ppl-full'));lockSeen=k}catch(e){}});
window.addEventListener('ppl-full',()=>{try{if(st==='menu')buildChips();if(SKY&&!$('#sky').classList.contains('hidden')){SKY.cache=new Map();for(const C of SKY.C)C.st=skyState(C);SKY.dirty=true}}catch(e){}});
// one star: best rank and score per difficulty, highest difficulty cleared, best rank overall
function starOf(i){
  const per=DIFFS.map((_,d)=>{const r=lsGet(KEY_RK(i,d));return RANKS.includes(r)?{r,s:parseInt(lsGet(KEY_SC(i,d))||'0',10)||0}:null});   // by difficulty index
  let d=-1,r=-1;per.forEach((p,k)=>{if(p){d=Math.max(d,LVL[k]);r=Math.max(r,RANKS.indexOf(p.r))}});   // d: rank of the hardest difficulty cleared
  let old=false;if(d<0&&cleared(i)){d=LVL[0];r=0;old=true}   // cleared before ranks were kept
  return{lit:d>=0,d,r,per,old};
}
function skyCardShow(i,cname){
  const s=SONGS[i],v=starOf(i),ul=unlocked(i),c=$('#skyCard');c.textContent='';
  const add=(t,cls,txt,p)=>{const e=document.createElement(t);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;(p||c).appendChild(e);return e};
  add('div','sub',cname);add('h3','',s.name);add('div','sub',s.composer+' · '+s.year);
  if(ul){
    const tb=add('table');
    DORD.forEach(k=>{const df=DIFFS[k],tr=add('tr','',null,tb),p=v.per[k];add('td','',df.n,tr);const td=add('td','',p?p.r+' · '+p.s.toLocaleString():v.old&&!k?TX('已通關'):TX('未通關'),tr);td.style.color=p?(p.r==='SSS'?'':RANK_COL[p.r]):v.old&&!k?'#cfe6ff':'#8a93c0';if(p&&p.r==='SSS')td.className='rsss'});
  }else if(fullLocked(i)){
    add('p','',TX('本曲為完整版曲目。')).style.margin='10px 0';
    const row=add('div','row');if(!(!APP&&window.PPLSHOP&&window.PPLSHOP.mode&&window.PPLSHOP.mode()==='web'))add('button','',TX('試聽與試玩'),row).onclick=()=>{si=i;skyClose(true);initAudio();showSelect();SELSKY=true;pvPlay(SONGS[i])};
    add('button','pri',TX('取得完整版'),row).onclick=()=>{const S=window.PPLSHOP;if(!APP&&S&&S.mode&&S.mode()==='web'){openFullShop();return}skyClose(true);openFullShop(()=>skyOpen('home'))};   // the web version only explains (stays on the sky); the app returns to the sky from the shop   // back from the shop returns to the sky
  }else{
    const c=CON_OF[i],need=Math.max(1,c[1]-conCleared(c[0]));   // the same rule as unlocked(): c[1] counts from 0
    add('p','',TX('在「{con}」再通過 {n} 首曲目後開放。',{con:CONS[c[0]].name,n:need})).style.margin='10px 0';
  }
  if(ul){const row=add('div','row');add('button','pri',TX('挑戰這首'),row).onclick=()=>{
    const top=DORD.reduce((a,k,j)=>v.per[k]||(v.old&&!k)?j:a,-1),nd=DORD[Math.min(DORD.length-1,top+1)];if(fixDi(i)==null){di=nd;diPref=null;lsSet('pmb6-di',String(nd))}   // the level just above the hardest one cleared
    si=i;skyClose(true);initAudio();preloadSong(s);showSelect();SELSKY=true}}   // back from this song list returns to the sky
  const x=add('button','xbtn');x.innerHTML=ico('x');x.setAttribute('aria-label',TX('關閉'));x.onclick=e=>{e.stopPropagation();c.hidden=true};
  c.hidden=false;
}
function skyOpen(from){
  evA('sky');skyBack=from;$('#'+from).classList.add('hidden');$('#sky').classList.remove('hidden');$('#skyCard').hidden=true;
  if(!SKY)skyBuild();SKY.cache=new Map();for(const C of SKY.C)C.st=skyState(C);SKY.noteOn=!!SKY.NT&&regDone();skyFit();SKY.focus=-2;
  const c=CON_OF[si];if(from==='end'&&c)skyFlyTo(SKY.C[c[0]],true);else skyOverview(true);
  SKY.dirty=true;if(!SKY.raf)SKY.raf=requestAnimationFrame(skyLoop);
}
function skyClose(leaving){
  $('#sky').classList.add('hidden');$('#skyCard').hidden=true;
  if(!leaving)$('#'+skyBack).classList.remove('hidden');
}
const skyOn=()=>!$('#sky').classList.contains('hidden');
$('#bSky').onclick=()=>{initAudio();skyOpen('home')};
$('#sky').addEventListener('click',e=>{if(!e.target.closest('#skyCard'))$('#skyCard').hidden=true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&skyOn()){if(!$('#skyCard').hidden)$('#skyCard').hidden=true;else skyClose()}});   // same as the back button
navTap('#skyBk',()=>skyClose());
$('#rsky').onclick=()=>skyOpen('end');
// ppl-tut: '1' = the full tutorial (or any tutorial before 1.1.5), '2' = the short one or skipped: only '2' gets the one-time tips
const tutDone=()=>!!lsGet('ppl-tut')||SONGS.some((_,i)=>cleared(i));
function startTut(full){tutFull=!!full;mode='tut';startRun(0)}
$('#bStart').onclick=()=>{initAudio();goFs();if(!tutDone())startTut();else showSelect()};
$('#bRec').onclick=()=>{const i=+$('#bRec').dataset.i;if(!(i>=0&&i<SONGS.length))return;initAudio();goFs();si=i;showSelect()};   // into the song list, on that song
$('#bTut').onclick=()=>{initAudio();goFs();startTut(true)};
function onPress(el,fn){let t=-1e9;
  el.addEventListener('pointerup',e=>{e.stopPropagation();t=performance.now();fn()});
  el.addEventListener('click',e=>{e.stopPropagation();if(performance.now()-t>600)fn()});}
onPress($('#bPause'),()=>{if(paused&&!resumeCD&&!tutOn())resumeGame();else pauseGame()});
$('#bResume').onclick=resumeGame;
$('#bRestart').onclick=()=>{$('#pause').classList.add('hidden');lbEnd('quit');doResume();startRun(0)};
function skipTut(){CHA=null;CHW=false;tutHold=null;if(!lsGet('ppl-tut'))lsSet('ppl-tut','2');tutDi=3;tutOwn();if(!SONGS.some((_,i)=>cleared(i)))si=recSong();$('#pause').classList.add('hidden');doResume();showSelect()}

// in the tutorial, 離開 is the way out of it (marked done, on to the songs); the HUD has no separate skip button
$('#bQuit').onclick=()=>{if(mode==='tut'){skipTut();return}if(mode==='try'){$('#pause').classList.add('hidden');tryEnd();return}
  if(st==='play'&&mode==='normal'&&tg.length&&resolved>=tg.length){$('#pause').classList.add('hidden');doResume();win();return}   // every beat is behind and the star is already lit: leaving now is a clear, not a lost run
  $('#pause').classList.add('hidden');lbEnd('quit');doResume();if(mode==='normal')showSelect();else showHome()};
/* ---- settings ---- */
function audioDiag(){
  const el=$('#aDiag');if(!el)return;
  let ses='';try{ses=navigator.audioSession?navigator.audioSession.type:TX('無')}catch(e){}
  el.textContent=AC?TX('音訊狀態：{state} · {khz} kHz · 工作階段 {session}',{state:AC.state,khz:Math.round(AC.sampleRate/100)/10,session:ses}):TX('音訊尚未啟動');
}
function syncSet(){
  audioDiag();$('#sNick').textContent=ME?ME.name:TX('（尚未設定暱稱）');
  {   // after the free days a change needs a rename card: with one the button says so, without one it is off and a line says why (a nickname hidden after reports is still a free change)
    const b=$('#bNick'),n=$('#bNickNote'),lock=!!ME&&NM.known&&!NM.hid&&nmDays()===0;
    b.textContent=!ME?TX('設定暱稱'):lock&&NM.cards>0?TX('使用改名卡變更'):TX('變更暱稱');b.disabled=lock&&NM.cards<=0;
    n.hidden=!(lock&&NM.cards<=0);n.textContent=APP?TX('免費變更期已結束，可於商城購買改名卡。'):TX('免費變更期已結束，改名卡限 App 版購買。');
  }
  for(const[k,id]of[['mel','vMel'],['bk','vBk'],['fx','vFx']]){$('#'+id).value=SET[k];$('#'+id+'V').textContent=SET[k]}
  const tg2=(id,on)=>{const b=$('#'+id);b.setAttribute('aria-checked',String(!!on));b.classList.toggle('on',on)};tg2('tFx',SET.lowFx);tg2('tVib',SET.vib);tg2('tMl',SET.ml!==false);tg2('tShade',shadeOn);tg2('tPush',PUSH.on&&PUSH.can);$('#swPush').style.display=PUSH.can?'':'none';$('#swShade').style.display=ME?'':'none';$('#shNote').style.display=ME?'':'none';
  const ms=Math.round(latS()*1000),lt=(SET.lat==null&&!AC?'':(ms>=0?'+':'')+ms+' ms')+(SET.lat==null?TX('（自動）'):'');   // before the audio has started the device's own delay is not known: no number
  $('#calV').textContent=lt;$('#calCur').textContent=lt;
}
for(const[k,id]of[['mel','vMel'],['bk','vBk'],['fx','vFx']])$('#'+id).oninput=e=>{SET[k]=+e.target.value;applyVol();saveSet();syncSet();evA('set')};
$('#tFx').onclick=()=>{SET.lowFx=!SET.lowFx;saveSet();syncSet();evA('set')};
$('#tMl').onclick=()=>{SET.ml=SET.ml===false;saveSet();syncSet();evA('set')};
if(!navigator.vibrate)$('#tVib').closest('.sw').style.display='none';   // iPhone browsers have no vibration API; the app shows the switch once the native side answers (below)
if(APP&&PF==='ios')capCall('PPLHaptics','info',{}).then(r=>{HAP=!!(r&&r.ok);if(HAP)$('#tVib').closest('.sw').style.display=''}).catch(()=>{HAP=false});
$('#tVib').onclick=()=>{SET.vib=!SET.vib;saveSet();syncSet();vib(30,0);evA('set')};
$('#bNick').onclick=()=>nickOpen(ME?'rename':'set');
// language: one button per language that can be shown, each named in its own language. Choosing another one saves it and loads the page again,
// which then comes back to the settings (see 'ppl-reopen' at the end of this file)
(function(){const ls=PPLI18N.langs,seg=$('#langSeg');
  if(ls.length<2){$('#langRow').style.display='none';return}
  const draw=cur=>{seg.innerHTML=ls.map(l=>'<button role="radio" lang="'+l.html+'" data-l="'+l.id+'" aria-checked="'+(l.id===cur)+'"'+(l.id===cur?' class="on"':'')+'>'+esc(l.name)+'</button>').join('')};
  draw(PPLI18N.lang);
  let going=false;   // a choice is loading the page: a later tap would not count
  seg.onclick=e=>{const b=e.target.closest('button[data-l]');if(!b||going)return;const id=b.dataset.l;
    if(id!==PPLI18N.lang){going=true;draw(id);if(PUSH.on&&ME){try{api('/fr/push/lang',{pk:pkey(),lang:id})}catch(e){}}   // the notification language follows the page language at once (the server changes every token of this player)
      try{sessionStorage.setItem('ppl-reopen','set')}catch(e){}
      // a room link that brought the player here has done its work: without it the page comes back to the settings, not to the lobby again
      try{const u=new URL(location.href);if(u.searchParams.has('room')){u.searchParams.delete('room');history.replaceState(history.state,'',u.toString())}}catch(e){}}
    try{softSuspend()}catch(e){}   // v68: the sound fades out first; i18n.js then waits at least 80 ms before it loads the page again
    PPLI18N.set(id)};
})();
// v68: a confirm dialog says what goes with the account (the two-tap button text could not hold it all)
$('#bWipe').onclick=()=>cfAsk(TX('刪除我的線上資料？'),TX('以下資料會從伺服器永久刪除：暱稱、排行榜成績、好友與訊息、等級與經驗。光能與改名卡會一併刪除，無法恢復。刪除資料後，朔望之光的剩餘天數可使用同一個 Apple ID 按「恢復購買」取回。未使用的付費光能可在刪除後 30 日內來信申請退還（見服務條款）；改名卡不退。完整版和外觀的擁有紀錄也會刪除，但之後可以使用同一個 Apple ID 按「恢復購買」取回。單人模式的進度仍保留在這個裝置上。'),TX('永久刪除'),doWipe);
async function doWipe(){
  const b=$('#bWipe'),idle=TX('刪除我的線上資料');
  b.disabled=true;b.textContent=TX('刪除中⋯');
  const j=await api('/lb/delete',{pk:pkey()});b.disabled=false;
  if(!j.ok){b.textContent=TX('刪除失敗，請連線後再次嘗試');setTimeout(()=>{b.textContent=idle},3000);return}
  frDisconnect();try{for(const k of Object.keys(localStorage))if(/^ppl-(pk|me|hide|lr-|lv|inv|shade|push|tos)/.test(k))localStorage.removeItem(k)}catch(e){}
  if(APP)kcCall('remove').catch(()=>{});   // the Keychain copy goes too
  PUSH.on=PUSH.want=false;PUSH.open=null;if(PUSH.can)pushCall('unregister').catch(()=>{});   // the server has already dropped the token; the phone stops too
  lvReset();HIDE.clear();setMe(null);LBC.clear();FD.list=null;FD.code='';lsSet('ppl-fc','');dmClose();FD.dm={};try{localStorage.removeItem('ppl-dmr')}catch(e){}$('#frN').textContent='';b.textContent=TX('已刪除。單人模式的進度仍保留於此裝置');setTimeout(()=>{b.textContent=idle},4000);syncSet();
}
$('#bSet').onclick=()=>{initAudio();syncSet();shadeLoad();contactLoad();$('#home').classList.add('hidden');$('#set').classList.remove('hidden')};
// v68: contact us: the address is read from the privacy policy page (the one place it is written), shown in the settings and opened as a mail; without it the policy page opens at its contact section
let CMAIL='';
function contactLoad(){const el=$('#contactMail');if(CMAIL){el.textContent=CMAIL;return}
  docText('privacy.html').then(t=>{const m=/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/.exec(String(t).replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' '));if(m){CMAIL=m[0];el.textContent=CMAIL}}).catch(()=>{})}
$('#bContact').onclick=()=>{if(CMAIL){location.href='mailto:'+CMAIL+'?subject='+encodeURIComponent('PingPongLight '+BUILD);return}docOpen('privacy.html',$('#bContact'))};
function closeSet(){$('#set').classList.add('hidden');showHome()}
$('#bSetC').onclick=closeSet;
$('#set').addEventListener('click',e=>{if(e.target.id==='set')closeSet()});   // tap outside the panel closes it
/* ---- latency calibration: clicks on the audio clock, player taps along; offset = median(tap - click) ---- */
let calClicks=[],calTaps=[],calEnd=0;
$('#bCal').onclick=()=>{initAudio();$('#set').classList.add('hidden');$('#cal').classList.remove('hidden');$('#calMsg').textContent=TX('按「開始」後會出現 8 拍節拍聲，請跟著聲音點擊下方區塊。');syncSet()};
$('#calGo').onclick=()=>{
  initAudio();if(!AC)return;calTaps=[];const t0=AC.currentTime+.6;calClicks=[];
  for(let k=0;k<10;k++){const c=t0+k*.5;calClicks.push(c);tick(c-AC.currentTime,k%4?.12:.2)}
  calEnd=t0+10*.5;$('#calMsg').textContent=TX('跟著節拍點擊下方區塊⋯');
  setTimeout(calDone,(calEnd-AC.currentTime+.3)*1000);
};
$('#calPad').addEventListener('pointerdown',e=>{
  e.preventDefault();const pad=$('#calPad');pad.classList.add('beat');setTimeout(()=>pad.classList.remove('beat'),90);
  if(!AC||!calClicks.length||AC.currentTime>calEnd+.3)return;
  const lag=Math.max(0,(performance.now()-e.timeStamp)/1000);const t=AC.currentTime-(lag<1?lag:0);
  let best=1e9;for(const c of calClicks.slice(2)){const d=t-c;if(Math.abs(d)<Math.abs(best))best=d}
  if(Math.abs(best)<.3)calTaps.push(best);
});
function calDone(){
  calClicks=[];
  if(calTaps.length<4){$('#calMsg').textContent=TX('有效點擊不足，請再試一次。');return}
  const a=calTaps.slice().sort((x,y)=>x-y),m=a[Math.floor(a.length/2)];
  SET.lat=Math.round(clamp(m*1000,-100,400));saveSet();syncSet();
  $('#calMsg').textContent=TX('校準完成：{ms} ms（{n} 次有效點擊）。',{ms:(SET.lat>=0?'+':'')+SET.lat,n:calTaps.length});evA('cal');
}
$('#calM').onclick=()=>{SET.lat=Math.round(latS()*1000)-10;saveSet();syncSet()};
$('#calP').onclick=()=>{SET.lat=Math.round(latS()*1000)+10;saveSet();syncSet()};
function closeCal(){calClicks=[];$('#cal').classList.add('hidden');syncSet();$('#set').classList.remove('hidden')}
$('#calC').onclick=closeCal;
$('#cal').addEventListener('click',e=>{if(e.target.id==='cal')closeCal()});
/* ---- share result image: the equipped share-card frame (cosmetics.js shareGround), and where to get the game ---- */
const SHIC=new Image();SHIC.src='icon-192.png';   // the app icon on the download line, loaded before anyone shares
function shareImg(noIcon){
  const r=lastRes;if(!r)return null;
  const c=document.createElement('canvas');c.width=1200;c.height=630;const x=c.getContext('2d');
  const eq=COS&&COS.state.eq.share;let S={ink:'#e8ecff',sub:'#b9c1ea',dim:'#8a93c0'};
  if(COS)S=COS.shareGround(x,eq);else{x.fillStyle='#0a0f26';x.fillRect(0,0,1200,630)}
  const F=PPLI18N.lang==='zh'?'"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif':FF;
  if(S.rank)x.fillStyle=S.ink;else{const lg=x.createLinearGradient(70,0,560,0);lg.addColorStop(0,'#7cf0ff');lg.addColorStop(.5,'#b794ff');lg.addColorStop(1,'#ff8fd1');x.fillStyle=lg}
  x.font='800 64px '+F;x.fillText('PingPongLight',70,120);
  const lab=PPLI18N.lang==='ja'?r.label.replace(/ · 『/g,' ·『').replace(/』 · /g,'』· '):r.label;   // 『 』 carry their own side space: ステージ5 ·『蛍の光』· ノーマル
  x.fillStyle=S.ink;x.font='700 40px '+F;{const w=x.measureText(lab).width;if(w>680)x.font='700 '+Math.max(26,Math.floor(40*680/w))+'px '+F}   // a long name: smaller letters first, squeezed only when that is not enough
  x.fillText(lab,70,205,680);
  x.font='800 86px '+F;x.fillText(r.score.toLocaleString(),70,322);
  x.fillStyle=S.sub;x.font='500 32px '+F;x.fillText(TX('精準度 {acc}・最高連擊 {combo}',{acc:pct(r.bp),combo:r.maxCombo}),70,384);
  const ic=!noIcon&&SHIC.complete&&SHIC.naturalWidth>0,tx=ic?184:70;   // no icon (not loaded): the two lines start at the left edge
  if(ic){x.save();rr(x,70,470,92,92,21);x.clip();x.drawImage(SHIC,70,470,92,92);x.restore()}
  x.fillStyle=S.ink;x.font='700 31px '+F;x.fillText(TX('在 App Store 搜尋「PingPongLight」'),tx,509,590);
  x.fillStyle=S.dim;x.font='400 25px '+F;x.fillText(TX('iPhone 與 iPad 免費下載'),tx,549,590);
  x.textAlign='right';x.fillText(new Date().toLocaleDateString(PPLI18N.locale),1130,549);
  const n=r.rank.length,y=n===3?390:420,rc=S.rank||RANK_COL[r.rank];
  x.textAlign='center';x.font='800 '+(n===3?190:n===2?250:300)+'px '+F;if(!S.rank){x.shadowColor=rc;x.shadowBlur=40}
  x.fillStyle=rc;x.fillText(r.rank,950,y);
  if(r.rank==='SSS'&&!S.rank){const pg=x.createLinearGradient(700,0,1200,0);pg.addColorStop(0,'#ffe8a8');pg.addColorStop(.35,'#ffffff');pg.addColorStop(.65,'#ffe8a8');pg.addColorStop(1,'#ffd36b');x.shadowBlur=0;x.fillStyle=pg;x.fillText(r.rank,950,y)}
  return c;
}
$('#bShare').onclick=()=>{
  let c=shareImg();if(!c)return;evA('share');
  const text=TX('我在 PingPongLight {label} 拿到 {rank}（{score} 分）',{label:lastRes.label,rank:lastRes.rank,score:lastRes.score.toLocaleString()})+' '+APP_STORE_URL;   // the link travels in the text: with a picture, many apps drop a separate url
  let url;try{url=c.toDataURL('image/png')}catch(e){c=shareImg(true);url=c.toDataURL('image/png')}   // a web view that will not export a picture with an image in it: once more without the icon
  if(APP){const data=url.split(',')[1];   // the app: save to the cache folder, then the system share sheet
    capCall('Filesystem','writeFile',{path:'pingponglight-result.png',data,directory:'CACHE'}).then(r=>capCall('Share','share',{title:'PingPongLight',text,files:[r.uri]})).catch(()=>{});return}
  c.toBlob(bl=>{
    if(!bl)return;
    try{const f=new File([bl],'pingponglight.png',{type:'image/png'});
      if(navigator.canShare&&navigator.canShare({files:[f]})){navigator.share({files:[f],title:'PingPongLight',text}).catch(()=>{});return}}catch(e){}
    const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download='pingponglight.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  },'image/png');
};
/* ---- bug reports: "回報問題" on the home screen and in the pause menu (which attaches the paused game screen).
   The text is optional, but a report needs text or an image. Images are shrunk to JPEG here (long side 1280 px, < 400 KB).
   The device details sent along (bugMeta) are all listed in the dialog before sending. A report that fails to send stays as a draft. */
const BUILD='v72';   // v72 (1.1.8): shown in a problem report as the version
const BUGK=[['bug',TX('遊戲錯誤')],['gfx',TX('畫面異常')],['audio',TX('聲音／節奏不準')],['net',TX('連線／對戰')],['friend',TX('好友／訊息')],['idea',TX('建議')],['other',TX('其他')]];
const BUG={kind:'bug',imgs:[],from:'',busy:false,conv:false,auto:null,shut:0};   // auto: the pause screenshot now in imgs
const bugDev=()=>{const u=navigator.userAgent;return /iPad/.test(u)?'iPad':/iPhone/.test(u)?'iPhone':/Android/.test(u)?'Android':/Windows/.test(u)?'Windows':/Mac/.test(u)?'Mac':'其他'};
function bugMeta(){return{v:BUILD,pf:APP?'ios':'web',ua:navigator.userAgent,scr:innerWidth+'x'+innerHeight,dpr:String(devicePixelRatio||1),lat:Math.round(latS()*1000)+'ms',
  song:SONGS[si]?(SD[SONGS[si].key]||SONGS[si]).name:'',d:DIFFS[di]?DN_ZH[di]:'',st:String(st),err:LASTERR,lang:(PPLI18N.lang==='zh'?'':PPLI18N.lang+' · ')+(navigator.language||''),sa:bugSa()}}
function bugSa(){const a=safeIns();return[a.l,a.r,a.t,a.b].map(v=>Math.round(v)).join(',')+' 框'+Math.round(FR.w||0)}   // screen safe areas (left,right,top,bottom) and the play frame's width
function bugShrink(src){   // a File, or the game canvas -> JPEG data URL small enough for the server
  return new Promise((res,rej)=>{
    const draw=im=>{let w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;if(!w||!h){rej(new Error('empty'));return}
      let k=Math.min(1,1280/Math.max(w,h)),d='';
      for(let t=0;t<3;t++,k*=.7){const cw=Math.max(1,Math.round(w*k)),ch=Math.max(1,Math.round(h*k));
        const c=document.createElement('canvas');c.width=cw;c.height=ch;const x=c.getContext('2d');x.fillStyle='#05060f';x.fillRect(0,0,cw,ch);x.drawImage(im,0,0,cw,ch);
        let q=.85;d=c.toDataURL('image/jpeg',q);while(d.length>5.2e5&&q>.4){q-=.15;d=c.toDataURL('image/jpeg',q)}
        if(d.length<=5.2e5)break}
      d.length>5.2e5?rej(new Error('big')):res(d)};
    if(src instanceof HTMLCanvasElement){try{draw(src)}catch(e){rej(e)}return}
    const url=URL.createObjectURL(src),im=new Image();
    im.onload=()=>{try{draw(im)}catch(e){rej(e)}finally{URL.revokeObjectURL(url)}};im.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('decode'))};im.src=url});
}
function bugSay(t,warn){const s=$('#bugS');s.textContent=t;s.style.color=warn?'#ffb86b':''}
function bugRender(){
  $('#bugK').innerHTML=BUGK.map(([k,n])=>'<button role="radio" aria-checked="'+(k===BUG.kind)+'" data-k="'+k+'">'+n+'</button>').join('');
  $('#bugI').innerHTML=BUG.imgs.map((d,i)=>'<div class="th" style="background-image:url('+d+')"><button data-rm="'+i+'" aria-label="'+TX('移除第 {n} 張圖片',{n:i+1})+'">'+ico('x')+'</button></div>').join('')
    +(BUG.imgs.length<3?'<button class="add" id="bugAdd"'+(BUG.conv?' disabled>'+TX('處理圖片中⋯'):'>'+ico('plus')+TX('加入圖片'))+'<br>'+BUG.imgs.length+' / 3</button>':'');
  const m=bugMeta(),it=[ME?TX('暱稱 {name}',{name:esc(ME.name)}):TX('未設定暱稱'),TX('版本 {v}',{v:m.v})+(APP?TX('（App）'):TX('（網頁）')),TX('裝置 {dev}（含瀏覽器與系統版本）',{dev:bugDev()==='其他'?TX('其他'):bugDev()}),TX('畫面 {scr}、像素比 {dpr}、安全邊距 {sa}',{scr:m.scr,dpr:esc(m.dpr),sa:esc(m.sa.replace(/ 框(\d+)$/,(_,w)=>' '+TX('框{w}',{w:w})))}),
    TX('語言 {lang}',{lang:esc(m.lang||'—')}),TX('目前畫面 {st}',{st:TXO({home:'主畫面',menu:'選曲',ready:'準備開始',starting:'準備開始',play:'遊戲中',over:'結算',done:'結算'})[m.st]||esc(m.st||'—')}),TX('延遲補償 {lat}',{lat:m.lat})];
  if(m.song)it.push(TX('最近遊玩：{song}／{d}',{song:esc(SONGS[si]?SONGS[si].name:m.song),d:esc(DIFFS[di]?DIFFS[di].n:m.d)}));if(m.err)it.push(TX('最近錯誤訊息：{err}',{err:esc(m.err.slice(0,60))}));
  $('#bugM').innerHTML=it.map(s=>'<b>'+s+'</b>').join(' · ');
  $('#bugC').textContent=$('#bugT').value.length+' / 1000';
}
function bugOn(){return!$('#bugv').classList.contains('hidden')}
function bugOpen(from){
  BUG.from=from;BUG.shut++;$('#bugv').classList.remove('hidden');$(from==='pause'?'#pause':'#home').inert=true;$('#err').style.visibility='hidden';   // the error bar would cover the send button
  bugSay(BUG.busy?TX('送出中⋯'):TX('我們會看每一則回報，但不會逐一回覆'));bugRender();$('#bugv .card').focus();
  if(from==='pause'){   // a fresh shot of the paused game each time, replacing the one taken at an earlier pause
    const old=BUG.imgs.indexOf(BUG.auto);if(old>=0)BUG.imgs.splice(old,1);BUG.auto=null;
    if(BUG.imgs.length<3)bugShrink(cv).then(d=>{if(BUG.imgs.length>=3)return;BUG.auto=d;BUG.imgs.unshift(d);bugRender()}).catch(()=>bugRender());else bugRender()}
}
function bugClose(){const v=$('#bugv');if(v.classList.contains('hidden'))return;v.classList.add('hidden');
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(e){}gainBack();   // dictation may have left the audio set for recording
  $('#home').inert=false;$('#pause').inert=false;$('#err').style.visibility='';
  const b=$(BUG.from==='pause'?'#bBugP':'#bBug');if(b)b.focus({preventScroll:true})}
async function bugSend(){
  if(BUG.busy)return;const text=$('#bugT').value.trim();
  if(!text&&!BUG.imgs.length){bugSay(TX('請寫一點說明，或加入至少一張圖片'),1);return}
  BUG.busy=true;$('#bugGo').disabled=true;bugSay(TX('送出中⋯'));
  const j=await api('/bug/send',{pk:pkey(),kind:BUG.kind,body:text,meta:bugMeta(),imgs:BUG.imgs},45000);
  BUG.busy=false;$('#bugGo').disabled=false;
  if(j.ok){BUG.imgs=[];BUG.auto=null;BUG.kind='bug';$('#bugT').value='';bugRender();bugSay(TX('已送出回報，感謝您的協助。'));
    const n=BUG.shut;setTimeout(()=>{if(n!==BUG.shut)return;bugClose();if(!busyNow())toast(TX('已送出回報，感謝您的協助。'))},1200);return}   // not if it was closed and reopened meanwhile
  const E=TXO({daily:'今天已送出 5 則回報，請明天再試',slow:'操作太頻繁，請稍後再試',img:'有圖片無法使用，請換一張再試',big:'圖片太大，請減少張數再試',
    empty:'請寫一點說明，或加入至少一張圖片',full:'回報的圖片空間暫時滿了，請移除圖片、僅送文字',busy:'今天的回報太多了，請明天再試',
    bad:'回報內容有誤，請重新開啟遊戲再試',store:'儲存失敗，內容已保留，請稍後再試'});
  bugSay(E[j.error]||TX('目前無法連線，內容已保留，請稍後再試'),1);
}
$('#bBug').onclick=()=>bugOpen('home');
$('#bBugP').onclick=()=>bugOpen('pause');
$('#bugX').onclick=bugClose;
$('#bugGo').onclick=bugSend;
$('#bugT').addEventListener('input',()=>{$('#bugC').textContent=$('#bugT').value.length+' / 1000'});
$('#bugv').addEventListener('click',e=>{
  if(e.target.id==='bugv'){bugClose();return}
  const k=e.target.closest('[data-k]');if(k){BUG.kind=k.dataset.k;bugRender();return}
  const rm=e.target.closest('[data-rm]');if(rm){BUG.imgs.splice(+rm.dataset.rm,1);bugRender();return}
  if(e.target.closest('#bugAdd')&&!BUG.conv)$('#bugF').click();
});
$('#bugF').addEventListener('change',async e=>{
  if(BUG.conv)return;const fs=[...(e.target.files||[])].slice(0,3-BUG.imgs.length);e.target.value='';let bad=0;
  BUG.conv=true;bugRender();
  try{for(const f of fs){try{const d=await bugShrink(f);if(BUG.imgs.length<3)BUG.imgs.push(d)}catch(_){bad++}}}finally{BUG.conv=false}
  bugRender();if(bad)bugSay(TX('有 {n} 張圖片無法讀取，請換一張（JPG 或 PNG）',{n:bad}),1);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#bugv').classList.contains('hidden'))bugClose()});
navTap('#bTry',()=>trySongGo());
navTap('#bGo',()=>{if(RSEL&&RSEL.on){mpSelGo();return}if(fullLocked(si)){openFullShop();return}if(!unlocked(si))return;initAudio();goFs();
  mode='normal';startRun(0)});
$('#bNext').onclick=()=>{initAudio();if(mode==='tut'&&CHA&&CHW){CHW=false;chStart(CHA);return}if(mode==='tut'){mode='normal';si=recSong();if(fixDi(si)==null){if(diPref==null)diPref=di;di=tutDi}else diSync();startRun(0)}else{const n=nextUp();if(n>=0){si=n;diSync();startRun(0)}}};   // the card's run is on the recommended level (tutDi); the player's own level (pmb6-di) is not touched, and diPref puts it back when the next song is picked
$('#bRetry').onclick=()=>{initAudio();startRun(0)};
$('#bCont').onclick=()=>{initAudio();startRun(cp.ti)};
$('#bSel').onclick=()=>{if(mode==='tut')si=recSong();showSelect()};   // (both clear a waiting challenge)
$('#bFs').onclick=toggleFs;
// Every button fires on touchend, not on the delayed synthetic click (a quick second tap was being eaten).
// Bound in the bubble phase so navTap's own touchend runs first; a drag of more than 10px is a scroll, not a tap.
(function(){let T=null;
  document.addEventListener('touchstart',e=>{const b=e.touches.length===1&&e.target.closest&&e.target.closest('button');T=b?{b,x:e.touches[0].clientX,y:e.touches[0].clientY}:null},{passive:true,capture:true});
  document.addEventListener('touchmove',e=>{const t=e.touches[0];if(T&&t&&(Math.abs(t.clientX-T.x)>10||Math.abs(t.clientY-T.y)>10))T=null},{passive:true,capture:true});
  document.addEventListener('touchcancel',()=>{T=null},{capture:true});
  document.addEventListener('touchend',e=>{const c=T;T=null;if(!c||e.defaultPrevented||c.b.disabled||!c.b.isConnected)return;
    const t=e.changedTouches[0],r=c.b.getBoundingClientRect();if(!t||t.clientX<r.left-8||t.clientX>r.right+8||t.clientY<r.top-8||t.clientY>r.bottom+8)return;
    e.preventDefault();c.b.click()},{passive:false});
})();
function navTap(sel,fn){
  const el=$(sel);if(!el)return;let down=false;
  el.onclick=()=>fn();
  el.addEventListener('touchstart',()=>{down=true},{passive:true});
  el.addEventListener('touchcancel',()=>{down=false});
  el.addEventListener('touchend',e=>{if(!down)return;down=false;const t=e.changedTouches[0],r=el.getBoundingClientRect();
    if(!t||t.clientX<r.left-8||t.clientX>r.right+8||t.clientY<r.top-8||t.clientY>r.bottom+8)return;e.preventDefault();fn()},{passive:false});
}
navTap('#frX',frClose);navTap('#lbX',lbClose);navTap('#bBack',()=>{if(RSEL&&RSEL.on){duelLeave();duelOpen()}else if(SELSKY){showHome();skyOpen('home')}else showHome()});navTap('#bSetC',closeSet);   // leaving a room returns to the online lobby
navTap('#dX',()=>{if(DU.ws){duelLeave()}else{mpRestore();$('#duel').classList.add('hidden');showHome()}});
addEventListener('resize',layout);
if(window.visualViewport)visualViewport.addEventListener('resize',layout);
document.addEventListener('fullscreenchange',()=>setTimeout(layout,100));
document.addEventListener('webkitfullscreenchange',()=>setTimeout(layout,100));
addEventListener('orientationchange',()=>{setTimeout(layout,200);setTimeout(vpCheck,350);setTimeout(()=>{vpCheck();layout()},1200)});
addEventListener('pageshow',()=>{vpCheck();layout()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(()=>{vpCheck();layout()},150)});
for(const t of[300,1000,2500])setTimeout(()=>{vpCheck();layout()},t);   // a turn during launch can land after the first layout
if(!unlocked(si))si=0;
for(const f of[layout,buildChips,hud,audioStatus,recRender]){try{f()}catch(e){showErr(e)}}   // one failing step must not stop start-up
if(APP){$('#bFs').style.display='none';
  setTimeout(()=>{if(!document.hidden&&st==='home'){try{initAudio()}catch(e){}}},400)}   // the app web view may play without a tap: menu music starts on its own
else if('serviceWorker' in navigator&&location.protocol==='https:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));hudShow(false);$('#fsHint').style.display=(!(DE.requestFullscreen||DE.webkitRequestFullscreen)&&!standalone)?'block':'none';
requestAnimationFrame(frame);
{const boot2=()=>{const nb=netBoot().catch(()=>{});if(ME)lkBoot();else nb.then(lkBoot);try{lvBoot()}catch(e){showErr(e)}};if(APP)kcInit().then(boot2);else boot2()}   // in the app the network start waits for the Keychain read (it decides which key every request carries)
// a language chosen in the settings loaded the page again: back to the settings, where the player was (not when a room or friend link is waiting).
// The audio has not started yet (menuWake starts it on the first touch): once it has, the panel is filled in again, for the delay it could not show.
try{if(sessionStorage.getItem('ppl-reopen')){sessionStorage.removeItem('ppl-reopen');if(st==='home'&&!DU.pend&&!FD.pend){syncSet();$('#home').classList.add('hidden');$('#set').classList.remove('hidden');
  const E=['pointerup','click'],up=()=>{if(!AC)return;syncSet();for(const t of E)$('#set').removeEventListener(t,up,true)};for(const t of E)$('#set').addEventListener(t,up,true)}}}catch(e){}
{const e=$('#tkJ');if(e)e.hidden=!isJP()}   // the Japanese law notice link in the settings
try{PPLI18N.back()}catch(e){}   // the page stayed hidden until now (i18n.js), so the home screen never shows for a moment before the settings
// hooks for shop.js (shop, collection, trial run); the game itself never depends on it
window.PPLG={intentBusy:()=>pushBusy()||!!(RSEL&&RSEL.on)||!!(DU&&DU.ws),needNick,needAgree,payBusy:busy,consentTxt,nmLoad,get NM(){return NM},lvFrom:o=>lvFrom(o),lvLoad:f=>lvLoad(f),api,apiPk:(p,b,ms)=>api(p,Object.assign({pk:pkey()},b),ms),APP,PF,SET,saveSet,lsGet,lsSet,toast,initAudio,esc,get ME(){return ME},showHome,back:lvBack,seen:lvSeen,get lvRet(){return LVRET},set lvRet(v){LVRET=!!v},get navRet(){return NAVRET},set navRet(v){NAVRET=v},isJP,onTryEnd:null,onMe:null,roomSend(o){if(DU.joined)dsend(o)},busy:()=>st==='play'||st==='ready'||st==='over'||st==='done'||mode==='duel',
  lvLight:()=>lvLight(),lvPassTxt:()=>lvPassTxt(LV.st),LI,
  cover:()=>busyNow()||st==='over'||st==='done'||['#end','#lvup','#fcl','#sky','#shop','#shDlg','#agDlg','#cfDlg','#chv','#pause'].some(q=>{const e=$(q);return e&&!e.classList.contains('hidden')}),   // screens the achievement notice must not sit on top of (U-05): it waits
  startTry(tr){if(!COS)return;initAudio();trySong=-1;tryKeep={si,di};COS.state.trial=tr||null;COS.bump();mode='try';startRun(0)}};
const PBT_ON=!APP&&/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);   // the preview-test hooks (__pb.T) exist only on a local host, never in the store app (its pages are served as capacitor://localhost); any call marks this page load's runs as off the leaderboard
const PBT=o=>{for(const k of Object.keys(o)){const f=o[k];o[k]=(...a)=>{TAINT=true;if(RUN)RUN.ok=false;return f(...a)}}return o};
window.__pb={get tut(){return tutHold?{k:tutHold.k,btn:tutHold.btn,ok:tutHold.k10ok,ring:tutHold.k10ring,d:tutHold.k10d,box:tutHold.box,pl:tutHold.pl,halo:tutHold.halo,wp:tutHold.wp,lp:tutHold.lp,b:tutHold.b&&{x:tutHold.b.x,y:tutHold.b.y}}:null},get S(){const Gn=st==='play'?G():0;return{st,resolved,n:tg.length,score,combo,balls:balls.map(b=>({x:b.x,y:b.y,v:b.v,ti:b.ti,win:b.win?b.win.edge:-1,depth:b.win?b.win.depth:-1e9,dtT:b.ti>=0?tT(b.ti)-Gn:9,lead:LEAD(b.v)})),F:{...FR},HR:HRe(),BR,nb,tiers:tierCount.slice(),cents:lastCents,cp:cp.ti,G:Gn,useAC,life,mode,paused,resumeCD,lat:latS(),D:D&&D.n}},tg:()=>tg.map(t=>t.t),pv:()=>({key:PV.s&&PV.s.key,i:PV.i,n:PV.n&&PV.n.length,g:PV.g?+PV.g.gain.value.toFixed(3):null,home:HM.on,ac:AC&&AC.state}),pause:pauseGame,resume:resumeGame,shareImg,STARS,il:()=>instLoad,gaps:()=>{const r=[];for(const it of items)for(const o of bumps)r.push(Math.hypot(it.x-o.x,it.y-o.y)-itemGap(o.Rm));return r},
  T:PBT_ON?PBT({arcTxt(x,y){arcTxt(x,y)},mlSet(v,up){mlSet(v,up)},setTs(v){ts=v},setSong(i){si=i},skyRes(k,d,ok){const j=SONGS.findIndex(x=>x.key===k);if(j<0)return null;mode='normal';si=j;song=SONGS[si];di=d;D=DIFFS[d];score=1000;tierCount=[tg.length||10,0,0,0];missCount=0;st='done';showResult(ok,'');const r=$('#rsky');return r.hidden?'':r.textContent},rock(x,y,Rm){bumps.push({x,y,Rm,age:1,life:999})},clearRocks(){bumps.length=0},setLife(n){life=n;hud()},runAll:()=>RUN&&RUN.log.slice(),arc:()=>({c:!!arcC,arcs:balls.map(b=>b.arc?{A:b.arc.A,W:b.arc.W,u:b.arc.u,dodged:b.arc.dodged,prev:b.arc.prev}:null),score,fl:floats.map(f=>f.text),ev:evq.slice(),n:lsGet('ppl-arc-n'),last:arcLast}),setResolved(n){resolved=n},onFrame(f){pbF=f},err(v){pbE=v},arcGo(dy,ms){const c=arcC;if(!c)return false;arcC=null;arcStart(c,dy,ms||16);return true},hit(x,y){tap(x,y,{isTrusted:true,pointerId:1})},res(ok,msg){st=ok?'done':'over';showResult(ok,msg||'')},run:()=>RUN&&RUN.log.slice(0,12),wn(n){DU.wn=n},duelFake(n,secs,song,dif){DU.players=[];for(let k=0;k<n;k++)DU.players.push({i:k,name:'P'+k});DU.you=0;DU.aiS={};DU.shS={};duelStart({seed:1,at:duelNow()+secs*1000,song:song|0,di:dif|0});DU.n=n;return mode+' '+st}}):undefined};   // duelFake: puts the race count-in on screen without a server (layout checks)   // T: hooks for the preview tests of star arc / practice / first clear
})();
