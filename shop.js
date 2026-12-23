/* PingPongLight shop and collection (docs/shop-spec.md, docs/design/shop-mockup.html).
   cosmetics.js owns the catalogue and the draw code; game.js draws with what is equipped (PPLC.look()).
   This file owns: what the player owns / has equipped (localStorage, synced with the server), the shop and collection screens,
   the "try one song" button and the purchase buttons per SHOP_MODE:
     iap  = the iOS app (StoreKit through window.PPLIAP, written separately)
     test = the free web test period (the button just says 取得)
     web  = the released web version: the shop only explains that purchases are in the app (mockup B)
   Server (reused game.js api() and the player's key): POST /shop/state {pk}, /shop/claim {pk,item}, /shop/equip {pk,slot,item}.
   Without a server answer everything falls back to localStorage. */
(function(){
'use strict';
const G=window.PPLG,C=window.PPLC;if(!G||!C)return;
const $=s=>document.querySelector(s),LS='ppl-shop-';
const VIS=['avatar','plate','title'];                       // the equipment other players see: kept on the server
const LOOK=['orb','trail','hit','frame','bg'];
let MODE=G.APP?'iap':(G.lsGet(LS+'mode')||(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)?'test':'web'));
let MODE_KNOWN=!!G.APP||!!G.lsGet(LS+'mode')||/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);   // the web mode is certain only when the server said it, it was stored, or this is a local test host
let SRV=false;                                              // the server answered the last /shop/state for this player
let serverOwned=new Set();

// ---------------------------------------------------------------- persistence
const jget=(k,d)=>{try{const v=JSON.parse(G.lsGet(LS+k)||'null');return v==null?d:v}catch(e){return d}};
function save(){
  const S=C.state;
  G.lsSet(LS+'own',JSON.stringify([...S.own].filter(id=>C.byId[id]&&C.byId[id].how!=='default')));
  G.lsSet(LS+'eq',JSON.stringify(S.eq));G.lsSet(LS+'keep',JSON.stringify(S.keep));G.lsSet(LS+'themecol',JSON.stringify(S.themeCol||''));
}
(function load(){
  const S=C.state;
  for(const id of jget('own',[]))if(typeof id==='string'&&C.byId[id])S.own.add(id);
  const eq=jget('eq',{});
  for(const slot of C.slots){const id=eq&&eq[slot];if(typeof id==='string'&&(id===''&&slot==='title'||C.byId[id]&&C.byId[id].cat===slot))S.eq[slot]=id}
  const kp=jget('keep',{});for(const id in kp)if(C.byId[id])S.keep[id]=1;
  const tc=jget('themecol','');S.themeCol=typeof tc==='string'&&C.byId[tc]&&C.byId[tc].cat==='theme'?tc:'';
  C.bump();
})();
// an equipped item must be owned (a theme counts as owned when its bundle is): otherwise back to the default
function sanitize(){
  const S=C.state;let ch=false;
  for(const slot of C.slots){const id=S.eq[slot];if(id&&!S.own.has(id)){S.eq[slot]=C.defaults[slot];ch=true}}
  if(S.themeCol&&!S.own.has(S.themeCol)){S.themeCol='';ch=true}
  if(ch)C.bump();
}

// ---------------------------------------------------------------- server
// A failed or empty answer (error, HTTP 4xx/5xx, no owned list, no nickname yet) never touches what is stored on this device:
// ownership and equipment stay as they are and nothing is written back to localStorage. Only a real owned list replaces the local copy.
let NONAME=false;                                           // the server does not know this player (no nickname yet): everything stays local
let busyT=0;                                                // a 429 from the server: no requests before this time
const goodOwned=r=>!!r&&!r.error&&!(r._s>=400)&&Array.isArray(r.owned);
const claimQ={run:false,timer:0,bad:new Set()};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// local-only claims (taken in the test period without a server or a nickname) that the server does not have yet
const pendingClaims=()=>{
  const l=[...C.state.own].filter(id=>{const it=C.byId[id];return it&&it.how==='buy'&&it.cat!=='sponsor'&&!serverOwned.has(id)&&!claimQ.bad.has(id)});
  const covered=new Set();for(const id of l){const it=C.byId[id];if(it.cat==='theme')for(const p of it.parts||[])covered.add(p)}   // a theme brings its own parts
  return l.filter(id=>!covered.has(id))};
// sends them one by one at least 2.5 s apart (the server allows 30 requests a minute for the whole shop); a 429 stops the queue and tries again later
async function claimPending(){
  if(claimQ.run||MODE!=='test'||!SRV||NONAME)return;
  claimQ.run=true;clearTimeout(claimQ.timer);
  try{
    for(const id of pendingClaims()){
      if(MODE!=='test'||!SRV||NONAME)break;
      const wait=busyT-Date.now();if(wait>0){claimQ.timer=setTimeout(claimPending,wait+500);break}
      const c=await G.apiPk('/shop/claim',{item:id},6000);
      if(c&&(c._s===429||c.error==='slow')){busyT=Date.now()+65000;claimQ.timer=setTimeout(claimPending,65500);break}
      if(c&&c.ok&&c.state&&Array.isArray(c.state.owned)){for(const x of c.state.owned)if(C.byId[x])serverOwned.add(x)}
      else if(c&&c._s===403){break}                           // not in the test period any more
      else if(c&&c.error==='noname'){NONAME=true;break}
      else if(c&&c._s===400)claimQ.bad.add(id);               // the server refuses this item: stop asking
      else break;                                             // a network error: the next sync tries again
      await sleep(2500);
    }
  }finally{claimQ.run=false}
  pushEquipAll()
}
// the three slots others can see: a choice made while the server was out of reach goes up once the items are on the server
function pushEquipAll(){
  if(!SRV||NONAME||!srvEq)return;
  for(const slot of VIS){const id=C.state.eq[slot];if(id&&id!==C.defaults[slot]&&srvEq[slot]!==id&&(serverOwned.has(id)||C.byId[id].how==='default'))pushEquip(slot,id)}
}
let srvEq=null;
// 1.1.6: nothing is charged twice (server/src/sets.js). n: singles the player may choose for free; s: singles bought or chosen; c: everything a purchase covers. Only the server's answer fills it
const SET_AT=3,PK={n:0,s:new Set(),c:new Set()};
function pkTake(r){const p=r&&r.pick&&typeof r.pick==='object'?r.pick:{},ids=a=>new Set((Array.isArray(a)?a:[]).filter(id=>typeof id==='string'&&C.byId[id]));PK.n=Number.isInteger(p.n)&&p.n>0?Math.min(p.n,99):0;PK.s=ids(p.s);PK.c=ids(p.c)}
const canPick=it=>MODE==='iap'&&PK.n>0&&!!it&&it.how==='buy'&&!['theme','full','sponsor'].includes(it.cat)&&!C.state.own.has(it.id);
// a good /shop/state or /ach/sync answer: take what the server says
function applyServer(r){
  const S=C.state;
  SRV=true;NONAME=false;serverOwned=new Set(r.owned.filter(id=>typeof id==='string'&&C.byId[id]));
  const keep=MODE==='test'?[...S.own].filter(id=>C.byId[id]&&C.byId[id].how==='buy'&&C.byId[id].cat!=='sponsor'&&!serverOwned.has(id)):[];   // test period: what was taken here stays until it is on the server
  S.own=new Set([...C.items.filter(i=>i.how==='default').map(i=>i.id),...serverOwned,...keep]);
  if('pick' in r||Array.isArray(r.ach)&&'mode' in r)pkTake(r);   // /shop/state (and the answers that carry it); an /ach/sync answer has no pick and changes nothing
  srvEq={};
  if(r.equip&&typeof r.equip==='object')for(const slot of VIS){const v=r.equip[slot],sv=typeof v==='string'&&v&&C.byId[v]&&C.byId[v].cat===slot?v:C.defaults[slot];srvEq[slot]=sv;
    const mine=S.eq[slot];if(sv===C.defaults[slot]&&mine&&mine!==sv&&S.own.has(mine))continue;   // a local choice the server has not heard about yet
    S.eq[slot]=sv}
  sanitize();C.bump();save();
  if(window.PPLA&&Array.isArray(r.ach))window.PPLA.setServer(r);
}
// the 30% lock in game.js depends on the mode and on owning the full version: tell it when either changes
let lockKey='';
let MODE_TRIED=false;   // a /shop/state request has been answered or has failed at least once
const modeState=()=>MODE_KNOWN?'known':MODE_TRIED?'fail':'wait';   // 'wait': still asking; 'fail': asked and no usable answer (offline), the 30% lock cannot be decided
const lockOn=()=>MODE!=='test'&&MODE_KNOWN;   // the 30% lock: never on while the mode is unknown (first visit, offline)
function lockCheck(){const k=lockOn()+'|'+C.state.own.has('full');if(k!==lockKey){const first=lockKey==='';lockKey=k;if(!first)window.dispatchEvent(new Event('ppl-full'))}}
async function sync(){try{return await sync0()}finally{lockCheck();window.dispatchEvent(new Event('ppl-mode'))}}   // ppl-mode: the answer (or the failure) is in: a challenge card waiting for the mode updates its button
async function sync0(){
  if(busyT>Date.now()){MODE_TRIED=true;return null}   // slowed down (429): counts as no usable answer, not as still asking
  let r;try{r=await G.apiPk('/shop/state',{},6000)}catch(e){r=null}
  if(r&&(r._s===429||r.error==='slow')){busyT=Date.now()+65000}
  MODE_TRIED=true;
  if(r&&r._s>0&&typeof r.mode==='string'&&!G.APP&&(r.mode==='test'||r.mode==='web')){MODE=r.mode;MODE_KNOWN=true;G.lsSet(LS+'mode',MODE)}
  if(!G.ME){NONAME=true;SRV=false;return r}                   // no nickname: only the mode is taken from the server; what is owned stays local (the server needs a nickname to know the player)
  if(r&&(r.noname===true||r.error==='noname')){NONAME=true;SRV=false;return r}
  if(goodOwned(r)){applyServer(r);pushEquipAll();claimPending()}
  else SRV=false;                                           // no usable answer: the local copy stays untouched
  return r;
}
// the three slots others can see are also stored on the server (best effort: a failure keeps the local choice)
function pushEquip(slot,id){if(SRV&&!NONAME&&VIS.includes(slot)){if(srvEq)srvEq[slot]=id||C.defaults[slot];G.apiPk('/shop/equip',{slot,item:id||''},6000).then(()=>cosPing()).catch(()=>{})}}
// tell the room (when connected to one) that the look changed: the server reads it again and shows it to the others
let pingT=0;
let lastCos=0;
function cosPing(){clearTimeout(pingT);const wait=Math.max(700,lastCos+3200-Date.now());pingT=setTimeout(()=>{lastCos=Date.now();if(G.roomSend)G.roomSend({t:'cos'})},wait)}   // the server accepts one per 3 s per connection and drops the rest: trailing throttle

// ---------------------------------------------------------------- acquiring
async function claim(it){   // test period: free
  const S=C.state,ids=C.grants(it);
  if(SRV&&!NONAME){const r=await G.apiPk('/shop/claim',{item:it.id},6000);
    if(r&&r.ok&&r.state&&Array.isArray(r.state.owned)){serverOwned=new Set(r.state.owned.filter(id=>C.byId[id]));for(const id of serverOwned)S.own.add(id);for(const id of ids)S.own.add(id);save();return true}
    if(r&&(r._s===429||r.error==='slow')){busyT=Date.now()+65000;clearTimeout(claimQ.timer);claimQ.timer=setTimeout(claimPending,66000)}   // kept on this device, sent up a little later
    else if(r&&r.error==='noname')NONAME=true;
    else if(r&&(r._s===403||r._s===400)){G.toast(TX('目前無法取得，請稍後再試'));return false}}
  for(const id of ids)S.own.add(id);save();return true   // no server (or no account yet): owned on this device; sent up when a nickname exists
}
// v68: one purchase at a time (BUY.on: the buttons are off and the page is covered by a "working" ring while the store and the server answer)
const BUY={on:false};
// nickname first (none: the nickname dialog opens and this goes on after it), then the consent box, then fn; the same for the rename card
function gate(fn){G.needNick(()=>G.needAgree(fn))}
function priceRetry(){   // v68: asks the store for the prices again (a failed first call must not block buying for the whole session); resolves when the answer is in
  const P=window.PPLIAP;if(!P||typeof P.reload!=='function')return Promise.resolve();
  G.payBusy(true);return P.reload(10000).catch(()=>false).then(()=>{G.payBusy(false);render()})}   // gives up after 10 s: the cover goes away and the caller shows its own "prices are loading" note
function buy(it){
  if(!it||it.how!=='buy')return Promise.resolve();   // only what is for sale: level rewards (lv:N), achievement items and defaults are never bought
  if(MODE==='test')return claim(it).then(ok=>{if(ok)done(it)});
  if(MODE==='iap'){
    if(BUY.on)return Promise.resolve();
    if(!window.PPLIAP||typeof window.PPLIAP.buy!=='function'){G.toast(TX('購買功能尚未就緒，請稍後再試'));return Promise.resolve()}
    if(unavail(it)){G.toast(TX('此品項尚未開放'));return Promise.resolve()}
    if(noPrice(it))return priceRetry().then(()=>{if(noPrice(it)){G.toast(TX('價格載入中，請稍後再試'));return}gate(()=>buyGo(it))});   // the first answer of the store never came: ask again now, then go on
    gate(()=>buyGo(it));return Promise.resolve()}
  webDialog();return Promise.resolve();
}
async function buyGo(it){
  if(BUY.on)return;BUY.on=true;G.payBusy(true);render();
  const own0=new Set(C.state.own),pk0=PK.n;let news=null;
  try{
    let r=null,err=false;
    try{r=await window.PPLIAP.buy(it.pid)}catch(e){err=true}
    if(r&&r.ok&&goodOwned(r.state)){applyServer(r.state);lockCheck()}   // the verify answer carries the owned list: use it even if the sync below is held back
    await sync();
    if(err||!r||r===false){G.toast(TX('購買未完成'));return}
    if(r.noname)G.toast(TX('請先設定暱稱再購買'));
    else if(r.sbxcap)G.toast(TX('測試帳號的購買已達上限，本次購買不會入帳。'))
    else if(r.paid&&!r.ok){G.toast(r.bad?TX('已付款但驗證失敗，請稍後點選「恢復購買」或與我們聯絡'):TX('已付款，購買紀錄稍後將自動補登，請勿重複購買'))}   // the money is spent: never suggest paying again
    else if(r.ok){
      const st=r.results&&r.results[0]&&r.results[0].status;
      if(st==='taken')G.toast(TX('此筆購買已於 24 小時內轉移，暫時無法再次轉移'));
      else if(st==='revoked')G.toast(TX('此筆購買已退款'));
      else news=()=>{if(it.id==='full'){if(shopOpen()&&isOwn(it))done(it)}else pkNews(it,own0,pk0)};
      }
    else if(r.error==='off')G.toast(TX('目前無法驗證購買，請稍後再試'));
    else if(r.pending)G.toast(TX('購買正等待核准，核准後將自動發放'));
    else if(!r.cancelled)G.toast(TX('購買未完成'));
  }finally{BUY.on=false;G.payBusy(false);render()}
  if(news)news();
}
// after a purchase that brought something extra: a finished theme, or singles to choose for free
function pkNews(it,own0,pk0){
  if(!shopOpen())return;
  const th=it.cat==='theme'?null:C.items.find(x=>x.cat==='theme'&&x.how==='buy'&&C.state.own.has(x.id)&&!own0.has(x.id));
  if(th)dlg(TX('✦ 已取得整套外觀'),TX('您已取得「{name}」的 {n} 件單件，整套外觀已免費開放。',{name:th.name,n:SET_AT}),[{t:TX('確定'),c:'pri'}],true);
  else if(PK.n>pk0)dlg(TX('✦ 可免費兌換單件外觀'),TX('本次購買包含您先前已購買的外觀，可免費兌換 {n} 件任選單件外觀。兌換沒有期限。',{n:PK.n-pk0}),[{t:TX('前往選擇'),c:'pri',fn:()=>{UI.cat='single';render();$('#shGrid').scrollTop=0}},{t:TX('稍後再選')}],true);
  return !!th}
function pickAsk(it){dlg(TX('免費兌換單件外觀'),TX('確定兌換「{name}」？兌換後無法更換。目前可兌換 {n} 件。',{name:it.name,n:PK.n}),[{t:TX('確定兌換'),c:'pri',fn:()=>pickGo(it)},{t:TX('取消')}])}
async function pickGo(it){
  if(BUY.on||!canPick(it))return;BUY.on=true;G.payBusy(true);render();
  let r=null;try{r=await G.apiPk('/shop/pick',{item:it.id},8000)}catch(e){r=null}
  BUY.on=false;G.payBusy(false);
  const own0=new Set(C.state.own);
  if(r&&r.ok&&goodOwned(r.state)){applyServer(r.state);lockCheck();render();if(!pkNews(it,own0,PK.n))G.toast(TX('已免費取得「{name}」。',{name:it.name}))}
  else{G.toast(r&&r.error==='none'?TX('目前沒有可兌換的件數。'):TX('目前無法取得，請稍後再試'));await sync().catch(()=>{});render()}
}
function done(it){
  if(it.id==='full'){dlg(TX('✦ 已解鎖完整版'),TX('感謝您的支持。完整版曲目已全部開放，可依任意順序遊玩。'),[{t:TX('確定'),c:'pri'}],true);window.dispatchEvent(new Event('ppl-full'))}

  render();
}
async function restore(){
  if(MODE==='iap'){
    if(!window.PPLIAP||typeof window.PPLIAP.restore!=='function'){G.toast(TX('恢復購買尚未就緒'));return}
    if(!G.ME){G.needNick(restore);return}   // v68: no nickname: the nickname dialog opens, then the restore goes on
    if(BUY.on)return;BUY.on=true;G.payBusy(true);
    try{const r=await window.PPLIAP.restore();
      if(r&&r.cancelled){BUY.on=false;G.payBusy(false);render();return}   // the player closed the Apple ID window: nothing to say. This return leaves the whole try, so the busy state is cleared here (the try/finally below is a separate block and does not run)
   // the server's answer: {error:'off'} when it cannot verify; a result's status 'moved' = it was bought by another player and now belongs to this one
      const res=r&&Array.isArray(r.results)?r.results:Array.isArray(r)?r:[];
      const n=st=>res.filter(x=>x&&x.status===st).length,good=n('granted')+n('dup')+n('moved');
      if(r&&r.noname)G.toast(TX('請先設定暱稱再恢復購買'));
      else if(r&&r.error==='off')G.toast(TX('目前無法驗證購買，請稍後再試'));
      else if(r&&r.error==='sync')G.toast(TX('目前無法連線至 App Store，請稍後再試'));
      else if(r&&r.ok===false)G.toast(TX('恢復購買未完成'));
      else{
        const m=[];
        const pm=res.find(x=>x&&x.status==='moved'&&x.product==='pass'),days=pm?Math.max(0,Math.floor(+pm.days||0)):0;
        if(good)m.push(pm&&days>0&&n('moved')===1?TX('已恢復朔望之光，剩餘 {n} 天',{n:days}):n('moved')?TX('已恢復購買（購買紀錄已轉移至此玩家）'):TX('已恢復購買'));
        if(n('taken'))m.push(TX('{n} 筆購買已於 24 小時內轉移，暫時無法恢復',{n:n('taken')}));
        if(n('bad'))m.push(TX('{n} 筆驗證失敗，請稍後再試或與我們聯絡',{n:n('bad')}));
        if(!m.length)m.push(res.length?TX('無可恢復的購買'):TX('查無可恢復的購買'));
        G.toast(m.join(TX('；')))}}catch(e){G.toast(TX('恢復購買未完成'))}
    try{await sync()}finally{BUY.on=false;G.payBusy(false)}render();return}
  if(MODE==='test'){G.toast(TX('測試期間所有外觀免費取得，無須恢復購買。'));return}
  webDialog();
}

// ---------------------------------------------------------------- equipping
function equip(slot,id){C.equipOne(slot,id);save();if(VIS.includes(slot))pushEquip(slot,id);else cosPing();if(window.PPLA)window.PPLA.ev('equip',{slot,id})}
function equipTheme(th){C.equipTheme(th);save();cosPing();if(window.PPLA)window.PPLA.ev('equip',{slot:'theme',id:th.id})}
function unequipTheme(){for(const s of LOOK)C.state.eq[s]=C.defaults[s];C.state.themeCol='';C.bump();save();cosPing()}
const isEq=it=>it.cat==='theme'?(C.state.themeCol===it.id||it.id==='theme.stars'&&!C.state.themeCol&&C.look().allDef):it.cat==='full'||it.cat==='sponsor'?false:C.state.eq[it.cat]===it.id;
const isOwn=it=>C.state.own.has(it.id);
function keepOn(it){   // "combo colour" switch: ON means the combo tier colours the item; off keeps the item's own colours
  if(it.cat==='theme')return !C.themePartIds(it).every(id=>C.keepOf(id));
  return !C.keepOf(it.id)}
function setCombo(it,on){
  if(it.cat==='theme')for(const id of C.themePartIds(it))C.setKeep(id,!on);else C.setKeep(it.id,!on);
  save()}
C.themePartIds=th=>(th.parts||[]).filter(id=>/^(orb|trail|hit)\./.test(id));

// ---------------------------------------------------------------- ui state
const SIDE=[['full',TX('完整版')],['theme',TX('主題套組')],['single',TX('單件外觀')],['vis',TX('名牌與頭像')],['emote',TX('對戰表情')],['share',TX('分享圖外框')],['rename',TX('改名卡')],['light',TX('光能')]];   // no sponsoring (decided 2026-11-16): the tab and the sponsor-only rewards are hidden
const SUBS={single:[['orb',TX('光球')],['trail',TX('尾跡')],['hit',TX('打擊特效')],['frame',TX('框線')],['bg',TX('背景')]],vis:[['plate',TX('名牌框')],['avatar',TX('頭像')],['title',TX('稱號')]]};
const UI={view:'shop',cat:'theme',sub:{single:'orb',vis:'plate'},sel:{}};
const catOf=()=>UI.cat==='single'||UI.cat==='vis'?UI.sub[UI.cat]:UI.cat;
const shopOpen=()=>!$('#shop').classList.contains('hidden');
const esc=C.esc;
// 類別：名稱 — when it has to wrap, it breaks after the colon (the colon stays on the first line) and the name moves down whole
const nmHTML=n=>{const m=/^([^：:]*[：:])\s*(.+)$/.exec(String(n));return m?'<span class="cxc">'+esc(m[1])+'</span>'+(/:$/.test(m[1])?' ':'<wbr>')+'<span class="cxb">'+esc(m[2])+'</span>':esc(n)};
const unavail=it=>MODE==='iap'&&!!it.pid&&!!window.PPLIAP&&typeof window.PPLIAP.has==='function'&&window.PPLIAP.has(it.pid)===false;   // not on sale in the App Store
const stPrice=it=>MODE==='iap'&&window.PPLIAP&&typeof window.PPLIAP.price==='function'&&window.PPLIAP.price(it.pid)||'';   // the store's own text (StoreKit displayPrice: the local currency); '' while the store has not answered
const priceTxt=it=>MODE==='test'?TX('免費'):esc(stPrice(it)||'—');   // v68: no price of ours is ever shown (it used to fall back to NT$): a dash and a button that is off until the store has answered. The store's text goes into innerHTML: escaped
const noPrice=it=>MODE==='iap'&&!stPrice(it);

function listFor(cat){
  let l=C.items.filter(i=>i.cat===cat&&(i.how!=='sponsor'||isOwn(i))&&(!i.retired||isOwn(i)));   // a retired title (no longer given by any achievement) is only listed for those who own it
  if(UI.view==='coll')l=l.filter(isOwn);
  if(cat==='title'||cat==='avatar'||cat==='plate')l=l.slice().sort((a,b)=>(isOwn(b)-isOwn(a)));
  return l}
function statusOf(it){   // [css class, text]
  if(isEq(it))return['eq',TX('使用中')];
  if(isOwn(it))return['own',TX('已擁有')];
  if(canPick(it))return['pay',TX('可免費兌換')];
  if(it.how==='buy')return['pay',priceTxt(it)];
  if(it.how==='sponsor')return['ach',TX('贊助取得')];
  if(it.how==='invite')return['ach',TX('邀請好友')];
  if(it.how.indexOf('ach:')===0)return['ach',TX('成就')];
  if(it.how.indexOf('lv:')===0)return['ach','Lv '+it.how.slice(3)];
  return['own',TX('預設')]}

// ---------------------------------------------------------------- render
function sideBtn(k,t){
  const full=k==='full'&&UI.view==='shop'&&!isOwn(C.byId.full)?'<em>'+priceTxt(C.byId.full)+'</em>':'';
  const wb=String(t).replace(/([一-鿿])(?=[゠-ヿ])/g,'$1<wbr>').replace(/・/g,'・<wbr>');   // ja: a label breaks between the kanji and the katakana, never inside a word (U-18)
  return '<button data-k="'+k+'" class="'+(UI.cat===k?'on':'')+'">'+wb+full+'</button>'}
function render(){
  if(!shopOpen())return;
  const coll=UI.view==='coll';
  $('#shT').textContent=coll?TX('收藏'):TX('商城');$('#shMy').textContent=coll?TX('商城'):TX('收藏');$('#shRes').hidden=coll;
  const side=SIDE.filter(([k])=>(!coll||(k!=='full'&&k!=='sponsor'&&k!=='rename'&&k!=='light'))&&((k!=='rename'&&k!=='light')||MODE==='iap'));   // the rename card is sold in the App only
  if(!side.some(([k])=>k===UI.cat))UI.cat='theme';
  $('#shSide').innerHTML=side.map(([k,t])=>sideBtn(k,t)).join('');
  const subs=SUBS[UI.cat];
  $('#shSub').hidden=!subs;$('#shSub').innerHTML=subs?subs.map(([k,t])=>'<button data-k="'+k+'" class="'+(UI.sub[UI.cat]===k?'on':'')+'">'+t+'</button>').join(''):'';
  grid();pview();
}
function cell(it){
  const [sc,st]=statusOf(it),cat=it.cat,sel=UI.sel[cat]===it.id;
  let vis;
  if(['theme','orb','trail','hit','frame','bg'].includes(cat)){vis='<img class="sw" alt="" src="'+C.thumb(thumbT(it),150,60,2)+'">'}
  else if(cat==='plate')vis='<div class="ctr">'+C.plateHTML(it.id,C.state.eq.avatar,TX('小光'),'',22)+'</div>';   // v71: a short sample name on the card (a long nickname ended in …); the detail panel shows the player's own
  else if(cat==='avatar')vis='<div class="ctr">'+C.avHTML(C.avSpec(it.id,2),44)+'</div>';
  else if(cat==='title')vis='<div class="ctr">'+C.titleHTML(it.id)+'</div>';
  else if(cat==='emote')vis='<div class="ctr emr">'+it.list.slice(0,4).map(p=>'<span>'+C.emo(String(p).split(" ")[0])+'</span>').join('')+'</div>';   // v71: the card shows the pack's icons in one row; the phrases are in the detail panel (three phrases wrapped to 3-6 lines in a card)
  else if(cat==='share')vis='<div class="ctr"><span style="'+esc(it.css)+';border-radius:8px;padding:6px 16px;font-size:12px;font-weight:700;white-space:nowrap">'+esc(String(it.name).replace(/^[^：:]*[：:]\s*/,''))+'</span></div>';   // the card shows the frame's own name (the list already says 分享圖外框)
  else vis='';
  const lk=!isOwn(it)&&it.how!=='buy'?' lk':'';
  return '<button class="shIt'+(sel?' sel':'')+lk+'" data-id="'+it.id+'">'+vis+'<span class="row"><span class="nm">'+nmHTML(it.name)+'</span>'+(cat==='title'&&!isOwn(it)?'<small>'+esc(it.desc)+'</small>':'')+'<span class="pr '+sc+'">'+st+'</span></span></button>'}
// a thumbnail shows the item itself on top of the current look (themes: the whole bundle)
function thumbT(it){return it.cat==='theme'?C.previewT(it):C.previewT(it)}
// the rename card (v67): a consumable, one per rename after the 7 free days; the server counts them (rncard)
const RN_PID='com.nocticat.pingponglight.rename';
// light (sold here since 1.1; the star card only has a button that opens this page): three bottles and the monthly pass
const LT=[['com.nocticat.pingponglight.light.s',90],['com.nocticat.pingponglight.light.m',300],['com.nocticat.pingponglight.light.l',1080],['com.nocticat.pingponglight.pass.month',900]];
const LT_DAY=200;   // the most light one game day can use (server/src/level.js DAY_SPEND_CAP)
const ltPass=()=>LT[3][0];
async function ltBuy(pid){
  const P=window.PPLIAP;
  if(!P||typeof P.buy!=='function'){G.toast(TX('購買功能尚未就緒，請稍後再試'));return}
  if(BUY.on)return;
  if(!(P.price&&P.price(pid))){priceRetry().then(()=>{if(!P.price(pid)){G.toast(TX('價格載入中，請稍後再試'));return}gate(()=>ltGo(pid))});return}
  gate(()=>ltGo(pid))}
async function ltGo(pid){
  const P=window.PPLIAP;if(BUY.on)return;BUY.on=true;G.payBusy(true);render();
  let r=null;try{r=await P.buy(pid)}catch(e){r=null}
  BUY.on=false;G.payBusy(false);
  if(r&&r.state)G.lvFrom(r.state);
  if(!r)G.toast(TX('購買未完成'));
  else if(r.noname)G.toast(TX('請先設定暱稱再購買'));
  else if(r.sbxcap)G.toast(TX('測試帳號的購買已達上限，本次購買不會入帳。'));
  else if(r.paid&&!r.ok)G.toast(r.bad?TX('已付款但驗證失敗，下次開啟遊戲時將自動重試；若仍未入帳，請與我們聯絡'):TX('已付款，購買紀錄稍後將自動補登，請勿重複購買'));
  else if(r.ok){const st=r.results&&r.results[0]&&r.results[0].status;if(st==='taken')G.toast(pid===ltPass()?TX('此筆購買已於 24 小時內轉移，暫時無法再次轉移'):TX('此筆購買已入帳至另一位玩家，如有疑問，請與我們聯絡'));else if(st==='revoked')G.toast(TX('此筆購買已退款'))}   // a good purchase: no message of ours
  else if(r.error==='off')G.toast(TX('目前無法驗證購買，請稍後再試'));
  else if(r.pending)G.toast(TX('購買正等待核准，核准後將自動發放'));
  else if(!r.cancelled)G.toast(TX('購買未完成'));
  try{G.lvLoad(true)}catch(e){}
  render();
}
function lightHTML(){
  const P=window.PPLIAP,nm=[TX('螢火瓶'),TX('琉璃燈'),TX('星光匣'),TX('朔望之光')],pd=G.lvPassTxt?G.lvPassTxt():0,L=G.lvLight?G.lvLight():null;
  let h=LT.map(([pid,pts],i)=>{
    const has=P&&P.has?P.has(pid):null,price=P&&P.price?P.price(pid):'',ok=has!==false;
    const sub=i===3?TX('30 天非自動續訂訂閱：購買當下起 30 天內每天自動發放 {d} 點（共 {n} 點），期間光能回復上限提高為 120 點。不會自動續訂，再次購買可延長天數；同一 Apple ID 可在其他裝置恢復剩餘天數。',{d:Math.round(pts/30),n:pts}):TX('+{n} 點，無使用期限',{n:pts})+(pts>LT_DAY?TX('。每個遊戲日最多使用 {m} 點，全部用完至少需 {d} 天。',{m:LT_DAY,d:Math.ceil(pts/LT_DAY)}):'');
    return '<div class="shFull"><div class="ic">'+G.LI+'</div><div style="flex:1;min-width:0"><b>'+esc(nm[i])+'</b><br>'+esc(sub)+(i===3&&pd?'<br>'+TX('朔望之光效期剩餘 {n} 天',{n:pd}):'')+'</div><button class="gold" data-lt="'+pid+'"'+(ok&&!BUY.on?'':' disabled')+'>'+(ok?esc(price||'—'):'—')+'</button></div>'}).join('');
  h+='<div class="shNote">'+(L?TX('光能每 6 分鐘回復 1 點，回復上限為 {cap} 點。',{cap:L.cap})+(window.PPLI18N.lang==='en'?' ':'')+TX('今日使用上限尚餘 {n} 點。',{n:Math.max(0,L.dayCap-L.spent)})+'<br>':'')+TX('光能可提高單人通關的經驗值，不影響分數、排行榜與成就。')+'<br>'+TX('每個遊戲日最多使用 200 點光能（含定時回復的光能）。當日遊玩超過 1 小時後，獲得的經驗減半；使用購買的光能或朔望之光發放的光能的場次不減半。光能依定時回復、朔望之光發放、購買的順序使用。')+'<br>'+TX('購買的光能立即發放，無使用期限。朔望之光是 30 天非自動續訂訂閱，到期不會自動續訂或扣款。')+(G.ME?'':'<br>'+TX('請先設定暱稱再購買'))
    +'<br><a href="terms.html" style="color:#8a93c0">'+TX('服務條款')+'</a> · <a href="privacy.html" style="color:#8a93c0">'+TX('隱私權政策')+'</a>'+(G.isJP&&G.isJP()?' · <a href="tokushoho.html" style="color:#8a93c0">'+TX('日本法規標示（特定商取引法・資金決済法）')+'</a>':'')+'</div>';
  return h}
let rnBusy=false;
async function rnBuy(){
  const P=window.PPLIAP;if(rnBusy)return;
  if(!P||typeof P.buy!=='function'){G.toast(TX('購買功能尚未就緒，請稍後再試'));return}
  if(BUY.on)return;
  if(!(P.price&&P.price(RN_PID))){priceRetry().then(()=>{if(!P.price(RN_PID)){G.toast(TX('價格載入中，請稍後再試'));return}gate(rnGo)});return}
  gate(rnGo)}
async function rnGo(){
  const P=window.PPLIAP;if(BUY.on||rnBusy)return;
  rnBusy=true;BUY.on=true;G.payBusy(true);render();
  let r=null;try{r=await P.buy(RN_PID)}catch(e){r=null}
  rnBusy=false;BUY.on=false;G.payBusy(false);
  if(!r)G.toast(TX('購買未完成'));
  else if(r.noname)G.toast(TX('請先設定暱稱再購買'));
  else if(r.sbxcap)G.toast(TX('測試帳號的購買已達上限，本次購買不會入帳。'))
  else if(r.paid&&!r.ok)G.toast(r.bad?TX('已付款但驗證失敗，下次開啟遊戲時將自動重試；若仍未入帳，請與我們聯絡'):TX('已付款，購買紀錄稍後將自動補登，請勿重複購買'));
  else if(r.ok){const st=r.results&&r.results[0]&&r.results[0].status;if(st==='revoked'||st==='taken')G.toast(st==='revoked'?TX('此筆購買已退款'):TX('此筆購買已入帳至另一位玩家，如有疑問，請與我們聯絡'))}   // a good purchase: no message of ours (the App Store has shown its own); the count simply goes up
  else if(r.error==='off')G.toast(TX('目前無法驗證購買，請稍後再試'));
  else if(r.pending)G.toast(TX('購買正等待核准，核准後將自動發放'));
  else if(!r.cancelled)G.toast(TX('購買未完成'));
  try{if(G.nmLoad)await G.nmLoad()}catch(e){}
  render();
}
function rnHTML(){
  const P=window.PPLIAP,has=P&&P.has?P.has(RN_PID):null,price=P&&P.price?P.price(RN_PID):'',ok=has!==false,n=G.NM?G.NM.cards:0,d=G.NM&&G.NM.free>Date.now()?Math.ceil((G.NM.free-Date.now())/86400e3):0;
  return '<div class="shFull"><div class="ic">'+C.emo('🏷️')+'</div><div style="flex:1;min-width:0"><b>'+TX('改名卡')+'</b><br>'+TX('每次變更暱稱使用 1 張。首次設定暱稱後 7 天內可免費變更。')+'</div>'
    +'<button class="gold" data-rn="1"'+(ok&&!rnBusy&&!BUY.on?'':' disabled')+'>'+(ok?esc(price||'—'):'—')+'</button></div>'
    +'<div class="shNote">'+(G.NM&&G.NM.known?TX('持有 <b>{n}</b> 張',{n:n})+(d>0?' · '+TX('免費改名期間剩餘 {n} 天',{n:d}):''):'')+(G.ME?'':'<br>'+TX('購買前須先設定暱稱'))+'<br>'+TX('無使用期限。')+'</div>';
}
function grid(){grid0();shFit()}
function grid0(){
  const g=$('#shGrid'),coll=UI.view==='coll';g.className='shGrid';
  if(UI.cat==='rename'){g.classList.add('one');g.innerHTML=rnHTML();return}
  if(UI.cat==='light'){g.classList.add('one');g.innerHTML=lightHTML();return}
  if(UI.cat==='full'){
    g.classList.add('one');const f=C.byId.full,own=isOwn(f);
    g.innerHTML='<div class="shFull"><div class="ic">'+C.emo('🌌')+'</div><div style="flex:1">'+TX('<b>完整版・{price}</b><br>購買後立即開放目前收錄的全部正式曲目（不含獎勵星座），可依任意順序遊玩。一次性購買，非訂閱制，無廣告。未來新增的曲目需另行購買，不包含於完整版內。',{price:MODE==='test'?TX('測試期間免費'):priceTxt(f)})+'</div>'
      +(own?'<span class="pr own">'+TX('已擁有')+'</span>':unavail(f)?'<button disabled>'+TX('尚未開放')+'</button>':'<button class="gold" data-buy="full"'+(BUY.on?' disabled':'')+'>'+(MODE==='test'?TX('取得'):TX('購買'))+'</button>')+'</div>'
      +'<div class="shNote">'+TX('獎勵星座與音符座一律免費，僅需遊玩即可取得。')+'</div>';return}
  if(UI.cat==='sponsor'){
    g.innerHTML=C.items.filter(i=>i.cat==='sponsor').map(it=>{const ic=C.emo({'30':'☕','90':'🎵','300':'🎹'}[it.k]||'✦'),nm=it.name;
      const sub=TXO({'30':'贊助者稱號「點燈人」','90':'稱號＋金冠頭像','300':'稱號＋金冠＋金色名牌框「燈塔」'})[it.k]||it.desc;
      return '<div class="shIt shSp"><div class="ic">'+ic+'</div><div class="nm" style="text-align:center">'+esc(nm)+'</div><small style="margin:3px 0 6px">'+esc(sub)+'</small>'
        +(MODE==='test'?'<button disabled>'+TX('App 版開放')+'</button>':unavail(it)?'<button disabled>'+TX('尚未開放')+'</button>':'<button class="gold" data-buy="'+it.id+'">'+priceTxt(it)+'</button>')+'</div>'}).join('')
      +'<div class="shNote">'+TX('贊助不會讓遊戲變簡單，也不影響排行榜，僅會讓其他玩家看到您支持了這款遊戲。可重複贊助，稱號與外觀僅發放一次。')+(MODE==='test'?TX('<br><b>測試期間不開放贊助</b>（贊助是真實付費，App 上架後才能買）。'):'')+'</div>';return}
  const l=listFor(catOf());
  if(UI.cat==='theme'&&coll)l.unshift(null);
  if(!l.length){g.innerHTML='<div class="shEmpty">'+(coll?TX('尚無此類外觀，請至商城選購。'):TX('尚無品項'))+'</div>';return}
  g.innerHTML=(!coll&&MODE==='iap'&&PK.n>0&&UI.cat!=='theme'?'<div class="shNote"><b>'+TX('您可免費兌換 {n} 件任選單件外觀，沒有期限。',{n:PK.n})+'</b></div>':'')+l.map(it=>it?cell(it):'<button class="shIt'+(UI.sel.theme==='_def'?' sel':'')+'" data-id="_def"><div class="ctr" style="font-size:12px;color:#cfd5f5">'+TX('全部使用預設')+'</div><span class="row"><span class="nm">'+TX('預設外觀')+'</span><span class="pr '+(C.state.themeCol===''&&C.look().allDef?'eq':'own')+'">'+(C.state.themeCol===''&&C.look().allDef?TX('使用中'):TX('已擁有'))+'</span></span></button>').join('');
}

// ---------------------------------------------------------------- preview panel
let PV={raf:0,s:null,cv:null,last:0};
function pvStop(){if(PV.raf)cancelAnimationFrame(PV.raf);PV.raf=0;PV.s=null;PV.cv=null}
function pvLoop(ts){
  PV.raf=0;if(!PV.s||!shopOpen()||!PV.cv||!PV.cv.isConnected)return;
  const dt=Math.min(.05,(ts-PV.last)/1000||.016);PV.last=ts;C.step(PV.s,dt);PV.raf=requestAnimationFrame(pvLoop)}
function pvScene(cv,T){
  pvStop();PV.cv=cv;PV.s=C.scene(cv,T);PV.last=performance.now();
  if(G.SET&&G.SET.lowFx){C.step(PV.s,.016);for(let i=0;i<40;i++)C.step(PV.s,.03);return}   // reduced effects: a still frame
  PV.raf=requestAnimationFrame(pvLoop)}
// what a single item looks like in the preview: the item on top of what the player has equipped now
function pvT(it){
  if(it.cat==='theme')return Object.assign({},C.previewT(it));
  const eq=C.state.eq,T={bg:C.byId[eq.bg].k,frame:C.byId[eq.frame].k,orb:C.byId[eq.orb].k,trail:C.byId[eq.trail].k,hit:C.byId[eq.hit].k,c1:'#7cf0ff',c2:'#8f6bff'};
  const o=C.previewT(it);Object.assign(T,o);
  if(UI.view==='coll'&&['orb','trail','hit'].includes(it.cat))T.keep=!keepOn(it)?1:0;
  return T}
function selected(){
  const cat=catOf();if(cat==='full')return C.byId.full;
  if(UI.cat==='sponsor'||UI.cat==='rename'||UI.cat==='light')return null;
  const id=UI.sel[cat];if(id==='_def')return'def';
  const it=id&&C.byId[id];if(it&&listFor(cat).includes(it))return it;
  const l=listFor(cat);return l[0]||(UI.view==='coll'&&UI.cat==='theme'?'def':null)}
function pview(){pview0();shFit()}
function pview0(){
  const p=$('#shPv'),it=selected();pvStop();
  if(UI.cat==='light'){const L=G.lvLight?G.lvLight():null;p.innerHTML='<div class="t">'+TX('光能')+'</div>'+(L?'<div class="d">'+G.LI+L.total+' '+TX('可用光能')+'</div>':'')+'<div class="d">'+TX('光能可提高單人通關的經驗值，不影響分數、排行榜與成就。')+'</div>';return}
  if(UI.cat==='rename'){p.innerHTML='<div class="t">'+TX('改名卡')+'</div><div class="d">'+TX('免費期內改名不消耗改名卡。')+'</div>';return}
  if(UI.cat==='sponsor'){p.innerHTML='<div class="t">'+TX('謝謝您')+'</div><div class="d">'+TX('贊助不會讓遊戲變簡單，也不影響排行榜。稱號與外觀僅發放一次，之後的贊助為純粹的支持。')+'</div>';return}
  if(UI.cat==='full'){const f=C.byId.full;p.innerHTML='<div class="t">'+TX('購買後')+'</div><div class="d">'+TX('完整版曲目立即全部開放，不需依序通關。星座仍於通關後點亮，成就仍須通關後取得。購買前可先於曲目頁試聽，並免費試玩前 30 秒。')+'</div>'+(isOwn(f)?'<div class="d" style="color:#8fe388">'+TX('您已擁有完整版。')+'</div>':'');return}
  if(it==='def'){p.innerHTML='<div class="big" id="pvC" style="aspect-ratio:19/9"></div><div class="t">'+TX('預設外觀')+'</div><div class="d">'+TX('光球、尾跡、打擊特效、框線與背景將全部恢復為預設外觀。')+'</div><div class="btns"><button class="pri" data-act="alldef">'+(C.look().allDef&&!C.state.themeCol?TX('使用中'):TX('使用'))+'</button></div>';
    const b=p.querySelector('.btns button');if(C.look().allDef&&!C.state.themeCol)b.disabled=true;
    const cv=document.createElement('canvas');cv.className='big';$('#pvC').replaceWith(cv);pvScene(cv,{});return}
  if(!it){p.innerHTML='<div class="d">'+TX('尚無可預覽的品項。')+'</div>';return}
  const cat=it.cat,vis=['theme','orb','trail','hit','frame','bg'].includes(cat);
  let top='';
  if(vis)top='<canvas class="big"></canvas>';
  else if(cat==='plate')top='<div class="bx">'+C.plateHTML(it.id,C.state.eq.avatar,(G.ME&&G.ME.name)||TX('小光'),C.state.eq.title,28)+'</div>';
  else if(cat==='avatar')top='<div class="bx">'+C.avHTML(C.avSpec(it.id,2),56)+'</div>';
  else if(cat==='title')top='<div class="bx">'+C.plateHTML(C.state.eq.plate,C.state.eq.avatar,(G.ME&&G.ME.name)||TX('小光'),it.id,26)+'</div>';
  else if(cat==='emote')top='<div class="bx" style="flex-direction:column;gap:3px;font-size:12px;line-height:1.4">'+it.list.map(t=>'<span>'+C.emo(t)+'</span>').join('')+'</div>';
  else if(cat==='share')top='<div class="bx"><span style="'+esc(it.css)+';border-radius:10px;padding:10px 26px;font-size:13px;font-weight:700;white-space:nowrap">'+TX('我的成績 S')+'</span></div>';
  const own=isOwn(it),eq=isEq(it),[sc,st]=statusOf(it);
  let how='';
  if(!own){how=it.how==='buy'?(it.also?TX('也可由成就「{name}」取得',{name:esc(C.achName(it.also.slice(4)))}):''):it.how==='sponsor'?TX('贊助取得'):it.how==='invite'?TX('邀請好友即可取得'):it.how.indexOf('lv:')===0?TX('達到 Lv {n} 即可取得',{n:it.how.slice(3)}):TX('取得方式：{how}',{how:esc(C.howText(it))})}
  let set='';   // what this purchase is worth together with the others of its theme (nothing is charged twice)
  if(!own&&it.how==='buy'&&UI.view==='shop'&&MODE==='iap'&&!canPick(it)){
    if(it.cat==='theme'){const p=it.parts||[],n=p.filter(x=>PK.s.has(x)).length,d=p.filter(x=>PK.c.has(x)).length;
      set=n?TX('已購買此套組的 {n} 件單件；單件滿 {m} 件即免費取得整套。',{n,m:SET_AT}):TX('購買此套組的單件滿 {m} 件，即免費取得整套。',{m:SET_AT});
      if(d)set+='<br>'+TX('現在購買整套，可另外免費兌換 {n} 件任選單件外觀。',{n:d})}
    else{const th=C.items.filter(x=>x.cat==='theme'&&x.how==='buy'&&!isOwn(x)&&(x.parts||[]).includes(it.id)).map(x=>[x,x.parts.filter(y=>PK.s.has(y)).length]).sort((x,y)=>y[1]-x[1])[0];
      if(th)set=TX('屬於「{name}」：單件滿 {m} 件即免費取得整套（目前 {n} 件）。',{name:esc(th[0].name),m:SET_AT,n:th[1]})}
    if(set)set='<div class="d" style="color:#8fe388">'+set+'</div>'}
  let keep='';
  if(UI.view==='coll'&&own&&it.id!==C.defaults[cat]&&it.id!=='theme.stars'&&(cat==='theme'||['orb','trail','hit'].includes(cat)))keep='<div class="kp"><span>'+TX('連擊變色')+'</span><button class="tog'+(keepOn(it)?' on':'')+'" data-act="keep" role="switch" aria-checked="'+keepOn(it)+'" aria-label="'+TX('連擊變色')+'"></button></div>';
  let b='';
  if(vis)b+='<button data-act="try">'+TX('試玩一首')+'</button>';
  if(own){
    if(eq&&(cat==='theme'))b+='<button data-act="off">'+TX('卸下（恢復預設）')+'</button>';
    else if(eq&&cat!=='full'&&it.id!==C.defaults[cat]&&!(cat==='title'))b+='<button class="pri" disabled>'+TX('使用中')+'</button><button data-act="off">'+TX('卸下')+'</button>';
    else if(eq)b+='<button class="pri" disabled>'+TX('使用中')+'</button>'+(cat==='title'?'<button data-act="off">'+TX('卸下')+'</button>':'');
    else b+='<button class="pri" data-act="use">'+TX('使用')+'</button>';
  }else if(it.how==='buy'&&UI.view==='shop'){
    b+=canPick(it)?'<button class="gold" data-act="pick"'+(BUY.on?' disabled':'')+'>'+TX('免費兌換')+'</button>':MODE==='test'?'<button class="gold" data-act="buy">'+TX('取得')+'</button>':unavail(it)?'<button disabled>'+TX('尚未開放')+'</button>':'<button class="gold" data-act="buy"'+(BUY.on?' disabled':'')+'>'+TX('購買 {price}',{price:priceTxt(it)})+'</button>';
  }else if(!own&&it.how!=='invite'){b+='<button disabled>'+(it.how==='sponsor'?TX('贊助取得'):it.how.indexOf('lv:')===0?TX('等級取得'):TX('成就取得'))+'</button>'}
  const priceLine=!own&&it.how==='buy'?'<div class="d" style="color:#ffd36b">'+(MODE==='test'?TX('測試期間免費'):priceTxt(it))+(it.cat==='theme'&&it.parts&&it.parts.length?' '+TX('（含 {n} 件外觀）',{n:it.parts.length}):'')+'</div>':'';
  p.innerHTML=top+'<div class="t">'+nmHTML(it.name)+'</div><div class="d">'+C.emo(it.desc)+'</div>'+priceLine+set+(it.how==='buy'?'<div class="d" style="color:#9fb0e8">'+TX('僅變更外觀，不影響分數、判定與排行榜。')+'</div>':'')+(how?'<div class="d">'+how+'</div>':'')+(it.limited?'<div class="d" style="color:#c9b6ff">'+TX('限定')+'</div>':'')+keep+'<div class="btns">'+b+'</div>';
  if(vis){const cv=p.querySelector('canvas.big');pvScene(cv,pvT(it))}
}

// ---------------------------------------------------------------- actions
function tryOne(it){
  if(window.PPLA)window.PPLA.ev('preview',{id:it.id});   // a short song with this look: nothing is recorded; back to the shop afterwards
  let tr;
  if(it.cat==='theme'){tr=C.themeSlots(it);tr.themeCol=it.id}
  else{tr={};for(const s of LOOK)tr[s]=C.state.eq[s];tr[it.cat]=it.id;tr.themeCol=C.state.themeCol}
  $('#shop').classList.add('hidden');pvStop();G.startTry(tr)}
function act(a){
  const it=selected();
  if(a==='alldef'){unequipTheme();for(const s of LOOK)C.state.eq[s]=C.defaults[s];C.bump();save();render();return}
  if(!it||it==='def')return;
  if(a==='try')return tryOne(it);
  if(a==='buy')return buy(it);
  if(a==='pick')return canPick(it)?pickAsk(it):undefined;
  if(a==='keep'){setCombo(it,!keepOn(it));render();return}
  if(a==='use'){
    if(it.cat==='theme')equipTheme(it);else equip(it.cat,it.id);
    render();return}
  if(a==='off'){
    if(it.cat==='theme')unequipTheme();else equip(it.cat,C.defaults[it.cat]);
    render()}
}
$('#shGrid').addEventListener('click',e=>{
  if(e.target.closest('[data-rn]')){rnBuy();return}
  {const lb=e.target.closest('[data-lt]');if(lb){if(!lb.disabled)ltBuy(lb.dataset.lt);return}}
  const bb=e.target.closest('[data-buy]');
  if(bb){const it=C.byId[bb.dataset.buy];if(it)buy(it);return}
  const c=e.target.closest('.shIt[data-id]');if(!c)return;
  UI.sel[catOf()]=c.dataset.id;grid();pview();
  const it=C.byId[c.dataset.id];if(it&&window.PPLA&&['theme','orb','trail','hit','frame','bg'].includes(it.cat))window.PPLA.ev('preview',{id:it.id})});
$('#shPv').addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&!b.disabled)act(b.dataset.act)});
$('#shSide').addEventListener('click',e=>{const b=e.target.closest('button[data-k]');if(!b)return;UI.cat=b.dataset.k;render();$('#shGrid').scrollTop=0});
$('#shSub').addEventListener('click',e=>{const b=e.target.closest('button[data-k]');if(!b)return;UI.sub[UI.cat]=b.dataset.k;render();$('#shGrid').scrollTop=0});
$('#shMy').onclick=()=>{if(UI.view==='coll'&&MODE==='web'){webDialog();return}const to=UI.view==='coll'?'shop':'coll',top=HIST[HIST.length-1];if(top&&top.view===to)HIST.pop();else HIST.push({view:UI.view,cat:UI.cat});UI.view=to;if(UI.view==='coll')G.seen('coll');render()};   // the switch between the shop and the collection is a step: back undoes it first
$('#shRes').onclick=restore;
$('#shBk').onclick=back;

// ---------------------------------------------------------------- dialogs (mockup B and J)
function dlg(title,text,btns,gold){
  $('#shDt').textContent=title;$('#shDt').style.color=gold?'#ffd36b':'';$('#shDp').textContent=text;
  const r=$('#shDr');r.innerHTML='';
  for(const b of btns){const e=document.createElement('button');e.textContent=b.t;if(b.c)e.className=b.c;e.onclick=()=>{dlgClose();if(b.fn)b.fn()};r.appendChild(e)}
  $('#shDlg').classList.remove('hidden');const f=r.querySelector('button');if(f)f.focus()}
function dlgClose(){$('#shDlg').classList.add('hidden')}
const dlgOpen=()=>!$('#shDlg').classList.contains('hidden');
$('#shDx').onclick=dlgClose;
function webDialog(){dlg(TX('商城僅在 App 版提供'),TX('完整版與外觀請於 iOS App 內購買。App 與網頁版的購買紀錄目前尚未互通，日後將提供帳號轉移。網頁版可免費遊玩部分曲目。'),[{t:TX('確定'),c:'pri'}])}

// ---------------------------------------------------------------- open / close
const HIST=[];   // shop <-> collection switches made inside the page, most recent last: back returns through them before leaving the page
function open(view,keep){   // view: 'shop' (default) or 'coll' (the collection: what the player owns and wears; works in every mode); keep: the same visit (after a try-out), the switches stay
  if(!keep)HIST.length=0;
  UI.view=view==='coll'?'coll':'shop';
  if(MODE==='iap'&&window.PPLIAP&&typeof window.PPLIAP.reload==='function')window.PPLIAP.reload().then(()=>{if(!$('#shop').classList.contains('hidden'))render()},()=>{});   // v68: every opening asks the store for the prices again (cheap; it is already in StoreKit's cache)
  if(MODE==='web'&&UI.view==='shop'){webDialog();sync().then(()=>{if(MODE!=='web'&&dlgOpen()){dlgClose();open()}});return}   // may still turn out to be the test period: ask the server
  $('#home').classList.add('hidden');$('#shop').classList.remove('hidden');
  render();
  sync().then(()=>{if(!shopOpen())return;if(MODE==='web'&&UI.view==='shop'){close();webDialog()}else render()});
}
function close(){pvStop();dlgClose();$('#shop').classList.add('hidden');if(UI.view==='coll')G.seen('coll');HIST.length=0;G.back()}
function back(){if(!HIST.length){close();return}const h=HIST.pop();pvStop();dlgClose();if(UI.view==='coll')G.seen('coll');UI.view=h.view;UI.cat=h.cat;render()}   // one step back: the view before the last switch, or out of the page
$('#bShop').onclick=()=>{G.initAudio();open('shop')};
G.onTryEnd=()=>{const r=G.lvRet,n=G.navRet;G.showHome();G.lvRet=r;G.navRet=n;open(UI.view,true)};   // a try-out started from the collection that was opened from the star card still comes back to the star card
G.onMe=()=>{sync().then(()=>{if(shopOpen())render()}).catch(()=>{})};
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(dlgOpen())dlgClose();else if(shopOpen())back()});

// boot: apply what the server knows for a signed-in player (silent when it cannot be reached)
if(G.ME||!G.APP)sync().then(()=>{if(shopOpen())render()}).catch(()=>{});   // the web always asks once: without a nickname it only brings the mode
sanitize();
// a good /ach/sync answer (it carries the owned list and equipment too): same rules as /shop/state
function apply(r){if(goodOwned(r)){applyServer(r);lockCheck();if(shopOpen())render()}}
function openCat(cat){UI.cat=cat;open('shop')}   // the shop on one section (game.js: a locked song opens the full version)
lockCheck();
window.PPLSHOP={mode:()=>MODE,modeState,get KNOWN(){return MODE_KNOWN},lockOn,ownsFull:()=>C.state.own.has('full'),openCat,apply,open,close,render,sync,claim,buy,equip,equipTheme,unequipTheme,setCombo,UI,get MODE(){return MODE},get SRV(){return SRV}};
if(!G.APP&&/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))Object.defineProperties(window.PPLSHOP,{   // test setters: local preview only (the 30% lock must not be switched off from the console of the live site)
  KNOWN:{get(){return MODE_KNOWN},set(v){MODE_KNOWN=!!v;MODE_TRIED=!v?false:MODE_TRIED}},
  MODE:{get(){return MODE},set(v){MODE=v}}});
// v71: a name that would take a third line, and a preview wider than its box, get a smaller font (never under 10px) instead of being cut
function shFit(){
  document.querySelectorAll('#shGrid .shIt .nm').forEach(nm=>{nm.style.fontSize='';const b=nm.querySelector('.cxb');if(!b||!nm.offsetParent)return;let f=parseFloat(getComputedStyle(nm).fontSize);const lh=parseFloat(getComputedStyle(nm).lineHeight)/f;while(b.getBoundingClientRect().height>f*lh*1.5&&f>10){f-=.5;nm.style.fontSize=f+'px'}});
  document.querySelectorAll('#shPv .bx, #shGrid .shIt .ctr').forEach(bx=>{bx.style.removeProperty('--fz');bx.classList.remove('wr');if(!bx.offsetParent)return;let mf=99;bx.querySelectorAll('*').forEach(e=>{if(e.childNodes.length&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))mf=Math.min(mf,parseFloat(getComputedStyle(e).fontSize)||99)});const kmin=Math.min(1,Math.max(.7,10/mf));let k=1;while(bx.scrollWidth>bx.clientWidth+1&&k-.05>=kmin-.001){k-=.05;bx.style.setProperty('--fz',k.toFixed(2))}if(bx.scrollWidth>bx.clientWidth+1)bx.classList.add('wr')});   // never under 10px: what still does not fit wraps
}
addEventListener('resize',()=>{if($('#shGrid')&&$('#shGrid').offsetParent)shFit()});
})();

