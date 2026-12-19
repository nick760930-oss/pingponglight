/* PingPongLight in-app purchases (iOS app only): a thin bridge between shop.js and the native StoreKit 2 plugin (app/ios/App/App/PPLIAPPlugin.swift).
   Flow: native buy -> signed transaction (JWS) -> POST /iap/verify -> only when the server recorded it (granted/dup/moved/taken/revoked)
   the transaction is finished. A bad answer or no network leaves it unfinished: it comes back through unfinished() / the "tx" event next time.
   window.PPLIAP = { ready, reload(), has(pid), price(pid), buy(pid), restore() } (shop.js, "iap" mode). The web version never loads this (G.APP is false). */
(function(){
'use strict';
const G=window.PPLG,C=window.PPLC;if(!G||!C||!G.APP)return;
const cap=window.Capacitor;
const call=(m,o)=>cap&&cap.nativePromise?cap.nativePromise('PPLIAP',m,o||{}):Promise.reject(new Error('no bridge'));
const DONE=new Set(['granted','dup','moved','taken','revoked','sbxcap']);   // the server has dealt with it: safe to finish. 'sbxcap' (a Sandbox account over its test cap) gives nothing and never will: finish it, with its own message in buy()
const PERM=new Set(['bundle','product','tx','env','type','format','payload']);   // refusal reasons that can never get better by sending again: only these count towards MAX_BAD (certificate-chain / input / unknown reasons may be a temporary server-side problem and never end a paid transaction)
const MAX_BAD=5;                                                  // a transaction the server answers 'bad' (a permanent refusal) is sent at most this many times in all, then finished so it stops coming back
const BATCH=16,LIMIT=80000;                                                   // the server takes at most 16 transactions per call
const inflight=new Map();                                          // txid -> Promise of its outcome, while it is being verified

// light (level system): three consumable bottles and the monthly pass (a Non-Renewing Subscription since 1.1: it can be restored, see restore()). The game's level page (game.js) buys them through the same buy();
// the server's answer carries the new light, which is handed to game.js (PPLG.lvFrom) at once
const LIGHT=['com.nocticat.pingponglight.light.s','com.nocticat.pingponglight.light.m','com.nocticat.pingponglight.light.l','com.nocticat.pingponglight.pass.month','com.nocticat.pingponglight.rename'];   // v67: the rename card (consumable) is listed with them so its store price is loaded
const pids=()=>C.items.filter(i=>i.pid).map(i=>i.pid).concat(LIGHT);
const lvFrom=st=>{try{if(st&&typeof G.lvFrom==='function')G.lvFrom(st)}catch(e){}};
// Prices (v1.1, faster first opening): the store is asked in two calls at the same time, the products on the first shop page and the light/rename/full ones first,
// each answer is drawn as soon as it arrives, the last known prices are kept on the phone (shown at once next time; the store's answer replaces them), and a failed answer is asked again by itself.
let cache={};try{cache=JSON.parse(localStorage.getItem('ppl-iapp')||'{}')||{}}catch(e){cache={}}
const prod=new Map(),asked=new Set();                              // prod: pid -> displayPrice from the store; asked: the products a store answer has covered (only those can be called "not on sale")
const first=()=>C.items.filter(i=>i.pid&&(i.id==='full'||i.cat==='theme')).map(i=>i.pid).concat(LIGHT);
const paint=()=>{const S=window.PPLSHOP;if(S&&typeof S.render==='function')S.render()};
async function askBatch(ids){
  try{
    const r=await call('products',{ids}),got=new Set();
    for(const p of (r&&r.products)||[])if(p&&typeof p.id==='string'){const v=typeof p.displayPrice==='string'?p.displayPrice:'';prod.set(p.id,v);got.add(p.id);if(v)cache[p.id]=v}
    for(const id of ids){asked.add(id);if(!got.has(id))prod.delete(id)}
    try{localStorage.setItem('ppl-iapp',JSON.stringify(cache))}catch(e){}
    paint();return true;
  }catch(e){return false}
}
let tries=0;
async function loadProducts(){
  const all=[...new Set(pids())],pri=[...new Set(first())],rest=all.filter(x=>!pri.includes(x));
  const res=await Promise.all([askBatch(pri),rest.length?askBatch(rest):Promise.resolve(true)]);
  if(res[0]&&res[1]){tries=0;return}
  if(tries++<3)setTimeout(()=>{reload()},tries*3000);   // a failed first answer is asked again in the background (3 s, 6 s, 9 s); the shop also asks when it opens
}

// Cut a list of transactions into batches the server accepts: at most 16 each and well under its body limit (90000 characters)
function chunks(list){
  const out=[];let cur=[],len=0;
  for(const j of list){const l=j.length+3;if(cur.length&&(cur.length>=BATCH||len+l>=LIMIT)){out.push(cur);cur=[];len=0}cur.push(j);len+=l}
  if(cur.length)out.push(cur);return out;
}
// POST the transactions to /iap/verify. -> { results, state } or { fail: <the server's answer>, results } when a call failed
async function verify(jws){
  const results=[];let state=null;
  for(const part of chunks(jws)){
    const r=await G.apiPk('/iap/verify',{jws:part},15000);
    if(!r||r.error||r._s>=400||!Array.isArray(r.results))return{fail:r||{error:'net'},results,state};
    for(const x of r.results)results.push(x);
    if(r.state){state=r.state;lvFrom(state)}
  }
  return{results,state};
}
async function fin(txid){try{await call('finish',{txid})}catch(e){}}
// how many times a transaction got a 'bad' answer (kept on the phone, by transaction id; the oldest entries are dropped)
function badCount(txid,add){
  let m={};try{m=JSON.parse(localStorage.getItem('ppl-iapbad')||'{}')||{}}catch(e){m={}}
  if(add){m[txid]=(m[txid]|0)+1;const k=Object.keys(m);if(k.length>50)for(const x of k.slice(0,k.length-50))delete m[x];try{localStorage.setItem('ppl-iapbad',JSON.stringify(m))}catch(e){}}
  return m[txid]|0;
}

// Verify [{jws, txid}] and finish the ones the server accepted. -> one { r: the server's result | null, fail: the failed answer | null, state } per item, in order.
// A transaction already being verified (buy and unfinished/"tx" can meet) is not sent twice: the second caller waits for the first one's outcome.
async function processItems(items){
  const out=new Array(items.length),mine=[],waits=[];
  items.forEach((x,i)=>{
    if(!x||typeof x.jws!=='string'||!x.jws){out[i]={r:null,fail:{error:'bad'},state:null};return}
    const p=inflight.get(x.txid);
    if(p)waits.push(p.then(o=>{out[i]=o}));else mine.push(i);
  });
  if(mine.length){
    const run=verify(mine.map(i=>items[i].jws)).catch(()=>({fail:{error:'net'},results:[],state:null}));
    for(const [k,i] of mine.entries()){
      const txid=items[i].txid;
      const p=run.then(v=>({r:v.results[k]||null,fail:v.results[k]?null:(v.fail||{error:'net'}),state:v.state}));   // results are in the order sent
      inflight.set(txid,p);
      waits.push(p.then(o=>{out[i]=o;if(o.r&&DONE.has(o.r.status))fin(txid);else if(o.r&&o.r.status==='bad'&&PERM.has(o.r.err)&&badCount(txid,true)>=MAX_BAD)fin(txid)}).then(()=>{inflight.delete(txid)}));
    }
  }
  await Promise.all(waits);
  return out;
}
function resync(){
  const S=window.PPLSHOP;if(!S||typeof S.sync!=='function')return;
  S.sync().then(()=>{if(typeof S.render==='function')S.render()}).catch(()=>{});
  try{if(typeof G.lvLoad==='function')G.lvLoad(true)}catch(e){}   // a renewed pass or a bottle arrived: the light total is read again
}

// Retrying: a 400 (bad request, no nickname) or 413 never gets better by repeating (no nickname: G.onMe runs it again later);
// other failures (no network, 429, 5xx, 'off') are retried with a growing wait: 1, 2, 4 ... up to 30 minutes
let retryT=0,retryMs=60000,running=false;
function failed(f){
  if(!f)return;
  if(f._s===400||f._s===413)return;
  clearTimeout(retryT);retryT=setTimeout(processUnfinished,retryMs);retryMs=Math.min(retryMs*2,1800000);
}
async function processUnfinished(){
  if(!G.ME||running)return;   // the server needs a nickname to know the player: they are kept until one exists (G.onMe below)
  running=true;
  try{
    let items=[];
    try{const r=await call('unfinished',{});items=(r&&r.items)||[]}catch(e){return}
    if(!items.length)return;
    const out=await processItems(items.map(x=>({jws:x.jws,txid:String(x.txid)})));
    const bad=out.find(o=>o.fail);
    if(bad)failed(bad.fail);else retryMs=60000;
    if(out.some(o=>o.r&&DONE.has(o.r.status)))resync();
  }finally{running=false}
}
function onTx(d){   // a purchase that finished outside the app (Ask to Buy approved, another device)
  if(!d||typeof d.jws!=='string'||!G.ME)return;
  processItems([{jws:d.jws,txid:String(d.txid)}]).then(out=>{const o=out[0];if(o.fail)failed(o.fail);else{retryMs=60000;resync()}}).catch(()=>{});
}

// -> { ok, paid, ... }: paid = the native payment went through (whatever the server says next: the shop must then never suggest paying again)
async function buy(pid){
  if(!G.ME)return{ok:false,noname:true};
  let r;try{r=await call('buy',{id:pid})}catch(e){return{ok:false,error:'native'}}
  if(!r||r.status==='cancelled')return{ok:false,cancelled:true};
  if(r.status==='pending')return{ok:false,pending:true};
  if(r.status!=='success'||typeof r.jws!=='string')return{ok:false,error:'native'};
  const o=(await processItems([{jws:r.jws,txid:String(r.txid)}]))[0];
  if(o.fail){failed(o.fail);return Object.assign({},o.fail,{ok:false,paid:true,unverified:true})}   // paid but not recorded yet: it stays unfinished and is sent again
  if(o.r&&o.r.status==='sbxcap')return{ok:false,paid:true,sbxcap:true,error:'sbxcap',results:[o.r],state:o.state};   // Sandbox account over its test cap: finished, nothing given (the page shows its own message)
  if(!DONE.has(o.r&&o.r.status))return{ok:false,paid:true,bad:true,error:'bad',results:[o.r],state:o.state};
  return{ok:true,paid:true,results:[o.r],state:o.state};
}
async function restore(){
  if(!G.ME)return{ok:false,noname:true};
  // sync:true = the user asked for it: the native side first runs AppStore.sync() (it may ask for the Apple ID password; cancelling it answers cancelled)
  let jws=[],syncFailed=false;try{const r=await call('entitlements',{sync:true});if(r&&r.cancelled)return{ok:false,cancelled:true};jws=(r&&r.jws)||[];syncFailed=!!(r&&r.syncFailed)}catch(e){return{ok:false,error:'native'}}
  if(!jws.length)return syncFailed?{ok:false,error:'sync'}:{ok:true,results:[]};   // nothing found AND the sync did not work (no network): not "nothing to restore" 
  const v=await verify(jws);
  if(v.fail)return Object.assign({},v.fail,{ok:false});   // e.g. { error: 'off' }
  return{ok:true,results:v.results,state:v.state};
}

let loading=null;
function reload(ms){if(!loading)loading=loadProducts().then(()=>{loading=null},()=>{loading=null});return Promise.race([loading.then(()=>true),new Promise(r=>setTimeout(()=>{loading=null;r(false)},ms||10000))])}   // resolves true when the store answered, false after 10 s (a hung request is dropped so the next reload starts a new one)   // one request at a time
const ready=reload();
window.PPLIAP={ready,reload,
  has:pid=>asked.has(pid)?prod.has(pid):null,   // false only when the store answered and the product is not in it
  price:pid=>prod.get(pid)||cache[pid]||'',   // the store's text; before its first answer of this run, the last one it gave
  buy,restore};

try{if(cap&&cap.addListener)cap.addListener('PPLIAP','tx',onTx);else if(cap&&cap.Plugins&&cap.Plugins.PPLIAP&&cap.Plugins.PPLIAP.addListener)cap.Plugins.PPLIAP.addListener('tx',onTx)}catch(e){}
// promoted in-app purchase (1.1.3): the player tapped the product on the App Store page (iOS 16.4+, PurchaseIntent). The native side keeps the event
// until this listener is there (cold start). The purchase goes through the shop's normal path: nickname and consent first, then the store, then the server check.
let intentPid=null,intentTries=0;
function onIntent(d){const pid=d&&d.id;if(typeof pid!=='string')return;intentPid=pid;intentTries=0;ready.then(intentGo,intentGo)}
function intentGo(){
  if(!intentPid)return;const S=window.PPLSHOP;
  if(!S||!S.KNOWN||S.mode()!=='iap'||typeof S.buy!=='function'){if(++intentTries<40)setTimeout(intentGo,500);else intentPid=null;return}   // the shop is not ready yet: wait up to 20 s
  if(typeof G.intentBusy==='function'&&G.intentBusy()){setTimeout(intentGo,1000);return}   // a run, a room, a duel, the tutorial or a result screen: the purchase waits until the player is back (nothing is lost)
  const pid=intentPid;intentPid=null;
  const it=(C.items||[]).find(x=>x.pid===pid&&x.how==='buy');const T=window.TX||(x=>x);
  if(!it){G.toast(T('此品項尚未開放'));return}
  try{if(typeof G.showHome==='function')G.showHome()}catch(e){}   // from any other screen (sky, star cards, settings): the shop opens on top, as from the home screen
  const single=['orb','trail','hit','frame','bg'],vis=['plate','avatar','title'];   // single items live under a sub tab: open the one the item is in
  let tab=it.cat;try{if(single.includes(it.cat)){S.UI.sub.single=it.cat;tab='single'}else if(vis.includes(it.cat)){S.UI.sub.vis=it.cat;tab='vis'}}catch(e){}
  try{S.openCat(tab)}catch(e){}
  if(C.state&&C.state.own&&C.state.own.has(it.id)){G.toast(it.id==='full'?T('您已擁有完整版。'):T('已擁有'));return}
  S.buy(it)}
try{if(cap&&cap.addListener)cap.addListener('PPLIAP','intent',onIntent);else if(cap&&cap.Plugins&&cap.Plugins.PPLIAP&&cap.Plugins.PPLIAP.addListener)cap.Plugins.PPLIAP.addListener('intent',onIntent)}catch(e){}
const prevMe=G.onMe;
G.onMe=()=>{if(typeof prevMe==='function')prevMe();processUnfinished()};
ready.then(()=>{processUnfinished();const S=window.PPLSHOP;if(S&&S.render&&document.querySelector('#shop')&&!document.querySelector('#shop').classList.contains('hidden'))S.render()});
})();
