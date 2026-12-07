// PingPongLight multiplayer (protocol v2, 2..8 players): Arena = one room, Lobby = room list + quick match.
// See docs/multiplayer-protocol.md. Same hardening style as the two-player Room in index.js:
// per-socket token bucket, 512-byte messages, idle sweep, reserved codes, everything rebuilt from clamped fields.
import { CHARTS } from './charts.js';
import { cleanName, nameProblem, nameKey, NAME_MAX } from './names.js';
import { friendRequest, relations, pidOf, blockedBy } from './friends.js';
import { cosOf, NOCOS } from './cos.js';
import { duelJudge, parseLg, ordering, settle, duelFactsFor, duelWrite, LG_MAX } from './duel.js';
import { duelXp, aiSoloXp } from './level.js';
import * as AI from './ai.js';
import { aiName, aiAfter, daystatBump, centerOf, adjOf } from './aiapi.js';
import { achRecalc } from './ach.js';
import { pickShade, shadeRun } from './shade.js';
const cosOut = c => c ? { avatar: c.avatar, plate: c.plate, title: c.title, cmc: c.cmc } : NOCOS;   // what a seat wears (cos.js), only known for signed-in players

const SONGS = Object.keys(CHARTS).filter(k => !CHARTS[k].rw);   // quick match: regular songs only
const HELLO_MS = 5000;   // a connection that has not sent a hello with a version >= MIN_V by then is dropped (webSocketMessage: nothing but ping works without it)
const MAX_MSG = 512, MAX_V = 1000, V_PER_SEC = 20, V_BURST = 150, V_OVER = 100, COS_GAP = 3000;   // v = spectator frames (a looser size limit and their own rate limit, see relayV)
const BUCKET = 30, REFILL = 8, MAX_DROPS = 60;
const V_EVENTS = 10, EV_BURST = 40, EV_PER_SEC = 25, V_G_SLACK = 5;   // spectator frames (S-05): events kept per frame; events per socket (a bucket: burst, then per second); how far ahead of the round clock a frame's time may be (s)
const INV_MAX = 20, INV_TTL = 60000, INV_PUSH_TTL = 600000;      // room invites kept for the 邀約 achievement (friends.js /fr/invite tells this room via /inv)
const PEND_TRIES = 5, PEND_MAX = 10, PEND_MS = 5000;   // finished rounds not written to D1 yet: retried by the alarm, dropped after PEND_TRIES retries
const LG_KEYS = Array.from({ length: 8 }, (_, i) => 'lg:' + i);   // the raw beat logs of the round in progress (ctx.storage; never in the 2 KB socket attachment)
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
const IDLE_MS = 75000, SWEEP_MS = 30000;
const RESERVE_MS = 30 * 60000;
const ATK_GAP = 2000, CFG_GAP = 400, BOARD_GAP = 250, STUCK_MS = 20000;
const START_DELAY = 4500, FULL_WAIT = 3000, QM_WAIT = 8000;   // quick match: 8 s after the first player is in, the empty seats are filled with AI (v67; it used to wait 15 s for a second person)
const FILL_WAIT = 20000, FILL_GAP = [3000, 6000];   // a public room made by a person, with only its host in it: after FILL_WAIT an AI joins every 3..6 s until the room is full (the host can turn it off: cfg.fill)
const AI_GAP = 1200, TICK_MS = 700, AI_SAY_SEAT = 6000, AI_SAY_ROOM = 2000, AI_SAY_MAX = 12;   // AI: pause between filling the seats and the start (about 3 s: the room shows the AIs and their greetings before the race); board tick while AIs play; phrase gaps (one AI / the whole room)
const MAX_ROUND_MS = 15 * 60000;          // a round nobody finished in 15 min is closed by the sweep
const MAX_SCORE_STEP = 30000;
const LOBBY_TTL = 120000, LIST_MAX = 30, LOBBY_CAP = 500;
const PH_TTL = 15000, PEND_TTL = 10000, PH_CAP = 1000, UPSERT_GAP = 1000;   // placeholder life, pending-join life, placeholder cap, rename upsert throttle
// the nine ranks (F..SSS) plus what older apps send (S A B C D —); anything else becomes '—'. Passed through unchanged: old apps show an unknown rank as '—'.
const RANKS = ['SSS', 'SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', '—'];
const SAY_N = 64, SAY_GAP = 2200, REL_GAP = 800, FADD_GAP = 600;   // room phrases: highest index accepted (the client's append-only list holds the text); per-socket gaps
const int = (v, lo, hi) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; };
const rndSong = () => SONGS[crypto.getRandomValues(new Uint32Array(1))[0] % SONGS.length];
const isSong = v => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CHARTS, v);
const lobby = env => env.LOBBY.get(env.LOBBY.idFromName('lobby'));
const post = (stub, path, o) => stub.fetch('https://x' + path, { method: 'POST', body: JSON.stringify(o) });

export class Arena {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.rate = new Map(); this.lastBoard = 0; this.lastUp = 0; this.lastSweep = 0; this.upTimer = null; this.aiMem = null; this.aiLast = { room: 0, seat: new Map() }; }
  // quick-match wait; only shortenable on a local dev server (ALLOW_LOCAL=1), production is always 8 s
  wait() { const v = +this.env.QM_WAIT_MS; return this.env.ALLOW_LOCAL === '1' && Number.isFinite(v) && v >= 300 && v <= QM_WAIT ? v : QM_WAIT; }
  // fill wait; only shortenable on a local dev server (ALLOW_LOCAL=1, FILL_WAIT_MS), production is always 20 s. The gap between two AIs shrinks with it (3..6 s at 20 s)
  fillWait() { const v = +this.env.FILL_WAIT_MS; return this.env.ALLOW_LOCAL === '1' && Number.isFinite(v) && v >= 100 && v <= FILL_WAIT ? v : FILL_WAIT; }
  fillGap() { const k = this.fillWait() / FILL_WAIT; return Math.max(50, Math.round((FILL_GAP[0] + crypto.getRandomValues(new Uint32Array(1))[0] % (FILL_GAP[1] - FILL_GAP[0] + 1)) * k)); }
  fillOk(cfg) { return !!cfg && !cfg.qm && !!cfg.pub && !cfg.hostAi && cfg.fill !== false; }   // a person's public room with the AI fill on (private rooms, quick matches and AI rooms never fill)
  info(w) { try { return w.deserializeAttachment() || {}; } catch (e) { return {}; } }
  // rawSocks: every open connection, also one whose hello has not passed the version check yet (hv missing): only for seat numbers, the room-full check and the hello timer.
  // socks: the seats that count (v67.1): a connection counts for the host, 'everybody ready', the free seats, the room list and every broadcast only once its hello has passed (ping is answered before that, nothing else)
  rawSocks() { return this.ctx.getWebSockets().filter(w => w.readyState === 1 && !this.info(w).gone); }
  socks() { return this.rawSocks().filter(w => this.info(w).hv); }
  get(k, d) { return this.ctx.storage.get(k).then(v => v === undefined ? d : v); }
  send(w, o) { try { w.send(JSON.stringify(o)); } catch (e) {} }
  all(o) { for (const w of this.socks()) this.send(w, o); }
  // the seats that are in the round now: in a quick match a person who did not press 'again' stays on the result screen (a.bench) and does not play
  plays() { return this.socks().filter(w => !this.info(w).bench); }
  allPlay(o) { for (const w of this.plays()) this.send(w, o); }
  hostOf(s) { return s.length ? Math.min(...s.map(w => this.info(w).i)) : -1; }

  // ---- AI seats (v67) ----
  // An AI seat is { i, aid } in storage 'ais' (no socket). It sits in the room list, the board and the result like a person, but is never a valid seat (no account): its play is
  // ai.js aiRun() with the round's seed, so every instance of this room (and a woken one) knows the same log. round.ais = [{ i, aid, r }] fixes who played and with which rating.
  async aiSeats() { return this.get('ais', []); }
  aiDay() { return AI.dayOf(Date.now()); }
  async aiLoad() {                                    // the logs of the round in progress (memory; rebuilt after a wake)
    const round = await this.get('round', null);
    const nA = round && Array.isArray(round.ais) ? round.ais.length : 0, nS = round && Array.isArray(round.shs) ? round.shs.length : 0;
    if (!round || !(nA || nS)) { this.aiMem = null; return null; }
    if (this.aiMem && this.aiMem.rid === round.id) return this.aiMem;
    // ais: the AIs; shs: starshade seats (v67: another player's best run on this song and difficulty, replayed from its stored beat log; not an AI)
    this.aiMem = { rid: round.id, at: round.at, song: round.song, di: round.di, ais: (round.ais || []).map(a => ({ i: a.i, aid: a.aid, said: -1, run: AI.aiRun(a.aid, round.di, round.song, round.seed, a.r) })),
      shs: (round.shs || []).map(x => ({ i: x.i, pid: x.pid, name: x.name, ts: x.ts, cos: x.cos, run: shadeRun(x.log, round.di, x.score, x.acc) })) };
    return this.aiMem;
  }
  aiRows(now) {                                       // board rows of the AIs: [i, score, combo, life %, last judgement, fin, ok, aid]
    const m = this.aiMem; if (!m) return [];
    const rows = m.ais.map(a => {
      const pr = AI.progressAt(a.run, m.song, m.di, now - m.at), st = a.run.st[pr.k], out = pr.fin && !(a.run.whole && a.run.dead < 0);
      return [a.i, st[0], st[1], st[2], st[4], pr.fin ? 1 : 0, out ? 0 : 1, a.aid];
    });
    for (const x of m.shs || []) { const pr = AI.progressAt(x.run, m.song, m.di, now - m.at), st = x.run.st[pr.k]; rows.push([x.i, st[0], st[1], st[2], st[4], pr.fin ? 1 : 0, 1, 0]); }   // a starshade: the 8th column is 0 (not an AI)
    return rows;
  }
  async aiFill(now, cfg) {                            // after the wait: the empty seats get AIs, around the strength of the people in the room
    const all = this.socks(), s = all.filter(w => this.info(w).back), ais = await this.aiSeats(); let need = Math.min(8, cfg.max) - this.rawSocks().length - ais.length; if (need <= 0) return;   // (a connection that has not said hello yet already holds a seat)   // s: the people who will play (back in the room); a seat held by one who stayed on the result screen is not offered
    const add = [], used = this.rawSocks().map(w => this.info(w).i).concat(ais.map(x => x.i)), seat = () => { let i = 0; while (used.includes(i)) i++; used.push(i); return i; };
    // v67: the first empty seat goes to a starshade when this song and difficulty have one that fits (a person's best run, never one of the people here); the rest are AIs
    if (!ais.some(x => x.sh) && this.env.LB) {
      const pids = s.map(w => this.info(w).pid).filter(Boolean), sh = await pickShade(this.env.LB, this.env, cfg.song, cfg.di, pids, AI.hash(now, s.length, cfg.di, 0x70));
      if (sh) { add.push({ i: seat(), aid: 0, sh: { pid: sh.pid, name: sh.name, score: sh.score, acc: sh.acc, ts: sh.ts, log: sh.log, cos: sh.cos } }); need--; }
    }
    let center = null; if (this.env.LB) { try { center = await centerOf(this.env.LB, s.map(w => this.info(w).pid).filter(Boolean), cfg.di); } catch (e) {} }
    const aids = need > 0 ? AI.pickFill(need, center === null ? AI.DEFAULT_CENTER : center, cfg.di, now, ais.map(x => x.aid), AI.hash(now, s.length, cfg.di)) : [];
    for (const aid of aids) add.push({ i: seat(), aid });
    await this.ctx.storage.put('ais', ais.concat(add));
  }
  // phrases: queued in storage 'asay' [{ at, i, k }] (sorted), sent from the alarm; one AI at most every AI_SAY_SEAT, the whole room at most every AI_SAY_ROOM
  async sayLater(items) {
    if (!items.length) return;
    const q = (await this.get('asay', [])).concat(items).sort((a, b) => a.at - b.at).slice(0, AI_SAY_MAX);
    await this.ctx.storage.put('asay', q);
  }
  async sayRun(now) {
    const q = await this.get('asay', []); if (!q.length) return;
    const ais = await this.aiSeats(), keep = [], more = []; let sent = 0;
    for (const it of q) {
      if (it.at > now) { keep.push(it); continue; }
      if (!ais.some(a => a.i === it.i)) continue;     // that AI has left
      if (sent || now - this.aiLast.room < AI_SAY_ROOM) { keep.push({ ...it, at: Math.max(now, this.aiLast.room + AI_SAY_ROOM) + (sent ? AI_SAY_ROOM : 0) }); continue; }
      if (now - (this.aiLast.seat.get(it.i) || 0) < AI_SAY_SEAT) continue;   // this one spoke a moment ago: dropped
      this.aiLast.room = now; this.aiLast.seat.set(it.i, now); sent++;
      this.allPlay({ t: 'say', i: it.i, k: it.k });   // in a round only the people playing hear it (a person left on the result screen is not in it)
      if (!it.rp) { const c = this.aiChain(it, ais, now); if (c) more.push(c); }   // an AI phrase may draw one answer from another AI (an answer draws none)
    }
    if (more.length) keep.push(...more), keep.sort((a, b) => a.at - b.at), keep.length = Math.min(keep.length, AI_SAY_MAX);
    await this.ctx.storage.put('asay', keep);
  }
  // each AI may react to an event (kind: hello / praise / fail / gg); lo + up to span ms later. only: the one seat that may speak (undefined = every AI, each by its own chance)
  async aiSays(kind, now, lo, span, only) {
    const ais = await this.aiSeats(), items = [];
    for (const a of ais) {
      if (a.sh || (only !== undefined && a.i !== only)) continue;
      const r = AI.rngOf(a.aid, now, 0x61), k = AI.sayPick(a.aid, kind, r);
      if (k >= 0) items.push({ at: now + lo + Math.floor(r() * span), i: a.i, k });
    }
    await this.sayLater(items);
  }
  // an AI phrase just went out: at most ONE other AI (not the sender, not the shadow seat) answers 1.5..4 s later, each by its own small chance (AI.sayChainP). The answer carries rp so it never chains.
  aiChain(it, ais, now) {
    for (const a of ais) {
      if (a.sh || a.i === it.i) continue;
      const r = AI.rngOf(a.aid, now, it.i, it.k, 0x64); if (r() >= AI.sayChainP(a.aid)) continue;
      const k = AI.sayReply(a.aid, it.k, r, true); if (k < 0) continue;
      return { at: now + 1500 + Math.floor(r() * 2500), i: a.i, k, rp: 1 };
    }
    return null;
  }
  async aiReply(key, now) {                           // a person sent a phrase to the room: some AIs answer after 1..4 s
    const ais = await this.aiSeats(), items = [];
    for (const a of ais) { if (a.sh) continue; const r = AI.rngOf(a.aid, now, 0x62), k = AI.sayReply(a.aid, key, r); if (k >= 0) items.push({ at: now + 1000 + Math.floor(r() * 3000), i: a.i, k }); }
    await this.sayLater(items.slice(0, 2));
  }
  async aiTick(now) {                                 // while AIs play: the board moves, and an AI in a bad patch says so
    const m = await this.aiLoad(); if (!m) return;
    this.board(true);
    const items = [];
    for (const a of m.ais) {
      const k = AI.progressAt(a.run, m.song, m.di, now - m.at).k, run = AI.missRun(a.run, k);
      if (run >= 3 && a.said !== k - run) { a.said = k - run; const r = AI.rngOf(a.aid, k, 0x63), kk = AI.sayPick(a.aid, 'fail', r); if (kk >= 0) items.push({ at: now + 400 + Math.floor(r() * 900), i: a.i, k: kk }); }
    }
    await this.sayLater(items);
  }

  async fetch(req) {
    const url = new URL(req.url), now = Date.now();
    if (url.pathname === '/claim') {                  // called by /m/new and /m/match only
      const held = await this.get('resv');
      let o = {}; try { o = await req.json(); } catch (e) {}
      // an AI room (o.ai) may take a code nobody is connected to even when it is still reserved, but only when that code was an AI room before (cfg.hostAi) or has no room at all: the AI room a player
      // left a moment ago would otherwise come back as an empty room without its host; a private or ordinary room is never replaced
      const was = await this.get('cfg'), again = !!(o.ai && typeof o.ai === 'object') && (!was || !!was.hostAi);
      if (this.rawSocks().length || (held && now - held < RESERVE_MS && !again)) return Response.json({ ok: false });
      const qm = !!o.qm, cfg = { song: isSong(o.song) ? o.song : rndSong(), di: int(o.di, 0, 4), pub: qm || !!o.pub, max: int(o.max, 2, 8), vote: false, qm };
      let ais = [];
      const sp = o.ai;                                // an AI room from the lobby list (index.js, only when somebody walks in): its host and seats are made by ai.js aiRoomsAt
      if (again && sp && typeof sp === 'object' && isSong(sp.song) && Array.isArray(sp.ais) && sp.ais.every(AI.isAid)) {
        Object.assign(cfg, { song: sp.song, di: int(sp.di, 0, 4), max: int(sp.max, 2, 8), pub: true, qm: true, hostAi: sp.ais[0] });
        ais = sp.ais.slice(0, cfg.max - 1).map((aid, k) => ({ i: k, aid }));
      }
      await this.ctx.storage.put({ resv: now, cfg, phase: 'lobby', auto: null, gone: [], ais, asay: [], aiStale: false });
      return Response.json({ ok: true });
    }
    if (url.pathname === '/who') {                    // called by /fr/invite only: { pid } -> is this player sitting in this room right now (S-16)
      let o = {}; try { o = await req.json(); } catch (e) {}
      return Response.json({ in: Number.isInteger(o.pid) && o.pid > 0 && this.socks().some(w => this.info(w).pid === o.pid) });
    }
    if (url.pathname === '/inv') {                    // called by /fr/invite only (never reachable from a client): { from, to } player ids
      let o = {}; try { o = await req.json(); } catch (e) {}
      if (!Number.isInteger(o.from) || !Number.isInteger(o.to) || o.from < 1 || o.to < 1 || o.from === o.to || !this.socks().length || !(await this.get('cfg'))) return Response.json({ ok: false });   // no connected seat: nothing is written, no alarm
      const rest = (await this.get('invs', [])).filter(x => x.exp > now && !(x.from === o.from && x.to === o.to));
      const ttl = Number.isInteger(o.ttl) && o.ttl > INV_TTL ? Math.min(o.ttl, INV_PUSH_TTL) : INV_TTL;   // a notification invite (friends.js, push 'sent') lives as long as the notification (10 minutes); the live one stays 60 seconds
      rest.push({ from: o.from, to: o.to, exp: now + ttl });
      await this.ctx.storage.put('invs', rest.slice(-INV_MAX));
      return Response.json({ ok: true });
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const live = this.rawSocks();                     // (a connection that has not said hello yet still holds its seat number and a place)
    if (!live.length) {                               // empty room: only joinable if reserved recently
      const resv = await this.get('resv');
      if (!resv || now - resv > RESERVE_MS) return new Response('no such room', { status: 404 });
      await this.ctx.storage.put({ phase: 'lobby', auto: null, gone: [] });
    }
    const cfg = await this.get('cfg'); if (!cfg) return new Response('no such room', { status: 404 });
    const mc = url.pathname.match(/\/m\/ws\/([A-Z0-9]{4})$/); if (mc && mc[1] !== await this.get('code')) await this.ctx.storage.put('code', mc[1]);   // /claim does not carry the code; remember it from the first upgrade
    if ((await this.get('phase', 'lobby')) === 'play' && live.length) return new Response('round in progress', { status: 423 });
    if (live.length >= Math.min(8, cfg.max)) return new Response('room full', { status: 409 });
    let ais = await this.get('ais', []);
    if (ais.length && (live.length + ais.length >= Math.min(8, cfg.max) || (!cfg.qm && !cfg.hostAi))) {   // (a person's own room: any newcomer takes the seat of the AI that joined last)   // a person walks in: one AI gives the seat up (before the round starts); the host AI of an AI room goes last
      let k = ais.length - 1; while (k > 0 && cfg.hostAi && ais[k].aid === cfg.hostAi) k--;
      ais = ais.filter((_, j) => j !== k); await this.ctx.storage.put('ais', ais);
    }
    await this.ctx.storage.put('resv', now);
    const used = live.map(w => this.info(w).i).concat(ais.map(x => x.i)); let i = 0; while (used.includes(i)) i++;
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ i, name: '玩家' + (i + 1), ready: false, back: true, vote: null, fin: null, st: null, seen: now, born: now });   // hv (set by a hello that passed the version check) is still missing: nothing but ping is answered until then, and HELLO_MS later the socket is let go
    if (cfg.hostAi && !live.length && ais.length) await this.aiSays('hello', now, 800, 2200);   // the first person walks into an AI room: some of its AIs greet
    await this.sched(now);                            // (the room, the lobby list and the timers hear of this seat when its hello has passed; until then only the hello timer runs)
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- state broadcast helpers ----
  // this socket's relation to every other signed-in seat: { seat: 'f' | 'o' | 'i' | 'b' | 'n' }; guests are left out (no menu)
  async rels(ws) {
    const a = this.info(ws), r = {};
    if (a.pid && this.env.LB) {
      const others = this.socks().map(w => this.info(w)).filter(x => x.pid && x.i !== a.i && x.pid !== a.pid);
      let m = {}; try { m = await relations(this.env.LB, a.pid, [...new Set(others.map(x => x.pid))]); } catch (e) { return; }
      for (const x of others) r[x.i] = m[x.pid] || 'n';
    }
    this.send(ws, { t: 'rel', r });
  }
  async room(only) {
    const s = this.socks(); if (!s.length) return;
    const cfg = await this.get('cfg'), phase = await this.get('phase', 'lobby'), auto = await this.get('auto', null);
    const ais = await this.aiSeats(), day = this.aiDay(), hAi = cfg.hostAi ? ais.find(x => x.aid === cfg.hostAi) : null, host = hAi ? hAi.i : this.hostOf(s), votes = {};
    const players = s.map(w => { const a = this.info(w); if (cfg.vote && a.vote) votes[a.vote] = (votes[a.vote] || 0) + 1; return { i: a.i, name: a.name, ready: !!a.ready, back: !!a.back, vote: cfg.vote ? a.vote || null : null, ...cosOut(a.cos) }; })
      .concat(ais.map(x => x.sh ? { i: x.i, name: x.sh.name, ready: true, back: true, vote: null, ...cosOut(x.sh.cos), sh: 1, sd: x.sh.ts } : { i: x.i, name: aiName(x.aid), ready: true, back: true, vote: null, ...AI.aiCos(x.aid, day), ai: 1, aid: x.aid })).sort((a, b) => a.i - b.i);
    for (const w of only ? [only] : s) this.send(w, { t: 'room', code: await this.code(), you: this.info(w).i, host, players, cfg, votes, phase, auto: auto ? { at: auto.at } : null });
  }
  async summary() {
    const s = this.socks(), cfg = await this.get('cfg'); if (!cfg) return null;
    const h = s.find(w => this.info(w).i === this.hostOf(s)), ais = await this.aiSeats(), hAi = cfg.hostAi ? ais.find(x => x.aid === cfg.hostAi) : null;
    // n counts every seat (people and AIs), h only the people; a room with its AI host is listed as an AI room (ai: 1, aid, name)
    return { host: hAi ? aiName(hAi.aid) : h ? this.info(h).name : '', song: cfg.song, di: cfg.di, n: s.length + ais.length, h: s.length, max: cfg.max, phase: await this.get('phase', 'lobby'), qm: cfg.qm && !hAi, pub: cfg.pub, ...(hAi ? { ai: 1, aid: hAi.aid, name: aiName(hAi.aid) } : {}) };
  }
  async code() { return this.ctx.id.name || await this.get('code', ''); }
  async upsert() {
    this.lastUp = Date.now();
    try {
      const code = await this.code(), sm = await this.summary();
      if (this.socks().length && sm) await post(lobby(this.env), '/upsert', { code, ...sm });
      else await post(lobby(this.env), '/remove', { code });
    } catch (e) {}
  }
  async upsertSoon(now) {                             // at most one upsert per second; the last change is always sent
    const wait = UPSERT_GAP - (now - this.lastUp);
    if (wait <= 0) { await this.upsert(); return; }
    if (this.upTimer) return;
    this.upTimer = setTimeout(() => { this.upTimer = null; this.upsert(); }, wait);
  }
  board(force) {
    const now = Date.now(); if (!force && now - this.lastBoard < BOARD_GAP) return; this.lastBoard = now;
    const rows = this.plays().map(w => this.info(w)).sort((a, b) => a.i - b.i).map(a => a.fin ? [a.i, a.fin.s, a.st ? a.st[1] : 0, a.st ? a.st[2] : 0, a.st ? a.st[4] : 0, 1, a.fin.ok ? 1 : 0] : a.st ? [a.i, a.st[0], a.st[1], a.st[2], a.st[4], 0, 1] : [a.i, 0, 0, 0, 0, 0, 1]);
    this.allPlay({ t: 'board', p: rows.concat(this.aiRows(now)) });
  }
  // after a join/leave/config change: quick-match timers, alarm, lobby summary, room broadcast
  async afterChange(now) {
    await this.autoUpdate(now); await this.fillUpdate(now); await this.sched(now); await this.room(); await this.upsert();
  }
  async autoUpdate(now) {
    const cfg = await this.get('cfg'), phase = await this.get('phase', 'lobby'), s = this.socks(), n = s.filter(w => this.info(w).back).length, all = n === s.length;   // quick match counts only players back in the room
    if (!cfg || !cfg.qm || phase !== 'lobby' || n < 1) { await this.ctx.storage.put('auto', null); return; }
    let auto = await this.get('auto', null);
    if (!auto) {                                      // a new wait starts when the first person is back: AIs left over from the last round go (the host AI of an AI room stays), new ones come after the wait
      if (await this.get('aiStale', false)) await this.ctx.storage.put({ ais: (await this.aiSeats()).filter(x => cfg.hostAi && x.aid === cfg.hostAi), asay: [], aiStale: false });
      auto = { t0: now };
    }
    const ais = await this.aiSeats(), total = s.length + ais.length;
    auto.at = (auto.t0 ?? auto.t2 ?? now) + this.wait();   // t2: a wait stored by the version before v67
    if (total >= Math.min(8, cfg.max) && all) { if (!auto.full) auto.full = now; } else delete auto.full;
    if (auto.full) auto.at = Math.min(auto.at, auto.full + FULL_WAIT);
    if (auto.filled) auto.at = Math.min(auto.at, auto.filled + AI_GAP);   // the empty seats were filled: the round follows shortly (the greetings are sent if they can be, nobody waits for them)
    await this.ctx.storage.put('auto', auto);
  }
  // AI fill of a person's own public room (v67): the timer 'fl' = { at, q } runs while the host is alone in the room (phase lobby); q = the AIs picked for the empty seats (one pickFill call, so they spread around the host's level)
  async fillUpdate(now) {
    const cfg = await this.get('cfg'), phase = await this.get('phase', 'lobby'), s = this.socks(); let fl = await this.get('fl', null);
    const free = cfg ? Math.min(8, cfg.max) - this.rawSocks().length - (await this.aiSeats()).length : 0;   // (seats are counted with the connections still without a hello; "the host alone" counts only the people that said hello)
    if (!(this.fillOk(cfg) && phase === 'lobby' && s.length === 1 && free > 0)) { if (fl) await this.ctx.storage.put('fl', null); return; }
    if (!fl) { const ais = await this.aiSeats(); await this.ctx.storage.put('fl', { at: now + (ais.length ? this.fillGap() : this.fillWait()), q: [] }); }
  }
  async fillRun(now) {
    const fl = await this.get('fl', null); if (!fl || now < fl.at - 20) return;
    const cfg = await this.get('cfg'), phase = await this.get('phase', 'lobby'), s = this.socks(), ais = await this.aiSeats(), free = cfg ? Math.min(8, cfg.max) - this.rawSocks().length - ais.length : 0;
    if (!(this.fillOk(cfg) && phase === 'lobby' && s.length === 1 && free > 0)) { await this.ctx.storage.put('fl', null); return; }
    let q = (fl.q || []).filter(a => !ais.some(x => x.aid === a));
    if (!q.length) {
      let center = null; if (this.env.LB) { try { center = await centerOf(this.env.LB, s.map(w => this.info(w).pid).filter(Boolean), cfg.di); } catch (e) {} }
      q = AI.pickFill(free, center === null ? AI.DEFAULT_CENTER : center, cfg.di, now, ais.map(x => x.aid), AI.hash(now, ais.length, cfg.di, 0x71));
    }
    const aid = q.shift(); if (!aid) { await this.ctx.storage.put('fl', null); return; }
    const used = this.rawSocks().map(w => this.info(w).i).concat(ais.map(x => x.i)); let i = 0; while (used.includes(i)) i++;
    await this.ctx.storage.put({ ais: ais.concat([{ i, aid }]), fl: free - 1 > 0 ? { at: now + this.fillGap(), q } : null });
    await this.aiSays('hello', now, 300, 900, i);       // the newcomer greets by its own character
    await this.room(); await this.upsert();
  }
  async sched(now) {
    if (!this.rawSocks().length) return;
    const auto = await this.get('auto', null); let at = now + SWEEP_MS;
    if (auto && auto.at < at) at = Math.max(auto.at, now + 50);
    if ((await this.get('pend', [])).length) at = Math.min(at, now + PEND_MS);
    if ((await this.get('phase', 'lobby')) === 'play' && (await this.aiSeats()).length) at = Math.min(at, now + TICK_MS);   // AIs play: the board moves
    const q = await this.get('asay', []); if (q.length) at = Math.min(at, Math.max(now + 50, q[0].at));
    const fl = await this.get('fl', null); if (fl) at = Math.min(at, Math.max(now + 50, fl.at));
    for (const w of this.rawSocks()) { const x = this.info(w); if (!x.hv) at = Math.min(at, Math.max(now + 50, (x.born ?? x.seen ?? now) + HELLO_MS + 20)); }   // a socket still without its hello is let go on time
    await this.ctx.storage.setAlarm(at);
  }

  // ---- round control ----
  async startRound(now) {
    const cfg = await this.get('cfg'), all = this.socks(), s = cfg.qm ? all.filter(w => this.info(w).back) : all; let song = cfg.song;   // quick match: only those back in the room play; the others stay on their result screen (bench)
    if (!cfg.qm && cfg.vote) {                        // most votes wins; ties are random; no votes -> host's song
      const tally = {}; for (const w of s) { const v = this.info(w).vote; if (isSong(v)) tally[v] = (tally[v] || 0) + 1; }
      const top = Math.max(0, ...Object.values(tally)), best = Object.keys(tally).filter(k => tally[k] === top);
      if (best.length) song = best[crypto.getRandomValues(new Uint32Array(1))[0] % best.length];
    }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0], at = now + START_DELAY;
    // the round's snapshot (docs/design/ach-duel-spec.md 3.1): who sat where and which account, the host, kind and a round id. A seat that signs in later is not added;
    // an account in two seats makes both seats invalid (pid null, dup 1). fr0 (friend pairs at the start, for 八音和鳴) is filled in right after.
    const infos = s.map(w => this.info(w)), cnt = new Map();
    for (const x of infos) if (x.pid) cnt.set(x.pid, (cnt.get(x.pid) || 0) + 1);
    const seats = infos.map(x => ({ i: x.i, pid: x.pid && cnt.get(x.pid) === 1 ? x.pid : null, ...(x.pid && cnt.get(x.pid) > 1 ? { dup: 1 } : {}) })).sort((a, b) => a.i - b.i);
    const hs = seats.find(x => x.i === this.hostOf(s)), round = { at, song, di: cfg.di, id: hex(16), kind: cfg.qm ? 'qm' : 'room', host: hs && hs.pid ? hs.pid : null, seats, fr0: [] };
    let ais = await this.aiSeats();
    const here = new Set(seats.map(x => x.pid).filter(Boolean));
    if (ais.some(x => x.sh && here.has(x.sh.pid))) { ais = ais.filter(x => !(x.sh && here.has(x.sh.pid))); await this.ctx.storage.put('ais', ais); }   // a person who signed in after the fill: their own run does not play against them
    const aiOnly = ais.filter(x => !x.sh), shs = ais.filter(x => x.sh);
    if (ais.length) {                                 // the AIs of this round: who, with which rating today (the seed makes their logs, see aiLoad); the starshades: their stored runs
      let adj = new Map(); if (this.env.LB && aiOnly.length) { try { adj = await adjOf(this.env.LB, aiOnly.map(x => x.aid), cfg.di); } catch (e) {} }
      round.seed = seed; round.ais = aiOnly.map(x => ({ i: x.i, aid: x.aid, r: AI.rating(x.aid, cfg.di, AI.dayOf(now), adj.get(x.aid) || 0) }));
      if (shs.length) round.shs = shs.map(x => ({ i: x.i, pid: x.sh.pid, name: x.sh.name, ts: x.sh.ts, cos: x.sh.cos, score: x.sh.score, acc: x.sh.acc, log: x.sh.log }));
    }
    await this.ctx.storage.put({ phase: 'play', auto: null, gone: [], round });
    await this.ctx.storage.delete(LG_KEYS); this.aiMem = null;
    if (cfg.qm) await this.ctx.storage.put('cfg', { ...cfg, song: rndSong() });   // next round's song
    for (const w of all) { const a = this.info(w); if (s.includes(w)) { a.ready = false; a.fin = null; a.st = null; a.vote = null; a.finAt = 0; a.watch = -1; a.vr = null; a.lg = 0; a.cm = 0; delete a.bench; } else a.bench = true; w.serializeAttachment(a); const rb = this.rate.get(w); if (rb) rb.vg = -Infinity; }   // a new round's frame clock starts over (B-3): the previous round's last g must not drop this round's frames
    this.lastBoard = 0;
    const seatIs = s.map(w => this.info(w).i).concat(ais.map(x => x.i)).sort((x, y) => x - y);
    for (const w of s) this.send(w, { t: 'start', at, seed, song, di: cfg.di, n: s.length + ais.length, lg: 1, seats: seatIs });   // seats: who is in this round (a person left on the result screen is not)   // lg:1 = this server takes a beat log ({t:'lg'}); a client sends it only when the start says so (an old server would kick a message over 512 bytes)
    await this.room(); await this.upsert(); this.lastSweep = now; await this.sched(now);   // the start just refreshed the listing: the slow sweep counts from here
    await this.friendSnap(round);
  }
  async friendSnap(round) {                           // the friend pairs among the signed-in seats at the start (only 八音和鳴 reads them); failure = none = no 八音和鳴 for this round
    const ps = round.seats.filter(x => x.pid).map(x => x.pid); if (ps.length < 2 || !this.env.LB) return;
    try {
      const q = ps.map((_, k) => '?' + (k + 1)).join(',');
      const r = (await this.env.LB.prepare(`SELECT a, b FROM fships WHERE a IN (${q}) AND b IN (${q})`).bind(...ps).all()).results;
      const cur = await this.get('round', null); if (!cur || cur.id !== round.id) return;
      await this.ctx.storage.put('round', { ...cur, fr0: r.map(x => x.a + ':' + x.b) });
    } catch (e) {}
  }
  // The result screen comes from duel.js ordering(): a seat that sent a beat log (lg) is shown with the score, accuracy, combo and rank recomputed from it;
  // the others as they reported. v = 1: the round counts for this seat. A round that counts (2+ valid seats, long enough) is put in 'pend' first, then written to D1
  // (flushPend: INSERT OR IGNORE by round id; a failure stays in 'pend' for the alarm). Arena never runs achRecalc for it: the seats are told {t:'ach'} and sync themselves.
  async finishRound(now) {
    const round = await this.get('round', null);
    const recs = this.plays().map(w => { const a = this.info(w); return { i: a.i, name: a.name, cos: a.cos, fin: a.fin, vr: a.vr || null, n: a.st ? a.st[3] : 0, s: a.fin ? a.fin.s : (a.st ? a.st[0] : 0), off: false }; });
    for (const g of await this.get('gone', [])) recs.push({ ...g, off: true });
    const mem = round && ((Array.isArray(round.ais) && round.ais.length) || (Array.isArray(round.shs) && round.shs.length)) ? await this.aiLoad() : null;
    if (mem) for (const x of mem.shs || []) {         // a starshade: its stored best run, as it was (the result row says whose run it was and when)
      const r = x.run.res; recs.push({ i: x.i, name: x.name, cos: x.cos, sh: 1, sd: x.ts, fin: { s: r.s, ok: true, acc: r.acc / 10000, rank: r.rk, mc: r.mc }, vr: null, n: x.run.n, s: r.s, off: false });
    }
    if (mem) for (const a of mem.ais) {               // the AIs finished the whole song (or ran out of life) on their own: their result comes from their log, judged like a person's
      const vr = duelJudge(round.song, round.di, a.run.log, [], undefined); if (!vr) continue;
      recs.push({ i: a.i, name: aiName(a.aid), cos: AI.aiCos(a.aid, AI.dayOf(now)), ai: 1, aid: a.aid, fin: { s: vr.s, ok: !!vr.ok, acc: vr.acc / 10000, rank: vr.rk, mc: vr.mc }, vr, n: a.run.n, s: vr.s, off: false });
    }
    let ord = null; if (round && Array.isArray(round.seats)) { try { ord = ordering(round, recs, now); } catch (e) { ord = null; } }
    let out;
    if (ord) out = ord.rows.map(x => ({ i: x.i, name: x.name, s: x.s, ok: x.ok, acc: x.acc, rank: x.rank, mc: x.mc, ...cosOut(x.cos), v: x.v, ...(x.ai ? { ai: 1, aid: x.aid } : x.sh ? { sh: 1, sd: x.sd } : {}) }));
    else {                                            // no snapshot (should not happen): the old way, nothing counts
      const row = x => x.fin ? { i: x.i, name: x.name, s: x.fin.s, ok: x.fin.ok, acc: x.fin.acc, rank: x.fin.rank, mc: x.fin.mc, ...cosOut(x.cos), v: 0 } : { i: x.i, name: x.name, s: x.s, ok: false, acc: 0, rank: '—', mc: 0, ...cosOut(x.cos), v: 0 };
      const grp = x => x.fin ? (x.fin.ok ? 0 : 1) : (x.off ? 3 : 2);   // finished, failed, still-online unfinished, offline unfinished
      recs.sort((a, b) => grp(a) - grp(b) || b.s - a.s || a.i - b.i); out = recs.map(row);
    }
    const cfg = await this.get('cfg');
    if (ord && (ord.counts || ord.solo)) {          // a duel that counts, or one person with AIs (no duel row, only experience and what the AIs remember)
      const h1 = ord.rows.find(x => !x.ai), log1 = h1 ? await this.get('lg:' + h1.i, null) : null, pend = await this.get('pend', []);
      pend.push({ round, recs: recs.map(({ i, name, fin, vr, n, s, off, ai, aid, sh, sd, cos }) => ({ i, name, fin, vr, n, s, off, ...(ai ? { ai, aid } : sh ? { sh, sd, cos } : {}) })), now, log1, tries: 0 });
      await this.ctx.storage.put('pend', pend.slice(-PEND_MAX));
    }
    await this.ctx.storage.put({ phase: 'lobby', gone: [], round: null, ...(cfg && cfg.qm && mem ? { aiStale: true } : {}) });   // the AIs stay in the room while the result is shown; the next wait clears them
    await this.ctx.storage.delete(LG_KEYS); this.aiMem = null;
    const seated = this.plays();
    for (const w of this.socks()) { const a = this.info(w); a.ready = false; a.fin = null; a.st = null; a.finAt = 0; a.watch = -1; a.vr = null; a.lg = 0; if (cfg.qm && !a.bench) a.back = false; delete a.bench; w.serializeAttachment(a); }   // one who stayed on the result screen and pressed 'again' meanwhile keeps counting as back
    for (const w of seated) this.send(w, { t: 'res', r: out });
    if (mem && mem.ais.length) await this.aiSays('gg', now, 500, 2200);
    await this.afterChange(now);
    await this.flushPend(now);
  }
  // write the pending rounds to D1 (in order, each once: duels / duelp by INSERT OR IGNORE, so a retry after a half-seen failure is harmless), then tell the valid seats still here
  async flushPend(now) {
    if (this.flushing || !this.env.LB) return;
    this.flushing = true;
    try {
      const tried = new Set();
      for (let pass = 0; pass < 4; pass++) {
        const todo = (await this.get('pend', [])).filter(p => !tried.has(p.round.id)); if (!todo.length) break;
        const left = new Map();                       // round id -> the entry to keep (null: written, or given up)
        for (const p of todo) {
          tried.add(p.round.id);
          try {
            const ord = ordering(p.round, p.recs, p.now), res = settle(p.round, ord, await duelFactsFor(this.env.LB, p.round, ord, p.now), p.now, p.log1);
            const humans = new Map([...ord.seatInfo.entries()].filter(([, x]) => x.valid).map(([i, x]) => [i, x.pid]));
            if (res) { await duelWrite(this.env.LB, res); await daystatBump(this.env.LB, res.duel.day); for (const r of res.rows) for (const w of this.socks()) if (this.info(w).pid === r.pid) this.send(w, { t: 'ach' });
              // experience for the valid seats that finished (src/level.js duelXp): { t: 'lv', lv: <level state + gain, ups, rewards ...>, duel: { n, place, mult } } to that player's sockets
              try { for (const x of await duelXp(this.env.LB, res, p.round.at, p.now)) for (const w of this.socks()) if (this.info(w).pid === x.pid) this.send(w, { t: 'lv', lv: x.lv, duel: x.duel }); } catch (e) {}
              if (ord.ai) { try { await aiAfter(this.env.LB, p.round, ord.rows, humans, null, p.now); } catch (e) {} }
            } else if (ord.solo) {                      // one person and AIs: no duel, no rank; the single-player clear experience when the whole song was played (and judged)
              const so = ord.solo;
              if (so.pid && so.vr && so.vr.n >= ord.N && so.ok) {
                try { const x = await aiSoloXp(this.env.LB, p.round, so.pid, so.vr.acc, p.now); if (x) { await daystatBump(this.env.LB, AI.dayOf(p.now)); for (const w of this.socks()) if (this.info(w).pid === x.pid) this.send(w, { t: 'lv', lv: x.lv, duel: { n: 1, place: 1, mult: 1 } }); } } catch (e) {}
              }
              try { await aiAfter(this.env.LB, p.round, ord.rows, humans, null, p.now); } catch (e) {}
            }
            left.set(p.round.id, null);
          } catch (e) { left.set(p.round.id, p.tries < PEND_TRIES ? { ...p, tries: p.tries + 1 } : null); }
        }
        await this.ctx.storage.put('pend', (await this.get('pend', [])).filter(x => left.get(x.round.id) !== null).map(x => left.get(x.round.id) || x));
      }
      if ((await this.get('pend', [])).length) await this.ctx.storage.setAlarm(now + PEND_MS);
    } finally { this.flushing = false; }
  }
  allFin() { const s = this.plays(); return s.length > 0 && s.every(w => this.info(w).fin); }

  // ---- spectating (docs/spectate-spec.md): a seat that has finished may watch one that has not ----
  watching(w) { const k = this.info(w).watch; return Number.isInteger(k) ? k : -1; }
  wcnt(k) {                                           // tell seat k how many are watching (called whenever that number may have changed)
    const t = this.socks().find(w => this.info(w).i === k); if (!t) return;
    this.send(t, { t: 'wcnt', n: this.socks().filter(w => this.watching(w) === k).length });
  }
  setWatch(ws, k) {
    const a = this.info(ws), old = this.watching(ws); if (old === k) return;
    a.watch = k; ws.serializeAttachment(a);
    if (old >= 0) this.wcnt(old);
    if (k >= 0) this.wcnt(k);
  }
  endWatch(k) {                                       // seat k finished or left: everybody watching it is told and let go
    for (const w of this.socks()) if (this.watching(w) === k) { const x = this.info(w); x.watch = -1; w.serializeAttachment(x); this.send(w, { t: 'wend', i: k }); }
  }
  // a spectator frame {t:'v', ...} from a seat still playing: only to the connections watching it; never stored, never written to D1.
  // Handled before the normal token bucket (a 15 fps stream would exhaust it): its own bucket refills V_PER_SEC frames a second and
  // holds V_BURST (about 10 s of frames), so frames queued behind a network stall and delivered at once still pass.
  // Not exempt from flood protection: over the size limit is treated like any oversize message (the connection is dropped);
  // frames over the bucket are dropped silently and counted in vx, which drains at V_PER_SEC a second, so only a sustained
  // or very large excess (vx over V_OVER) drops the connection.
  async relayV(ws, msg) {
    const a = this.info(ws), now = Date.now(); if (a.gone) return;
    if (msg.length > MAX_V || new TextEncoder().encode(msg).length > MAX_V) { await this.drop(ws, 'bad message'); return; }
    const b = this.bucket(ws, now), dt = Math.max(0, now - b.vt) / 1000; b.vt = now;
    b.vtok = Math.min(V_BURST, b.vtok + dt * V_PER_SEC); b.vx = Math.max(0, b.vx - dt * V_PER_SEC);
    if (b.vtok < 1) { if (++b.vx > V_OVER) await this.drop(ws, 'flood'); return; }
    b.vtok -= 1;
    if (a.fin) return;
    const to = this.socks().filter(w => this.watching(w) === a.i); if (!to.length) return;
    let d; try { d = JSON.parse(msg); } catch (e) { return; }
    const f = await this.vFrame(d, b, now); if (!f) return;
    const out = JSON.stringify({ ...f, t: 'v', i: a.i });
    for (const w of to) { try { w.send(out); } catch (e) {} }
  }
  // A spectator frame rebuilt from whitelisted fields (S-05): nothing the sender wrote is passed on as it is. The checks are the ones the watching phone makes (game.js spFrame) plus the ones
  // only the server can: the frame time g never runs ahead of the round clock or back, at most V_EVENTS events a frame and EV_PER_SEC a second per sender. -> the frame, or null (dropped)
  async vFrame(d, b, now) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, r3 = v => Math.round(v * 1000) / 1000;
    if (!num(d.g, -5, 36000) || !Array.isArray(d.b) || d.b.length > 8) return null;
    const round = await this.get('round', null);
    if (round && Number.isFinite(round.at) && d.g > (now - round.at) / 1000 + V_G_SLACK) return null;   // from the future: the first frame cannot hold the whole replay
    if (d.g < b.vg) return null; b.vg = d.g;
    const bl = []; for (const q of d.b) { if (!Array.isArray(q) || !num(q[0], -.5, 1.5) || !num(q[1], -.5, 1.5)) return null; bl.push([r3(q[0]), r3(q[1])]); }
    b.evtok = Math.min(EV_BURST, (b.evtok ?? EV_BURST) + Math.max(0, now - (b.evt || now)) / 1000 * EV_PER_SEC); b.evt = now;
    const ev = [];
    if (Array.isArray(d.e)) for (const x of d.e.slice(0, V_EVENTS)) {
      let o = null;
      if (x === 'fog' || x === 'shrink') o = x;
      else if (Array.isArray(x) && (x.length === 3 || x.length === 5 || (x.length === 4 && x[0] === 'arc')) && num(x[1], -.5, 1.5) && num(x[2], -.5, 1.5)
        && (x[0] === 'bump' || x[0] === 'arc' || x[0] === 'arcw' || (Number.isInteger(x[0]) && x[0] >= 0 && x[0] <= 4))) {
        o = [x[0], r3(x[1]), r3(x[2])];
        if (x.length === 5 && Number.isInteger(x[0]) && x[0] <= 3 && Number.isInteger(x[3]) && x[3] >= 0 && x[3] < 1e5 && num(x[4], -30, 30)) o.push(x[3], r3(x[4]));
      }
      if (!o) continue;
      if (b.evtok < 1) break; b.evtok -= 1; ev.push(o);
    }
    const f = { g: r3(d.g), b: bl, e: ev, s: int(d.s, 0, 1e8), c: int(d.c, 0, 1e5), l: int(d.l, 0, 100), m: Number.isInteger(d.m) && d.m >= -1 && d.m <= 3 ? d.m : -1 };
    if (Array.isArray(d.k)) f.k = d.k.slice(0, 5).map(v => typeof v === 'string' && v.length <= 40 && /^[a-z]+.[a-z0-9]+$/.test(v) ? v : '');   // what the watched player wears (item ids, game.js dCos)
    return f;
  }

  // the seat's beat log {"t":"lg","log":[...],"star":[...],"seq":[...]}, once per round, sent just before 'fin' (docs/multiplayer-protocol.md). Handled before the 512-byte limit
  // like relayV: up to LG_MAX (characters and bytes; more is a bad message), but it does use the normal token bucket. Only while a round is on, only from a seat that was
  // signed in when the round started, only the first one; anything else is dropped silently. duelJudge recomputes right here; a log that does not pass leaves the seat
  // without 'vr' (not valid for this round) and nothing else happens to it. The raw log goes to ctx.storage (the winner's is kept in duels.log1).
  async relayLg(ws, msg) {
    const a = this.info(ws); if (a.gone) return;
    if (msg.length > LG_MAX || new TextEncoder().encode(msg).length > LG_MAX) { await this.drop(ws, 'bad message'); return; }
    if (!(await this.allow(ws))) return;               // the token bucket comes first: a seat that spams lg (not signed in, or one it already sent) is limited and finally kicked
    if (a.lg || !a.pid) return;
    if ((await this.get('phase', 'lobby')) !== 'play') return;
    const round = await this.get('round', null), seat = round && Array.isArray(round.seats) ? round.seats.find(x => x.i === a.i) : null;
    if (!seat || !seat.pid || seat.dup || seat.pid !== a.pid) return;
    a.lg = 1; ws.serializeAttachment(a);
    const d = parseLg(msg), j = d ? duelJudge(round.song, round.di, d.log, d.star, d.seq) : null; if (!j) return;
    const b = this.info(ws); if (b.gone) return;
    b.vr = j; ws.serializeAttachment(b);
    await this.ctx.storage.put('lg:' + a.i, msg);
  }
  // a seat just signed in: did a friend invite it to this room (friends.js told us via /inv) while the inviter is here too? Then the inviter gets 邀約.
  async checkInv(pid, now) {
    const invs = await this.get('invs', []); if (!invs.length) return;
    const live = invs.filter(x => x.exp > now), here = new Set(this.socks().map(w => this.info(w).pid).filter(Boolean));
    const hit = live.filter(x => x.to === pid && here.has(x.from)), keep = live.filter(x => !hit.includes(x));
    if (keep.length !== invs.length) await this.ctx.storage.put('invs', keep);
    for (const x of hit) {
      try {
        if (!(await this.env.LB.prepare('SELECT 1 FROM achs WHERE pid = ?1 AND ach = ?2').bind(x.from, '邀約').first())) await achRecalc(this.env.LB, x.from, now, null, false, ['邀約']);
        for (const w of this.socks()) if (this.info(w).pid === x.from) this.send(w, { t: 'ach' });
      } catch (e) {}
    }
  }

  // ---- socket lifecycle ----
  bucket(ws, now) { let b = this.rate.get(ws); if (!b) { b = { tok: BUCKET, t: now, drops: 0, atk: 0, cfg: 0, vtok: V_BURST, vt: now, vx: 0, evtok: EV_BURST, evt: now, vg: -Infinity }; this.rate.set(ws, b); } return b; }
  async allow(ws) {
    const now = Date.now(), b = this.bucket(ws, now);
    b.tok = Math.min(BUCKET, b.tok + (now - b.t) / 1000 * REFILL); b.t = now;
    if (b.tok >= 1) { b.tok -= 1; return b; }
    if (++b.drops > MAX_DROPS) await this.drop(ws, 'flood');
    return null;
  }
  async drop(ws, why) {                               // the single place a player leaves (kick, close, error, idle)
    const a = this.info(ws); if (a.gone) return;
    a.gone = true; try { ws.serializeAttachment(a); } catch (e) {}
    this.rate.delete(ws); try { ws.close(why ? 1008 : 1000, why || 'bye'); } catch (e) {}
    const now = Date.now(), phase = await this.get('phase', 'lobby'), seated = !!a.hv;   // (a connection that never passed its hello was no seat: nobody is told it left, it is no result row)
    if (seated && phase === 'play' && !a.bench) {
      const gone = await this.get('gone', []); gone.push({ i: a.i, name: a.name, cos: a.cos, fin: a.fin || null, s: a.fin ? a.fin.s : (a.st ? a.st[0] : 0), pid: a.pid || 0, n: a.st ? a.st[3] : 0, vr: a.vr || null });
      await this.ctx.storage.put('gone', gone);
    }
    if (seated) this.all({ t: 'left', i: a.i });
    if (seated) { this.endWatch(a.i); if (this.watching(ws) >= 0) this.wcnt(this.watching(ws)); }   // those watching this seat are let go; the seat this one watched has one viewer less
    if (!this.rawSocks().length) {   // (a connection still on its way to its hello keeps the room as it is: it may be the next player)
      await this.ctx.storage.put({ phase: 'lobby', auto: null, gone: [], round: null, resv: now, ais: [], asay: [], aiStale: false, fl: null });   // nobody is left: no AI stays either
      await this.ctx.storage.delete(LG_KEYS); this.aiMem = null;          // everybody left in the middle of a round: no raw log stays behind
      await this.upsert(); return;
    }
    await this.ctx.storage.put('resv', now);
    if (!seated) { await this.fillUpdate(now); await this.room(); await this.upsert(); await this.sched(now); return; }   // no seat was lost, but a newcomer may have made an AI give its seat up at the connect: the others and the lobby hear of that now
    if (phase === 'play' && !this.plays().length) {   // everybody who was playing left; the ones left on their result screen get an empty room
      await this.ctx.storage.put({ phase: 'lobby', auto: null, gone: [], round: null, ais: [], asay: [], aiStale: false }); await this.ctx.storage.delete(LG_KEYS); this.aiMem = null;
      for (const w of this.socks()) { const x = this.info(w); delete x.bench; w.serializeAttachment(x); }
      await this.afterChange(now); return;
    }
    if (phase === 'play' && this.allFin()) { await this.finishRound(now); return; }
    if (phase === 'lobby') {                          // the one who was not ready left: the rest may all be ready now
      const cfg = await this.get('cfg'), s = this.socks();
      if (cfg && !cfg.qm && s.length + (await this.aiSeats()).length >= 2 && s.every(w => this.info(w).ready)) { await this.startRound(now); return; }
    }
    await this.afterChange(now);
  }
  async webSocketClose(ws) { await this.drop(ws, ''); }
  async webSocketError(ws) { await this.drop(ws, ''); }

  async webSocketMessage(ws, msg) {
    if (typeof msg === 'string' && msg.startsWith('{"t":"v"')) { if (!this.info(ws).hv) return; await this.relayV(ws, msg); return; }   // spectator frames: the client writes t first
    if (typeof msg === 'string' && msg.startsWith('{"t":"lg"')) { if (!this.info(ws).hv) return; await this.relayLg(ws, msg); return; }   // a seat's beat log (see relayLg)
    if (typeof msg !== 'string' || msg.length > MAX_MSG) { await this.drop(ws, 'bad message'); return; }
    const b = await this.allow(ws); if (!b) return;
    let d; try { d = JSON.parse(msg); } catch (e) { return; }
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.t !== 'string') return;
    const a = this.info(ws), now = Date.now(); if (a.gone) return;
    if (now - (a.seen || 0) > 15000) { a.seen = now; ws.serializeAttachment(a); }
    if (d.t === 'ping') { this.send(ws, { t: 'pong', c: Number.isFinite(+d.c) ? +d.c : 0, s: now }); return; }
    if (d.t !== 'hello' && !a.hv) return;               // not a word before the hello has passed the version check
    const phase = await this.get('phase', 'lobby'), cfg = await this.get('cfg');
    if (phase === 'play' && !this.aiMem) await this.aiLoad();
    switch (d.t) {
      case 'hello': {
        if (!(Number.isInteger(d.v) && d.v >= AI.MIN_V)) { this.send(ws, { t: 'update' }); await this.drop(ws, 'update'); return; }   // forced update: an app that does not send v >= MIN_V is told so and let go
        if (!a.hv) {
          a.hv = 1;
          if (phase === 'play') { a.bench = true; a.back = true; }   // its hello came after the round had begun: it never got {t:'start'}, so it sits this round out on the result screen (and is back for the next one)
          ws.serializeAttachment(a); await this.afterChange(now);
        }   // (the socket is only counted as a seat from here: the host, the room list, the AI fill timer and the room broadcast all start now)
        if (phase !== 'lobby') return;
        const n = cleanName(d.name, NAME_MAX * 2); if (!n || n === a.name || nameProblem(n)) return;
        if (a.pid) return;                               // a signed-in seat shows its account's nickname, whatever its hello says (S-04)
        if (this.env.LB) { let taken = true; try { taken = !!(await this.env.LB.prepare('SELECT 1 FROM players WHERE nkey = ?1').bind(nameKey(n)).first()); } catch (e) {}   // a guest cannot wear a registered nickname: the seat keeps the name the server gave it (玩家N)
          if (taken) return; }
        const cur = this.info(ws); if (cur.gone || cur.pid) return;   // read again after the lookup: an 'auth' handled meanwhile has set pid / name / cos, and the copy read before must not write them back
        cur.name = n; ws.serializeAttachment(cur); await this.room();
        if (a.i === this.hostOf(this.socks())) await this.upsertSoon(now);   // only the host's name is in the lobby summary
        return;
      }
      // ---- friends from a room: the account id stays on the server (never in any message to other players) ----
      case 'auth': {                                  // { pk }: which account this seat is, once per socket
        if (a.pid || (a.authN || 0) >= 3 || !this.env.LB) return;
        a.authN = (a.authN || 0) + 1; ws.serializeAttachment(a);
        let pl = null; try { pl = await pidOf(this.env.LB, d.pk); } catch (e) {}
        if (!pl) return;
        let cm = null; try { cm = (await cosOf(this.env.LB, this.env, [pl.id])).get(pl.id) || null; } catch (e) {}
        const b2 = this.info(ws); b2.pid = pl.id; b2.acct = pl.name; b2.cos = cm; if (!pl.hidden) b2.name = pl.name; else if (!b2.name || b2.name === pl.name) b2.name = '玩家' + (b2.i + 1); ws.serializeAttachment(b2);   // the seat is shown under the account's nickname (S-04); a hidden nickname is not shown
        await this.room();                              // the others see what this seat wears
        if (b2.i === this.hostOf(this.socks())) await this.upsertSoon(now);
        for (const w of this.socks()) if (w === ws || this.info(w).pid) await this.rels(w);   // everyone signed in gets this seat's relation
        await this.checkInv(pl.id, now);
        return;
      }
      case 'cos': {                                   // the player changed what they wear: read it again (at most once per COS_GAP)
        if (!a.pid || !this.env.LB || now - (b.cos || 0) < COS_GAP) return; b.cos = now;
        let cm = null; try { cm = (await cosOf(this.env.LB, this.env, [a.pid])).get(a.pid) || null; } catch (e) { return; }
        const b2 = this.info(ws); if (b2.gone) return; b2.cos = cm; ws.serializeAttachment(b2);
        await this.room(); return;
      }
      case 'watch': {                                 // { i }: watch seat i (-1 = stop); only a finished seat, only during the round, only one still playing
        if (phase !== 'play' || !a.fin) return;
        if (d.i === -1) { this.setWatch(ws, -1); return; }
        const t = Number.isInteger(d.i) && d.i >= 0 && d.i <= 7 && d.i !== a.i ? this.socks().find(w => this.info(w).i === d.i) : null;
        if (!t || this.info(t).fin) { if (Number.isInteger(d.i)) this.send(ws, { t: 'wend', i: d.i }); if (this.watching(ws) >= 0 && this.watching(ws) === d.i) this.setWatch(ws, -1); return; }
        this.setWatch(ws, d.i); return;
      }
      case 'rel': { if (now - (b.rel || 0) < REL_GAP) return; b.rel = now; await this.rels(ws); return; }
      case 'fadd': {                                  // { i }: ask the player in seat i to be friends
        if (!a.pid || !this.env.LB || now - (b.fadd || 0) < FADD_GAP) return; b.fadd = now;
        if (!Number.isInteger(d.i) || d.i < 0 || d.i > 7) return;
        const t = this.socks().map(w => this.info(w)).find(x => x.i === d.i && x.pid && x.pid !== a.pid);
        if (!t) return;
        let r = { error: 'busy' };
        try {
          const db = this.env.LB;
          if (await db.prepare('SELECT 1 FROM fblocks WHERE (pid = ?1 AND target = ?2) OR (pid = ?2 AND target = ?1)').bind(a.pid, t.pid).first()) r = { error: 'blocked' };
          else r = await friendRequest(db, this.env, { id: a.pid, name: a.acct || a.name }, t.pid, now);
        } catch (e) {}
        this.send(ws, { t: 'fadd', i: t.i, r: r.friends ? 'f' : r.pending ? 'o' : r.error === 'already' ? 'f' : 'x' });
        return;
      }
      case 'say': {                                   // { k }: a preset phrase (never free text), shown over the seat
        if (phase !== 'lobby' || now - (b.say || 0) < SAY_GAP) return;
        const k = Number.isInteger(d.k) && d.k >= 0 && d.k < SAY_N ? d.k : -1; if (k < 0) return;
        b.say = now;
        const s = this.socks();
        let hide = new Set();
        if (a.pid && this.env.LB) { const others = s.map(w => this.info(w).pid).filter(x => x && x !== a.pid); try { hide = await blockedBy(this.env.LB, a.pid, others); } catch (e) {} }
        for (const w of s) { const x = this.info(w); if (!x.pid || !hide.has(x.pid)) this.send(w, { t: 'say', i: a.i, k }); }
        await this.aiReply(k, now); await this.sched(now);
        return;
      }
      case 'cfg': {
        if (phase !== 'lobby' || cfg.qm || a.i !== this.hostOf(this.socks())) return;
        if (now - b.cfg < CFG_GAP) { await this.room(ws); return; }
        b.cfg = now;
        const n = { ...cfg };
        if (d.song !== undefined) { if (!isSong(d.song)) { await this.room(ws); return; } n.song = d.song; }
        if (d.di !== undefined) n.di = int(d.di, 0, 4);
        if (d.pub !== undefined) n.pub = !!d.pub;
        if (d.vote !== undefined) n.vote = !!d.vote;
        if (d.fill !== undefined) n.fill = !!d.fill;      // the host's switch for the AI fill (this room only)
        if (d.max !== undefined) { n.max = int(d.max, 2, 8); if (n.max < this.socks().length) { await this.room(ws); return; } }
        if (JSON.stringify(n) === JSON.stringify(cfg)) { await this.room(ws); return; }
        await this.ctx.storage.put('cfg', n);
        { const ais = await this.aiSeats(), keep = n.fill === false || !n.pub ? 0 : Math.max(0, Math.min(8, n.max) - this.socks().length);   // switched off or made private: every AI goes at once; fewer seats: the latest AIs go
          if (!cfg.hostAi && ais.length > keep) await this.ctx.storage.put({ ais: ais.slice(0, keep), asay: [] }); }
        for (const w of this.socks()) {
          const x = this.info(w);
          if (n.song !== cfg.song || n.di !== cfg.di) x.ready = false;
          if (!n.vote) x.vote = null;
          w.serializeAttachment(x);
        }
        await this.fillUpdate(now); await this.sched(now); await this.room(); await this.upsert(); return;
      }
      case 'vote': {
        if (phase !== 'lobby' || !cfg.vote || !isSong(d.song) || a.vote === d.song) return;
        a.vote = d.song; ws.serializeAttachment(a); await this.room(); return;
      }
      case 'ready': {
        if (phase !== 'lobby' || cfg.qm) return;
        const v = !!d.v; if (v === !!a.ready) { await this.room(ws); return; }
        a.ready = v; ws.serializeAttachment(a);
        const s = this.socks();
        if (s.length + (await this.aiSeats()).length >= 2 && s.every(w => this.info(w).ready)) { await this.startRound(now); return; }   // (a host alone with AIs starts by itself)
        await this.room(); return;
      }
      case 'st': {
        if (phase !== 'play' || a.fin || a.bench) return;
        const s = int(d.s, 0, 1e8), prev = a.st ? a.st[0] : 0;
        if (s < prev) return;
        a.st = [Math.min(s, prev + MAX_SCORE_STEP), int(d.c, 0, 1e5), int(d.l, 0, 100), int(d.r, 0, 1e5), int(d.j, -1, 4)]; b.lastSt = now;
        const ms = a.st[1] >= 200 ? 200 : a.st[1] >= 100 ? 100 : a.st[1] >= 50 ? 50 : 0, praise = ms > (a.cm || 0);   // a long combo of this seat: an AI may applaud once per milestone
        if (praise) a.cm = ms;
        ws.serializeAttachment(a); this.board(false);
        if (praise && this.aiMem) { const ais = this.aiMem.ais; if (ais.length) { await this.aiSays('praise', now, 500, 1500, ais[AI.hash(now, ms) % ais.length].i); await this.sched(now); } }
        return;
      }
      case 'atk': {
        if (phase !== 'play' || a.fin || a.bench || !['bump', 'shrink', 'fog'].includes(d.k)) return;
        if (now - b.atk < ATK_GAP) return;
        const alive = this.plays().map(w => ({ w, a: this.info(w) })).filter(x => !x.a.fin)
          .sort((x, y) => (y.a.st ? y.a.st[0] : 0) - (x.a.st ? x.a.st[0] : 0) || x.a.i - y.a.i);
        const k = alive.findIndex(x => x.a.i === a.i), t = alive[k === 0 ? 1 : k - 1];
        if (k < 0 || !t) return;
        b.atk = now; this.send(t.w, { t: 'atk', from: a.i, k: d.k }); return;
      }
      case 'fin': {
        if (phase !== 'play' || a.fin || a.bench) return;
        a.fin = { s: int(d.s, 0, 1e8), ok: !!d.ok, acc: Math.max(0, Math.min(100, +d.acc || 0)), rank: RANKS.includes(d.rank) ? d.rank : '—', mc: int(d.mc, 0, 1e5) };
        a.finAt = now; ws.serializeAttachment(a); this.endWatch(a.i); this.board(true);
        if (this.allFin()) await this.finishRound(now);
        return;
      }
      case 'again': {
        if (phase === 'play') {
          if (a.bench) { if (cfg.qm && !a.back) { a.back = true; ws.serializeAttachment(a); await this.room(); } else await this.room(ws); return; }   // left out of this round: it counts as back for the next one
          if (!a.fin || now - (a.finAt || 0) < STUCK_MS) return;
          for (const w of this.plays()) { const x = this.info(w), xb = this.rate.get(w); if (!x.fin && xb && now - (xb.lastSt || 0) < 15000) return; }   // someone is still playing
          await this.finishRound(now); return;
        }
        if (cfg.qm && !a.back) { a.back = true; ws.serializeAttachment(a); await this.afterChange(now); return; }   // quick match: back in the room, counts toward the next countdown
        await this.room(ws); return;
      }
    }
  }

  async alarm() {
    const now = Date.now();
    for (const w of this.rawSocks()) if (now - (this.info(w).seen || 0) > IDLE_MS) await this.drop(w, 'idle');
    for (const w of this.rawSocks()) { const x = this.info(w); if (!x.hv && !x.gone && now - (x.born ?? x.seen ?? now) >= HELLO_MS) await this.drop(w, 'no hello'); }
    await this.flushPend(now);
    await this.fillRun(now);
    { const invs = await this.get('invs', []), live = invs.filter(x => x.exp > now); if (live.length !== invs.length) await this.ctx.storage.put('invs', live); }   // expired invites
    const s = this.socks(); if (!s.length) { if (this.rawSocks().length) await this.sched(now); return; }   // (only connections that have not said hello: the hello timer goes on)
    const phase = await this.get('phase', 'lobby'), auto = await this.get('auto', null), round = await this.get('round', null);
    if (phase === 'lobby' && auto && now >= auto.at - 20 && s.filter(w => this.info(w).back).length >= 1) {
      const cfg = await this.get('cfg');
      if (!auto.filled && s.length + (await this.aiSeats()).length < Math.min(8, cfg.max)) {   // the wait is over and seats are empty: AIs take them, the round follows in AI_GAP
        await this.aiFill(now, cfg); await this.ctx.storage.put('auto', { ...auto, filled: now, at: now + AI_GAP });
        await this.aiSays('hello', now, 300, 600);   // they greet while the room shows them, if the race has not started yet
        await this.room(); await this.upsert();
      } else await this.startRound(now);
    }
    else if (phase === 'play' && round && now - round.at > MAX_ROUND_MS) await this.finishRound(now);
    else {
      // while AIs play the alarm comes every TICK_MS: that tick moves the board and the phrases only; keeping the reservation and the lobby listing fresh is for the slow sweep (SWEEP_MS)
      const fast = phase === 'play' && (await this.aiSeats()).length > 0;
      if (phase === 'play') await this.aiTick(now);
      if (!fast || now - this.lastSweep >= SWEEP_MS) { this.lastSweep = now; await this.ctx.storage.put('resv', now); await this.upsert(); }
    }
    if (this.socks().length) await this.sayRun(now);
    if (this.rawSocks().length) await this.sched(now);
  }
}

// Lobby: summaries pushed by the rooms; list, and quick-match placement. Only reachable through index.js.
// Memory only (no storage writes): after a restart the rooms refill within 30 s from the Arenas' own refresh.
// Placeholders (quick-match rooms nobody joined yet) live 15 s and do not count toward LOBBY_CAP; `pend` holds the
// times of players sent to a room but not yet connected (10 s), so the real count n + pend decides free seats.
export class Lobby {
  constructor(ctx) { this.ctx = ctx; this.rooms = {}; }
  prune(now) {
    for (const k of Object.keys(this.rooms)) {
      const r = this.rooms[k];
      if (r.ph ? now - r.ts > PH_TTL : now - r.ts > LOBBY_TTL) { delete this.rooms[k]; continue; }
      if (r.pend.length) r.pend = r.pend.filter(t => now - t < PEND_TTL);
    }
  }
  evict() {                                          // over the cap: drop the emptiest, then oldest, real room
    const real = Object.values(this.rooms).filter(x => !x.ph);
    if (real.length < LOBBY_CAP) return;
    real.sort((a, b) => a.n - b.n || a.ts - b.ts); delete this.rooms[real[0].code];
  }
  async fetch(req) {
    const url = new URL(req.url), now = Date.now(); this.prune(now);
    if (url.pathname === '/list') {
      const di = int(url.searchParams.get('di') ?? -1, -1, 4), space = url.searchParams.get('space') === '1';
      const r = Object.values(this.rooms).filter(x => !x.ph && x.pub && x.n > 0 && (di < 0 || x.di === di) && (!space || (x.phase === 'lobby' && (x.h === undefined ? x.n : x.h) < x.max)))   // a seat held by an AI counts as free (an AI gives it up)
        .sort((a, b) => b.n - a.n || b.ts - a.ts).slice(0, LIST_MAX)
        .map(x => ({ code: x.code, host: x.host, song: x.song, di: x.di, n: x.n, max: x.max, phase: x.phase, qm: x.qm, ...(x.ai ? { ai: 1, aid: x.aid, name: x.name } : {}) }));
      return Response.json({ rooms: r, codes: Object.keys(this.rooms) });   // codes: every code in use (private rooms and waiting placeholders too), so a virtual AI room never takes one
    }
    if (url.pathname === '/stats') {                 // for /ai/stats: real rooms, the people in them, and every code in use (a virtual AI room never uses one of these)
      const real = Object.values(this.rooms).filter(x => !x.ph && x.n > 0);
      return Response.json({ rooms: real.length, humans: real.reduce((s, x) => s + (x.h === undefined ? x.n : x.h), 0), codes: Object.keys(this.rooms) });
    }
    if (url.pathname === '/match') {                 // synchronous with the in-memory map, so two callers cannot pick the same new code
      const di = int(url.searchParams.get('di') ?? -1, -1, 4), max = int(url.searchParams.get('max') ?? 4, 2, 8);
      const eff = x => (x.h === undefined ? x.n : x.h) + x.pend.length;   // people only: an AI does not hold a seat, it leaves when a person walks in (v67)
      const c = Object.values(this.rooms).filter(x => x.qm && x.phase === 'lobby' && eff(x) < x.max && x.max === max && (di < 0 || x.di === di))
        .sort((a, b) => eff(b) - eff(a) || b.ts - a.ts)[0];
      if (c) { c.pend.push(now); return Response.json({ code: c.code, create: false }); }
      const phs = Object.values(this.rooms).filter(x => x.ph);
      if (phs.length >= PH_CAP) { phs.sort((a, b) => a.ts - b.ts); delete this.rooms[phs[0].code]; }
      const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let code;
      const avoid = AI.aiCodes(now);   // never a code a virtual AI room uses
      do code = Array.from(crypto.getRandomValues(new Uint8Array(4)), x => ALPH[x % ALPH.length]).join(''); while (this.rooms[code] || avoid.has(code));
      this.rooms[code] = { code, host: '', song: '', di: di < 0 ? 1 : di, n: 0, pend: [now], max, phase: 'lobby', qm: true, pub: true, ph: true, ts: now };   // placeholder; the first real upsert replaces it
      return Response.json({ code, create: true, di: this.rooms[code].di, max });
    }
    let o = {}; try { o = await req.json(); } catch (e) { return new Response('bad', { status: 400 }); }
    if (typeof o.code !== 'string' || !/^[A-Z0-9]{4}$/.test(o.code)) return new Response('bad', { status: 400 });
    if (url.pathname === '/remove') { delete this.rooms[o.code]; return Response.json({ ok: true }); }
    if (url.pathname === '/upsert') {
      const old = this.rooms[o.code], n = int(o.n, 0, 8), h = o.h === undefined ? n : int(o.h, 0, 8);
      if (!old) this.evict();
      const pend = old ? old.pend.slice() : [];
      for (let k = Math.max(0, h - (old && !old.ph ? (old.h === undefined ? old.n : old.h) : 0)); k > 0 && pend.length; k--) pend.shift();   // players that really connected are no longer pending
      this.rooms[o.code] = { code: o.code, host: cleanName(o.host, NAME_MAX * 2), song: isSong(o.song) ? o.song : '', di: int(o.di, 0, 4), n, h, ais: n - h, pend, max: int(o.max, 2, 8), phase: o.phase === 'play' ? 'play' : 'lobby', qm: !!o.qm, pub: !!o.pub, ts: now, ...(o.ai && AI.isAid(o.aid) ? { ai: 1, aid: o.aid, name: cleanName(o.name, NAME_MAX * 2) } : {}) };
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  }
}
