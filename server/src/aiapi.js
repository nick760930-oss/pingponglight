// AI opponents: the database side and the HTTP side (企劃_v67 sections 2 and 3). The AIs themselves are in ai.js (pure); this file keeps what real players changed about them
// (aistate, aivs), the daily top 100 (aitop), the real play count (daystat), and answers GET /ai/stats, POST /ai/p, GET /ai/top, POST /ai/me.
import * as A from './ai.js';

const DAY_MS = 86400000, DIFFS = 5, REC_MAX = 10, ADJ_STEP = .012;
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const isPk = v => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
const diOf = v => { if (v === null || v === undefined || v === '' || typeof v === 'boolean') return -1; const n = Number(v); return Number.isInteger(n) && n >= 0 && n < DIFFS ? n : -1; };

// ---- real plays today ----
export async function daystatBump(db, day, n = 1) {
  try { await db.prepare('INSERT INTO daystat (day, plays) VALUES (?1, ?2) ON CONFLICT(day) DO UPDATE SET plays = plays + ?2').bind(day, n).run(); } catch (e) {}   // a database without migration 0014: nothing to count
}

// ---- the daily top 100 ----
const topMemo = new Map();                                 // 'day:di' -> [{ rank, aid, rating }] (this isolate's copy; the table is the truth)
async function topBuild(db, di, day) {
  const cands = A.baseCands(), idx = new Map(cands.map(c => [c.aid, c]));
  try {
    for (const r of (await db.prepare('SELECT aid, adj FROM aistate WHERE di = ?1 AND aid <= ?2 ORDER BY aid * (1.0 + adj), aid LIMIT 600').bind(di, 3000).all()).results) { const c = idx.get(r.aid); if (c) c.adj = r.adj; else cands.push({ aid: r.aid, adj: r.adj }); }
  } catch (e) {}
  return A.topRank(cands, di, day, 100).map(x => ({ rank: x.rank, aid: x.aid, rating: x.rating }));
}
// the day's top 100 of one difficulty: from aitop when it was written for this day, otherwise computed now and written
export async function topFor(db, di, day) {
  const key = day + ':' + di; if (topMemo.has(key)) return topMemo.get(key);
  let list = null;
  try { const rows = (await db.prepare('SELECT rank, aid, rating FROM aitop WHERE di = ?1 AND day = ?2 ORDER BY rank').bind(di, day).all()).results; if (rows.length === 100) list = rows; } catch (e) {}
  if (!list) {
    list = await topBuild(db, di, day);
    try { await db.batch([db.prepare('DELETE FROM aitop WHERE di = ?1').bind(di), ...list.map(x => db.prepare('INSERT INTO aitop (di, rank, aid, rating, day) VALUES (?1, ?2, ?3, ?4, ?5)').bind(di, x.rank, x.aid, x.rating, day))]); } catch (e) {}
  }
  if (topMemo.size > 40) topMemo.clear();
  topMemo.set(key, list); return list;
}
// hourly job: once a day (the first run after the Taiwan day turns over) each difficulty's top 100 is computed and stored; at most 400 candidates a difficulty, so the CPU stays small
export async function aiSweep(env) {
  if (!env.LB) return; const db = env.LB, day = A.dayOf(Date.now());
  for (let di = 0; di < DIFFS; di++) { try { await topFor(db, di, day); } catch (e) {} }
  try { await db.prepare('DELETE FROM aitop WHERE day < ?1').bind(day - 3).run(); } catch (e) {}
}

// ---- what a round did to the AIs (called by arena.js after a round was written) ----
// rows: the result of ordering() (best first, AI rows have ai = 1 and aid), humans: Map(seat i -> pid) of the valid seats that finished. For every (valid real player, AI) pair: the player's
// win or loss goes into aivs; for every AI: its rating moves a little (adj: a loss for the AI = better rank for the player = adj up), w / l and the last matches are updated, and peak follows.
export async function aiAfter(db, round, rows, humans, names, now) {
  const ais = rows.filter(r => r.ai), hs = rows.filter(r => humans.has(r.i)); if (!ais.length || !hs.length) return;
  const day = A.dayOf(now), di = round.di, vs = [];
  for (const a of ais) {
    const pos = rows.indexOf(a); let adj = 0, w = 0, l = 0; const rec = [];
    for (const h of hs) {
      const humanWon = rows.indexOf(h) < pos, pid = humans.get(h.i);
      vs.push([pid, a.aid, humanWon]);
      if (humanWon) { adj += ADJ_STEP; l++; } else { adj -= ADJ_STEP; w++; }
      rec.push({ p: pid, win: humanWon ? 0 : 1, di, song: round.song, day, ts: now });
    }
    try {
      // the counters are updated inside the statement (w = w + ?, adj = clamp(adj + ?)), so two rounds finishing at the same moment cannot overwrite each other; only the last-10 list is read first
      const old = await db.prepare('SELECT adj, peak, rec FROM aistate WHERE aid = ?1 AND di = ?2').bind(a.aid, di).first();
      const adj2 = Math.max(-A.ADJ_MAX, Math.min(A.ADJ_MAX, (old ? old.adj : 0) + adj));
      const rank = A.rankOfX(A.xOf(a.aid, di, day, adj2)), pk = Math.min(A.peakModel(a.aid, day), rank);
      let list = []; try { list = JSON.parse(old ? old.rec : '[]'); } catch (e) {}
      list = [...rec, ...list].slice(0, REC_MAX);
      await db.prepare(`INSERT INTO aistate (aid, di, adj, w, l, peak, rec, ts) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ON CONFLICT(aid, di) DO UPDATE SET adj = MAX(?9, MIN(?10, adj + ?11)), w = w + ?4, l = l + ?5, peak = CASE WHEN peak > 0 AND peak < ?6 THEN peak ELSE ?6 END, rec = ?7, ts = ?8`)
        .bind(a.aid, di, Math.max(-A.ADJ_MAX, Math.min(A.ADJ_MAX, adj)), w, l, pk, JSON.stringify(list), now, -A.ADJ_MAX, A.ADJ_MAX, adj).run();
    } catch (e) {}
  }
  for (const [pid, aid, won] of vs) {
    try { await db.prepare('INSERT INTO aivs (pid, aid, w, l, ts) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(pid, aid) DO UPDATE SET w = w + ?3, l = l + ?4, ts = ?5').bind(pid, aid, won ? 1 : 0, won ? 0 : 1, now).run(); } catch (e) {}
  }
}

// ---- answers ----
const nameMemo = new Map();
export const aiName = aid => { let n = nameMemo.get(aid); if (n === undefined) { if (nameMemo.size > 3000) nameMemo.clear(); n = A.nameOf(aid); nameMemo.set(aid, n); } return n; };
const joinedMs = p => p.joinedDay * DAY_MS - 8 * 3600e3;       // the start of the Taiwan day the AI joined

// the player's recent accuracy on a difficulty (basis points): the mean of the last 10 boards played on it; null when nothing was played
export async function recentAcc(db, pid, di) {
  const rows = (await db.prepare(`SELECT acc FROM scores WHERE pid = ?1 AND board LIKE ?2 AND hid = 0 ORDER BY ts DESC LIMIT 10`).bind(pid, '%-' + di).all()).results;
  return rows.length ? Math.round(rows.reduce((s, r) => s + r.acc, 0) / rows.length) : null;
}
// log rank (x) a set of players is about as good as; null when none of them has a record
export async function centerOf(db, pids, di) {
  const xs = [];
  for (const pid of pids) { try { const a = await recentAcc(db, pid, di); if (a !== null) xs.push(A.xOfAcc(a, di)); } catch (e) {} }
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
}

// what players have changed about these AIs (aistate.adj, a drift of their rating): Map(aid -> adj) for one difficulty; an AI nobody met has none
export async function adjOf(db, aids, di) {
  const m = new Map(); if (!aids.length) return m;
  const rows = (await db.prepare(`SELECT aid, adj FROM aistate WHERE di = ?1 AND aid IN (${aids.map((_, i) => '?' + (i + 2)).join(',')})`).bind(di, ...aids).all()).results;
  for (const r of rows) m.set(r.aid, r.adj);
  return m;
}

// simulated matches of an AI against other AIs (the same win model as a rating: the better side wins most of the time)
function simMatches(aid, day, n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const r = A.rngOf(aid, day, k, 0x60), d2 = day - Math.floor(k * .6 + r() * .9), di = Math.floor(r() * DIFFS);
    const x = A.xOf(aid, di, d2), oa = Math.max(1, Math.min(A.AI_N, Math.round(Math.exp(Math.max(0, x + (r() - .5) * 3)))));
    const xo = A.xOf(oa, di, d2), win = r() < 1 / (1 + Math.exp(-(xo - x) * .9));   // the one with the smaller log rank wins most of the time
    out.push({ vs: aiName(oa), ai: true, win: win ? 1 : 0, di, song: A.profile(aid).fav[Math.floor(r() * 3)], day: d2, ts: d2 * DAY_MS + k });
  }
  return out;
}
// today's rank and best rank so far of one AI on every difficulty (st: { di: { adj, peak } } from aistate). The card and the AI board both use it, so the level they show agrees.
async function rankPeaks(db, aid, day, st) {
  const rank = {}, peak = {};
  for (let di = 0; di < DIFFS; di++) {
    const adj = st[di] ? st[di].adj : 0, top = aid <= A.BASE_CANDS ? (await topFor(db, di, day)).find(t => t.aid === aid) : null;
    rank[di] = top ? top.rank : A.rankBeyond(aid, di, day, adj);
    peak[di] = Math.max(1, Math.min(st[di] && st[di].peak > 0 ? st[di].peak : Infinity, A.peakModel(aid, day), rank[di]));
  }
  return { rank, peak, best: Math.min(...Object.values(peak)) };
}
// a small response cache (the Cache API, one copy per data centre): make() runs when nothing fresh is there. Without the Cache API (tests) it just runs.
// memo: this isolate's own copy (same TTL): the Cache API may do nothing on *.workers.dev, and then the lobby, the hub and the database would be asked on every call
const memo = new Map(); export const aiCacheReset = () => memo.clear();
async function cached(key, ttl, make) {
  const now = Date.now(), m = memo.get(key); if (m && m.exp > now) return m.v;
  const v = await cachedApi(key, ttl, make);
  if (memo.size > 60) memo.clear();
  memo.set(key, { v, exp: now + Math.max(1, ttl) * 1000 }); return v;
}
async function cachedApi(key, ttl, make) {
  let c = null; try { c = caches.default; } catch (e) {}
  const rq = new Request('https://ppl-cache.invalid/' + key);
  if (c) { try { const hit = await c.match(rq); if (hit) return await hit.json(); } catch (e) {} }
  const v = await make();
  if (c) { try { await c.put(rq, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + Math.max(1, Math.floor(ttl)) } })); } catch (e) {} }
  return v;
}
async function aiCard(db, aid, pid, now) {
  const day = A.dayOf(now), p = A.profile(aid), acc = {}, st = {};
  try { for (const r of (await db.prepare('SELECT di, adj, peak, rec FROM aistate WHERE aid = ?1').bind(aid).all()).results) st[r.di] = r; } catch (e) {}
  const { rank, peak, best } = await rankPeaks(db, aid, day, st);
  for (let di = 0; di < DIFFS; di++) acc[di] = A.accNow(aid, di, day, st[di] ? st[di].adj : 0);
  const e = A.equip(aid, day);
  // the last 10: real matches (against players) mixed with simulated ones against other AIs, newest first
  let real = [];
  for (const s of Object.values(st)) { try { real.push(...JSON.parse(s.rec)); } catch (e2) {} }
  const names = new Map();
  if (real.length) { try { const ids = [...new Set(real.map(x => x.p))], q = ids.map((_, k) => '?' + (k + 1)).join(','); for (const r of (await db.prepare(`SELECT id, CASE WHEN hidden = 0 THEN name ELSE '' END AS name FROM players WHERE id IN (${q})`).bind(...ids).all()).results) names.set(r.id, r.name); } catch (e2) {} }
  real = real.filter(x => names.has(x.p)).map(x => ({ vs: names.get(x.p),   // a nickname hidden after reports shows as '' (the page writes its own generic name in the player's language)
     ai: false, win: x.win, di: x.di, song: x.song, day: x.day, ts: x.ts }));
  const recent = [...real, ...simMatches(aid, day, REC_MAX)].sort((a, b) => b.ts - a.ts).slice(0, REC_MAX).map(({ vs, ai, win, di, song, day: d }) => ({ vs, ai, win, di, song, day: d }));
  const card = { aid, name: aiName(aid), region: p.region, lv: A.levelAt(aid, day, best), joined: joinedMs(p), rank, peak, acc, fav: p.fav, eq: e, own: A.ownCount(aid, day), recent };
  if (pid) { try { const v = await db.prepare('SELECT w, l FROM aivs WHERE pid = ?1 AND aid = ?2').bind(pid, aid).first(); card.vsMe = { w: v ? v.w : 0, l: v ? v.l : 0 }; } catch (e2) { card.vsMe = { w: 0, l: 0 }; } }
  return card;
}

// GET /ai/stats, GET /ai/top?di=, POST /ai/p { aid, di, pk }, POST /ai/me { pk, di }. Everything is JSON; errors are { error }.
export async function handleAi(req, env, path, who, H, limited) {
  const json = (o, s = 200, extra) => Response.json(o, { status: s, headers: { ...H, ...extra } });
  if (!env.LB) return json({ error: 'off' }, 503);
  const url = new URL(req.url), now = Date.now(), db = env.LB, day = A.dayOf(now);
  const post = req.method === 'POST';
  if (req.method !== 'GET' && !post) return json({ error: 'method' }, 405);
  if (await limited(env, 'ai:' + who)) return json({ error: 'slow' }, 429, { 'Retry-After': '60' });
  let body = {};
  if (post) {
    if (+(req.headers.get('Content-Length') || 0) > 2048) return json({ error: 'big' }, 413);
    try { const t = await req.text(); if (t.length > 2048) return json({ error: 'big' }, 413); body = JSON.parse(t); } catch (e) { return json({ error: 'bad' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad' }, 400);
  }
  const Q = k => post ? body[k] : url.searchParams.get(k);
  { const v = Number(Q('v')); if (!(Number.isInteger(v) && v >= A.MIN_V)) return json({ error: 'update' }, 426); }   // forced update: every /ai/ request carries v (MIN_V in ai.js)
  if (path === '/ai/stats' && !post) {            // 10 s in the Cache API: the page polls it, and it asks the lobby and the hub
    const st = await cached('stats', 10, async () => {
      let rooms = { rooms: 0, humans: 0, codes: [] }, hub = 0, today = 0;
      try { if (env.LOBBY) rooms = await (await env.LOBBY.get(env.LOBBY.idFromName('lobby')).fetch('https://lobby/stats')).json(); } catch (e) {}
      try { if (env.HUB) hub = (await (await env.HUB.get(env.HUB.idFromName('hub')).fetch('https://hub/i/count', { method: 'POST', body: '{}' })).json()).n | 0; } catch (e) {}
      try { const r = await db.prepare('SELECT plays FROM daystat WHERE day = ?1').bind(day).first(); today = r ? r.plays : 0; } catch (e) {}
      const virt = A.aiRoomsAt(Math.floor(now / 60000)).filter(x => !rooms.codes.includes(x.code)).length;
      return { online: Math.max(hub, rooms.humans), today, aiOnline: A.aiOnline(now), rooms: rooms.rooms + virt };
    });
    return json({ ...st, minV: A.MIN_V });   // minV: the page compares it with its own version and asks the player to reload when it is older
  }
  if (path === '/ai/top' && !post) {              // the day's list does not change (aitop): the whole answer is kept until the day ends, at most an hour
    const di = diOf(Q('di')); if (di < 0) return json({ error: 'di' }, 400);
    const left = ((day + 1) * DAY_MS - 8 * 3600e3 - now) / 1000;
    return json(await cached('top:' + day + ':' + di, Math.min(3600, Math.max(30, left)), async () => {
      const top = await topFor(db, di, day), st = new Map();
      try {                                        // the best rank so far of every AI in the list (all difficulties), so the level agrees with its card
        const ids = top.map(t => t.aid), q = ids.map((_, k) => '?' + (k + 1)).join(',');
        for (const r of (await db.prepare(`SELECT aid, di, adj, peak FROM aistate WHERE aid IN (${q})`).bind(...ids).all()).results) { if (!st.has(r.aid)) st.set(r.aid, {}); st.get(r.aid)[r.di] = r; }
      } catch (e) {}
      const list = [];
      for (const t of top) { const e = A.aiCos(t.aid, day), p = A.profile(t.aid), { best } = await rankPeaks(db, t.aid, day, st.get(t.aid) || {}); list.push({ rank: t.rank, aid: t.aid, name: aiName(t.aid), region: p.region, lv: A.levelAt(t.aid, day, best), rating: t.rating, plate: e.plate, avatar: e.avatar, title: e.title }); }
      return { day, list };
    }));
  }
  if (path === '/ai/p' && post) {
    const aid = Number(Q('aid')); if (!A.isAid(aid)) return json({ error: 'aid' }, 400);
    let pid = 0; const pk = Q('pk');
    if (pk !== undefined && pk !== null && pk !== '') { if (!isPk(pk)) return json({ error: 'bad' }, 400); const pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(await sha(pk)).first(); if (pl) pid = pl.id; }
    return json(await aiCard(db, aid, pid, now));
  }
  if (path === '/ai/me' && post) {
    const di = diOf(body.di); if (di < 0 || !isPk(body.pk)) return json({ error: 'bad' }, 400);
    const pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(await sha(body.pk)).first(); if (!pl) return json({ error: 'noname' }, 400);
    const acc = await recentAcc(db, pl.id, di);
    return json({ rank: acc === null ? null : A.rankOfAcc(acc, di), acc, ...(acc !== null && A.belowAcc(acc, di) ? { below: 1 } : {}) });   // below: weaker than the weakest AI (the rank is then the last one, AI_N)
  }
  return json({ error: 'not found' }, 404);
}
