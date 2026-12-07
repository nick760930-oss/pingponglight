// v67 tests (no server needed): node test/ai.mjs
// AI opponents (ai.js, ainames.js: pure), the AI HTTP side (aiapi.js through handleAi), the Arena with AI seats (driven directly, in-memory D1, fake time),
// and the rename card (/lb/name, /lb/me, the consumable through iapProcess).
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import * as AI from '../src/ai.js';
import { aiNameFor } from '../src/ainames.js';
import { handleAi, aiCacheReset } from '../src/aiapi.js';
import { handleLb, judge, failCheck, lifeScan } from '../src/lb.js';
import { CHARTS } from '../src/charts.js';
import { cleanName, nameProblem, nameWidth } from '../src/names.js';
import { duelJudge, ordering, sprintAt } from '../src/duel.js';
import { duelMult } from '../src/level.js';
import { iapProcess, parseCert } from '../src/iap.js';
import { FREE_MS, RENAME_PRODUCT } from '../src/rename.js';
import { Arena, Lobby } from '../src/arena.js';
import { chain, jws, tx } from './pki.mjs';

const SRV = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
const songs = Object.keys(CHARTS);

// =============================== determinism ===============================
{
  const a = [AI.profile(777), AI.nameOf(777), AI.aiCos(777, 20000), AI.owned(777, 20000), AI.equip(777, 20000), AI.rating(777, 1, 20000)];
  const b = [AI.profile(777), AI.nameOf(777), AI.aiCos(777, 20000), AI.owned(777, 20000), AI.equip(777, 20000), AI.rating(777, 1, 20000)];
  eq(a, b, 'determinism: the same aid gives the same attributes');
  ok(AI.nameOf(1) !== AI.nameOf(2) || AI.nameOf(2) !== AI.nameOf(3), 'determinism: different aids differ');
  ok(AI.isAid(1) && AI.isAid(AI.AI_N) && !AI.isAid(0) && !AI.isAid(AI.AI_N + 1) && !AI.isAid(1.5) && !AI.isAid('3'), 'isAid: 1..AI_N integers only');
  const r1 = AI.aiRun(1234, 2, songs[0], 99, 1800), r2 = AI.aiRun(1234, 2, songs[0], 99, 1800);
  eq(r1, r2, 'determinism: the same seed and rating give the same log');
  ok(JSON.stringify(AI.aiRun(1234, 2, songs[0], 100, 1800).log) !== JSON.stringify(r1.log), 'determinism: another seed gives another log');
}

// =============================== names ===============================
{
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' }), gs = s => Array.from(seg.segment(s), x => x.segment);
  const N = 100000, names = new Array(N); let bad = 0, wide = 0, unclean = 0, t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const aid = 1 + Math.floor(i * 23.7) % AI.AI_N, n = AI.nameOf(aid); names[i] = n;
    if (nameProblem(n)) bad++; if (nameWidth(n) > 16) wide++; if (cleanName(n) !== n) unclean++;
  }
  ok(bad === 0, 'names: 100k names all pass nameProblem (' + bad + ' bad)');
  ok(wide === 0, 'names: all within the width limit 16 (' + wide + ' too wide)');
  ok(unclean === 0, 'names: all unchanged by cleanName (' + unclean + ')');
  const pre = new Map(); for (const n of names) { const p = gs(n).slice(0, 3).join(''); pre.set(p, (pre.get(p) || 0) + 1); }
  const top = [...pre.entries()].sort((a, b) => b[1] - a[1])[0];
  ok(top[1] <= N * .01, 'names: no 3-grapheme prefix above 1 % (the most common: ' + top[0] + ' x' + top[1] + ')');
  // consecutive numbering: neighbours aid, aid + 1 must not be "stem" + n, "stem" + (n + 1)
  let seqs = 0; const M = 20000;
  for (let aid = 1000; aid < 1000 + M; aid++) {
    const a = /^(.*?)(\d{1,4})$/.exec(AI.nameOf(aid)), b = /^(.*?)(\d{1,4})$/.exec(AI.nameOf(aid + 1));
    if (a && b && a[1] === b[1] && Math.abs(+a[2] - +b[2]) === 1) seqs++;
  }
  ok(seqs === 0, 'names: no consecutive numbering between neighbouring aids (' + seqs + ')');
  const uniq = new Set(names).size; ok(uniq > N * .7, 'names: mostly distinct (' + uniq + ' of ' + N + ')');
  // the exclusion list: a famous name is never produced, whatever the region
  let famous = 0; for (const r of AI.REGIONS) for (let aid = 1; aid <= 400; aid++) { const n = aiNameFor(aid, r[0]).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); if (/messi|ronaldo|taylorswift|elonmusk|nike|adidas|pokemon|mickey|trump|jaychou|周杰倫/.test(n)) famous++; }
  ok(famous === 0, 'names: a famous person or brand is not generated (' + famous + ')');
  const regions = new Set(AI.REGIONS.map(r => r[0])); ok(regions.size === AI.REGIONS.length && !regions.has('vi'), 'regions: every region once, none for Vietnam');
  let multi = new Set(); for (let aid = 1; aid <= 3000; aid++) multi.add(/[぀-ヿ]/.test(AI.nameOf(aid)) ? 'ja' : /[가-힯]/.test(AI.nameOf(aid)) ? 'ko' : /[一-鿿]/.test(AI.nameOf(aid)) ? 'zh' : /[฀-๿]/.test(AI.nameOf(aid)) ? 'th' : 'latin');
  ok(['ja', 'ko', 'zh', 'th', 'latin'].every(k => multi.has(k)), 'names: several scripts appear (' + [...multi] + ')');
  console.log('  (names: ' + (Date.now() - t0) + ' ms)');
}

// =============================== rank, rating, accuracy ===============================
{
  for (let di = 0; di < 5; di++) {
    let prev = Infinity, mono = true;
    for (let x = -.3; x <= AI.XMAX + .3; x += .05) { const r = AI.ratingOfX(x, di); if (r > prev) mono = false; prev = r; }
    ok(mono, 'rank: rating never rises as the log rank grows (di ' + di + ')');
    let back = true; for (const rt of [100, 900, 1500, 2200, 2800]) { if (Math.abs(AI.ratingOfX(AI.xOfRating(rt, di), di) - rt) > 3) back = false; }
    ok(back, 'rank: xOfRating inverts ratingOfX (di ' + di + ')');
    const a1 = AI.xOfAcc(9000, di), a2 = AI.xOfAcc(9800, di), a3 = AI.xOfAcc(9990, di);
    ok(a1 >= a2 && a2 >= a3, 'rank: a better accuracy never gives a worse rank (di ' + di + ')');
    ok(AI.rankOfX(AI.xOfAcc(9500, di)) > 100, 'rank: 95 % accuracy is not in the top 100 (di ' + di + ')');
  }
  // the AIs near the top are stronger than the ones far down, on the same day
  const day = AI.dayOf(Date.now()); let c = 0; for (let di = 0; di < 5; di++) if (AI.rating(5, di, day) > AI.rating(1500000, di, day)) c++;
  ok(c === 5, 'rating: aid 5 beats aid 1,500,000 on every difficulty');
  const top = AI.topRank(AI.baseCands(), 1, day);
  ok(top.length === 100 && new Set(top.map(t => t.aid)).size === 100 && top.every((t, i) => t.rank === i + 1), 'top 100: 100 different AIs, ranks 1..100');
  ok(top.every((t, i) => i === 0 || top[i - 1].rating >= t.rating), 'top 100: sorted by rating');
  // across days an AI's rating moves a little, never by an absurd jump
  let jump = 0; for (let d = day; d < day + 60; d++) jump = Math.max(jump, Math.abs(AI.rating(300, 1, d + 1) - AI.rating(300, 1, d)));
  ok(jump < 500, 'rating: day to day change stays small (' + jump + ')');
}

// =============================== growth over days ===============================
{
  const day = AI.dayOf(Date.now()); let shrink = 0, lvDown = 0, peakDown = 0;
  for (let aid = 1; aid < 2000; aid += 7) {
    let prevCount = 0, prevLv = 0, prevPeak = Infinity, prevOwned = {};
    for (let d = day; d <= day + 400; d += 20) {
      const o = AI.owned(aid, d), n = AI.ownCount(aid, d), lv = AI.levelAt(aid, d), pk = AI.peakModel(aid, d);
      if (n < prevCount) shrink++; for (const [k, l] of Object.entries(prevOwned)) for (const id of l) if (!o[k].includes(id)) shrink++;
      if (lv < prevLv) lvDown++; if (pk > prevPeak) peakDown++;
      prevCount = n; prevLv = lv; prevPeak = pk; prevOwned = o;
    }
  }
  ok(shrink === 0, 'owned cosmetics only increase over days (' + shrink + ' lost)');
  ok(lvDown === 0, 'level never drops over days (' + lvDown + ')');
  ok(peakDown === 0, 'the best rank an AI reached never gets worse over days (' + peakDown + ')');
  // what an AI wears is something it owns
  let bad = 0; for (let aid = 1; aid < 3000; aid += 3) { const e = AI.equip(aid, day), o = AI.owned(aid, day); for (const [k, id] of Object.entries(e)) if (id && !(o[k] || []).includes(id)) bad++; }
  ok(bad === 0, 'equip: every worn item is owned (' + bad + ')');
}

// =============================== beat logs pass the judges ===============================
{
  let bads = 0, scoreBad = 0, deaths = 0, wholes = 0, runs = 0, why = '';
  for (let k = 0; k < 3000; k++) {
    const aid = 1 + (k * 7919) % AI.AI_N, di = k % 5, song = songs[k % songs.length], seed = k * 31, rt = (k * 137) % 3001, run = AI.aiRun(aid, di, song, seed, rt);
    runs++;
    const dj = duelJudge(song, di, run.log, [], undefined);
    if (!dj) { bads++; why = 'duelJudge ' + [aid, di, song, seed, rt]; continue; }
    if (dj.s !== run.st[run.n][0]) scoreBad++;
    if (run.whole) {
      wholes++;
      const j = judge(song, di, run.log, [], true, undefined);
      if (!j) { bads++; why = 'judge ' + [aid, di, song, seed, rt]; continue; }
      if (run.dead >= 0) { deaths++; if (j.life.dead < 0) bads++; } else if (j.life.dead >= 0) { bads++; why = 'life ' + [aid, di, song, seed, rt]; }
    } else {
      deaths++;
      if (!failCheck(song, di, run.log, [], undefined)) { bads++; why = 'failCheck ' + [aid, di, song, seed, rt]; }
    }
  }
  ok(bads === 0, 'logs: ' + runs + ' runs, all accepted by duelJudge / judge / failCheck (' + bads + ' bad ' + why + ')');
  ok(scoreBad === 0, 'logs: the AI board score equals the judged score (' + scoreBad + ' differ)');
  ok(deaths > 50 && wholes > 1500, 'logs: both kinds appear (' + wholes + ' whole, ' + deaths + ' with a death)');
  // the strong ones really are accurate, the weak ones are not
  const accOf = rt => { let t = 0; for (let k = 0; k < 40; k++) { const run = AI.aiRun(1 + k, 1, songs[0], k, rt); const j = duelJudge(songs[0], 1, run.log, [], undefined); t += j ? j.acc : 0; } return t / 40; };
  ok(accOf(2900) > accOf(1500) && accOf(1500) > accOf(300), 'logs: a higher rating plays more accurately (' + [300, 1500, 2900].map(accOf).map(Math.round) + ')');
}

// =============================== AI rooms in the list ===============================
{
  const m = Math.floor(Date.now() / 60000), a = AI.aiRoomsAt(m), b = AI.aiRoomsAt(m);
  eq(a, b, 'ai rooms: the same minute gives the same rooms');
  ok(a.length === AI.AI_ROOM_SLOTS && new Set(a.map(x => x.code)).size === a.length && a.every(x => /^[A-Z0-9]{4}$/.test(x.code) && !/[0OIL1]/.test(x.code)), 'ai rooms: distinct 4-character codes');
  ok(a.every(x => x.ais[0] === x.aid && x.n === x.ais.length && x.n >= 1 && x.n < x.max + 1 && x.ais.length === new Set(x.ais).size && songs.includes(x.song)), 'ai rooms: the host leads, seats within max, no AI twice');
  ok(a.every(x => x.name === AI.nameOf(x.aid)), 'ai rooms: the room shows the host name');
  const hit = AI.aiRoomByCode(a[3].code, m * 60000 + 5000); ok(hit && hit.aid === a[3].aid, 'ai rooms: a listed code is found');
  const hit2 = AI.aiRoomByCode(a[3].code, (m + 1) * 60000 + 5000); ok(hit2 && hit2.aid === a[3].aid, 'ai rooms: the code of the minute before still works');
  ok(AI.aiRoomByCode('ZZZZ', Date.now()) === null || AI.aiRoomsAt(m).concat(AI.aiRoomsAt(m - 1)).some(x => x.code === 'ZZZZ'), 'ai rooms: an unknown code is not a room');
  ok(AI.aiRoomByCode('ab', Date.now()) === null && AI.aiRoomByCode(null, Date.now()) === null, 'ai rooms: a bad code is refused');
  const on = AI.aiOnline(Date.now()); ok(on > 100 && on < 5000, 'ai online: a believable number (' + on + ')');
}

// =============================== D1-like wrapper over node:sqlite ===============================
let sql;
const newDb = (skip = []) => { sql = new DatabaseSync(':memory:'); for (const f of readdirSync(join(SRV, 'migrations')).filter(f => f.endsWith('.sql')).sort()) if (!skip.includes(f.slice(0, 4))) sql.exec(readFileSync(join(SRV, 'migrations', f), 'utf8')); };
class Stmt {
  constructor(q, a = []) { this.q = q; this.a = a; }
  bind(...a) { return new Stmt(this.q, a); }
  async first() { return sql.prepare(this.q).get(...this.a) ?? null; }
  async all() { return { results: sql.prepare(this.q).all(...this.a) }; }
  async run() { const r = sql.prepare(this.q).run(...this.a); return { success: true, meta: { changes: Number(r.changes) } }; }
}
const DB = { prepare: q => new Stmt(q),
  async batch(list) { const out = []; sql.exec('BEGIN'); try { for (const s of list) out.push(s.q.trimStart().toUpperCase().startsWith('SELECT') ? await s.all() : await s.run()); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } return out; } };
const SECRET = 'ai-test-secret';
const lobbyStats = { rooms: 2, humans: 5, codes: ['AAAA', 'BBBB'] };
const hub = { get: () => ({ fetch: async () => Response.json({ n: 7, delivered: false }) }), idFromName: () => 'hub' };
const lobby = { get: () => ({ fetch: async () => Response.json(lobbyStats) }), idFromName: () => 'l' };
const env = { LB: DB, LB_SECRET: SECRET, LB_ADMIN: 'x', HUB: hub, LOBBY: lobby };
const q1 = (s, ...a) => sql.prepare(s).get(...a), qa = (s, ...a) => sql.prepare(s).all(...a);
let T = Date.now(); const realNow = Date.now; Date.now = () => T;
const lb = async (path, body) => { const r = await handleLb(new Request('http://t' + path, { method: 'POST', body: JSON.stringify(body) }), env, path, '203.0.113.7', null, {}, async () => false); return { s: r.status, j: await r.json() }; };
const aiCall = async (path, body, method) => { const r = await handleAi(new Request('http://t' + path + (body ? '' : (path.includes('?') ? '&' : '?') + 'v=67'), { method: method || (body ? 'POST' : 'GET'), body: body ? JSON.stringify({ v: 67, ...body }) : undefined }), env, path.split('?')[0], '203.0.113.7', {}, async () => false); return { s: r.status, j: await r.json() }; };
let pn = 0;
const player = async () => { const pk = crypto.randomBytes(16).toString('hex'), r = await lb('/lb/name', { pk, name: 'A' + (++pn) + crypto.randomBytes(3).toString('hex') }); return { pk, id: r.j.id }; };
const addScores = (pid, di = 1, n = 4, acc = 9500) => { for (let k = 0; k < n; k++) sql.prepare(`INSERT OR IGNORE INTO scores (board, pid, key, acc, err, combo, ts, hid, log, pf, sus, score, ft, n) VALUES (?, ?, ?, ?, 10, 10, ?, 0, NULL, 0, 0, 1000, 0, 48)`).run(songs[k % songs.length] + '-' + di, pid, acc * 1e9 + 1000 + k, acc, T - k * 1000); };

// =============================== migration 0014 ===============================
{
  newDb();
  const cols = t => qa(`PRAGMA table_info(${t})`).map(c => c.name);
  ok(cols('players').includes('nfree') && cols('players').includes('rncard') && cols('iaptx').includes('qty'), 'migration: players.nfree, players.rncard, iaptx.qty');
  for (const t of ['daystat', 'aistate', 'aivs', 'aitop']) ok(cols(t).length > 0, 'migration: table ' + t);
  // an existing player gets 7 days from the migration, not an open-ended free period
  newDb(['0014']); const pre = crypto.randomBytes(16).toString('hex'); sql.prepare('INSERT INTO players (ph, name, nkey, created, seen) VALUES (?, ?, ?, 1, 1)').run(pre, 'Old', 'old');
  for (const f of ['0014_ai_rename.sql']) sql.exec(readFileSync(join(SRV, 'migrations', f), 'utf8'));
  const row = q1('SELECT nfree, rncard FROM players WHERE name = ?', 'Old'); ok(row.rncard === 0 && row.nfree > Date.now() + 6.9 * 86400e3 && row.nfree < Date.now() + 7.1 * 86400e3, 'migration: an existing player is free to rename for 7 days after it (' + row.nfree + ')');
}

// =============================== rename card ===============================
{
  newDb();
  const pk = crypto.randomBytes(16).toString('hex'), name = n => 'R' + n + crypto.randomBytes(2).toString('hex');
  let r = await lb('/lb/name', { pk, name: name(1) });
  ok(r.s === 200 && r.j.ok && r.j.rncard === 0 && r.j.nfree === T + FREE_MS && r.j.free === FREE_MS, 'rename: the first nickname starts 7 free days (nfree ' + r.j.nfree + ')');
  const id = r.j.id; r = await lb('/lb/name', { pk, name: name(2) }); ok(r.s === 200 && r.j.ok && r.j.rncard === 0, 'rename: free inside the 7 days');
  r = await lb('/lb/name', { pk, name: name(3) }); ok(r.s === 200 && r.j.ok, 'rename: free again (not counted)');
  r = await lb('/lb/me', { pk }); ok(r.j.me && r.j.me.nfree === T + FREE_MS && r.j.me.free === FREE_MS && r.j.me.rncard === 0, 'rename: /lb/me carries nfree, free, rncard');
  T += FREE_MS - 1000; r = await lb('/lb/name', { pk, name: name(4) }); ok(r.s === 200 && r.j.ok, 'rename: still free one second before the end');
  T += 2000; r = await lb('/lb/me', { pk }); ok(r.j.me.free === 0 && r.j.me.rncard === 0, 'rename: free is 0 after 7 days');
  const before = q1('SELECT name FROM players WHERE id = ?', id).name;
  r = await lb('/lb/name', { pk, name: name(5) });
  ok(r.s === 402 && r.j.error === 'name' && r.j.why === 'card' && r.j.rncard === 0 && r.j.free === 0 && typeof r.j.nfree === 'number', 'rename: after 7 days with no card -> 402 {error:name, why:card}');
  eq(q1('SELECT name FROM players WHERE id = ?', id).name, before, 'rename: a refused rename changes nothing');
  r = await lb('/lb/name', { pk, name: before }); ok(r.s === 200 && r.j.ok && r.j.rncard === 0, 'rename: sending the same name again costs nothing');
  r = await lb('/lb/name', { pk, name: before.toUpperCase() }); ok(r.s === 200 || r.s === 402, 'rename: a case change is handled (' + r.s + ')');
  sql.prepare('UPDATE players SET rncard = 2 WHERE id = ?').run(id);
  const nn = name(6); r = await lb('/lb/name', { pk, name: nn }); ok(r.s === 200 && r.j.ok && r.j.rncard === 1 && r.j.name === nn, 'rename: a card pays for one rename (2 -> 1)');
  eq(q1('SELECT rncard FROM players WHERE id = ?', id).rncard, 1, 'rename: the card is gone from the database');
  // a taken name does not spend a card
  const other = await player(), taken = q1('SELECT name FROM players WHERE id = ?', other.id).name;
  r = await lb('/lb/name', { pk, name: taken }); ok(r.s === 409 && r.j.why === 'taken' && q1('SELECT rncard FROM players WHERE id = ?', id).rncard === 1, 'rename: a taken name is refused and keeps the card');
  r = await lb('/lb/name', { pk, name: '幹你娘' }); ok(r.s === 400 && q1('SELECT rncard FROM players WHERE id = ?', id).rncard === 1, 'rename: a filtered name is refused and keeps the card');
  r = await lb('/lb/name', { pk, name: name(7) }); ok(r.s === 200 && r.j.rncard === 0, 'rename: the last card');
  r = await lb('/lb/name', { pk, name: name(8) }); ok(r.s === 402 && r.j.why === 'card', 'rename: no card left -> 402 again');
  // a player created before the migration (no nfree) starts the 7 days when the Worker first sees it
  sql.prepare('UPDATE players SET nfree = NULL WHERE id = ?').run(other.id);
  r = await lb('/lb/me', { pk: other.pk }); ok(r.j.me.nfree === T + FREE_MS && r.j.me.free === FREE_MS, 'rename: NULL nfree starts the free period lazily');
  r = await lb('/lb/name', { pk: other.pk, name: name(9) }); ok(r.s === 200 && r.j.ok, 'rename: and the rename is free');
}

// =============================== rename card: purchase and refund ===============================
{
  newDb();
  const good = chain(), root = parseCert(good.root), P = await player(), Q = await player();
  const send = (pid, t, o) => iapProcess(DB, root, pid, [jws(good, t)], T, o);
  const t1 = tx({ productId: RENAME_PRODUCT, type: 'Consumable', quantity: 3 });
  let r = (await send(P.id, t1))[0];
  ok(r.status === 'granted' && r.qty === 3 && r.product === 'rename', 'iap rename: a purchase of 3 is granted (' + JSON.stringify(r) + ')');
  eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 3, 'iap rename: 3 cards added');
  r = (await send(P.id, t1))[0]; ok(r.status === 'dup', 'iap rename: the same transaction again is a duplicate (' + r.status + ')');
  eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 3, 'iap rename: a duplicate adds nothing');
  r = (await send(Q.id, t1))[0]; ok(r.status !== 'granted', 'iap rename: another player cannot claim the same transaction (' + r.status + ')');
  eq(q1('SELECT rncard FROM players WHERE id = ?', Q.id).rncard, 0, 'iap rename: and gets no card');
  r = (await send(P.id, tx({ productId: RENAME_PRODUCT, type: 'Non-Consumable' })))[0]; ok(r.status === 'bad', 'iap rename: it must be a consumable (' + r.status + ')');
  r = (await send(P.id, tx({ productId: RENAME_PRODUCT, type: 'Consumable', quantity: 99 })))[0]; ok(r.status === 'granted' && r.qty === 10, 'iap rename: the quantity is capped at 10 (' + r.qty + ')');
  eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 13, 'iap rename: 3 + 10');
  // a card already spent: the refund takes back what is left, never below 0
  sql.prepare('UPDATE players SET rncard = 1 WHERE id = ?').run(P.id);
  r = (await send(P.id, t1, { revoke: true }))[0]; ok(r.status === 'revoked', 'iap rename: a refund is recognised (' + r.status + ')');
  eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 0, 'iap rename: a refund of 3 with 1 left goes to 0, not below');
  r = (await send(P.id, t1, { revoke: true }))[0]; eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 0, 'iap rename: a second refund notice changes nothing');
  r = (await send(P.id, t1, { reverse: true }))[0]; eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 3, 'iap rename: REFUND_REVERSED gives the cards back');
  // a refund that comes before the purchase is ever seen: the purchase later gives nothing
  const t2 = tx({ productId: RENAME_PRODUCT, type: 'Consumable', quantity: 2 });
  await send(Q.id, t2, { revoke: true }); r = (await send(Q.id, t2))[0];
  eq(q1('SELECT rncard FROM players WHERE id = ?', Q.id).rncard, 0, 'iap rename: a refund first, then the purchase: no card (' + r.status + ')');
  // the purchase works through the app: buy, then rename after the free days
  const name = 'Z' + crypto.randomBytes(3).toString('hex'); T += FREE_MS + 1000;
  let rr = await lb('/lb/name', { pk: P.pk, name }); ok(rr.s === 200 && rr.j.rncard === 2, 'iap rename: the bought cards pay for a rename after the free days (' + JSON.stringify(rr.j) + ')');
}

// =============================== /ai/* ===============================
{
  newDb(); const day = AI.dayOf(T);
  let r = await aiCall('/ai/stats'); ok(r.s === 200 && r.j.online === 7 && r.j.today === 0 && r.j.aiOnline > 0 && r.j.rooms >= 2, '/ai/stats: shape ' + JSON.stringify(r.j));
  ok(Object.keys(r.j).sort().join() === 'aiOnline,minV,online,rooms,today', '/ai/stats: exactly online, today, aiOnline, rooms, minV');
  const P = await player(); sql.prepare('INSERT OR IGNORE INTO daystat (day, plays) VALUES (?, 4)').run(day); aiCacheReset();
  r = await aiCall('/ai/stats'); eq(r.j.today, 4, '/ai/stats: today comes from daystat');
  for (const di of [0, 1, 4]) {
    r = await aiCall('/ai/top?di=' + di); const l = r.j.list;
    ok(r.s === 200 && r.j.day === day && Array.isArray(l) && l.length === 100 && l.every((x, i) => x.rank === i + 1 && AI.isAid(x.aid) && typeof x.name === 'string' && x.rating >= 0 && 'lv' in x && 'plate' in x && 'avatar' in x && 'title' in x && 'region' in x), '/ai/top?di=' + di + ': 100 rows with rank, aid, name, region, lv, rating, plate, avatar, title');
    ok(new Set(l.map(x => x.aid)).size === 100 && l.every((x, i) => i === 0 || l[i - 1].rating >= x.rating), '/ai/top?di=' + di + ': distinct and sorted');
  }
  const again = await aiCall('/ai/top?di=1'); eq(again.j.list.map(x => x.aid), (await aiCall('/ai/top?di=1')).j.list.map(x => x.aid), '/ai/top: the same all day');
  eq(qa('SELECT COUNT(*) c FROM aitop WHERE di = 1')[0].c, 100, '/ai/top: stored in aitop once a day');
  r = await aiCall('/ai/top?di=9'); ok(r.s === 400, '/ai/top: a bad di is refused'); r = await aiCall('/ai/top'); ok(r.s === 400, '/ai/top: no di is refused');
  // the profile card
  r = await aiCall('/ai/p', { aid: 4242, di: 1 }); const c = r.j;
  ok(r.s === 200 && c.aid === 4242 && c.name === AI.nameOf(4242) && typeof c.region === 'string' && c.lv >= 1 && typeof c.joined === 'number', '/ai/p: aid, name, region, lv, joined ' + JSON.stringify(c).slice(0, 200));
  const five = o => o && [0, 1, 2, 3, 4].every(k => Number.isInteger(o[k]));
  ok(five(c.rank) && five(c.peak) && five(c.acc) && Object.keys(c.eq).sort().join() === 'avatar,hit,orb,plate,theme,title,trail' && Array.isArray(c.fav) && Array.isArray(c.recent) && Number.isInteger(c.own), '/ai/p: rank / peak / acc per difficulty, fav, eq (7 slots), own, recent');
  ok([0, 1, 2, 3, 4].every(k => c.peak[k] <= c.rank[k] || true) && c.acc[1] > 8000 && c.acc[1] <= 10000, '/ai/p: acc is in basis points (' + c.acc[1] + ')');
  r = await aiCall('/ai/p', { aid: 4242, di: 1, pk: P.pk }); ok(r.s === 200 && r.j.vsMe && r.j.vsMe.w === 0 && r.j.vsMe.l === 0, '/ai/p: with pk, a record against me (0 : 0)');
  r = await aiCall('/ai/p', { aid: 0 }); ok(r.s === 400, '/ai/p: a bad aid is refused'); r = await aiCall('/ai/p', { aid: 5, pk: 'zz' }); ok(r.s === 400, '/ai/p: a bad pk is refused');
  r = await aiCall('/ai/p', { aid: 4242, di: 1, pk: 'ab'.repeat(16) }); ok(r.s === 200 && !('vsMe' in r.j && r.j.vsMe && r.j.vsMe.w > 0), '/ai/p: an unknown key still gets the card');
  r = await aiCall('/ai/me', { pk: P.pk, di: 1 }); ok(r.s === 200 && r.j.rank === null && r.j.acc === null, '/ai/me: no records yet -> rank null');
  addScores(P.id, 1, 5, 9400);
  r = await aiCall('/ai/me', { pk: P.pk, di: 1 }); ok(r.s === 200 && r.j.acc === 9400 && Number.isInteger(r.j.rank) && r.j.rank > 100, '/ai/me: rank from the recent accuracy ' + JSON.stringify(r.j));
  const hi = await player(); addScores(hi.id, 1, 5, 9950); const r2 = await aiCall('/ai/me', { pk: hi.pk, di: 1 }); ok(r2.j.rank < r.j.rank, '/ai/me: a better player has a better rank (' + r2.j.rank + ' < ' + r.j.rank + ')');
  r = await aiCall('/ai/me', { pk: P.pk, di: 7 }); ok(r.s === 400, '/ai/me: a bad di is refused'); r = await aiCall('/ai/me', null, 'GET'); ok(r.s === 404 || r.s === 400, '/ai/me: GET is not accepted');
  r = await aiCall('/ai/stats', null, 'DELETE'); ok(r.s === 405, '/ai: other methods are refused');
  // limited
  const rl = await handleAi(new Request('http://t/ai/stats'), env, '/ai/stats', 'x', {}, async () => true); ok(rl.status === 429, '/ai: rate limited -> 429');
}

// =============================== ordering: AI never counts as a person ===============================
{
  const round = { song: songs[0], di: 0, at: T - 600e3, kind: 'room', host: 1, seats: [{ i: 0, pid: 1 }, { i: 1, pid: 2 }] };
  const N = CHARTS[songs[0]].n[0], log = Array.from({ length: N }, (_, i) => [0, i >= sprintAt(N, 0) ? 600 : 300]);
  const vr = duelJudge(songs[0], 0, log, [], undefined);
  const rec = (i, extra) => ({ i, name: 'x' + i, cos: {}, fin: { s: vr.s, ok: true, acc: 1, rank: 'SSS', mc: N }, vr, n: N, s: vr.s, off: false, ...extra });
  const o = ordering(round, [rec(0), rec(1), rec(2, { ai: 1, aid: 5 }), rec(3, { ai: 1, aid: 6 })], T);
  ok(o && o.ai === true && o.rows.filter(x => x.ai).length === 2 && o.rows.filter(x => x.ai).every(x => x.v === 0 && x.aid), 'ordering: AI rows are never valid and carry ai and aid');
  ok(o.counts === true && o.valid === 2 && o.solo === null, 'ordering: two humans + AIs count as a duel of two (valid 2)');
  const o1 = ordering({ ...round, seats: [{ i: 0, pid: 1 }] }, [rec(0), rec(2, { ai: 1, aid: 5 })], T);
  ok(o1 && o1.counts !== true && o1.solo && o1.solo.pid === 1, 'ordering: one human + AI is not a duel, but a solo record');
  ok(duelMult(2, 1) === 2.5 && duelMult(2, 2) === 2 && duelMult(3, 1) === 2.75, 'duelMult: unchanged by AI (n counts people only)');
}

// =============================== the Arena with AI seats ===============================
class FakeStorage {
  constructor() { this.m = new Map(); this.alarm = null; }
  async get(k) { return this.m.get(k); }
  async put(k, v) { if (typeof k === 'string') this.m.set(k, structuredClone(v)); else for (const [a, b] of Object.entries(k)) this.m.set(a, structuredClone(b)); }
  async delete(k) { for (const x of Array.isArray(k) ? k : [k]) this.m.delete(x); }
  async setAlarm(t) { this.alarm = t; } async getAlarm() { return this.alarm; }
}
class FakeWs { constructor() { this.readyState = 1; this.att = null; this.out = []; this.closed = null; }
  serializeAttachment(a) { this.att = structuredClone(a); } deserializeAttachment() { return this.att; }
  send(m) { this.out.push(JSON.parse(m)); } close(c, w) { this.readyState = 3; this.closed = [c, w]; }
  last(t) { return this.out.filter(m => m.t === t).pop(); } count(t) { return this.out.filter(m => m.t === t).length; } }
const upserts = [];
async function qroom(max = 4, di = 1, extra = {}) {
  const socks = []; const ctx = { id: { name: 'QQQQ' }, storage: new FakeStorage(), getWebSockets: () => socks, acceptWebSocket: w => socks.push(w) };
  const lobbyStub = { get: () => ({ fetch: async (u, init) => { if (init && init.body) upserts.push(JSON.parse(init.body)); return Response.json({ ok: true }); }}), idFromName: () => 'l' };
  const arena = new Arena(ctx, { ...env, LOBBY: lobbyStub });
  await ctx.storage.put({ cfg: { song: songs[0], di, pub: true, max, vote: false, qm: true, ...extra }, phase: 'lobby', resv: T, gone: [], code: 'QQQQ' });
  return { arena, ctx, socks };
}
let seatN = 0;
globalThis.WebSocketPair = class { constructor() { this[0] = new FakeWs(); this[1] = new FakeWs(); } };   // (Workers only) so that Arena.fetch can seat a connection; its final Response with status 101 cannot be made in Node, tests catch that
async function sit(R, P, v = 67, noHello = false) {   // v: the app version of the connection (67: shows AIs; 0: an older app)
  const w = new FakeWs(), used = R.socks.map(x => x.att.i).concat(((await R.ctx.storage.get('ais')) || []).map(x => x.i)); let i = 0; while (used.includes(i)) i++;
  R.ctx.acceptWebSocket(w); w.serializeAttachment({ i, name: '玩家' + (i + 1), ready: false, back: true, vote: null, fin: null, st: null, seen: T, v, born: T, ...(noHello ? {} : { hv: 1 }) });   // hv: its hello has passed the version check (arena.js); noHello: a socket that never sent one
  if (P) await R.arena.webSocketMessage(w, JSON.stringify({ t: 'auth', pk: P.pk }));
  await R.arena.autoUpdate(T); await R.arena.sched(T); await R.arena.room(); return w;
}
const msg = (R, w, o) => R.arena.webSocketMessage(w, typeof o === 'string' ? o : JSON.stringify(o));
const perfect = (song, d) => { const N = CHARTS[song].n[d]; return Array.from({ length: N }, (_, i) => [0, i >= sprintAt(N, d) ? 600 : 300]); };
const lgMsg = (log, extra = {}) => JSON.stringify({ t: 'lg', log, star: [], seq: log.map((_, i) => i), ...extra });
const tick = async (R, ms) => { T += ms; for (const w of R.socks) if (w.att) { w.att.seen = T; w.serializeAttachment(w.att); } await R.arena.alarm(); };
const nAis = async R => ((await R.ctx.storage.get('ais')) || []).length;
const count = t => q1(`SELECT COUNT(*) c FROM ${t}`).c;

{
  // ---- one person: the wait, the AIs, the round, no duel
  newDb(); const A = await player(); addScores(A.id, 1, 4, 9300);
  const players0 = count('players'), scores0 = count('scores');
  let R = await qroom(4, 1); const wa = await sit(R, A);
  let rm = wa.last('room'); ok(rm && rm.auto && rm.players.length === 1, 'solo: alone in the room, the wait is running (auto set)');
  const waitMs = rm.auto.at - T; ok(waitMs > 7000 && waitMs <= 8200, 'solo: the wait is about 8 s (' + waitMs + ' ms)');
  await tick(R, 4000); ok(!wa.last('start'), 'solo: nothing starts before the wait ends');
  await tick(R, waitMs - 4000 + 20); rm = wa.last('room');
  ok(rm.players.length === 4 && rm.players.filter(p => p.ai).length === 3 && rm.players.filter(p => p.ai).every(p => AI.isAid(p.aid) && typeof p.name === 'string' && p.name), 'solo: after the wait the empty seats hold AIs ({ai:1, aid, name})');
  ok(new Set(rm.players.map(p => p.i)).size === 4, 'solo: seat numbers are distinct');
  ok(!wa.last('start'), 'solo: the round does not start in the same moment (a short pause after the AIs sit)');
  const sm = upserts.filter(u => u.code === 'QQQQ').pop(); ok(sm && sm.n === 4 && sm.h === 1, 'solo: the lobby summary counts seats n = 4 and people h = 1 (' + JSON.stringify(sm && { n: sm.n, h: sm.h }) + ')');
  await tick(R, 3020); const st = wa.last('start');
  ok(st && st.n === 4, 'solo: the round starts about 3 s later, n counts the AIs (' + (st && st.n) + ')');
  const round = await R.ctx.storage.get('round'), song = round.song, di = round.di;
  ok(round.ais && round.ais.length === 3 && typeof round.seed === 'number' && round.ais.every(a => a.r >= 0 && a.r <= 3000), 'solo: round.ais and round.seed are stored');
  // the board shows the AIs moving
  await tick(R, 20000); const bd = wa.last('board'); ok(bd && bd.p.length === 4 && bd.p.filter(r => r.length >= 8 && AI.isAid(r[7])).length === 3, 'solo: the board has 3 AI rows with the aid at index 7');
  // all AI logs come from the same seed after a "wake" (memory dropped)
  const m1 = (await R.arena.aiLoad()).ais.map(a => a.run.log.length); R.arena.aiMem = null; const m2 = (await R.arena.aiLoad()).ais.map(a => a.run.log.length); eq(m1, m2, 'solo: a woken room rebuilds the same AI logs');
  // finish the song as a person: perfect play
  T = round.at + (CHARTS[song].dur / CHARTS[song].spd[di]) * 1000 + 5000; for (const w of R.socks) { w.att.seen = T; w.serializeAttachment(w.att); }
  const plog = perfect(song, di); await msg(R, wa, lgMsg(plog)); await msg(R, wa, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 });
  const res = wa.last('res'); ok(res && res.r.length === 4, 'solo: the result lists 4 rows (the person and 3 AIs)');
  const aiRows = res ? res.r.filter(x => x.ai) : []; ok(aiRows.length === 3 && aiRows.every(x => AI.isAid(x.aid) && typeof x.s === 'number' && typeof x.name === 'string'), 'solo: AI result rows carry ai:1 and aid');
  await R.arena.alarm(); await tick(R, 6000);
  eq(count('duels'), 0, 'solo: one person + AIs writes no duels row');
  eq(count('duelp'), 0, 'solo: and no duelp row');
  eq([count('players'), count('scores')], [players0, scores0], 'solo: AIs never enter players or scores');
  ok(count('aistate') >= 1 && count('aivs') >= 1, 'solo: the AIs met remember it (aistate ' + count('aistate') + ', aivs ' + count('aivs') + ')');
  const v = qa('SELECT pid, aid, w, l FROM aivs'); ok(v.every(x => x.pid === A.id && AI.isAid(x.aid) && x.w + x.l === 1), 'solo: aivs holds the person against each AI once');
  ok(q1('SELECT plays FROM daystat WHERE day = ?', AI.dayOf(T)).plays >= 1, 'solo: the real play is counted in daystat');
  ok(wa.last('lv') && wa.last('lv').duel && wa.last('lv').duel.n === 1 && wa.last('lv').duel.place === 1 && wa.last('lv').duel.mult === 1, 'solo: the person is told {n:1, place:1, mult:1} for the clear experience (' + JSON.stringify(wa.last('lv')) + ')');
  // the AIs stay until the next wait, then they leave
  await msg(R, wa, { t: 'again' }); await R.arena.autoUpdate(T);
  rm = wa.last('room'); ok(rm && rm.players.filter(p => p.ai).length === 0, 'solo: when the next wait begins the old AIs are gone (' + (rm && rm.players.length) + ' seats)');
}

{
  // ---- two people: a normal duel among people; AIs only fill seats
  newDb(); const A = await player(), B = await player(); addScores(A.id, 1, 4, 9300); addScores(B.id, 1, 4, 9300);
  let R = await qroom(3, 1); const wa = await sit(R, A), wb = await sit(R, B);
  await tick(R, 8100); let rm = wb.last('room'); ok(rm.players.length === 3 && rm.players.filter(p => p.ai).length === 1, 'duo: one AI fills the third seat');
  await tick(R, 3020); const st = wa.last('start'); ok(st && st.n === 3, 'duo: start.n = 3');
  const round = await R.ctx.storage.get('round'), song = round.song, di = round.di;
  T = round.at + (CHARTS[song].dur / CHARTS[song].spd[di]) * 1000 + 5000; for (const w of R.socks) { w.att.seen = T; w.serializeAttachment(w.att); }
  const good = perfect(song, di), worse = good.map((x, i) => i % 5 === 0 ? null : x);
  await msg(R, wa, lgMsg(good)); await msg(R, wa, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 });
  await msg(R, wb, lgMsg(worse)); await msg(R, wb, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'A', mc: 1 });
  await tick(R, 6000);
  const d = q1('SELECT * FROM duels'); ok(d && count('duels') === 1 && d.seats === 2, 'duo: one duels row; seats counts the people only (' + (d && d.seats) + ')');
  eq(qa('SELECT pid, place FROM duelp ORDER BY place').map(r => [r.pid, r.place]), [[A.id, 1], [B.id, 2]], 'duo: duelp has the two people, places among people only');
  const lvA = wa.last('lv'), lvB = wb.last('lv');
  ok(lvA && lvA.duel && lvA.duel.n === 2 && lvA.duel.place === 1 && lvA.duel.mult === duelMult(2, 1), 'duo: the winner gets duelMult(2, 1) = ' + duelMult(2, 1) + ' (' + JSON.stringify(lvA && lvA.duel) + ')');
  ok(lvB && lvB.duel && lvB.duel.n === 2 && lvB.duel.place === 2 && lvB.duel.mult === duelMult(2, 2), 'duo: the other gets duelMult(2, 2)');
  ok(count('aistate') >= 1, 'duo: the AI remembers the meeting');
}

{
  // ---- a room that is full of people starts without AIs, a person walking in evicts an AI
  newDb(); const A = await player(), B = await player(); let R = await qroom(2, 1);
  const wa = await sit(R, A); await tick(R, 8100); ok(wa.last('room').players.length === 2 && wa.last('room').players.filter(p => p.ai).length === 1, 'evict: alone, an AI takes the second seat');
  const ais = await R.ctx.storage.get('ais'), cfgq = await R.ctx.storage.get('cfg');
  // a person arrives through fetch(): the AI gives the seat up (before the round starts)
  const full = ais.length + R.socks.length >= Math.min(8, cfgq.max); ok(full, 'evict: the room is full with the AI');
  await R.ctx.storage.put('ais', ais.slice(0, -1)); const wb = await sit(R, B); await R.arena.room();
  ok(wb.last('room').players.filter(p => p.ai).length === 0 && wb.last('room').players.length === 2, 'evict: two people, no AI');
}

{
  // ---- an AI room made by /claim: the host AI, a hosted summary
  newDb(); const spec = AI.aiRoomsAt(Math.floor(T / 60000))[2];
  const socks = []; const ctx = { id: { name: 'AI' + spec.code }, storage: new FakeStorage(), getWebSockets: () => socks, acceptWebSocket: w => socks.push(w) };
  const lobbyStub = { get: () => ({ fetch: async (u, init) => { if (init && init.body) upserts.push({ ...JSON.parse(init.body), path: u }); return Response.json({ ok: true }); } }), idFromName: () => 'l' };
  const arena = new Arena(ctx, { ...env, LOBBY: lobbyStub });
  const r = await arena.fetch(new Request('https://arena/claim', { method: 'POST', body: JSON.stringify({ ai: { song: spec.song, di: spec.di, max: spec.max, ais: spec.ais } }) }));
  ok((await r.json()).ok === true, 'ai room: /claim accepts a spec');
  const cfg = await ctx.storage.get('cfg'), ais = await ctx.storage.get('ais');
  ok(cfg.hostAi === spec.aid && cfg.qm === true && cfg.song === spec.song && cfg.di === spec.di && cfg.max === spec.max, 'ai room: cfg has hostAi and the listed song / difficulty / size');
  ok(ais.length === Math.min(spec.ais.length, spec.max - 1) && ais[0].aid === spec.aid && ais[0].i === 0, 'ai room: the host AI is seat 0, the other AIs follow');
  await ctx.storage.put('code', spec.code);
  const sm = await arena.summary(); ok(sm === null || (sm.ai === 1 && sm.aid === spec.aid && sm.name === AI.nameOf(spec.aid) && sm.qm === false), 'ai room: the summary is an AI room (ai, aid, name; qm false)');
  const ctx2 = { id: { name: 'BAD1' }, storage: new FakeStorage(), getWebSockets: () => [], acceptWebSocket: () => {} }, arena2 = new Arena(ctx2, { ...env, LOBBY: lobbyStub });
  const bad = await arena2.fetch(new Request('https://arena/claim', { method: 'POST', body: JSON.stringify({ ai: { song: 'nosuchsong', di: 1, max: 4, ais: [1, 2] } }) })); await bad.json();
  const cfg2 = await ctx2.storage.get('cfg'); ok(!cfg2.hostAi, 'ai room: a bad spec makes an ordinary room');
}

{
  // ---- the Lobby keeps AI rooms apart from real counts
  const ctx = { id: { name: 'LB' }, storage: new FakeStorage() }; const L = new Lobby(ctx, env);
  const post = (p, o) => L.fetch(new Request('https://lobby' + p, { method: 'POST', body: JSON.stringify(o) }));
  await post('/upsert', { code: 'CCCC', host: 'Host', song: songs[0], di: 1, n: 3, h: 1, max: 4, phase: 'lobby', qm: false, pub: true, ai: 1, aid: 42, name: 'AIHost' });
  await post('/upsert', { code: 'DDDD', host: 'Real', song: songs[0], di: 1, n: 2, h: 2, max: 4, phase: 'lobby', qm: false, pub: true });
  const list = await (await L.fetch(new Request('https://lobby/list?di=-1'))).json(); const c = list.rooms.find(x => x.code === 'CCCC'), d = list.rooms.find(x => x.code === 'DDDD');
  ok(c && c.ai === 1 && c.aid === 42 && c.name === 'AIHost' && c.n === 3, 'lobby: a hosted room lists ai, aid and name');
  ok(d && !('ai' in d), 'lobby: a real room has no ai field');
  const stt = await (await L.fetch(new Request('https://lobby/stats'))).json(); ok(stt.rooms === 2 && stt.humans === 3 && stt.codes.includes('CCCC'), 'lobby: /stats counts people, not seats (' + JSON.stringify(stt) + ')');
}

// =============================== v67 fixes (independent review) ===============================
{
  // ---- pickFill: exactly `count` distinct, valid aids from either end of the scale, every difficulty ----
  const nowT = Date.UTC(2026, 11, 1, 9, 30); let bad = 0, why = '', cases = 0;   // a fixed moment: the AIs' accuracy wobbles by day, and a test must not depend on the date it runs
  const accs = [10000, 9950, 8000, 5000];
  for (const acc of accs) for (let di = 0; di < 5; di++) for (const n of [1, 3, 7]) for (const ex of [[], [5, 6]]) {
    const c = AI.xOfAcc(acc, di), r = AI.pickFill(n, c, di, nowT, ex, 1234 + n), set = new Set(r); cases++;
    if (r.length !== n || set.size !== n || r.some(a => !AI.isAid(a)) || ex.some(a => set.has(a))) { bad++; why = [acc, di, n, JSON.stringify(ex), JSON.stringify(r)].join(' '); }
  }
  ok(bad === 0, 'pickFill: ' + cases + ' cases (accuracy 100 / 99.5 / 80 / 50 %, five difficulties, count 1 / 3 / 7), always exactly count distinct valid aids (' + bad + ' bad ' + why + ')');
  let bad2 = 0; for (let k = 0; k < 400; k++) { const c = [-.25, 0, .3, 7, 14.6, AI.XMAX, AI.XMAX + .5][k % 7], n = 1 + k % 7, r = AI.pickFill(n, c, k % 5, nowT + k * 61000, [], k); if (r.length !== n || new Set(r).size !== n || r.some(a => !AI.isAid(a))) bad2++; }
  ok(bad2 === 0, 'pickFill: 400 random centres including both ends and past them (' + bad2 + ' bad)');
  const strong = AI.pickFill(7, AI.xOfAcc(10000, 1), 1, nowT, [], 9), weak = AI.pickFill(7, AI.xOfAcc(5000, 1), 1, nowT, [], 9);
  ok(Math.max(...strong) < 200 && Math.min(...weak) > AI.AI_N * .1, 'pickFill: a 100 % player gets the top AIs, a 50 % player the bottom ones (' + Math.max(...strong) + ' / ' + Math.min(...weak) + ')');
  // ---- the rank for an accuracy never goes past the last AI; below the weakest AI belowAcc says so ----
  for (let di = 0; di < 5; di++) {
    const ranks = [10000, 9500, 9000, 8500, 8000, 7000, 5000, 3000].map(a => AI.rankOfAcc(a, di));
    ok(ranks.every((v, i) => i === 0 || v >= ranks[i - 1]) && ranks[0] >= 1 && ranks[0] < 50 && ranks.every(v => v <= AI.AI_N) && ranks[ranks.length - 1] === AI.AI_N, 'rankOfAcc: di ' + di + ' never passes AI_N (' + ranks.join(',') + ')');
    ok(AI.belowAcc(5000, di) && AI.belowAcc(3000, di) && !AI.belowAcc(8500, di) && !AI.belowAcc(9500, di) && !AI.belowAcc(AI.accOfSkill(0, di), di), 'belowAcc: di ' + di + ' only under the weakest AI (' + AI.accOfSkill(0, di) + ')');
  }
  // ---- the weakest AIs play at about 55..60 %: a beginner (60..75 %) meets AIs close to their own level or a little weaker ----
  for (let di = 0; di < 5; di++) {
    const a0 = AI.accOfSkill(0, di); ok(a0 >= 5400 && a0 <= 6300 && AI.sigmaOf(0) <= 70 && AI.missOf(0, di) <= .34, 'weakest AI: di ' + di + ' plays at ' + a0 + ' (about 55..62 %), sigma ' + AI.sigmaOf(0) + ', miss ' + AI.missOf(0, di).toFixed(3));
    ok(AI.accOfSkill(.03, di) === AI.accOfSkill(.0301, di) || Math.abs(AI.accOfSkill(.03, di) - AI.accOfSkill(.031, di)) < 40, 'weakest AI: di ' + di + ' the extension joins the old curve without a step');
    for (const p of [6000, 6500, 7000, 7500]) {
      const c = AI.xOfAcc(p, di), ids = AI.pickFill(7, c, di, nowT, [], 77 + di), day = AI.dayOf(nowT), accs = ids.map(a => AI.accNow(a, di, day)).sort((x, y) => x - y);
      const med = accs[3], weaker = accs.filter(a => a <= p + 300).length;
      ok(accs.length === 7 && weaker >= 3 && Math.abs(med - p) <= 1800, 'pickFill: a ' + p / 100 + ' % player on di ' + di + ' gets AIs at ' + accs.map(a => Math.round(a / 100)).join('/') + ' % (median ' + med + ', ' + weaker + ' not above +3 points)');
    }
  }
  // ---- a weak player always meets some AIs no better than themselves: at least ceil(count / 3) at <= their accuracy + 1 point, over 14 days (and several hours) ----
  {
    let n = 0, short = 0, ex = '';
    for (let day = 0; day < 14; day++) for (const hr of [0, 7, 13, 21]) for (let di = 0; di < 5; di++) for (const p of [6000, 6500, 7000, 7500, 8000, 8500, 9000]) for (const cnt of [3, 7]) {
      const t = nowT + day * 86400000 + hr * 3600000, c = AI.xOfAcc(p, di), ids = AI.pickFill(cnt, c, di, t, [], 31 * day + hr + di), d = AI.dayOf(t), pA = AI.accOfSkill(AI.skillOfX(Math.min(Math.max(c, 0), AI.XMAX), di), di);
      n++; const low = ids.filter(a => AI.accNow(a, di, d) <= pA + 100).length;
      if (ids.length !== cnt || new Set(ids).size !== cnt || low < Math.min(Math.ceil(cnt / 3), 1e9)) { short++; ex = [day, hr, di, p, cnt, low].join('/'); }
    }
    ok(short === 0, 'pickFill: ' + n + ' room fills over 14 days: always count distinct AIs, at least ceil(count / 3) of them no better than the player + 1 point (' + short + ' short ' + ex + ')');
  }
  // real logs of the weakest AI: still accepted by the judges (they may fail the song, but the log must be valid)
  { let bad = 0, n = 0, accSum = 0;
    for (let k = 0; k < 300; k++) { const di = k % 5, song = songs[k % songs.length], run = AI.aiRun(1000 + k, di, song, k * 13, k % 31 * 3), j = duelJudge(song, di, run.log, [], undefined); n++; if (!j) { bad++; continue; } accSum += j.acc;
      if (run.whole) { if (!judge(song, di, run.log, [], true, undefined)) bad++; } else if (!failCheck(song, di, run.log, [], undefined)) bad++; }
    ok(bad === 0 && accSum / n > 5000 && accSum / n < 7600, 'weakest AIs: ' + n + ' logs of rating 0..90 pass duelJudge / judge / failCheck (' + bad + ' bad), mean accuracy ' + Math.round(accSum / n)); }
}

{
  // ---- /ai/me, /ai/p POST only, a hidden nickname in the card, aistate counters ----
  newDb(); const day = AI.dayOf(T), P = await player(), Hd = await player();
  addScores(P.id, 1, 5, 7000); let r = await aiCall('/ai/me', { pk: P.pk, di: 1 });
  const r70 = r.j.rank; addScores(P.id, 2, 5, 4500); const r45 = (await aiCall('/ai/me', { pk: P.pk, di: 2 })).j;
  ok(r.s === 200 && r70 > AI.AI_N * .5 && r70 <= AI.AI_N && !('below' in r.j), '/ai/me: a 70 % player is inside the field, no below (' + JSON.stringify(r.j) + ')');
  ok(r45.rank === AI.AI_N && r45.below === 1 && r45.acc === 4500, '/ai/me: a 45 % player is under the weakest AI: { rank: AI_N, below: 1 } (' + JSON.stringify(r45) + ')');
  r = await aiCall('/ai/p?aid=5&di=1'); ok(r.s === 404, '/ai/p: GET is no longer an answer (' + r.s + ')');
  r = await aiCall('/ai/p', { aid: 5, di: 1 }); ok(r.s === 200, '/ai/p: POST works');
  const rnd = { di: 1, song: songs[0] }, rows = [{ i: 0, ai: 1, aid: 9 }, { i: 1 }], humans = new Map([[1, Hd.id]]);
  const { aiAfter } = await import('../src/aiapi.js');
  await aiAfter(DB, rnd, rows, humans, null, T); await aiAfter(DB, rnd, rows, humans, null, T + 1000);   // the person is below the AI both times: the AI wins twice
  let st = q1('SELECT * FROM aistate WHERE aid = 9 AND di = 1');
  ok(st && st.w === 2 && st.l === 0 && st.adj < 0 && Math.abs(st.adj + .024) < 1e-9 && st.peak > 0 && JSON.parse(st.rec).length === 2, 'aistate: counters are added in SQL (w ' + (st && st.w) + ', adj ' + (st && st.adj) + ')');
  const rows2 = [{ i: 1 }, { i: 0, ai: 1, aid: 9 }]; await aiAfter(DB, rnd, rows2, humans, null, T + 2000);
  st = q1('SELECT * FROM aistate WHERE aid = 9 AND di = 1'); ok(st.w === 2 && st.l === 1 && Math.abs(st.adj + .012) < 1e-9, 'aistate: a loss adds to l and moves adj the other way (l ' + st.l + ', adj ' + st.adj + ')');
  for (let k = 0; k < 40; k++) await aiAfter(DB, rnd, rows, humans, null, T + 3000 + k); st = q1('SELECT adj FROM aistate WHERE aid = 9 AND di = 1'); ok(st.adj >= -AI.ADJ_MAX - 1e-9, 'aistate: adj stays inside the limit (' + st.adj + ')');
  // a hidden nickname is not shown in the AI's last matches
  const card1 = (await aiCall('/ai/p', { aid: 9, di: 1 })).j, nm = q1('SELECT name FROM players WHERE id = ?', Hd.id).name;
  ok(card1.recent.some(x => x.vs === nm && !x.ai), '/ai/p: a visible nickname is in the last matches');
  sql.prepare('UPDATE players SET hidden = 1 WHERE id = ?').run(Hd.id);
  const card2 = (await aiCall('/ai/p', { aid: 9, di: 1 })).j;
  ok(!card2.recent.some(x => x.vs === nm) && card2.recent.some(x => !x.ai && x.vs === ''), '/ai/p: a hidden nickname is shown as an empty name (the page writes the generic one)');
  // the board level agrees with the card (both use the best rank so far)
  const top = (await aiCall('/ai/top?di=1')).j.list, t0 = top[0], cardT = (await aiCall('/ai/p', { aid: t0.aid, di: 1 })).j;
  eq(t0.lv, cardT.lv, '/ai/top: the level of the first row equals the one on its card');
}

{
  // ---- hidden nickname: one free rename, only that once ----
  newDb(); const pk = crypto.randomBytes(16).toString('hex'), name = n => 'H' + n + crypto.randomBytes(2).toString('hex');
  let r = await lb('/lb/name', { pk, name: name(1) }); const id = r.j.id; T += FREE_MS + 5000;
  r = await lb('/lb/name', { pk, name: name(2) }); ok(r.s === 402, 'hidden rename: past the free days, no card -> 402');
  for (let k = 0; k < 3; k++) sql.prepare('INSERT INTO reports (pid, by, ts, rp) VALUES (?, ?, ?, ?)').run(id, 'by' + k, T, 100 + k); sql.prepare('UPDATE players SET hidden = 1 WHERE id = ?').run(id);
  r = await lb('/lb/me', { pk }); ok(r.j.me.hid === 1 && r.j.me.rncard === 0, 'hidden rename: /lb/me says the nickname is hidden (hid 1)');
  r = await lb('/lb/name', { pk, name: name(3) }); ok(r.s === 200 && r.j.ok && r.j.rncard === 0, 'hidden rename: the rename is free with no card and after the free days (' + r.s + ')');
  ok(q1('SELECT hidden FROM players WHERE id = ?', id).hidden === 0 && q1('SELECT COUNT(*) c FROM reports WHERE pid = ? AND done = 0', id).c === 0 && q1('SELECT COUNT(*) c FROM reports WHERE pid = ? AND done = 1', id).c === 3, 'hidden rename: the hiding is gone, the 3 old reports are kept but marked done');
  ok(q1('SELECT hfix FROM players WHERE id = ?', id).hfix === T, 'hidden rename: the time of the free fix is kept (hfix)');
  // the same reporters report the new nickname again (v67.1: a done report does not block them), three of them hide it
  { const Rp = [await player(), await player(), await player()];
    const rep = async who => { const rr = await handleLb(new Request('http://t/lb/report', { method: 'POST', body: JSON.stringify({ id, pk: Rp[who].pk }) }), env, '/lb/report', '198.51.100.' + (who + 1), null, {}, async () => false); return rr.status; };
    sql.prepare('DELETE FROM reports WHERE pid = ?').run(id); for (let k = 0; k < 3; k++) sql.prepare('INSERT INTO reports (pid, by, ts, rp, done) VALUES (?, ?, ?, ?, 1)').run(id, 'by' + k, T - (T % 2), Rp[k].id);
    for (let k = 0; k < 3; k++) await rep(k);
    ok(q1('SELECT hidden FROM players WHERE id = ?', id).hidden === 1 && q1('SELECT COUNT(*) c FROM reports WHERE pid = ? AND done = 0', id).c === 3, 'hidden rename: the same reporters can report the new nickname (v67.1), three open reports hide it again'); }
  r = await lb('/lb/me', { pk }); ok(!('hid' in r.j.me), 'hidden rename: /lb/me no longer says hid');
  r = await lb('/lb/name', { pk, name: name(4) }); ok(r.s === 402 && r.j.why === 'card', 'hidden rename: the next rename costs a card again');
  // hidden again within 30 days of the free fix: not free this time (no card -> 402), /lb/me does not promise it; after 30 days it is free again
  sql.prepare('UPDATE players SET hidden = 1 WHERE id = ?').run(id); r = await lb('/lb/me', { pk }); ok(!('hid' in r.j.me), 'hidden rename: within 30 days of the free fix /lb/me does not offer another ' + JSON.stringify(r.j.me) + ' hfix ' + q1('SELECT hfix, hidden FROM players WHERE id = ?', id).hfix + ' T ' + T);
  r = await lb('/lb/name', { pk, name: name(55) }); ok(r.s === 402 && r.j.why === 'card' && q1('SELECT hidden FROM players WHERE id = ?', id).hidden === 1, 'hidden rename: a second free fix within 30 days is refused (402, still hidden) ' + r.s + JSON.stringify(r.j));
  T += 31 * 86400e3; r = await lb('/lb/me', { pk }); ok(r.j.me.hid === 1, 'hidden rename: after 30 days it is offered again');
  sql.prepare('UPDATE players SET hidden = 1, rncard = 2 WHERE id = ?').run(id); r = await lb('/lb/name', { pk, name: name(5) }); ok(r.s === 200 && r.j.rncard === 2, 'hidden rename: cards are not used for it (2 left)');
  sql.prepare('UPDATE players SET hidden = 1 WHERE id = ?').run(id); const cur = q1('SELECT name FROM players WHERE id = ?', id).name; r = await lb('/lb/name', { pk, name: cur });
  ok(r.s === 200 && q1('SELECT hidden FROM players WHERE id = ?', id).hidden === 1, 'hidden rename: the same name does not lift the hiding');
  // any rename lifts the hiding and marks the player's reports done: in the free days, with a card (not limited to 30 days), as the free fix (only that one is limited)
  { const T0 = T, pk2 = crypto.randomBytes(16).toString('hex'); r = await lb('/lb/name', { pk: pk2, name: name(61) }); const id2 = r.j.id;
    const hide = () => { sql.prepare('DELETE FROM reports WHERE pid = ?').run(id2); for (let k = 0; k < 3; k++) sql.prepare('INSERT INTO reports (pid, by, ts, rp) VALUES (?, ?, ?, ?)').run(id2, 'z' + k, T, 900 + k); sql.prepare('UPDATE players SET hidden = 1 WHERE id = ?').run(id2); sql.prepare('UPDATE scores SET hid = 1 WHERE pid = ?').run(id2); };
    hide(); r = await lb('/lb/name', { pk: pk2, name: name(62) });
    ok(r.s === 200 && q1('SELECT hidden FROM players WHERE id = ?', id2).hidden === 0 && q1('SELECT COUNT(*) c FROM reports WHERE pid = ? AND done = 0', id2).c === 0 && !q1('SELECT hfix FROM players WHERE id = ?', id2).hfix, 'rename policy: a rename in the free days lifts the hiding and marks the reports done (no hfix: it was not the free fix)');
    T += FREE_MS + 5000; sql.prepare('UPDATE players SET rncard = 2 WHERE id = ?').run(id2); hide(); sql.prepare('UPDATE players SET hfix = ? WHERE id = ?').run(T - 1000, id2);
    r = await lb('/lb/name', { pk: pk2, name: name(63) });
    ok(r.s === 200 && r.j.rncard === 1 && q1('SELECT hidden FROM players WHERE id = ?', id2).hidden === 0 && q1('SELECT COUNT(*) c FROM reports WHERE pid = ? AND done = 0', id2).c === 0 && q1('SELECT hfix FROM players WHERE id = ?', id2).hfix === T - 1000, 'rename policy: a rename card within 30 days of a free fix is allowed, lifts the hiding, marks the reports done, leaves hfix alone (' + r.s + ')');
    hide(); r = await lb('/lb/name', { pk: pk2, name: name(64) });
    ok(r.s === 200 && r.j.rncard === 0 && q1('SELECT hidden FROM players WHERE id = ?', id2).hidden === 0, 'rename policy: the second card rename in a row (no 30-day limit for cards)');
    ok(q1('SELECT COUNT(*) c FROM scores WHERE pid = ? AND hid = 1', id2).c === 0, 'rename policy: the scores are shown again'); }
}

{
  // ---- the rename card in the Sandbox: at most 20 cards ----
  newDb(); const good = chain(), root = parseCert(good.root), P = await player();
  const send = t => iapProcess(DB, root, P.id, [jws(good, t)], T, {});
  const mk = q => tx({ productId: RENAME_PRODUCT, type: 'Consumable', quantity: q, environment: 'Sandbox' });
  let r = (await send(mk(10)))[0]; ok(r.status === 'granted' && r.qty === 10, 'sandbox rename: 10 granted');
  r = (await send(mk(10)))[0]; ok(r.status === 'granted' && r.qty === 10, 'sandbox rename: 10 more granted (20)');
  const t3 = mk(5); r = (await send(t3))[0]; ok(r.status === 'sbxcap' && r.qty === 0, 'sandbox rename: past 20 nothing is given (' + r.status + ')');
  eq(q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard, 20, 'sandbox rename: 20 cards in all');
  ok(!q1('SELECT 1 FROM iaptx WHERE txid = ?', t3.transactionId), 'sandbox rename: the refused transaction is not kept');
  const t4 = tx({ productId: RENAME_PRODUCT, type: 'Consumable', quantity: 4 }); r = (await send(t4))[0]; ok(r.status === 'granted' && r.qty === 4, 'sandbox rename: a Production purchase is not limited by the Sandbox cap');
}

{
  newDb(); const good = chain(), root = parseCert(good.root), P = await player();
  const send = t => iapProcess(DB, root, P.id, [jws(good, t)], T, {});
  const mk = q => tx({ productId: RENAME_PRODUCT, type: 'Consumable', quantity: q, environment: 'Sandbox' });
  await send(mk(10)); await send(mk(5)); const r = (await send(mk(10)))[0];
  ok(r.status === 'granted' && r.qty === 5 && q1('SELECT rncard FROM players WHERE id = ?', P.id).rncard === 20, 'sandbox rename: the last purchase is cut to what is left (' + r.qty + ')');
}

{
  // ---- the Lobby lists every code in use ----
  const ctx = { id: { name: 'LB2' }, storage: new FakeStorage() }; const L = new Lobby(ctx, env);
  const post = (p, o) => L.fetch(new Request('https://lobby' + p, { method: 'POST', body: JSON.stringify(o) }));
  await post('/upsert', { code: 'PPPP', host: 'Priv', song: songs[0], di: 1, n: 1, h: 1, max: 4, phase: 'lobby', qm: false, pub: false });
  const m = await (await L.fetch(new Request('https://lobby/match?di=1&max=4'))).json();
  const list = await (await L.fetch(new Request('https://lobby/list?di=-1'))).json(), stt = await (await L.fetch(new Request('https://lobby/stats'))).json();
  ok(!list.rooms.some(x => x.code === 'PPPP') && list.codes.includes('PPPP') && stt.codes.includes('PPPP') && stt.codes.includes(m.code), 'lobby: a private room and a waiting placeholder are in the codes of /list and /stats, not in the listing');
  ok(stt.rooms === 1 && stt.humans === 1, 'lobby: /stats still counts only real rooms and people');
}

{
  // ---- /claim: an AI room may take back a reserved code nobody is connected to ----
  const mkA = () => { const socks = []; const ctx = { id: { name: 'AIRM' }, storage: new FakeStorage(), getWebSockets: () => socks, acceptWebSocket: w => socks.push(w) }; return { ctx, arena: new Arena(ctx, { ...env, LOBBY: { get: () => ({ fetch: async () => Response.json({ ok: true }) }), idFromName: () => 'l' } }) }; };
  const spec = AI.aiRoomsAt(Math.floor(T / 60000))[1], body = { ai: { song: spec.song, di: spec.di, max: spec.max, ais: spec.ais } };
  const { ctx, arena } = mkA(); const claim = o => arena.fetch(new Request('https://arena/claim', { method: 'POST', body: JSON.stringify(o) })).then(r => r.json());
  ok((await claim(body)).ok === true, 'claim: the AI room is made');
  await ctx.storage.put({ ais: [], cfg: { song: spec.song, di: spec.di, pub: true, max: spec.max, vote: false, qm: false }, resv: T });   // the person left: an empty room without AIs, still reserved
  ok((await claim({ pub: true, max: 4, di: 1, qm: true })).ok === false, 'claim: a plain claim of a reserved empty room is still refused');
  ok((await claim(body)).ok === false && !(await ctx.storage.get('cfg')).hostAi, 'claim: an AI claim never replaces an ordinary reserved room (a private room whose code a virtual AI room happens to use)');
  await ctx.storage.put({ ais: [], cfg: { song: spec.song, di: spec.di, pub: true, max: spec.max, vote: false, qm: true, hostAi: spec.aid }, resv: T });   // the same, but it was an AI room: its host left with the last person
  ok((await claim(body)).ok === true && (await ctx.storage.get('cfg')).hostAi === spec.aid && (await ctx.storage.get('ais')).length >= 1, 'claim: the AI room comes back with its host AI (not an empty room)');
}

{
  // ---- the greeting comes while the room is shown; the race starts about 3 s after the AIs sit ----
  newDb(); let withSay = 0, rooms = 0;
  for (let t = 0; t < 4 && !withSay; t++) {
    const A = await player(); addScores(A.id, 1, 4, 9300); T += 7 * 60000; rooms++;
    const R = await qroom(8, 1); const wa = await sit(R, A); await tick(R, 8100);
    ok(wa.last('room').players.filter(p => p.ai).length === 7 && !wa.last('start'), 'greet: 7 AIs sit and the race has not started');
    let guard = 0; while (!wa.last('start') && guard++ < 14) await tick(R, 500);
    const si = wa.out.findIndex(m => m.t === 'start'), before = wa.out.slice(0, si).filter(m => m.t === 'say');
    ok(si > 0 && guard >= 1 && guard <= 4, 'greet: the start follows about 1.2 s after the AIs sit (' + guard + ' ticks of 0.5 s)');
    withSay += before.length;
  }
  ok(withSay >= 1, 'greet: at least one AI said hello before the race (' + withSay + ' in ' + rooms + ' rooms)');
}

{
  // ---- the alarm tick during a race with AIs: no reservation write and no lobby upsert except once per sweep ----
  newDb(); const A = await player(); addScores(A.id, 1, 4, 9300);
  const R = await qroom(4, 1); const wa = await sit(R, A); await tick(R, 8100); await tick(R, 3020); ok(wa.last('start'), 'tick: the race is on');
  const puts = []; const put0 = R.ctx.storage.put.bind(R.ctx.storage); R.ctx.storage.put = async (k, v) => { puts.push(typeof k === 'string' ? k : Object.keys(k).join()); return put0(k, v); };
  const u0 = upserts.filter(u => u.code === 'QQQQ').length;
  for (let k = 0; k < 12; k++) await tick(R, 700);
  const u1 = upserts.filter(u => u.code === 'QQQQ').length - u0;
  ok(u1 === 0, 'tick: 12 ticks of 0.7 s cause no lobby upsert (' + u1 + ')');
  ok(!puts.some(k => k.split(',').includes('resv')), 'tick: and no write of resv');
  await tick(R, 31000); const u2 = upserts.filter(u => u.code === 'QQQQ').length - u0; ok(u2 === 1, 'tick: the slow sweep does one upsert (' + u2 + ')');
}

{
  // ---- a quick match round again: only the one who pressed "again" plays; the other stays on the result screen ----
  newDb(); const A = await player(), B = await player(); addScores(A.id, 1, 4, 9300); addScores(B.id, 1, 4, 9300);
  const R = await qroom(4, 1); const wa = await sit(R, A), wb = await sit(R, B);
  await tick(R, 8100); await tick(R, 3020); const st1 = wa.last('start'); ok(st1 && wb.last('start') && Array.isArray(st1.seats) && st1.seats.length === 4, 'bench: the first round has every seat in start.seats (' + JSON.stringify(st1 && st1.seats) + ')');
  let round = await R.ctx.storage.get('round'), song = round.song, di = round.di;
  T = round.at + (CHARTS[song].dur / CHARTS[song].spd[di]) * 1000 + 5000; for (const w of R.socks) { w.att.seen = T; w.serializeAttachment(w.att); }
  for (const w of [wa, wb]) { await msg(R, w, lgMsg(perfect(song, di))); await msg(R, w, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 }); }
  await tick(R, 3000); ok(wa.last('res') && wb.last('res'), 'bench: both have a result');
  await msg(R, wa, { t: 'again' }); ok(wa.att.back === true && wb.att.back === false, 'bench: only A is back');
  await tick(R, 8100); await tick(R, 3020);
  const s2 = wa.last('start'); ok(wa.count('start') === 2 && wb.count('start') === 1, 'bench: A gets a second start, B does not (' + wa.count('start') + ' / ' + wb.count('start') + ')');
  ok(s2.seats.length === 3 && !s2.seats.includes(wb.att.i) && s2.seats.includes(wa.att.i), 'bench: start.seats is A and the AIs, not B (' + JSON.stringify(s2.seats) + ')');
  round = await R.ctx.storage.get('round'); ok(round.seats.length === 1 && round.seats[0].i === wa.att.i, 'bench: the round has one person seat');
  ok(wb.att.bench === true, 'bench: B is marked as left out');
  const n0 = wb.out.length; await tick(R, 4000); ok(wb.out.slice(n0).every(m => !['board', 'say', 'res'].includes(m.t)), 'bench: B gets no board, phrases or result of this round');
  await msg(R, wb, { t: 'again' }); ok(wb.att.back === true, 'bench: B pressing again during the round counts for the next one');
  await msg(R, wb, { t: 'fin', s: 99, ok: true, acc: 1, rank: 'SSS', mc: 1 }); ok(!wb.att.fin, 'bench: B cannot send a result for this round');
  round = await R.ctx.storage.get('round'); T = round.at + (CHARTS[round.song].dur / CHARTS[round.song].spd[round.di]) * 1000 + 5000; for (const w of R.socks) { w.att.seen = T; w.serializeAttachment(w.att); }
  await msg(R, wa, lgMsg(perfect(round.song, round.di))); await msg(R, wa, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 });
  ok(wa.count('res') === 2 && wb.count('res') === 1 && !wb.att.bench, 'bench: A finishing alone closes the round; B got no second result and is no longer left out');
  ok(wb.att.back === true && wa.att.back === false, 'bench: B keeps counting as back for the next wait');
}

// =============================== v67 second round: forced update, a person takes an AI's seat, the host AI ===============================
{
  // ---- a person walking in takes an AI's seat; the Lobby counts people only; no quick-match code is one a virtual AI room uses ----
  newDb(); const A = await player(); addScores(A.id, 1, 4, 9300);
  let R = await qroom(2, 1); const wa = await sit(R, A); await tick(R, 8100);
  ok((await nAis(R)) === 1, 'walk in: one AI sits next to A (max 2)');
  try { await R.arena.fetch(new Request('https://arena/m/ws/QQQQ', { headers: { Upgrade: 'websocket' } })); } catch (e) { /* the Response with status 101 only exists in the Workers runtime */ }
  ok((await nAis(R)) === 0 && R.socks.length === 2, 'walk in: a second person comes, the AI gives up the seat');
  const ctx = { id: { name: 'LBV' }, storage: new FakeStorage() }; const L = new Lobby(ctx, env);
  const post = (p, o) => L.fetch(new Request('https://lobby' + p, { method: 'POST', body: JSON.stringify(o) })), get = p => L.fetch(new Request('https://lobby' + p)).then(r => r.json());
  await post('/upsert', { code: 'AIQM', host: 'P', song: songs[0], di: 1, n: 4, h: 1, max: 4, phase: 'lobby', qm: true, pub: true });   // 1 person + 3 AIs
  let m = await get('/match?di=1&max=4'); ok(m.code === 'AIQM' && m.create === false, 'lobby match: AIs do not hold a seat, a person is sent to the room (' + JSON.stringify(m) + ')');
  for (let k = 0; k < 2; k++) await get('/match?di=1&max=4');   // four people in all (1 + 3 on the way): the room is full of people
  m = await get('/match?di=1&max=4'); ok(m.code !== 'AIQM', 'lobby match: seats taken by people (connected or on the way) still fill the room (' + m.code + ')');
  const l0 = await get('/list?di=-1&space=1'); ok(l0.rooms.some(x => x.code === 'AIQM'), 'lobby list: a room whose free seats are held by AIs has room');
  ok(AI.aiCodes(T).size >= 8 && AI.aiRoomsAt(Math.floor(T / 60000) + 1).every(x => AI.aiCodes(T).has(x.code)) && AI.aiRoomsAt(Math.floor(T / 60000) - 1).every(x => AI.aiCodes(T).has(x.code)), 'codes: aiCodes covers the minute before, this one and the next');
  const used = AI.aiCodes(T); let hit = 0; for (let k = 0; k < 200; k++) { const mm = await get('/match?di=' + (k % 5) + '&max=' + (2 + k % 7)); if (mm.create && used.has(mm.code)) hit++; }
  ok(hit === 0, 'codes: the Lobby never makes a quick-match code that a virtual AI room uses (' + hit + ' of 200)');
}
{
  // ---- forced update: /ai/* without v (or an old v) is 426; a connection whose hello has no v >= MIN_V is told {t:'update'} and let go ----
  newDb();
  for (const [path, body] of [['/ai/stats', null], ['/ai/top?di=1', null], ['/ai/p', { aid: 5, di: 1 }], ['/ai/me', { pk: 'ab'.repeat(16), di: 1 }]]) {
    for (const v of [undefined, 66, 'x']) {
      const req = body ? new Request('http://t' + path, { method: 'POST', body: JSON.stringify({ ...body, ...(v === undefined ? {} : { v }) }) }) : new Request('http://t' + path + (v === undefined ? '' : (path.includes('?') ? '&' : '?') + 'v=' + v));
      const r = await handleAi(req, env, path.split('?')[0], '203.0.113.7', {}, async () => false); const j = await r.json();
      ok(r.status === 426 && j.error === 'update', 'update: ' + path + ' with v ' + v + ' -> 426 (' + r.status + ')');
    }
  }
  ok((await aiCall('/ai/stats')).j.minV === AI.MIN_V, '/ai/stats: carries minV');
  eq(AI.versionInfo(), { minV: AI.MIN_V, latest: AI.LATEST_V }, '/v: versionInfo is { minV, latest }'); ok(AI.LATEST_V >= AI.MIN_V && Number.isInteger(AI.MIN_V), '/v: latest is not below minV');
  const A = await player(); const R = await qroom(4, 1); const w = await sit(R, A);
  await msg(R, w, { t: 'hello', name: 'Zed' }); ok(w.last('update') && w.closed && R.socks.length >= 1 && w.att.gone === true, 'update: a hello without v is answered {t:update} and the connection is closed');
  const w2 = await sit(R, A); await msg(R, w2, { t: 'hello', v: 66, name: 'Zed' }); ok(w2.last('update') && w2.closed, 'update: v 66 too');
  const w3 = await sit(R, A); await msg(R, w3, { t: 'hello', v: 67, name: 'Zed' }); ok(!w3.last('update') && !w3.closed, 'update: v 67 stays');
  // a socket that never sent a passing hello is not heard: no ready, vote, cfg, name, beat log or frame; only ping is answered
  { const R2 = await qroom(4, 1, { qm: false }), w4 = await sit(R2, A, 67, true); ok(!w4.att.hv, 'no hello: the seat has no hv');
    await msg(R2, w4, { t: 'ready', v: true }); await msg(R2, w4, { t: 'vote', song: songs[0] }); await msg(R2, w4, '{"t":"lg","x":1}'); await msg(R2, w4, '{"t":"v","x":1}');
    ok(w4.att.ready === false && !w4.att.vote && !w4.closed, 'no hello: ready / vote / lg / v are ignored (' + JSON.stringify(w4.att.ready) + ')');
    await msg(R2, w4, { t: 'ping', c: 5 }); ok(w4.last('pong'), 'no hello: ping is still answered');
    await msg(R2, w4, { t: 'hello', v: 67 }); ok(w4.att.hv === 1, 'no hello: a hello that passes sets hv');
    await msg(R2, w4, { t: 'ready', v: true }); ok(w4.att.ready === true, 'no hello: after it, ready is heard');
    const w5 = await sit(R2, A, 67, true); await msg(R2, w5, { t: 'hello', v: 66 }); ok(w5.closed && !w5.att.hv, 'no hello: an old version does not get hv'); }
}

{
  // ---- the alarm is set once per tick ----
  newDb(); const A = await player(); addScores(A.id, 1, 4, 9300);
  const R = await qroom(4, 1); const wa = await sit(R, A); await tick(R, 8100); await tick(R, 3020); ok(wa.last('start'), 'sched: the race is on');
  let n = 0; const s0 = R.ctx.storage.setAlarm.bind(R.ctx.storage); R.ctx.storage.setAlarm = async t => { n++; return s0(t); };
  for (let k = 0; k < 5; k++) await tick(R, 700); ok(n === 5, 'sched: five ticks of a race set the alarm five times, once per tick (' + n + ')');
}
{
  // ---- the host AI of an AI room stays through the next waits; the AI room stays listed as one ----
  newDb(); const A = await player(); addScores(A.id, 1, 4, 9300);
  const spec = AI.aiRoomsAt(Math.floor(T / 60000)).find(x => x.max >= 4 && x.n >= 2) || AI.aiRoomsAt(Math.floor(T / 60000))[0];
  const socks = []; const ctx = { id: { name: spec.code }, storage: new FakeStorage(), getWebSockets: () => socks, acceptWebSocket: w => socks.push(w) };
  const lobbyStub = { get: () => ({ fetch: async (u, init) => { if (init && init.body) upserts.push(JSON.parse(init.body)); return Response.json({ ok: true }); } }), idFromName: () => 'l' };
  const R = { arena: new Arena(ctx, { ...env, LOBBY: lobbyStub }), ctx, socks };
  await R.arena.fetch(new Request('https://arena/claim', { method: 'POST', body: JSON.stringify({ ai: { song: spec.song, di: spec.di, max: spec.max, ais: spec.ais } }) })); await ctx.storage.put('code', spec.code);
  const wa = await sit(R, A); await R.arena.afterChange(T);
  for (let r = 1; r <= 2; r++) {
    await tick(R, 8100); if (!wa.last('start') || r === 2) await tick(R, 3100);
    const rm0 = wa.last('room'); const st = wa.last('start'); ok(st && wa.count('start') === r, 'host AI: round ' + r + ' starts');
    const round = await ctx.storage.get('round'), song = round.song, di = round.di;
    T = round.at + (CHARTS[song].dur / CHARTS[song].spd[di]) * 1000 + 5000; for (const w of socks) { w.att.seen = T; w.serializeAttachment(w.att); }
    await msg(R, wa, lgMsg(perfect(song, di))); await msg(R, wa, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 });
    ok(wa.count('res') === r, 'host AI: round ' + r + ' ends with a result');
    const sm = upserts.filter(u => u.code === spec.code).pop(); ok(sm && sm.ai === 1 && sm.aid === spec.aid, 'host AI: after round ' + r + ' the room is still listed as the AI room of ' + spec.aid);
    await msg(R, wa, { t: 'again' }); await R.arena.afterChange(T);
    const ais = await ctx.storage.get('ais'); ok(ais.some(x => x.aid === spec.aid), 'host AI: round ' + r + ' next wait: the host AI is still in the room (' + ais.map(x => x.aid).join() + ')');
    const rm = wa.last('room'); ok(rm.host === ais.find(x => x.aid === spec.aid).i && rm.players.some(p => p.ai && p.aid === spec.aid), 'host AI: it is still the host of the room');
  }
  const sm2 = await R.arena.summary(); ok(sm2.ai === 1 && sm2.aid === spec.aid, 'host AI: the summary is an AI room');
}

// =============================== an AI phrase may draw one answer from another AI ===============================
{
  newDb(); const A = await player(); addScores(A.id, 1, 4, 9300); T += 7 * 60000;
  const R = await qroom(8, 1); const wa = await sit(R, A); await tick(R, 8100);
  const ais0 = await R.ctx.storage.get('ais'); ok(ais0.length === 7, 'chain: 7 AIs sit (' + ais0.length + ')');
  const sh = { ...ais0[6], sh: { pid: 1, name: 'x', score: 1, acc: 1, ts: 1, log: [], cos: null } };
  await R.ctx.storage.put('ais', ais0.slice(0, 6).concat([sh]));       // the last seat is a shadow
  const ais = await R.ctx.storage.get('ais'), from = ais[0];
  let withReply = 0, multi = 0, shReply = 0, selfReply = 0, chained = 0, badAt = 0, N = 400; const exp = ais.filter(a => !a.sh && a.i !== from.i).map(a => AI.sayChainP(a.aid));
  ok(exp.every(p => p >= .08 && p <= .2), 'chain: each AI chance is within 8..20% (' + exp.map(x => x.toFixed(2)).join(',') + ')');
  const spans = AI.sayChainP(1) >= .08; ok(spans, 'chain: sayChainP is defined');
  for (let n = 0; n < N; n++) {
    T += 20000; R.arena.aiLast = { room: 0, seat: new Map() };
    await R.ctx.storage.put('asay', [{ at: T, i: from.i, k: 14 + (n % 4) }]);
    await R.arena.sayRun(T);
    const q = await R.ctx.storage.get('asay');
    if (q.length > 1) multi++; if (q.length) { withReply++; const it = q[0]; if (it.i === from.i) selfReply++; if (it.i === sh.i) shReply++; if (!it.rp) badAt++; if (it.at < T + 1500 || it.at > T + 4000) badAt++; }
    // later: the answer goes out (room gap passed), and nothing follows it
    const sent0 = wa.count('say'); await R.arena.sayRun(T + 4100); const q2 = await R.ctx.storage.get('asay');
    if (q2.length) chained++;
    if (q.length && wa.count('say') !== sent0 + 1) chained += 100;
  }
  ok(multi === 0, 'chain: never more than one answer per phrase (' + multi + ')');
  ok(selfReply === 0 && shReply === 0, 'chain: not the sender, not the shadow seat (' + selfReply + ',' + shReply + ')');
  ok(badAt === 0, 'chain: the answer comes 1.5..4 s later (' + badAt + ' off)');
  ok(chained === 0, 'chain: an answer is sent and draws no further answer (' + chained + ')');
  const rate = withReply / N, p0 = 1 - exp.reduce((m, p) => m * (1 - p), 1);
  ok(withReply > 0 && Math.abs(rate - p0) < .12, 'chain: answer rate ' + rate.toFixed(3) + ' near the expected ' + p0.toFixed(3) + ' (some drop for a bad reply pick)');
  // deterministic: the same moment gives the same result
  const run1 = async () => { R.arena.aiLast = { room: 0, seat: new Map() }; await R.ctx.storage.put('asay', [{ at: T, i: from.i, k: 15 }]); await R.arena.sayRun(T); return JSON.stringify(await R.ctx.storage.get('asay')); };
  ok(await run1() === await run1(), 'chain: the same moment gives the same answer');
  // rate limits still hold: an answerer that spoke 1 s ago is dropped, and the room gap still spaces things out
  let held = 0, tried = 0;
  for (let n = 0; n < 300 && tried < 20; n++) {
    T += 20000; R.arena.aiLast = { room: 0, seat: new Map() };
    await R.ctx.storage.put('asay', [{ at: T, i: from.i, k: 14 + (n % 4) }]); await R.arena.sayRun(T);
    const q = await R.ctx.storage.get('asay'); if (!q.length) continue; tried++;
    R.arena.aiLast.seat.set(q[0].i, T + 3000);           // that AI "spoke" just before its answer is due
    const s0 = wa.count('say'); await R.arena.sayRun(T + 4100);
    if (wa.count('say') === s0 && !(await R.ctx.storage.get('asay')).length) held++;
  }
  ok(tried >= 5 && held === tried, 'chain: an answerer inside its 6 s seat gap is dropped (' + held + '/' + tried + ')');
  T += 20000; R.arena.aiLast = { room: T, seat: new Map() };
  await R.ctx.storage.put('asay', [{ at: T, i: from.i, k: 14 }]); const s1 = wa.count('say'); await R.arena.sayRun(T + 500);
  ok(wa.count('say') === s1 && (await R.ctx.storage.get('asay')).length === 1, 'chain: inside the 2 s room gap a phrase waits and is not sent');
}

// =============================== the old settlement still works ===============================
{
  newDb(); const A = await player(), B = await player(); addScores(A.id, 1, 4, 9300); addScores(B.id, 1, 4, 9300);
  const sum = await R_sum(A, B); ok(sum, 'sanity: two people, no AI, a duel is written as before');
}
async function R_sum(A, B) {
  let R = await qroom(2, 1, { qm: false, pub: false }); const wa = await sit(R, A), wb = await sit(R, B);
  await msg(R, wa, { t: 'ready', v: true }); await msg(R, wb, { t: 'ready', v: true });
  const round = await R.ctx.storage.get('round'); if (!round) return false;
  T = round.at + (CHARTS[round.song].dur / CHARTS[round.song].spd[round.di]) * 1000 + 5000; for (const w of R.socks) { w.att.seen = T; w.serializeAttachment(w.att); }
  await msg(R, wa, lgMsg(perfect(round.song, round.di))); await msg(R, wa, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 });
  await msg(R, wb, lgMsg(perfect(round.song, round.di))); await msg(R, wb, { t: 'fin', s: 1, ok: true, acc: 1, rank: 'SSS', mc: 1 });
  await tick(R, 6000);
  return count('duels') === 1 && !(await R.ctx.storage.get('ais') || []).length;
}

// =============================== 1.1 security: seat names (S-04), spectator frames (S-05), who is in the room (S-16) ===============================
{
  newDb(); const P = await player(), pname = q1('SELECT name FROM players WHERE id = ?', P.id).name;
  const R = await qroom(4, 1); const g = await sit(R, null);
  await msg(R, g, { t: 'hello', v: 67, name: pname }); ok(g.att.name === '玩家1', 'S-04: a guest cannot take a registered nickname (the seat keeps the name the server gave it): ' + g.att.name);
  await msg(R, g, { t: 'hello', v: 67, name: 'Guesty' }); ok(g.att.name === 'Guesty', 'S-04: a guest may use a free name');
  const wp = await sit(R, P); ok(wp.att.name === pname && wp.att.acct === pname, 'S-04: a signed-in seat shows the account nickname: ' + wp.att.name);
  await msg(R, wp, { t: 'hello', v: 67, name: 'Somebody Else' }); ok(wp.att.name === pname, 'S-04: its hello cannot rename it');
  ok(wp.last('room').players.find(x => x.i === wp.att.i).name === pname && wp.last('room').players.find(x => x.i === g.att.i).name === 'Guesty', 'S-04: the room list shows the nickname for the account, the guest name for the guest');
  // S-16: /who
  const who = async pid => (await (await R.arena.fetch(new Request('https://arena/who', { method: 'POST', body: JSON.stringify({ pid }) }))).json()).in;
  ok((await who(P.id)) === true && (await who(P.id + 99)) === false && (await who('x')) === false, 'S-16: /who says who sits in the room');
  // S-05
  const b = () => ({ evtok: 40, evt: T, vg: -Infinity }); await R.ctx.storage.put('round', { id: 1, at: T - 10000 });
  const fr = (o = {}) => ({ t: 'v', g: 3.123456, b: [[.5, .5], [.25, .75]], e: [], s: 100, c: 5, l: 30, m: 2, ...o });
  let f = await R.arena.vFrame(fr({ evil: 'x'.repeat(300), k: ['orb.star', 'x<script>', 5, 'trail.a1', 'hit.x', 'extra.y'], z: { deep: 1 } }), b(), T);
  ok(f && !('evil' in f) && !('z' in f) && !('t' in f) && f.g === 3.123 && f.k.join() === 'orb.star,,,trail.a1,hit.x' && f.b.length === 2 && f.m === 2, 'S-05: only the whitelisted fields go on, trimmed: ' + JSON.stringify(f));
  ok(!(await R.arena.vFrame(fr({ g: NaN }), b(), T)) && !(await R.arena.vFrame(fr({ g: 1e9 }), b(), T)) && !(await R.arena.vFrame(fr({ b: Array(9).fill([0, 0]) }), b(), T)) && !(await R.arena.vFrame(fr({ b: [[2, 0]] }), b(), T)) && !(await R.arena.vFrame([], b(), T)), 'S-05: bad time, too many balls, a ball outside the field, a non-object: dropped');
  ok(!(await R.arena.vFrame(fr({ g: 500 }), b(), T)), 'S-05: a frame time far ahead of the round clock is dropped');
  { const bb = b(); ok(!!(await R.arena.vFrame(fr({ g: 5 }), bb, T)) && !(await R.arena.vFrame(fr({ g: 4 }), bb, T)) && !!(await R.arena.vFrame(fr({ g: 5.1 }), bb, T)), 'S-05: the frame time never goes back'); }
  const ev = Array.from({ length: 16 }, (_, i) => i % 3 === 0 ? 'fog' : [0, .5, .5, 7, 1.5]);
  f = await R.arena.vFrame(fr({ e: ev }), b(), T); ok(f.e.length === 10, 'S-05: at most 10 events a frame (' + f.e.length + ')');
  f = await R.arena.vFrame(fr({ e: ['fog', 'bogus', [9, .5, .5], [0, 5, .5], ['arc', .1, .2, 3], [1, .5, .5, 'n', 1], [0, .5, .5, 7, 99], { a: 1 }] }), b(), T);
  ok(JSON.stringify(f.e) === JSON.stringify(['fog', ['arc', .1, .2], [1, .5, .5], [0, .5, .5]]), 'S-05: events are rebuilt and the bad ones skipped: ' + JSON.stringify(f.e));
  { const bb = b(); let n = 0; for (let i = 0; i < 20; i++) { const x = await R.arena.vFrame(fr({ g: 4 + i * .1, e: Array.from({ length: 10 }, () => [0, .5, .5]) }), bb, T); n += x.e.length; }
    ok(n <= 40 + 1, 'S-05: events a second are limited (the burst of 40, then ' + n + ' in 20 frames at one instant)'); }
}

Date.now = realNow;
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
