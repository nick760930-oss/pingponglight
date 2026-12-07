// Offline friend-invite notifications, the web side (game.js "offline friend invites" block).   node tools/push-web-test.mjs
// No browser and no server: the real code is cut out of game.js (the push block, toast / invShow / the card buttons, frJoin, and the one line duelOn uses to
// check the room) and run in a node:vm sandbox with a fake page (elements, game state) and a fake native plugin / network. Needs nothing installed.
// Covers: busy states (result screen, duel, tutorial, calibration, trial), waiting while the list loads, the "加入 / 稍後" card after a busy run,
// the empty-room check, old / future / invalid times, the switch converging to its last position, a registration finished after the switch went off,
// foreground notifications, de-duplication, a live invitation and the cards not overwriting each other.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const G = readFileSync(join(ROOT, 'game.js'), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- cut the real code out of game.js ----------
const cut = (a, b) => { const i = G.indexOf(a), j = G.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error('marker not found: ' + (i < 0 ? a : b)); return G.slice(i, j); };
const line = re => { const m = re.exec(G); if (!m) throw new Error('line not found: ' + re); return m[0]; };
const CODE = {
  push: line(/^var PUSH=.*$/m),
  busy: line(/^const busyNow=.*$/m),
  cards: cut('let toastTm=0;', 'function frJoin('),
  join: cut('function frJoin(', '/* ---- offline friend invites'),
  block: cut('/* ---- offline friend invites', 'try{const cap=window.Capacitor;if(APP&&PF==='),
  hook: line(/^ {4}if\(DU\.pushChk\)\{.*$/m),
};
ok(G.includes('clearInterval(DU.pingIv);DU.pushChk=null;const w=DU.ws;'), 'duelClose clears DU.pushChk');
ok(/if\(!b\.tagName\)toast\(TX\('無法建立房間，請稍後再試。'\)\)/.test(G), 'frInvite: a failed room for an invitation back (no button) gives a toast');
ok(/ask=!!\(f&&f\.push===1\)/.test(G) && !/ask=!!\(f&&!f\.on&&f\.push===1\)/.test(G), 'invitations carry push:true whenever the friend has push===1 (online or not)');
ok(/cap\.addListener\('PPLPush','push',pushFg\)/.test(G), 'the foreground "push" event is listened to');

// ---------- a fake page ----------
function makeWorld() {
  const W = { log: [], calls: [], server: new Set(), regFail: false, unregFail: false, delay: { reg: 0, unreg: 0, request: 0 }, perm: 'notDetermined', grant: true, token: 'ab'.repeat(32), env: 'prod', tapped: null, loadFail: false, loadHook: null, friends: [{ id: 7, name: 'Amy', on: 0, push: 1 }] };
  const els = {}, hiddenCls = new Set(['#end', '#cal', '#duel', '#pause', '#set', '#frv', '#lbv', '#nick']);
  const el = sel => els[sel] || (els[sel] = { sel, hidden: sel === '#invT', dataset: {}, textContent: '', innerHTML: '', onclick: null,
    classList: { contains: c => c === 'hidden' && hiddenCls.has(sel), add: c => { if (c === 'hidden') hiddenCls.add(sel); }, remove: c => { if (c === 'hidden') hiddenCls.delete(sel); } } });
  const lsMap = new Map();
  const plugin = {
    status: async () => ({ status: W.perm }),
    request: async () => { if (W.delay.request) await sleep(W.delay.request); W.perm = W.grant ? 'authorized' : 'denied'; return { granted: W.grant, status: W.perm }; },
    token: async () => { if (!['authorized', 'provisional', 'ephemeral'].includes(W.perm)) throw new Error('denied'); return { token: W.token, env: W.env }; },
    unregister: async () => { W.calls.push('native-unregister'); return {}; },
    takeOpened: async () => { const o = W.tapped; W.tapped = null; return o ? { open: o } : {}; },
  };
  const ctx = vm.createContext({
    $: el, console, Date, Math, Number, Array, Object, JSON, String, Set, Map, Promise, Error, RegExp,
    setTimeout: () => 0, clearTimeout: () => {},
    st: 'home', mode: 'normal', CHW: false, SP: { on: false }, UPD: false, ME: { id: 1, name: 'Me' }, APP: true, PF: 'ios',
    FD: { ws: null, inv: null, end: null, list: null }, DU: { ws: null, code: '', pushChk: undefined },
    DIFFS: [{ n: 'a' }, { n: 'b' }, { n: 'c' }, { n: 'd' }, { n: 'e' }], SONGS: [{ key: 'minuetg', name: 'Minuet' }, { key: 'twinkle', name: 'Twinkle' }],
    PPLI18N: { lang: 'zh' }, TX: (s, o) => o ? s.replace(/\{(\w+)\}/g, (m, k) => o[k]) : s, esc: s => String(s),
    lsGet: k => lsMap.has(k) ? lsMap.get(k) : '', lsSet: (k, v) => lsMap.set(k, v), pkey: () => 'k'.repeat(32),
    syncSet: () => { W.calls.push('syncSet'); }, cfAsk: (t, p, go, fn) => { W.ask = { t, p, go, fn }; }, tutDone: () => true, initAudio: () => {}, showHome: () => { W.calls.push('showHome'); },
    duelOpen: () => { W.calls.push('duelOpen'); }, duelClose: () => { W.calls.push('duelClose'); },
    duelJoin: (room, onOpen, onFail) => { W.calls.push('duelJoin:' + room); W.joinFail = onFail; },
    duelLeave: () => { W.calls.push('duelLeave'); ctx.DU.pushChk = null; }, frInvite: (id, b) => { W.calls.push('frInvite:' + id); },
    capCall: (pl, m, o) => plugin[m] ? plugin[m](o) : Promise.reject(new Error('no ' + m)),
    frLoad: async () => { W.calls.push('frLoad'); if (W.loadHook) await W.loadHook(); if (W.loadFail) return false; ctx.FD.list = { friends: W.friends.slice() }; return true; },
    api: async (path, body) => {
      W.log.push([path, body]);
      if (path === '/fr/push/reg') { if (W.delay.reg) await sleep(W.delay.reg); if (W.regFail) return { error: 'net', _s: 0 }; W.server.add(body.token); return { ok: true }; }
      if (path === '/fr/push/unreg') { if (W.delay.unreg) await sleep(W.delay.unreg); if (W.unregFail) return { error: 'net', _s: 0 }; W.server.delete(body.token); return { ok: true }; }
      if (path === '/fr/decline') return { ok: true };
      return { ok: true };
    },
  });
  vm.runInContext(CODE.busy + '\n' + CODE.push + '\n' + CODE.cards + '\n' + CODE.join + '\n' + CODE.block, ctx, { filename: 'game-push-block.js' });
  ctx.PUSH.can = true;
  // the real hook line (from duelOn) run against DU: it reads DU.players / DU.you / DU.pushChk and may call pushEmpty()
  W.room = players => { ctx.DU.players = players; ctx.DU.you = 0; return vm.runInContext('(function(){ ' + CODE.hook.trim().replace(/\s\/\/.*$/, '') + '; return "went-on" })()', ctx); };
  W.ctx = ctx; W.el = el; W.ls = lsMap; W.hiddenCls = hiddenCls;
  W.tap = o => { ctx.pushGot(Object.assign({ id: 'n' + Math.random(), room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: Date.now() }, o || {})); };
  W.card = () => { const T = el('#invT'); return { shown: !T.hidden, k: T.dataset.k, a: T.textContent, A: el('#invA').innerHTML || el('#invA').textContent, B: el('#invB').textContent }; };
  W.did = name => W.calls.filter(c => c === name || c.startsWith(name + ':')).length;
  return W;
}

(async () => {
  // ================= 1. what counts as busy =================
  { const W = makeWorld(), c = W.ctx;
    ok(vm.runInContext('pushBusy()', c) === false, 'idle: not busy');
    for (const s of ['play', 'ready', 'starting', 'done', 'over']) { c.st = s; ok(vm.runInContext('pushBusy()', c) === true, 'busy at st=' + s); c.st = 'home'; }
    ok((c.st = 'done', vm.runInContext('busyNow()', c)) === false, 'busyNow() itself is unchanged (st=done is not busyNow)'); c.st = 'home';
    for (const m of ['tut', 'try', 'duel']) { c.mode = m; ok(vm.runInContext('pushBusy()', c) === true, 'busy at mode=' + m); c.mode = 'normal'; }
    c.CHW = true; ok(vm.runInContext('pushBusy()', c), 'busy: tutorial before a challenge'); c.CHW = false;
    for (const id of ['#end', '#cal', '#duel']) { W.el(id).classList.remove('hidden'); ok(vm.runInContext('pushBusy()', c) === true, 'busy while ' + id + ' is on the screen'); W.el(id).classList.add('hidden'); }
    c.SP.on = true; ok(vm.runInContext('pushBusy()', c), 'busy while watching a race'); c.SP.on = false;
    ok(vm.runInContext('pushBusy()', c) === false, 'idle again');
  }

  // ================= 2. a notification while busy: no join, no lost score, a card afterwards =================
  for (const [label, setBusy, clearBusy] of [
    ['result screen (st=done)', c => { c.st = 'done'; }, c => { c.st = 'home'; }],
    ['failed result (st=over)', c => { c.st = 'over'; }, c => { c.st = 'home'; }],
    ['run (st=play)', c => { c.st = 'play'; }, c => { c.st = 'home'; }],
    ['tutorial', c => { c.mode = 'tut'; }, c => { c.mode = 'normal'; }],
    ['calibration', (c, W) => { W.el('#cal').classList.remove('hidden'); }, (c, W) => { W.el('#cal').classList.add('hidden'); }],
    ['trial', c => { c.mode = 'try'; }, c => { c.mode = 'normal'; }],
    ['duel', c => { c.mode = 'duel'; c.st = 'play'; }, c => { c.mode = 'normal'; c.st = 'home'; }],
  ]) {
    const W = makeWorld(), c = W.ctx; setBusy(c, W); W.tap();
    await sleep(20);
    ok(W.did('duelJoin') === 0 && W.did('showHome') === 0 && W.did('frLoad') === 0, label + ': nothing is joined, the screen is not touched, the list is not even loaded');
    ok(c.PUSH.open && c.PUSH.open.room === 'K7P2' && c.PUSH.open.late === true, label + ': the invitation waits in PUSH.open');
    ok(!W.card().shown, label + ': no card over it');
    c.pushRun(); await sleep(10); ok(W.did('duelJoin') === 0 && c.PUSH.open, label + ': still waiting while it goes on (the 1 s timer)');
    clearBusy(c, W); c.pushRun(); await sleep(20);
    ok(W.did('duelJoin') === 0 && W.did('showHome') === 0, label + ': after it ends the player is NOT pulled into the room');
    ok(c.FD.inv && c.FD.inv.push === true && c.FD.inv.room === 'K7P2' && c.FD.inv.name === 'Amy' && c.PUSH.open === null, label + ': a 加入 / 稍後 card (FD.inv, push) is ready');
    const cd = W.card(); ok(cd.shown && cd.k === 'inv' && /Amy/.test(cd.A) && W.el('#invOk').textContent === '加入' && W.el('#invNo').textContent === '稍後', label + ': the card shows 加入 / 稍後 ' + JSON.stringify(cd));
    W.el('#invNo').onclick(); ok(W.log.every(l => l[0] !== '/fr/decline') && !c.FD.inv && !W.card().shown, label + ': 稍後 closes it and does not tell the sender "no" (no /fr/decline)');
    c.FD.inv = null;
  }
  { // the card's 加入 joins
    const W = makeWorld(), c = W.ctx; c.st = 'done'; W.tap(); c.st = 'home'; c.pushRun(); await sleep(20);
    W.el('#invOk').onclick(); await sleep(5);
    ok(W.did('duelJoin') === 1 && W.calls.includes('duelJoin:K7P2') && c.DU.pushChk, '加入 on the card joins the room (and arms the empty-room check)');
  }
  { // a live (WebSocket) invitation still shows at st=done like before: its rule (busyNow) is unchanged
    const W = makeWorld(), c = W.ctx; c.st = 'done'; c.FD.inv = { id: 7, name: 'Amy', room: 'ABCD', song: 0, d: 1, exp: Date.now() + 50000 }; c.invShow();
    ok(W.card().shown && W.card().k === 'inv', 'live invitation: shown at st=done as before (busyNow rule unchanged)');
    c.st = 'play'; c.invShow(); ok(!W.card().shown, 'live invitation: hidden during a run as before');
  }

  // ================= 3. something starts while the friend list is loading =================
  { const W = makeWorld(), c = W.ctx; W.loadHook = async () => { c.st = 'play'; await sleep(5); };
    W.tap(); await sleep(40);
    ok(W.did('duelJoin') === 0 && W.did('showHome') === 0, 'busy after await frLoad(): no join');
    ok(c.PUSH.open && c.PUSH.open.room === 'K7P2' && c.PUSH.open.late === true && c.PUSH.run === false, 'busy after await frLoad(): the invitation is put back (PUSH.open, late)');
    W.loadHook = null; c.st = 'home'; c.pushRun(); await sleep(30);
    ok(c.FD.inv && c.FD.inv.push && W.did('duelJoin') === 0, 'busy after await frLoad(): the card (not an automatic join) follows when it ends');
  }
  { // a newer notification replaces the older while loading
    const W = makeWorld(), c = W.ctx; let once = true; W.loadHook = async () => { if (once) { once = false; await sleep(10); } };
    W.tap({ room: 'AAAA' }); await sleep(2); c.PUSH.open = { room: 'BBBB', from: 7, song: 0, d: 1, ts: Date.now(), late: false }; await sleep(40);
    ok(!W.calls.includes('duelJoin:AAAA'), 'a newer notification took the place of the older one while loading: the older is not joined');
  }
  { // frJoin that does not start (a duel is running): the invitation does not vanish
    const W = makeWorld(), c = W.ctx; c.FD.inv = { id: 7, name: 'Amy', room: 'K7P2', song: 0, d: 2, exp: Date.now() + 5e5, push: true }; c.mode = 'duel'; c.st = 'play';
    W.el('#invT').dataset.k = 'inv'; W.el('#invOk').onclick();
    ok(c.FD.inv && c.FD.inv.room === 'K7P2' && W.did('duelJoin') === 0, 'frJoin refused (duel running): the card\'s invitation stays in FD.inv');
    ok(vm.runInContext('frJoin({room:"ZZZZ"})', c) === false, 'frJoin answers false when it does not start'); c.mode = 'normal'; c.st = 'home';
    ok(vm.runInContext('frJoin({room:"ZZZZ"})', c) === true, 'frJoin answers true when it starts');
  }
  { // the direct path: frJoin refused after the checks -> kept
    const W = makeWorld(), c = W.ctx; c.frJoin = () => false; W.tap(); await sleep(30);
    ok(c.PUSH.open && c.PUSH.open.room === 'K7P2', 'direct join that could not start: the invitation is put back');
  }

  // ================= 4. times =================
  { const W = makeWorld(), c = W.ctx; W.tap({ ts: Date.now() - 25 * 3600e3 }); await sleep(30);
    ok(W.did('duelJoin') === 0 && W.card().shown && W.card().k === 'end', 'older than 24 h: the "邀請已結束" card (not silently dropped)');
    ok(W.el('#invOk').textContent === '回邀' && W.card().A === '邀請已結束', 'the ended card offers 回邀');
  }
  { const W = makeWorld(), c = W.ctx; W.tap({ ts: Date.now() - 11 * 60e3 }); await sleep(30); ok(W.card().k === 'end' && W.did('duelJoin') === 0, '11 minutes old: ended card'); }
  { const W = makeWorld(), c = W.ctx; W.tap({ ts: Date.now() - 9 * 60e3 }); await sleep(30); ok(W.did('duelJoin') === 1, '9 minutes old: joined'); }
  { const W = makeWorld(), c = W.ctx; W.tap({ ts: Date.now() + 3600e3 }); await sleep(30); ok(W.did('duelJoin') === 1 && !(W.card().k === 'end'), 'a time in the future counts as just now: joined'); }
  { const W = makeWorld(), c = W.ctx; W.tap({ ts: Date.now() + 1e13 }); await sleep(30); ok(W.did('duelJoin') === 1, 'an absurd future time counts as just now: joined'); }
  { const W = makeWorld(), c = W.ctx; W.tap({ ts: 'x' }); W.tap({ ts: NaN }); W.tap({ ts: undefined }); await sleep(20); ok(W.did('duelJoin') === 0 && !c.PUSH.open && !W.card().shown, 'a missing / non-numeric time is dropped'); }
  { const W = makeWorld(), c = W.ctx; W.tap({ room: 'abcd' }); W.tap({ room: 'K7P' }); W.tap({ from: 0 }); W.tap({ from: 1.5 }); W.tap({ d: 9 }); W.tap({ song: 'Bad Song' }); await sleep(20); ok(!c.PUSH.open && W.did('duelJoin') === 0, 'malformed fields are dropped'); }

  // ================= 5. friends, network, de-duplication, foreground =================
  { const W = makeWorld(), c = W.ctx; W.friends = []; W.tap(); await sleep(30); ok(W.did('duelJoin') === 0 && W.el('#invA').textContent === '您與對方已非好友', 'sender is not a friend (any more): no join, a toast says so'); }
  { const W = makeWorld(), c = W.ctx; W.loadFail = true; W.tap(); await sleep(30); ok(W.did('duelJoin') === 0 && W.el('#invA').textContent === '目前無法連線至伺服器，請稍後再試。', 'no network when tapped: a connection toast, no join'); }
  { const W = makeWorld(), c = W.ctx; const ts = Date.now(); W.tap({ id: 'same-1', ts }); await sleep(30); W.tap({ id: 'same-1', ts }); W.tap({ id: 'same-1', ts }); await sleep(30); ok(W.did('duelJoin') === 1, 'the same notification is handled once'); }
  { const W = makeWorld(), c = W.ctx, ts = Date.now(); c.pushGot({ id: 'inv7', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: ts - 5000 }); await sleep(30); c.PUSH.open = null;
    c.pushGot({ id: 'inv7', room: 'M8Q3', from: 7, song: 'minuetg', d: 2, ts }); await sleep(30); ok(W.did('duelJoin') === 2 && !c.PUSH.open, 'a second invitation of the same friend (same identifier, later send time) is handled too'); }
  { const W = makeWorld(), c = W.ctx; c.FD.inv = { id: 9, name: 'Live', room: 'AAAA', song: 0, d: 1, exp: Date.now() + 50000 }; c.pushGot({ id: 'l1', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: Date.now() }, true); await sleep(30);
    ok(c.FD.inv.room === 'AAAA' && c.PUSH.open, 'a live invitation is not replaced by a waiting notification'); c.FD.inv = null; c.pushRun(); await sleep(30); ok(c.FD.inv && c.FD.inv.room === 'K7P2', 'and the notification is shown after it'); }
  { const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; c.PUSH.want = true; const api = c.api; c.api = async (p, b) => { const j = await api(p, b); return p === '/fr/push/reg' ? { error: 'net', _s: 0 } : j; }; const r = await c.pushReg();
    ok(r === false && W.server.has(W.token) && W.ls.get('ppl-push-un') === W.token, 'the answer is lost after the server kept the token: noted for a later unreg'); }
  { const W = makeWorld(), c = W.ctx; c.FD.ws = { readyState: 1 }; c.pushFg({ id: 'f1', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: Date.now() }); await sleep(30);
    ok(!c.PUSH.open && !W.card().shown && W.did('frLoad') === 0, 'foreground push with the friends socket connected: dropped (the live invitation covers it)'); }
  { const F2 = Date.now(), W = makeWorld(), c = W.ctx; c.FD.ws = null; c.pushFg({ id: 'f2', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: F2 }); await sleep(30);
    ok(W.card().shown && W.card().k === 'inv' && W.did('duelJoin') === 0 && c.FD.inv.push, 'foreground push, socket not connected: an in-app card (加入 / 稍後), no automatic join');
    c.pushFg({ id: 'f2', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: F2 }); await sleep(20); ok(W.did('frLoad') === 1, 'the same foreground notification is not handled twice'); }
  { const W = makeWorld(), c = W.ctx; c.FD.ws = { readyState: 0 }; c.pushFg({ id: 'f3', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: Date.now() }); await sleep(30); ok(W.card().shown, 'foreground push, socket still connecting: the card shows'); }

  // ================= 6. the empty-room check =================
  { const W = makeWorld(), c = W.ctx; W.tap(); await sleep(30);
    ok(W.did('duelJoin') === 1 && c.DU.pushChk, 'joined from a notification: the check is armed');
    const r = W.room([{ i: 0, name: 'Me' }]); await sleep(5);
    ok(r === undefined && W.did('duelLeave') === 1 && W.card().k === 'end' && W.card().shown && W.el('#invOk').textContent === '回邀', 'first room message with nobody but me: left again, "邀請已結束" + 回邀');
    ok(c.DU.pushChk === null, 'the check is used up');
  }
  { const W = makeWorld(), c = W.ctx; W.tap(); await sleep(30);
    const r = W.room([{ i: 0, name: 'Me' }, { i: 1, name: 'Amy' }]);
    ok(r === 'went-on' && W.did('duelLeave') === 0 && !c.DU.pushChk, 'the inviter is in the room: stays (not mistaken for empty)'); }
  { const W = makeWorld(), c = W.ctx; W.tap(); await sleep(30);
    const r = W.room([{ i: 0, name: 'Me' }, { i: 1, name: 'bot', ai: true }, { i: 2, name: 'ghost', sh: true }]); await sleep(5);
    ok(r === undefined && W.did('duelLeave') === 1, 'only AIs and recorded opponents with me: counts as empty'); }
  { const W = makeWorld(), c = W.ctx; W.tap(); await sleep(30);
    const r = W.room([{ i: 0, name: 'Me' }, { i: 3, name: 'Zed' }]); ok(r === 'went-on' && W.did('duelLeave') === 0, 'another real player is there (not the inviter): stays'); }
  { const W = makeWorld(), c = W.ctx; // a normal join never arms the check
    vm.runInContext('frJoin({room:"QQQQ"})', c); ok(!c.DU.pushChk, 'a normal join (not from a notification) does not arm the check');
    const r = W.room([{ i: 0, name: 'Me' }]); ok(r === 'went-on' && W.did('duelLeave') === 0, 'a normal join into an empty room is left alone'); }
  { const W = makeWorld(), c = W.ctx; W.tap(); await sleep(30); W.joinFail(); await sleep(5);
    ok(W.did('duelLeave') === 1 && W.card().k === 'end', 'the room is gone (the join fails): the ended card'); }

  { // the live invitation arrives while the list is loading: it stays, the notification waits
    const W = makeWorld(), c = W.ctx, live = { id: 9, name: 'Live', room: 'LIVE', song: 0, d: 1, exp: Date.now() + 50000 }; W.loadHook = async () => { c.FD.inv = live; };
    c.pushGot({ id: 'l2', room: 'K7P2', from: 7, song: 'minuetg', d: 2, ts: Date.now() }, true); await sleep(30);
    ok(c.FD.inv === live && c.PUSH.open && !c.PUSH.run, 'a live invitation that arrives while the list loads is not replaced'); }
  { // a notification card kept back (busy) does not swallow toasts, not even a second one right after the first
    const W = makeWorld(), c = W.ctx; c.FD.inv = { id: 7, name: 'Amy', room: 'K7P2', song: 0, d: 1, exp: Date.now() + 50000, push: true }; W.el('#invT').dataset.k = 'inv'; W.el('#invT').hidden = true;
    c.toast('ONE'); ok(W.card().A === 'ONE', 'toast while the notification card is hidden'); c.toast('TWO'); ok(W.card().A === 'TWO', 'and a second toast straight after');
    W.el('#invT').dataset.k = 'inv'; W.el('#invT').hidden = false; c.toast('THREE'); ok(W.card().A === 'TWO', 'a visible invitation card is not covered by a toast'); }
  ok(/PUSH\.on=PUSH\.want=false;PUSH\.open=null;/.test(cut('function doWipe', '\n}')), 'deleting the data resets the whole switch (on, want, open)');

  // ================= 7. cards do not overwrite each other =================
  { const W = makeWorld(), c = W.ctx; c.FD.inv = { id: 9, name: 'Live', room: 'LIVE', song: 0, d: 1, exp: Date.now() + 50000 };
    c.pushEnded(7, 'Amy'); ok(c.FD.inv && c.FD.inv.room === 'LIVE' && W.el('#invT').dataset.k !== 'end', 'an ended card does not clear a live invitation (and does not replace it)'); }
  { const W = makeWorld(), c = W.ctx; c.pushEnded(7, 'Amy'); c.toast('hello'); ok(W.card().k === 'end' && W.card().A === '邀請已結束', 'a toast does not cover the ended card'); }
  { const W = makeWorld(), c = W.ctx; c.toast('hello'); ok(W.card().k === 'note' && W.card().A === 'hello', 'a toast shows when no card is up (control)'); }
  { const W = makeWorld(), c = W.ctx; const pn = (j, n, t) => vm.runInContext('pushNote(' + JSON.stringify(j) + ',' + JSON.stringify(n) + ',' + t + ')', c); ok(pn({ push: 'limited' }, 'Amy', false) === '目前無法再通知 Amy，請稍後再試' && pn({ push: 'limited' }, 'Amy', true) === '目前無法再通知 Amy，請稍後再試，或將房號提供給對方。', 'limited: 「目前無法再通知」 wording'); }

  // ================= 8. a registration that finishes after the switch went off =================
  { const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; c.PUSH.want = true; c.PUSH.on = true; W.delay.reg = 30;
    const p = c.pushReg(); await sleep(10); c.PUSH.want = false; const r = await p;
    ok(r === false && W.server.size === 0 && W.log.filter(l => l[0] === '/fr/push/unreg').length === 1, 'pushReg finished with the switch off: unregistered at once, answers false');
    ok(W.ls.get('ppl-push-tok') === '' && W.ls.get('ppl-push-un') !== W.token, 'the stored token is forgotten after a successful undo'); }
  { const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; c.PUSH.want = true; W.delay.reg = 30; W.unregFail = true;
    const p = c.pushReg(); await sleep(10); c.PUSH.want = false; const r = await p;
    ok(r === false && W.ls.get('ppl-push-un') === W.token, 'the undo fails (no network): the token is written to ppl-push-un for the next start'); }
  { const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; c.PUSH.want = true; const r = await c.pushReg(); ok(r === true && W.server.has(W.token) && W.ls.get('ppl-push-tok') === W.token, 'switch still on: pushReg keeps the registration'); }
  { // ppl-push-un is picked up at the next start while the switch is off
    const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; W.server.add(W.token); W.ls.set('ppl-push-un', W.token); c.PUSH.on = false; await c.pushBoot(); await sleep(30);
    ok(!W.server.has(W.token) && W.ls.get('ppl-push-un') === '', 'start with the switch off and a pending "off": the server is told now'); }

  // ================= 9. the switch always ends where the player left it =================
  const press = (W, times, gap) => (async () => { for (let i = 0; i < times; i++) { W.el('#tPush').onclick(); if (gap) await sleep(gap); } })();
  { const W = makeWorld(), c = W.ctx; W.el('#tPush').onclick(); await sleep(60); ok(c.PUSH.on === true && c.PUSH.want === true && W.server.has(W.token) && W.ls.get('ppl-push') === '1', 'switch on: permission, token, server; the switch goes on'); }
  { const W = makeWorld(), c = W.ctx; W.grant = false; W.el('#tPush').onclick(); await sleep(60); ok(c.PUSH.on === false && c.PUSH.want === false && W.server.size === 0 && W.ask && W.ask.t === '通知尚未允許' && W.ask.go === '前往設定' && typeof W.ask.fn === 'function', 'permission refused: stays off, a dialog with a 前往設定 button says why (P-11)'); }
  { const W = makeWorld(), c = W.ctx; W.regFail = true; W.el('#tPush').onclick(); await sleep(60); ok(c.PUSH.on === false && c.PUSH.want === false && W.el('#invA').textContent === '目前無法連線至伺服器，請稍後再試。', 'server cannot be reached when pressed: stays off, a toast says so'); }
  { const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; c.PUSH.on = c.PUSH.want = true; W.regFail = true; await c.pushBoot(); await sleep(40); ok(c.PUSH.on === true && c.PUSH.want === true, 'a start with no network leaves the switch on (tried again at the next start)'); }
  { const W = makeWorld(), c = W.ctx; W.perm = 'denied'; c.PUSH.on = c.PUSH.want = true; W.ls.set('ppl-push', '1'); await c.pushBoot(); await sleep(40); ok(c.PUSH.on === false && c.PUSH.want === false && W.ls.get('ppl-push') === '0', 'a start after notifications were switched off in the iPhone settings: the switch goes off'); }
  // random fast presses with random delays: the server, the phone and the switch must agree with the last press
  let bad = 0, runs = 0;
  for (let n = 0; n < 60; n++) {
    const W = makeWorld(), c = W.ctx; W.delay = { reg: (n * 7) % 25, unreg: (n * 11) % 20, request: (n * 5) % 15 }; if (n % 3 === 0) W.perm = 'authorized';
    const k = 1 + (n % 7), gap = (n * 3) % 12; let want = false;
    for (let i = 0; i < k; i++) { W.el('#tPush').onclick(); want = !want; if (gap) await sleep(gap); }
    await sleep(250); runs++;
    const good = c.PUSH.want === want && c.PUSH.on === want && W.server.has(W.token) === want && (W.ls.get('ppl-push') === '1') === want && !c.PUSH.busy;
    if (!good) { bad++; console.log('  diverged', JSON.stringify({ n, k, gap, want, W: c.PUSH.want, on: c.PUSH.on, server: W.server.size, ls: W.ls.get('ppl-push'), busy: c.PUSH.busy, delay: W.delay })); }
  }
  ok(bad === 0, 'random fast presses converge to the last position (' + (runs - bad) + '/' + runs + ')');
  { // pressed twice quickly while the first is on its way: on, off  -> ends off, nothing left registered
    const W = makeWorld(), c = W.ctx; W.delay.reg = 40; W.perm = 'authorized'; await press(W, 2, 10); await sleep(200);
    ok(c.PUSH.on === false && W.server.size === 0 && W.ls.get('ppl-push') === '0', 'on then off quickly: ends off and nothing stays registered'); }
  { const W = makeWorld(), c = W.ctx; W.delay.reg = 40; W.perm = 'authorized'; await press(W, 3, 10); await sleep(300);
    ok(c.PUSH.on === true && W.server.has(W.token) && W.ls.get('ppl-push') === '1', 'on, off, on quickly: ends on and registered'); }
  { // the unregister that cannot be told while turning off is retried: ppl-push-un, then the next start clears it
    const W = makeWorld(), c = W.ctx; W.perm = 'authorized'; W.el('#tPush').onclick(); await sleep(60); W.unregFail = true; W.el('#tPush').onclick(); await sleep(60);
    ok(c.PUSH.on === false && W.ls.get('ppl-push-un') === W.token, 'switch off with no network: the token waits in ppl-push-un');
    W.unregFail = false; c.PUSH.on = false; await c.pushBoot(); await sleep(40); ok(!W.server.has(W.token) && W.ls.get('ppl-push-un') === '', 'and the next start tells the server'); }

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e && e.stack || e); process.exit(1); });
