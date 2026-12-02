// AI opponents (v67, 企劃_v67_AI對手與改名卡 section 1). Pure functions: nothing here touches the network or the database, so everything can be tested.
//
// There are AI_N = 2,384,917 AIs, known by aid 1..AI_N. An AI is not stored anywhere: its region, nickname, personality, favourite songs, join date, colours are all
// derived from the aid by a fixed hash and never change. What changes with time is computed from the Taiwan day number:
//   - strength: per difficulty, an AI sits at "log rank" x = ln(aid) (aid 1 is the strongest) plus a bounded daily wobble (walkX) and a small shift real players caused
//     (aistate.adj). The rating (0..3000) and the rank follow from x; the rank is about exp(x). Each difficulty has its own curve (KAPPA), so the same AI is not equally
//     strong everywhere. Top 100 ranks are decided by the daily job (aiapi.js, table aitop); the rest come from exp(x) with a small day-wise jitter and are always > 100.
//   - owned cosmetics and level only ever grow (seniority and best rank only improve), so nothing an AI owns can disappear.
//   - a round: aiRun() makes the beat log an AI "plays" (same format as scores.log, judged by the same duelJudge as a person's log).
import { CHARTS, RULES } from './charts.js';
import { CATALOG } from './catalog.js';
import { aiNameFor, hash, rngOf } from './ainames.js';
export { hash, rngOf, aiNameFor };

export const MIN_V = 67;   // forced update: every multiplayer / AI request carries v; below this the server answers 426 { error: 'update' } (the app tells the player to reload)
export const LATEST_V = MIN_V;   // the newest version out (the same as MIN_V for now): GET /v answers { minV, latest } so a page can tell it is too old before it plays
export const versionInfo = () => ({ minV: MIN_V, latest: LATEST_V });
export const AI_N = 2384917, DIFFS = 5, DAY_MS = 86400000, TZ_MS = 8 * 3600e3;
export const dayOf = ts => Math.floor((ts + TZ_MS) / DAY_MS);                 // Taiwan day number (same as duel.js dayOf)
const DAY_REF = Math.floor((Date.UTC(2026, 10, 1) + TZ_MS) / DAY_MS);          // 2026-11-01: AIs have joined before this day
export const XMAX = Math.log(AI_N), SH = .3, XSPAN = XMAX + SH;
export const isAid = v => Number.isInteger(v) && v >= 1 && v <= AI_N;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const SONGS = Object.keys(CHARTS).filter(k => !CHARTS[k].rw);
const wpick = (r, list) => { let t = 0; for (const [, w] of list) t += w; let x = r() * t; for (const [v, w] of list) { x -= w; if (x < 0) return v; } return list[list.length - 1][0]; };

// ---- profile: everything fixed about an AI ----
// region code, weight, UTC offset (hours). Vietnam is left out: the app is not sold there (the plan lists vi; add ['vi', 3, 7] here to bring it back).
export const REGIONS = [['zh-TW', 17, 8], ['zh-HK', 3, 8], ['ja', 15, 9], ['ko', 7, 9], ['en-US', 15, -5], ['en-GB', 4, 0], ['es', 7, -3], ['pt-BR', 7, -3], ['fr', 4, 1], ['de', 4, 1], ['th', 4, 7], ['id', 6, 7], ['fil', 3, 8], ['ms', 2, 8]];
const REGION_TZ = Object.fromEntries(REGIONS.map(x => [x[0], x[2]]));
export const PERS = ['enth', 'calm', 'comp', 'fun', 'slow', 'polite'];       // 熱情 冷靜 好勝 搞笑 慢熱 禮貌, each 0..1
export function profile(aid) {
  const r = rngOf(aid, 0x50), region = wpick(r, REGIONS.map(x => [x[0], x[1]]));
  const pers = {}; for (const k of PERS) pers[k] = Math.round(Math.pow(r(), 1.3) * 100) / 100;
  const fav = []; while (fav.length < 3) { const s = SONGS[Math.floor(r() * SONGS.length)]; if (!fav.includes(s)) fav.push(s); }
  const x = Math.log(aid), strong = 1 - x / XMAX;
  const off = Math.floor(30 + 1470 * clamp(.12 + .62 * r() + .2 * strong, 0, 1));   // days before DAY_REF the AI joined
  return { aid, region, tz: REGION_TZ[region] || 0, pers, fav, joinedDay: DAY_REF - off, hStart: Math.floor(r() * 24), hLen: 3 + Math.floor(r() * 6), hue: Math.floor(r() * 360), noise: r(), emo: Math.floor(r() * 4) };
}
export const nameOf = aid => aiNameFor(aid, profile(aid).region);
// is this AI usually online at this moment (the hours it likes in its own time zone, plus now and then an odd one)
export function activeAt(aid, now) {
  const p = profile(aid), h = (((Math.floor(now / 3600e3) + p.tz) % 24) + 24) % 24, d = (h - p.hStart + 24) % 24;
  return d < p.hLen || rngOf(aid, 0x51, Math.floor(now / 900e3))() < .08;
}

// ---- strength ----
export const KAPPA = [2.7, 2.6, 2.5, 2.9, 2.3];        // per difficulty (簡單 普通 困難 入門 專家): how fast the population thins out towards the top
const WALK_X = .45;                                       // the daily wobble in log rank: rank x e^-.45 .. e^.45
const hv = (seed, i) => hash(seed, i) / 4294967296 * 2 - 1;
const vn = (seed, t) => { const i = Math.floor(t), f = t - i, a = hv(seed, i), b = hv(seed, i + 1), s = f * f * (3 - 2 * f); return a + (b - a) * s; };
// bounded random walk of one AI on one difficulty: three scales of smooth noise (3, 11 and 37 days), -1..1 (times WALK_X in log rank)
export const walk = (aid, di, day) => (.55 * vn(hash(aid, di, 1), day / 3) + .3 * vn(hash(aid, di, 2), day / 11) + .15 * vn(hash(aid, di, 3), day / 37)) ;
export const ADJ_MAX = .3;
export const xOf = (aid, di, day, adj = 0) => Math.log(aid) + WALK_X * walk(aid, di, day) + clamp(adj, -ADJ_MAX, ADJ_MAX);   // log rank today (smaller = stronger)
const uOf = x => clamp((x + SH) / XSPAN, .02, 1);
export const skillOfX = (x, di) => 1 - Math.pow(uOf(x), KAPPA[di]);          // 0..1
export const ratingOfX = (x, di) => Math.round(3000 * skillOfX(x, di));
export const xOfRating = (rating, di) => Math.pow(clamp(1 - rating / 3000, 0, 1), 1 / KAPPA[di]) * XSPAN - SH;
export const rating = (aid, di, day, adj = 0) => ratingOfX(xOf(aid, di, day, adj), di);
export const rankOfX = x => clamp(Math.round(Math.exp(x)), 1, AI_N);
// rank of an AI that is not in the top 100: about exp(x), a small jitter by (aid, day, di), never inside the top 100
export function rankBeyond(aid, di, day, adj = 0) {
  const j = 1 + .015 * (rngOf(aid, di, day, 0x52)() * 2 - 1);
  return clamp(Math.round(Math.exp(xOf(aid, di, day, adj)) * j), 101, AI_N);
}
// best rank so far when the database has nothing: the daily wobble reaches its full size after 120 days of membership, so this only improves with time
export function peakModel(aid, day) {
  const g = clamp((day - profile(aid).joinedDay) / 120, 0, 1);
  return clamp(Math.floor(Math.exp(Math.log(aid) - WALK_X * g)), 1, AI_N);
}
// the day's top 100 of one difficulty from candidates [{ aid, adj }]: best first. -> [{ rank, aid, rating, x }]
export function topRank(cands, di, day, n = 100) {
  const seen = new Set(), L = [];
  for (const c of cands) { if (!isAid(c.aid) || seen.has(c.aid)) continue; seen.add(c.aid); const x = xOf(c.aid, di, day, c.adj || 0); L.push({ aid: c.aid, x }); }
  L.sort((a, b) => a.x - b.x || a.aid - b.aid);
  return L.slice(0, n).map((e, k) => ({ rank: k + 1, aid: e.aid, rating: ratingOfX(e.x, di), x: e.x }));
}
export const BASE_CANDS = 400;           // the daily job looks at the first 400 aids (plus the AIs players have met)
export const baseCands = () => Array.from({ length: BASE_CANDS }, (_, i) => ({ aid: i + 1, adj: 0 }));

// ---- what a rating means on the field: timing spread, misses, accuracy ----
const SKA = .8, SKB = 1.3, DIFF_MISS = [1, 1, .9, 1.1, .55];
// the weakest AIs (about the last 15 % of the aids, skill under WEAK_S) play worse than the old floor: the extension grows from 0 at WEAK_S to 1 at skill 0, so a beginner (60..75 %)
// is not always met by AIs that are all better than they are. It adds up to 25 ms of timing spread (45 -> 70) and 18 points of misses (12 % -> 30 %): the weakest play at about 55..60 %.
export const WEAK_S = .03;
const weakOf = s => { const t = clamp(1 - s / WEAK_S, 0, 1); return t * Math.sqrt(t); };
export const sigmaOf = s => 45 - 33 * Math.pow(clamp(s, 0, 1), SKA) + 25 * weakOf(s);   // ms, 70 (weakest) .. 12 (strongest)
export const missOf = (s, di) => (.12 - .115 * Math.pow(clamp(s, 0, 1), SKB) + .18 * weakOf(s)) * DIFF_MISS[di];   // 30 % .. 0.5 %
const erf = x => { const t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
// expected accuracy in basis points (the leaderboard's unit: 9842 = 98.42 %) of an AI with skill s on difficulty di
export function accOfSkill(s, di) {
  const sg = sigmaOf(s), tm = RULES[di].tm, P = tm.map(l => erf(l / (sg * Math.SQRT2))), w = P[0] * 20 + (P[1] - P[0]) * 16 + (P[2] - P[1]) * 10 + (1 - P[2]) * 5;
  return Math.floor(w * (1 - missOf(s, di)) * 500);
}
// the rank (x) that goes with an accuracy: for "you are about as good as rank N" (/ai/me); accuracy rises as x falls, so bisect
export function xOfAcc(acc, di) {
  let lo = -SH + .05, hi = XMAX;        // lo = strongest, hi = weakest
  if (acc >= accOfSkill(skillOfX(lo, di), di)) return lo;
  if (acc <= accOfSkill(skillOfX(hi, di), di)) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (accOfSkill(skillOfX(m, di), di) > acc) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// the rank a player of accuracy `acc` is about as good as (/ai/me): the rank of xOfAcc, never past the last AI (AI_N). A player below the weakest AI (accuracy under what the
// last rank plays at) gets AI_N and belowAcc() says so: the page shows "after all the AIs" instead of a rank.
export const rankOfAcc = (acc, di) => rankOfX(xOfAcc(acc, di));
export const belowAcc = (acc, di) => acc < accOfSkill(skillOfX(XMAX, di), di);
export const accNow = (aid, di, day, adj = 0) => accOfSkill(skillOfX(xOf(aid, di, day, adj), di), di);

// ---- seniority, level, cosmetics (all only ever grow) ----
const bestPeak = (aid, day) => peakModel(aid, day);
const qualOf = (aid, day) => clamp(1 - Math.log(bestPeak(aid, day)) / XMAX, 0, 1);
const senOf = (aid, day) => clamp((day - profile(aid).joinedDay) / 900, 0, 1);
export function levelAt(aid, day, peak) {
  const q = peak ? clamp(1 - Math.log(Math.min(peak, bestPeak(aid, day))) / XMAX, 0, 1) : qualOf(aid, day);
  return clamp(1 + Math.floor(senOf(aid, day) * 38 + q * 62 + profile(aid).noise * 9), 1, 170);
}
let POOL = null;
function pool() {
  if (POOL) return POOL;
  const P = {};
  for (const [id, it] of Object.entries(CATALOG)) {
    const how = String(it.how || ''); if (it.cat === 'sponsor' || it.cat === 'full' || how === 'sponsor' || how === 'invite' || how.includes('已停發') || !id.includes('.')) continue;
    const m = /^lv:(\d+)$/.exec(how), lv = m ? +m[1] : 0;
    (P[it.cat] = P[it.cat] || []).push({ id, def: how === 'default', lv, lim: it.lim ? 1 : 0 });
  }
  return POOL = P;
}
const fracOwn = (aid, day) => clamp(.04 + .5 * senOf(aid, day) + .42 * qualOf(aid, day), 0, 1);
// the items an AI owns on a day, per slot (the default item first). Monotone: the same item test, a threshold that only rises, a level gate that only opens
export function owned(aid, day) {
  const P = pool(), fr = fracOwn(aid, day), lv = levelAt(aid, day), q = qualOf(aid, day), out = {};
  for (const [cat, list] of Object.entries(P)) {
    out[cat] = list.filter(it => it.def || (hash(aid, it.id) / 4294967296 < fr && (!it.lv || lv >= it.lv) && (!it.lim || (q > .55 && hash(aid, it.id, 7) / 4294967296 < q * .6)))).map(it => it.id);
  }
  return out;
}
export const ownCount = (aid, day) => Object.values(owned(aid, day)).reduce((n, l) => n + l.length, 0);
const SLOTS = ['orb', 'trail', 'hit', 'theme', 'avatar', 'plate', 'title'];
// what an AI wears: per slot a favourite (its own first pick) most of the time, now and then (by date) another owned item. '' = the default.
export function equip(aid, day) {
  const own = owned(aid, day), P = pool(), e = {}, ep = Math.floor((day + hash(aid, 9) % 21) / 21);
  for (const s of SLOTS) {
    const ids = (own[s] || []).filter(id => !(P[s] || []).find(x => x.id === id && x.def));
    if (!ids.length) { e[s] = ''; continue; }
    const fav = ids.slice().sort((a, b) => hash(aid, s, a) - hash(aid, s, b))[0], k = hash(aid, s, ep);
    e[s] = k % 100 < 62 ? fav : k % 100 < 78 ? '' : ids[(k >>> 8) % ids.length];
  }
  return e;
}
// what other seats see (cos.js shape): avatar, plate, title, cmc (best combo, colours the default avatar)
export function aiCos(aid, day) {
  const e = equip(aid, day), q = qualOf(aid, day);
  return { avatar: e.avatar, plate: e.plate, title: e.title, cmc: Math.floor(40 + q * 1400) };
}

// ---- the beat log an AI plays ----
const WEIGHT = [20, 16, 10, 5];
const tierOf = (di, a) => { const L = RULES[di].tm; return a < L[0] ? 0 : a < L[1] ? 1 : a < L[2] ? 2 : 3; };
const gauss = r => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
export const LEAD_MS = 2200, TAIL_MS = 800;
export const beatMs = (song, di, k, N) => LEAD_MS + (k + 1) / N * (CHARTS[song].dur / CHARTS[song].spd[di] * 1000 + TAIL_MS);   // when beat k (0-based) is settled, ms after the round's start
// aid plays (song, di) with the skill of `rating`; seed = the round's seed. -> { log, st, dead, n, N, whole }
//   log: [error ms, base points] per beat or null (a miss); it stops at the beat that empties the life (the last entry is then a miss), like a person's failed run.
//   st[k] = [score, combo, life %, settled beats, last judgement 0..3 / 4 a miss] after k beats (st[0] = the start); the last score equals duelJudge's.
export function aiRun(aid, di, song, seed, rt) {
  const c = CHARTS[song], N = c.n[di], s = clamp(rt / 3000, 0, 1), sg = sigmaOf(s), m = missOf(s, di), R = RULES[di];
  const r = rngOf(aid, di, seed | 0, 0x53), sd = hash(aid, seed | 0, 0x54), sprint = Math.floor(N * .8);
  const log = [], st = [[0, 0, 100, 0, -1]]; let life = 30, combo = 0, score = 0, slump = 0, dead = -1;
  for (let k = 0; k < N; k++) {
    let miss;
    if (slump > 0) { slump--; miss = r() < .6; } else if (r() < m * .35) { slump = 1 + Math.floor(r() * 4); miss = r() < .6; } else miss = r() < m * .3;
    let j;
    if (miss) { log.push(null); life = Math.max(0, life - R.dmg); combo = 0; j = 4; }
    else {
      const e = clamp(Math.round(gauss(r) * sg * (r() < .04 ? 2.2 : 1)), -380, 380), t = tierOf(di, Math.abs(e));
      const spd = .85 + .6 * (vn(sd, k / 9) + 1) / 2, base = Math.round(100 * [3, 2, 1.2, 1][t] * Math.pow(spd, 1.1) * 1.15 * (k >= sprint ? 2 : 1));
      log.push([e, base]); combo = t <= 2 ? combo + 1 : 0; score += base + combo * 5; life = Math.min(30, life + R.hl[t]); j = t;
    }
    st.push([score, combo, Math.round(life / 30 * 100), k + 1, j]);
    if (life <= 0) { dead = k; break; }
  }
  return { log, st, dead, n: log.length, N, whole: log.length === N };
}
// the AI's last settled beats that were all misses (a bad patch), looking at the state after k beats
export function missRun(run, k) { let n = 0; for (let i = Math.min(k, run.log.length) - 1; i >= 0 && run.log[i] === null; i--) n++; return n; }
// how many beats the AI has settled t ms after the round's start; fin: it is done
export function progressAt(run, song, di, t) {
  const N = run.N; let k = 0; while (k < run.n && beatMs(song, di, k, N) <= t) k++;
  return { k, fin: k >= run.n };
}
export const finMs = (run, song, di) => run.n ? beatMs(song, di, run.n - 1, run.N) + 300 : LEAD_MS;

// ---- who plays against whom ----
// aids for the empty seats of a room. center = the log rank of the real players in it (their recent accuracy, see xOfAcc); the AIs spread around it: a little stronger, close, a little weaker
export function pickFill(count, center, di, now, exclude, seed) {
  const r = rngOf(seed, 0x55), out = [], used = new Set(exclude), spread = [-1.1, 0, 1.1, -.5, .55, 0, -1.6, 1.6];
  const day = dayOf(now), want = Math.max(0, Math.min(count | 0, 50));
  // the target is clamped into [ln 1, ln AI_N] first (a player at either end of the scale still gets a spread of AIs around the edge), then turned into an aid
  const toAid = x => clamp(Math.round(Math.exp(x - WALK_X * walk(Math.max(1, Math.round(Math.exp(x))), di, day))), 1, AI_N);
  // a weak centre (the last stretch of the scale, where one unit of log rank is only about 3 points of accuracy and the spread would run out of road): the spread is taken in accuracy
  // (about 3 points per unit) so a 60..75 % player meets AIs close to or a little under their own level instead of the same few at the end of the scale
  const weak = center > XMAX - 1.7, accC = weak ? accOfSkill(skillOfX(clamp(center, 0, XMAX), di), di) : 0;
  // at the weak end an AI's strength changes a lot between neighbouring aids (the daily wobble is as wide as the whole stretch), so the aid is chosen by what the AI plays like today: of 16 aids around the target
  // the one whose skill is closest to it
  const nearAid = x => { const sT = skillOfX(x, di), base = Math.exp(x); let best = 0, be = 9; for (let j = 0; j < 16; j++) { const a = clamp(Math.round(base * Math.exp((r() - .5) * 1.4)), 1, AI_N); if (used.has(a)) continue; const e = Math.abs(skillOfX(xOf(a, di, day), di) - sT); if (e < be) { be = e; best = a; } } return best; };
  for (let k = 0; out.length < want && k < want * 4; k++) {
    let aid = 0;
    for (let t = 0; t < 8; t++) {
      const off = spread[out.length % spread.length] + (r() - .5) * .5;
      const x = weak ? clamp(xOfAcc(accC - off * 300, di), 0, XMAX) : clamp(center + off, 0, XMAX);
      let a = weak ? nearAid(x) : toAid(x); if (!a) continue;
      for (let u = 0; used.has(a) && u < 4; u++) a = clamp(a + (r() < .5 ? -1 : 1) * (1 + Math.floor(r() * Math.max(2, a * .12))), 1, AI_N);   // taken: a nearby aid instead
      if (used.has(a)) continue;
      aid = a; if (activeAt(a, now)) break;
    }
    if (!aid) {                                       // every try was taken (the edge of the scale): the nearest free aid, searching both ways
      const a0 = toAid(clamp(center, 0, XMAX));
      for (let d = 0; d < AI_N && !aid; d++) { for (const a of [a0 + d, a0 - d]) if (a >= 1 && a <= AI_N && !used.has(a)) { aid = a; break; } }
    }
    used.add(aid); out.push(aid);
  }
  // a player who plays worse than most of the AIs still meets some who are no better than them: at least ceil(count / 3) of the AIs play today at no more than the player's accuracy + 1 point
  // (found by sampling the whole scale; when no free AI is that weak - the player is under the weakest one - the room keeps what it has)
  if (out.length) {
    const pA = accOfSkill(skillOfX(clamp(center, 0, XMAX), di), di), lim = pA + 100, need = Math.ceil(out.length / 3), accOf = a => accNow(a, di, day);
    const lowN = () => out.filter(a => accOf(a) <= lim).length;
    if (lowN() < need) {
      const cand = [], seen = new Set();
      for (let k = 0; k < 600; k++) { const a = 1 + Math.floor(r() * AI_N); if (used.has(a) || seen.has(a)) continue; seen.add(a); const v = accOf(a); if (v <= lim) cand.push({ a, v, on: activeAt(a, now) ? 1 : 0 }); }
      cand.sort((x, y) => y.on - x.on || y.v - x.v);
      for (const c of cand) {
        if (lowN() >= need) break;
        let hi = -1, hv = -1; for (let i = 0; i < out.length; i++) { const v = accOf(out[i]); if (v > lim && v > hv) { hv = v; hi = i; } }
        if (hi < 0) break;
        used.delete(out[hi]); out[hi] = c.a; used.add(c.a);
      }
    }
  }
  return out;
}
export const DEFAULT_CENTER = Math.log(AI_N * .22);       // a player we know nothing about: about the 22nd percentile

// ---- AI rooms in the lobby (virtual: nothing exists until a player walks in) ----
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const AI_ROOM_SLOTS = 8;
const codeOf = (min, k, t) => { let h = hash(min, k, t, 0x57), s = ''; for (let i = 0; i < 4; i++) { s += ALPH[h % ALPH.length]; h = Math.floor(h / ALPH.length); } return s; };
// the AI rooms of one minute: [{ code, aid (the host), name, song, di, max, n (seats taken: the host and some AIs), ais: [aid...] }]. A room rotates every minute.
export function aiRoomsAt(minute) {
  const now = minute * 60000, out = [], day = dayOf(now), taken = new Set();
  for (let k = 0; k < AI_ROOM_SLOTS; k++) {
    const r = rngOf(minute, k, 0x56), max = wpick(r, [[2, 20], [4, 40], [6, 20], [8, 20]]), di = wpick(r, [[0, 18], [1, 30], [2, 24], [3, 8], [4, 20]]);
    let host = 0; for (let t = 0; t < 8; t++) { const x = 5 + r() * 8, a = clamp(Math.round(Math.exp(x)), 1, AI_N); host = a; if (activeAt(a, now)) break; }
    const hp = profile(host), song = hp.fav[Math.floor(r() * hp.fav.length)], n = 1 + Math.floor(r() * (max - 1)), center = Math.log(host);
    const ais = [host, ...pickFill(n - 1, center, di, now, [host], hash(minute, k, 5))];
    let t = 0, code = codeOf(minute, k, t); while (taken.has(code)) code = codeOf(minute, k, ++t); taken.add(code);
    out.push({ code, aid: host, name: nameOf(host), song, di, max, n: ais.length, ais });
  }
  return out;
}
// every code a virtual AI room uses in the minute before, this one and the next (a real room never takes one of these codes, so the AI room that walks in can never replace it)
const codeMemo = new Map();
export function aiCodes(now) {
  const m = Math.floor(now / 60000); let s = codeMemo.get(m);
  if (!s) { if (codeMemo.size > 6) codeMemo.clear(); s = new Set(); for (const mm of [m - 1, m, m + 1]) for (const x of aiRoomsAt(mm)) s.add(x.code); codeMemo.set(m, s); }
  return s;
}
// a room that is listed now (this minute or the one before: a list a player looked at a moment ago still works), or null
export function aiRoomByCode(code, now) {
  if (typeof code !== 'string' || !/^[A-Z0-9]{4}$/.test(code)) return null;
  const m = Math.floor(now / 60000);
  for (const mm of [m, m - 1]) { const hit = aiRoomsAt(mm).find(x => x.code === code); if (hit) return hit; }
  return null;
}

// ---- how many AIs are "online" (a slow, believable curve: about 0.03 % .. 0.08 % of all AIs, the evenings are busiest) ----
export function aiOnline(now) {
  const h = (((now / 3600e3 + 8) % 24) + 24) % 24, dn = .5 + .5 * Math.cos(2 * Math.PI * (h - 21) / 24), f = .0003 + .0005 * dn;
  const t = now / 600e3, jit = vn(hash(0x58), t) * .06 + vn(hash(0x59), t / 4) * .03;
  return Math.round(AI_N * f * (1 + jit));
}

// ---- expressions (the room phrases of game.js SAY; the server only sends the index) ----
export const SAYK = { hello: [0, 1, 3, 2], ready: [13, 10], pick: [8, 5], praise: [16, 15, 23, 27, 24], fail: [19, 20, 22, 18, 21], gg: [25, 26, 27, 29, 31], react: [14, 17, 24, 18], taunt: [33, 35, 39, 34, 36] };
export const sayKind = k => k <= 3 ? 'hello' : k <= 9 ? 'pick' : k <= 13 ? 'ready' : k <= 24 ? 'react' : k <= 31 ? 'gg' : 'taunt';
const SAY_P = { hello: p => .25 + .5 * p.enth + .2 * p.polite - .3 * p.slow, praise: p => .12 + .3 * p.enth + .2 * p.polite, fail: p => .18 + .4 * p.fun + .2 * p.enth - .25 * p.calm,
  gg: p => .3 + .4 * p.polite + .3 * p.enth - .2 * p.slow, reply: p => .15 + .3 * p.enth + .2 * p.fun - .15 * p.slow };
// which phrase would this AI send for an event (kind: hello / praise / fail / gg), or -1 for none this time. r = a random stream.
export function sayPick(aid, kind, r) {
  const p = profile(aid).pers, pr = SAY_P[kind]; if (!pr || r() > clamp(pr(p), .04, .92)) return -1;
  let list = SAYK[kind]; if (kind === 'gg' && p.comp > .65 && r() < .35) list = SAYK.taunt; if (kind === 'fail' && p.calm > .7) list = [20, 22];
  return list[Math.floor(r() * list.length)];
}
// the reply to a phrase a player sent to the room, or -1 (not every time)
// always: skip the chance roll (the caller already rolled, e.g. sayChainP for an AI answering another AI)
export function sayReply(aid, key, r, always) {
  const p = profile(aid).pers; if (!always && r() > clamp(SAY_P.reply(p), .05, .8)) return -1;
  const kd = sayKind(key);
  const list = kd === 'hello' ? SAYK.hello : kd === 'ready' ? SAYK.ready : kd === 'gg' ? [25, 26, 29] : kd === 'pick' ? SAYK.pick : kd === 'taunt' ? (p.comp > .6 ? SAYK.taunt : [14, 17]) : SAYK.react;
  return list[Math.floor(r() * list.length)];
}
// the chance (0.08 .. 0.20) that this AI answers a phrase another AI just sent: warm and funny AIs more, calm and slow ones less
export function sayChainP(aid) {
  const p = profile(aid).pers;
  return clamp(.06 + .1 * p.enth + .08 * p.fun - .05 * p.calm - .03 * p.slow, .08, .2);
}
