// Leaderboard: one board per song and difficulty, ranked by accuracy, then by score.
//
// Accuracy comes from the timing of every beat, so the server recomputes it from the submitted beat log.
// The score breaks ties between equally accurate players (steering the ball into power-ups is a skill), but it
// also depends on ball speed and power-ups that only the phone sees. So each hit sends its base
// points (before the combo bonus); the server checks each against the most that hit could earn and adds the
// combo bonus and the total itself. A phone can still claim the best possible base on every hit; that is the
// limit of what a server can check without watching the game.
//
// Checks on every submitted run (a phone can always lie, so these raise the cost of cheating; they cannot remove it):
// - the run must start with a ticket signed by this server (HMAC), and the result may only arrive after the song
//   could really have been played (ticket age >= song length at that difficulty), and within 3 hours;
// - a new ticket names the player and works once (runs table); /lb/end closes a run that did not finish (failed or quit; a quit needs a quarter of the
//   song's length) and the challenge counts (tries table) feed some achievements; a legacy ticket (no player) only updates the best score and is
//   judged with the looser base limit; a new ticket also limits shields and star ranges to the power-ups that could have appeared;
// - the beat log must have exactly as many entries as the game asks for (src/charts.js, generated from game.js);
// - every timing error must be in the hit window;
// - only full runs from the first beat count; the server keeps each player's best run per board, with its beat
//   log, so a reported or flagged run (machine-steady timing is flagged, never refused) can be checked by hand.
// Players have no account: the phone makes a random 128-bit key and the server stores only its SHA-256.
// That key is needed to submit, see your own rank, and delete your records. Every player registers a nickname
// first (/lb/name): unique (ignoring case, spaces and symbols), filtered, can be reported, and hidden
// automatically after reports from 3 different networks. A report is kept for a year (reportSweep), or for as
// long as the nickname stays hidden; a reporter who deletes their data is taken off the reports they made.
import { CHARTS, RULES } from './charts.js';
import { cleanName, nameProblem, nameKey } from './names.js';
import { friendWipe } from './friends.js';
import { pushWipe } from './push.js';
import { bugAdmin, bugWipe } from './bugs.js';
import { withCos, shopWipe } from './cos.js';
import { achRecalc, logFeats, ftOf, rankOf, statsStmt, duelAdmin } from './ach.js';
import { settle, ensureProg, lvBackfill, levelWipe } from './level.js';
import { shadeRoute, inviteDone, inviteWipe } from './shade.js';
import { FREE_MS, renameInfo } from './rename.js';
import { daystatBump } from './aiapi.js';
import { dayOf as twDay } from './ai.js';
import { srcHit, srcAdmin } from './visits.js';
import { notifyDev } from './notify.js';

const ADMIN_LOG = ['hide', 'unhide', 'delete', 'mute', 'unmute', 'report', 'bugdone', 'duelvoid', 'susok', 'lhfill'];   // the admin operations that change something (adminlog, S-13)
const DIFFS = 5, TICKET_MAX_MS = 3 * 3600e3, MAX_BODY = 16384, TOP = 100, HIDE_AT = 3, BOARD_CACHE_S = 30, FIX_GAP = 30 * 86400e3, REREPORT_MS = 30 * 86400e3;
const MAX_ERR = 400, MISS = null;                      // ms; a missed beat is null in the log (0 = a miss the shield absorbed)
// Run tickets: new ones are song.d.ts.nonce.pid.sig (6 parts, single use, recorded in the runs table); old ones have 5 parts (no pid).
// A legacy ticket (no player in it) is no longer accepted (1.1, S-02): it skipped the single-use rule, the player binding and the star/shield limits, and doubled the per-beat base limit.
// /lb/start still answers a client without a registered key with one (it cannot be used for anything); every phone since MIN_V = 67 sends its key. true would accept them again.
const LEGACY_TICKETS = false;
const END_MIN_MS = 10e3, FAIL_MIN_MS = 3e3, STAR_MAX = 50, RUNS_KEEP_MS = TICKET_MAX_MS;   // /lb/end: a quit must be at least 10 s old, a fail 3 s (missing every beat from the start ends the fastest charts after about 3.4 s); at most 50 star-time ranges per log
const LIFE0 = 30, DMG = RULES.map(r => r.dmg), HEAL = RULES.map(r => r.hl);   // game.js: opening life (= cap); by difficulty index (DIFFS order, same as CHARTS): damage per miss, life a hit of tier 0..3 gives back
export const TIER_MS = RULES.map(r => r.tm), tierAt = (d, a) => { const L = TIER_MS[d]; return a < L[0] ? 0 : a < L[1] ? 1 : a < L[2] ? 2 : 3; }, TIER_W20 = [20, 16, 10, 5];   // integer tier weights (x20, a miss is 0): the sum does not depend on the order of the hits
// game.js bounce(): base = round(100 * TIER_M * speed^1.1 * (1 + .3 * pressure) * (power-up ? 2 : 1)), then + combo * 5;
// speed factor is clamped to [.3, 8] there. pressure was the touch force (0..1) until ppl-v61 (2026-11-27); since then it is
// always .5 (game.js P_FIX), but Q_MAX keeps the 1.3 so runs from older phones still pass
export const TIER_M = [3, 2, 1.2, 1], Q_MIN = Math.pow(.3, 1.1) * .99, Q_MAX = Math.pow(8, 1.1) * 1.3 * 2 * 1.01, SCORE_CAP = 999999999;
// Machine-made runs (S-01). The server cannot see the game, only the beat log, so these rules look for what no hand produces; a run that trips one is not put on a board
// and earns nothing (it is kept in susruns for a person to look at). Each needs a minimum number of hits (short charts say too little) and was set so that simulated players
// of every skill (test/sus.mjs, spread 6..70 ms, drift, misses) are not caught. why: steady = mean error < 4 ms or spread < 3 ms (the old rule); tight = spread < 5 ms over 30 hits;
// few = at most 4 different errors over 30 hits (alternating +20 / -20, constants); grid = every error a multiple of the same number >= 2 (30 hits); cap = 70 % of the hits claim
// 90 % or more of the most a hit could earn (the script filled the upper limit); flat = errors spread evenly (largest error <= 1.7 standard deviations, 60 hits; a person's errors have tails).
const CAP_AT = .9, CAP_SHARE = .7, FLAT_RATIO = 1.7;
const gcd = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
export function suspect(es, cap) {                                  // es: the timing errors (ms) of the hits; cap: how many of them claimed the top base -> '' or the reason
  const n = es.length; if (n < 20) return '';
  let sa = 0, s1 = 0, s2 = 0, mx = 0;
  for (const e of es) { const a = Math.abs(e); sa += a; s1 += e; s2 += e * e; if (a > mx) mx = a; }
  const mean = s1 / n, sd = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  if (sa / n < 4 || sd < 3) return 'steady';
  if (cap >= n * CAP_SHARE) return 'cap';
  if (n >= 30) {
    if (sd < 5) return 'tight';
    if (new Set(es).size <= 4) return 'few';
    let g = 0, nz = 0; for (const e of es) if (e) { g = gcd(g, Math.abs(e)); nz++; }
    if (nz >= 25 && g >= 2) return 'grid';
  }
  if (n >= 60 && mx / sd <= FLAT_RATIO) return 'flat';
  return '';
}
const enc = new TextEncoder();
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const b64u = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))));
}
function same(a, b) {                                 // constant-time string compare
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0;
}
const isPk = v => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
const board = (song, d) => song + '-' + d;
const songOk = (song, d) => typeof song === 'string' && Object.prototype.hasOwnProperty.call(CHARTS, song) && Number.isInteger(d) && d >= 0 && d < DIFFS;

// Star time (the x2 power-up): the phone sends the beat index ranges [[from, to), ...] that were played during it. A hit inside one must
// have earned at least the smallest doubled base, a hit outside one at most the largest undoubled base. Returns the ranges, or null when invalid.
export function parseStar(star, len) {
  if (star === undefined || star === null) return [];
  if (!Array.isArray(star) || star.length > STAR_MAX) return null;
  let prev = 0;
  for (const s of star) {
    if (!Array.isArray(s) || s.length !== 2 || !Number.isInteger(s[0]) || !Number.isInteger(s[1])) return null;
    if (s[0] < prev || s[1] <= s[0] || s[1] > len) return null;   // sorted, not overlapping, inside the log, at least one beat
    prev = s[1];
  }
  return star;
}

// How many power-ups a run can pick up at most (game.js: the first appears at 9 s, then one every 8 s at the earliest, +1 slack). Shields (0 entries) and star ranges
// each need one pickup, so neither can outnumber this. dur / spd is the song's length in seconds at that difficulty; the run lasts 3.8 s longer.
export const itemCap = (song, d) => Math.max(1, 2 + Math.floor((CHARTS[song].dur / CHARTS[song].spd[d] + 3.8 - 9) / 8));

// One pass over a beat log (whole or partial). Each entry: null (a miss that cost life), 0 (a miss the shield absorbed: no life lost)
// or [timing error ms, base points]. Accuracy, score and combo follow the beat order. strict (new tickets): a hit outside star time may earn at most
// half the largest base; otherwise (legacy tickets, whose phones may not report star time) the full largest base. Returns null when an entry is malformed
// or earns more than a hit could.
// sp (duel only): from this beat index on, the base limit is doubled (the last-fifth sprint doubles every hit's points, game.js DU.sprint); the lower limit does not change.
export function scan(d, log, segs, strict, sp) {
  const L = log.length, inStar = new Uint8Array(L);
  for (const [a, b] of segs) for (let i = a; i < b; i++) inStar[i] = 1;
  const tiers = [0, 0, 0, 0]; let miss = 0, w = 0, sumAbs = 0, sum = 0, sum2 = 0, hits = 0, combo = 0, maxCombo = 0, score = 0, gold = 0, zeros = 0, cap = 0;
  const outMax = strict ? Q_MAX / 2 : Q_MAX;
  for (let i = 0; i < L; i++) {
    const x = log[i];
    if (x === MISS || x === 0) { miss++; combo = 0; if (x === 0) zeros++; continue; }
    if (!Array.isArray(x) || x.length !== 2) return null;
    const [e, base] = x;
    if (!Number.isInteger(e) || Math.abs(e) > MAX_ERR || !Number.isInteger(base)) return null;
    const a = Math.abs(e), t = tierAt(d, a);
    const q = base / (100 * TIER_M[t]);
    const k = sp !== undefined && i >= sp ? 2 : 1;
    if (inStar[i] ? (q < Q_MIN * 2 || q > Q_MAX * k) : (q < Q_MIN || q > outMax * k)) return null;   // more (or less) than this hit could earn
    if (q >= (inStar[i] ? Q_MAX : outMax) * k * CAP_AT) cap++;   // a hit claiming (nearly) the most it could earn
    tiers[t]++; w += TIER_W20[t]; hits++; sumAbs += a; sum += e; sum2 += e * e;
    combo = t <= 2 ? combo + 1 : 0; maxCombo = Math.max(maxCombo, combo);
    if (inStar[i] && combo >= 100) gold = 1;
    score += base + combo * 5;
  }
  let clean = 0;   // star ranges without a single miss
  for (const [a, b] of segs) { let c = 1; for (let i = a; i < b; i++) if (log[i] === MISS || log[i] === 0) { c = 0; break; } clean += c; }
  return { tiers, miss, w, sumAbs, sum, sum2, hits, maxCombo, score, gold, zeros, cap, sg: segs.length, sc: clean };
}

// Life, replayed in the order the beats were settled (order = beat indices). Opening 30 (also the cap); a hit heals HEAL[d] by tier; a null costs the
// difficulty's damage; a 0 (shield) nothing. dead = position in the order where life first reached 0 (-1: never).
export function lifeScan(d, log, order) {
  let life = LIFE0, lmin = LIFE0, dead = -1;
  for (let k = 0; k < order.length; k++) {
    const x = log[order[k]];
    if (x === MISS) life = Math.max(0, life - DMG[d]);
    else if (x !== 0) { const a = Math.abs(x[0]); life = Math.min(LIFE0, life + HEAL[d][tierAt(d, a)]); }
    if (life < lmin) lmin = life; if (life <= 0 && dead < 0) dead = k;
  }
  return { end: life, min: lmin, dead };
}

// The order beats were settled in (seq), for phones with several balls at once: a list of beat indices. A whole run: a permutation of 0..len-1; a failed run:
// distinct indices below len (the beats settled so far). Beat k-th settled can only be one of the beats within nb of k (nb = balls at that difficulty, game.js DIFFS).
// Without seq the order is the beat order. Returns the order, or null when invalid.
export const NB = RULES.map(r => r.nb);
// how many star power-ups a log shows: with several balls beats can settle out of order, so one power-up may come out as ranges a beat or two apart; ranges closer than the number of balls count as one
export const starCount = (segs, d) => segs.reduce((n, g, i) => n + (i && g[0] - segs[i - 1][1] < NB[d] ? 0 : 1), 0);
export function parseSeq(seq, d, len, whole) {
  if (seq === undefined || seq === null) return null;                       // (the caller decides what a missing one means)
  if (!Array.isArray(seq) || seq.length > len || (whole && seq.length !== len)) return false;
  const used = new Uint8Array(len);
  for (let k = 0; k < seq.length; k++) {
    const i = seq[k];
    if (!Number.isInteger(i) || i < 0 || i >= len || used[i] || Math.abs(i - k) >= NB[d]) return false;
    used[i] = 1;
  }
  return seq;
}

// Accuracy and the rest, recomputed from the beat log. Returns null when the log is malformed.
// A whole run whose life was ever <= 0 is still accepted (older phones), but r.life.dead >= 0 and its life achievements are not given.
// strict = a new ticket: the tighter base limit outside star time, the shield and star-range caps, and the settle order (seq) honoured.
export function judge(song, d, log, star, strict, seq) {
  const N = CHARTS[song].n[d];
  if (!Array.isArray(log) || log.length !== N) return null;
  const segs = parseStar(star, log.length); if (!segs) return null;
  const s = scan(d, log, segs, !!strict); if (!s || !s.hits) return null;
  // Checks that only guard achievements never refuse a run (they cannot affect the score): a bad seq or too many shields -> lifeBad (no life achievements);
  // too many star ranges -> starBad (no star achievements; the ranges still bound the base points above).
  let order = null, lifeBad = false, starBad = false;
  if (strict) {
    if (s.zeros > itemCap(song, d)) lifeBad = true;
    if (starCount(segs, d) > itemCap(song, d)) starBad = true;
    order = parseSeq(seq, d, N, true); if (order === false) { order = null; lifeBad = true; }
  }
  const life = lifeScan(d, log, order || Array.from({ length: N }, (_, i) => i));
  const { tiers, miss, w, sumAbs, sum, sum2, hits } = s;
  const mean = sum / hits, sd = Math.sqrt(Math.max(0, sum2 / hits - mean * mean)), err = Math.round(sumAbs / hits);
  const why = suspect(log.filter(Array.isArray).map(x => x[0]), s.cap), sus = why ? 1 : 0;   // looks machine-made (see suspect): not put on a board
  const acc = Math.floor(w * 500 / N);                           // basis points, integer arithmetic (w is x20): 9842 = 98.42 %; same formula as game.js bpOf
  const rank = rankOf(acc, miss, tiers[2], tiers[3]);
  const score = Math.min(SCORE_CAP, s.score);
  return { acc, err, maxCombo: s.maxCombo, miss, tiers, rank, sus, why, score, key: acc * 1e9 + score, life, lifeBad, starBad, sg: starBad ? 0 : s.sg, sc: starBad ? 0 : s.sc, gold: starBad ? 0 : s.gold };   // key < 2^53, exact in JS and SQLite
}

// A run that ended in failure (new tickets only, so always strict): the log has 1 to N beats. Life, replayed in settle order, must be above 0 until the
// last settled beat and reach 0 exactly there, and that beat is a real (unshielded) miss. With seq the log runs up to the highest settled beat; beats
// of it that were not settled yet are null placeholders and cost nothing. Without seq every beat of the log counts, in beat order.
export function failCheck(song, d, log, star, seq) {
  const N = CHARTS[song].n[d];
  if (!Array.isArray(log) || log.length < 1 || log.length > N) return false;
  const segs = parseStar(star, log.length); if (!segs) return false;
  const s = scan(d, log, segs, true);
  if (!s || s.zeros > itemCap(song, d) || starCount(segs, d) > itemCap(song, d)) return false;
  let order = parseSeq(seq, d, log.length, false);
  if (order === false) return false;
  if (order === null) order = Array.from({ length: log.length }, (_, i) => i);
  else {
    if (!order.length || Math.max(...order) !== log.length - 1) return false;   // the log ends at the highest settled beat
    const set = new Set(order); for (let i = 0; i < log.length; i++) if (!set.has(i) && log[i] !== MISS) return false;   // unsettled beats are null placeholders
  }
  const l = lifeScan(d, log, order);
  return l.dead === order.length - 1 && log[order[order.length - 1]] === MISS;
}

export async function handleLb(req, env, path, who, origin, H, limited, ctx) {
  const json = (o, s = 200, extra) => Response.json(o, { status: s, headers: { ...H, ...extra } });
  if (!env.LB || !env.LB_SECRET) return json({ error: 'off' }, 503);
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  // runs get their own budget, so browsing boards cannot use up the requests a finished run needs
  const bucket = path === '/lb/start' || path === '/lb/submit' || path === '/lb/end' ? 'lbr:' : 'lb:';
  if (await limited(env, bucket + who)) return json({ error: 'slow' }, 429, { 'Retry-After': '60' });
  const len = +(req.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) return json({ error: 'big' }, 413);
  let body; try { const t = await req.text(); if (t.length > MAX_BODY) return json({ error: 'big' }, 413); body = JSON.parse(t); } catch (e) { return json({ error: 'bad' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad' }, 400);
  const db = env.LB, now = Date.now();
  if (path === '/lb/src') return json({ ok: await srcHit(db, twDay(now), body) });   // v70: where new web players come from (src/visits.js)
  { const sr = await shadeRoute(path, body, env, db, json, now, who, limited); if (sr) return sr; }   // starshade and invitations (src/shade.js)

  if (path === '/lb/name') {                          // register or change the nickname: unique and filtered
    const { pk } = body; if (!isPk(pk)) return json({ error: 'bad' }, 400);
    const name = cleanName(body.name), bad = nameProblem(name);
    if (bad) return json({ error: 'name', why: bad }, 400);
    const ph = await sha(pk), nk = nameKey(name);
    const owner = await db.prepare('SELECT ph FROM players WHERE nkey = ?1').bind(nk).first();
    if (owner && owner.ph !== ph) return json({ error: 'name', why: 'taken' }, 409);
    // renaming (v67): free during the first 7 days after a nickname was first set (players.nfree), then one rename card each (players.rncard); a name that did not change costs nothing
    let cur = null; try { cur = await db.prepare('SELECT id, name, nfree, rncard, hidden, hfix FROM players WHERE ph = ?1').bind(ph).first(); } catch (e) { cur = await db.prepare('SELECT id, name FROM players WHERE ph = ?1').bind(ph).first(); }   // (no migration 0014: no cards, no limit)
    const hasCols = !cur || cur.nfree !== undefined, nfree = cur && hasCols ? (cur.nfree === null ? now + FREE_MS : cur.nfree) : now + FREE_MS, change = !!cur && cur.name !== name;
    // a nickname hidden after reports (players.hidden = 1) is a name the player has to change: that one rename is free (no card, no 7-day limit) and lifts the hiding; the old reports stay but are marked done
    // (they no longer count; from v67.1 the same reporters may report the new nickname again, see /lb/report); such a free fix is possible once in 30 days (players.hfix), the next rename is normal
    const fix = !!cur && cur.hidden === 1 && change && !(now < nfree) && now - (+cur.hfix || 0) >= FIX_GAP;   // (in the free days the rename is free anyway: it does not use up the free fix)
    const needCard = hasCols && change && !fix && !(now < nfree);
    if (needCard && !((cur.rncard | 0) > 0)) return json({ error: 'name', why: 'card', nfree, free: 0, rncard: cur.rncard | 0 }, 402);
    // any rename that goes through (free days, a rename card, the free fix of a hidden nickname) is one batch: the new name, the lifting of the hiding and the old reports marked done (they no longer count; the same reporters may
    // report the new nickname again, /lb/report); the lifting of the hiding is decided in SQL; only the free fix of a hidden nickname is limited (once in 30 days, hfix). The follow-up statements only act when the name really is the new one. A failed statement is not swallowed.
    const st = [];
    if (!cur) st.push(db.prepare(`INSERT INTO players (ph, name, nkey, created, seen${hasCols ? ', nfree' : ''}) VALUES (?1, ?2, ?3, ?4, ?4${hasCols ? ', ?5' : ''})`).bind(...[ph, name, nk, now, ...(hasCols ? [now + FREE_MS] : [])]));
    else if (needCard) st.push(db.prepare('UPDATE players SET name = ?2, nkey = ?3, rncard = rncard - 1, nfree = COALESCE(nfree, ?4) WHERE ph = ?1 AND rncard > 0').bind(ph, name, nk, nfree));
    else if (hasCols) st.push(db.prepare('UPDATE players SET name = ?2, nkey = ?3, nfree = COALESCE(nfree, ?4) WHERE ph = ?1').bind(ph, name, nk, nfree));
    else st.push(db.prepare('UPDATE players SET name = ?2, nkey = ?3 WHERE ph = ?1').bind(ph, name, nk));
    if (cur && change) {
      st.push(db.prepare('UPDATE reports SET done = 1 WHERE pid = ?1 AND EXISTS (SELECT 1 FROM players WHERE id = ?1 AND name = ?2)').bind(cur.id, name));
      // the lifting is decided in SQL (hidden = 1 at the moment of the batch), not by the hidden flag read above: a report that hid the nickname after that read is lifted too (v67.1); only the free fix (hfix) depends on the earlier read
      st.push(db.prepare(fix ? 'UPDATE players SET hidden = 0, hfix = ?3 WHERE id = ?1 AND name = ?2 AND hidden = 1' : 'UPDATE players SET hidden = 0 WHERE id = ?1 AND name = ?2 AND hidden = 1').bind(...(fix ? [cur.id, name, now] : [cur.id, name])));
      st.push(db.prepare('UPDATE scores SET hid = 0 WHERE pid = ?1 AND hid = 1 AND EXISTS (SELECT 1 FROM players WHERE id = ?1 AND name = ?2 AND hidden = 0)').bind(cur.id, name));
    }
    let br;
    try { br = await db.batch(st); } catch (e) { if (/UNIQUE|constraint/i.test(String((e && e.message) || e))) return json({ error: 'name', why: 'taken' }, 409); throw e; }   // lost a race for the same name (nothing was charged: the batch failed as a whole); anything else is an error, not hidden
    if (needCard && (!br[0].meta || br[0].meta.changes !== 1)) return json({ error: 'name', why: 'card', nfree, free: 0, rncard: 0 }, 402);   // the last card was used by another request at the same moment
    const pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(ph).first();
    const bs = (await db.prepare('SELECT board FROM scores WHERE pid = ?1').bind(pl.id).all()).results;
    for (const r of bs) await dropCache(r.board);   // boards show the new name at once
    try { await lvBackfill(db, ph, pl.id, now); } catch (e) {}   // level rewards earned while anonymous (src/level.js)
    const ri = await renameInfo(db, pl.id, now);
    return json({ ok: true, id: pl.id, name, ...(ri ? { nfree: ri.nfree, free: ri.free, rncard: ri.rncard } : {}) });
  }

  if (path === '/lb/me') {                            // the nickname this key registered (null: none yet)
    const { pk } = body; if (!isPk(pk)) return json({ error: 'bad' }, 400);
    let pl = null; try { pl = await db.prepare('SELECT id, name, hidden, hfix FROM players WHERE ph = ?1').bind(await sha(pk)).first(); } catch (e) { pl = await db.prepare('SELECT id, name, hidden FROM players WHERE ph = ?1').bind(await sha(pk)).first(); }
    const ri = pl ? await renameInfo(db, pl.id, now) : null;   // nfree: end of the free rename period (ms), free: ms left, rncard: rename cards held; hid: 1 = the nickname is hidden after reports (the next rename is free)
    return json({ me: pl ? { id: pl.id, name: pl.name, ...(pl.hidden === 1 && now - (+pl.hfix || 0) >= FIX_GAP ? { hid: 1 } : {}), ...(ri ? { nfree: ri.nfree, free: ri.free, rncard: ri.rncard } : {}) } : null });
  }

  if (path === '/lb/start') {                         // a signed ticket: song, difficulty, issue time (and the player, when the phone sent its key)
    const { song, d, pk } = body; if (!songOk(song, d)) return json({ error: 'song' }, 400);
    const nonce = hex(crypto.getRandomValues(new Uint8Array(8))), m = Number.isInteger(body.m) && body.m >= 1 && body.m <= 4 ? body.m : 1;   // m: the light multiplier the player wants (no m, or a bad one: 1)
    let pid = null;
    if (isPk(pk)) {                                   // a registered player gets a single-use ticket that names them; anyone else the old kind
      const ph = await sha(pk), pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(ph).first();
      // a key without a nickname gets a ticket with pid 0 (its runs earn experience, nothing else) only when the game sent m; phones that do not still get the old kind
      const anon = !pl && body.m !== undefined;
      if (pl || anon) {
        try {
          if (anon) await ensureProg(db, ph, now);
          await db.batch([db.prepare('UPDATE runs SET xp = 0 WHERE done = 0 AND xp = 1 AND (ph = ?1 OR (?2 > 0 AND pid = ?2))').bind(ph, pl ? pl.id : 0),   // a new ticket takes the experience of this player's older unsettled tickets with it (parallel tickets cannot multiply experience)
            db.prepare('INSERT INTO runs (nonce, pid, song, d, ts, done, m, ph) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)').bind(nonce, pl ? pl.id : 0, song, d, now, m, ph),
            db.prepare('DELETE FROM runs WHERE nonce IN (SELECT nonce FROM runs WHERE ts < ?1 LIMIT 50)').bind(now - RUNS_KEEP_MS)]);   // tickets older than their lifetime are gone anyway
          pid = pl ? pl.id : 0;
        } catch (e) {                                 // e.g. migration 0012 is not applied yet: fall back to the old ticket
          pid = null;
          if (pl) { try { await db.batch([db.prepare('INSERT INTO runs (nonce, pid, song, d, ts, done) VALUES (?1, ?2, ?3, ?4, ?5, 0)').bind(nonce, pl.id, song, d, now)]); pid = pl.id; } catch (e2) { pid = null; } }
        }
      }
    }
    const p = [song, d, now, nonce, ...(pid === null ? [] : [pid])].join('.');
    return json({ run: p + '.' + await hmac(env.LB_SECRET, p) });
  }

  if (path === '/lb/submit') {
    const { run, pk, log } = body;
    if (typeof run !== 'string' || run.length > 200 || !isPk(pk)) return json({ error: 'bad' }, 400);
    const tk = await readTicket(env, run); if (!tk || (tk.legacy && !LEGACY_TICKETS)) return json({ error: 'ticket' }, 400);
    const { song, d, issued } = tk;
    const c = CHARTS[song], minMs = c.dur / c.spd[d] * 900;
    if (!(now - issued >= minMs && now - issued <= TICKET_MAX_MS)) return json({ error: 'ticket' }, 400);
    const r = judge(song, d, log, body.star, !tk.legacy, body.seq); if (!r) return json({ error: 'log' }, 400);
    const b = board(song, d), pf = ['web', 'ios', 'android'].includes(body.pf) ? body.pf : 'web';
    const ph = await sha(pk), pl = await db.prepare('SELECT id, hidden FROM players WHERE ph = ?1').bind(ph).first();
    if (!pl) {
      if (tk.legacy || tk.pid !== 0) return json({ error: 'noname' }, 400);
      // a ticket with pid 0 (issued to a key without a nickname): used once, only by that key; earns experience and spends light, no board, no achievements
      if (!(await useRunPh(db, tk.nonce, ph))) return json({ error: 'ticket' }, 400);
      await daystatBump(db, twDay(now));   // a real play, even without a nickname
      return json({ error: 'noname', lv: await lvRun(db, ph, 0, now, tk, { kind: 'clear', acc: r.acc }) }, 400);
    }
    if (!tk.legacy) {                                 // a new ticket is used once, and only by the player it was issued to (a pid 0 ticket of the same key also counts: the nickname came after the start)
      if (!(tk.pid === pl.id ? await useRun(db, tk.nonce) : tk.pid === 0 && await useRunPh(db, tk.nonce, ph))) return json({ error: 'ticket' }, 400);
    }
    // machine-made or copied runs (S-01, S-03): no board, no experience, no achievements; kept in susruns for a person. An older ticket of the same player that a newer one replaced (runs.xp = 0) still
    // updates the board but adds no run counts (S-10: parallel tickets cannot multiply the counters).
    const lh = await logHash(log);
    let why = r.sus ? r.why : '';
    if (!why) { try { if (await db.prepare('SELECT 1 FROM scores WHERE lh = ?1 AND NOT (board = ?2 AND pid = ?3) LIMIT 1').bind(lh, b, pl.id).first()) why = 'dup'; } catch (e) {} }
    if (!why && await nearCopy(db, b, pl.id, r.score, log)) why = 'dup';   // R-5: the same copy with a few milliseconds changed
    if (why) {
      try { await db.prepare('INSERT INTO susruns (board, pid, ts, why, acc, err, score, pf, log) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)').bind(b, pl.id, now, why, r.acc, r.err, r.score, pf, JSON.stringify(log)).run(); } catch (e) {}
      return json({ ok: true, improved: false, sus: 1, acc: r.acc, err: r.err, score: r.score, rank: r.rank, me: await myRank(db, b, pl.id), total: await total(db, b), ach: [] });
    }
    let sup = false; if (!tk.legacy) { try { const rr = await db.prepare('SELECT xp FROM runs WHERE nonce = ?1').bind(tk.nonce).first(); sup = !!rr && rr.xp === 0; } catch (e) {} }
    const firstClear = !(await db.prepare('SELECT 1 FROM scores WHERE pid = ?1 LIMIT 1').bind(pl.id).first());   // no clear on any board yet (an invitation is finished by the first one)
    const prev = await db.prepare('SELECT key FROM scores WHERE board = ?1 AND pid = ?2').bind(b, pl.id).first();
    const seen = await db.prepare('SELECT 1 FROM scores WHERE pid = ?1 AND board LIKE ?2').bind(pl.id, song + '-%').first();   // any difficulty of this song cleared before? (越級者)
    const improved = !prev || r.key > prev.key, F = logFeats(log, CHARTS[song].n[d], d);
    // the run count (n: 百回, 迴聲) only grows with a new, single-use ticket; a legacy ticket only updates the best score (a new row then starts at 0)
    const bump = tk.legacy || sup ? 0 : 1;
    if (improved) await db.prepare(`INSERT INTO scores (board, pid, key, acc, err, combo, ts, hid, log, pf, sus, score, ft, n, lh) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
      ON CONFLICT(board, pid) DO UPDATE SET key = ?3, acc = ?4, err = ?5, combo = ?6, ts = ?7, log = ?9, pf = ?10, sus = ?11, score = ?12, ft = ?13, n = n + ?14, lh = ?15`)
      .bind(b, pl.id, r.key, r.acc, r.err, r.maxCombo, now, pl.hidden, JSON.stringify(log), pf, r.sus, r.score, ftOf(F, r.acc), bump, lh).run();
    else if (bump) await db.prepare('UPDATE scores SET n = n + 1 WHERE board = ?1 AND pid = ?2').bind(b, pl.id).run();
    if (improved) await dropCache(b);
    const me = await myRank(db, b, pl.id);
    // achievements (src/ach.js): the try counts, running totals, then whatever this run and the player's records earn; a failure here never costs the player their score
    let ach = [];
    if (!tk.legacy && !sup) try {
      const pt = await db.prepare('SELECT fails FROM tries WHERE pid = ?1 AND song = ?2 AND d = ?3').bind(pl.id, song, d).first();   // fails before this run (屢敗屢戰)
      await bumpTries(db, pl.id, song, d, 0).run();
      await statsStmt(db, pl.id, F).run();
      const life = r.life, R = { d, acc: r.acc, maxCombo: F.maxCombo, r: r.rank, fc: F.fc, pr: F.pr, f5: F.f5, l5: F.l5, ec: F.ec, fm: F.fm,
        lok: life.dead < 0 && !r.lifeBad ? 1 : 0, lend: life.end, lmin: life.min, sg: r.sg, sc: r.sc, gold: r.gold, pfail: pt ? pt.fails : 0 };   // single-run achievements only exist for a new ticket
      ach = (await achRecalc(db, pl.id, now, { song, d, R, first: !seen }, false)).fresh;
    } catch (e) {}
    let inv = false; if (firstClear) { try { inv = await inviteDone(db, pl.id, now); } catch (e) {} }   // the invitee's first clear: 同行星芒 for both sides (a failure here never costs the player their score)
    const lv = tk.legacy ? null : await lvRun(db, ph, pl.id, now, tk, { kind: 'clear', acc: r.acc });   // experience and light (src/level.js); a legacy ticket earns none
    await daystatBump(db, twDay(now));   // plays today (GET /ai/stats): real plays only
    return json({ ok: true, improved, acc: r.acc, err: r.err, score: r.score, rank: r.rank, me, total: await total(db, b), ach, ...(inv ? { inv: 1 } : {}), ...(lv ? { lv } : {}) });
  }

  if (path === '/lb/end') {                           // a run that did not finish: { run, pk, kind: 'fail' | 'quit', log (fail only), star }
    const { run, pk, kind } = body;
    if (typeof run !== 'string' || run.length > 200 || !isPk(pk) || (kind !== 'fail' && kind !== 'quit')) return json({ error: 'bad' }, 400);
    const tk = await readTicket(env, run); if (!tk || tk.legacy) return json({ error: 'ticket' }, 400);
    const cc = CHARTS[tk.song], minEnd = kind === 'fail' ? FAIL_MIN_MS : Math.max(END_MIN_MS, cc.dur / cc.spd[tk.d] * 250);   // a quit: at least a quarter of the song's length
    if (!(now - tk.issued >= minEnd && now - tk.issued <= TICKET_MAX_MS)) return json({ error: 'ticket' }, 400);
    if (kind === 'fail' && !failCheck(tk.song, tk.d, body.log, body.star, body.seq)) return json({ error: 'log' }, 400);
    let part = { kind };
    if (kind === 'fail') {                            // the beats settled so far, and how well they were hit (experience for a failed run)
      const lg = body.log, sc = scan(tk.d, lg, parseStar(body.star, lg.length), true), od = parseSeq(body.seq, tk.d, lg.length, false);
      const settled = Array.isArray(od) ? od.length : lg.length; part = { kind, accSo: sc && settled ? sc.w * 500 / settled / 10000 : 0, frac: settled / CHARTS[tk.song].n[tk.d] };
      if (now - tk.issued < cc.dur / cc.spd[tk.d] * part.frac * 900) return json({ error: 'ticket' }, 400);   // the settled share of the song cannot have been played yet (a fail pays experience, so a fake short run must wait as long as a real one)
    }
    const ph = await sha(pk), pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(ph).first();
    if (!pl) {
      if (tk.pid !== 0) return json({ error: 'noname' }, 400);
      if (!(await useRunPh(db, tk.nonce, ph))) return json({ error: 'ticket' }, 400);
      return json({ ok: true, ach: [], lv: await lvRun(db, ph, 0, now, tk, part) });
    }
    if (!(tk.pid === pl.id ? await useRun(db, tk.nonce) : tk.pid === 0 && await useRunPh(db, tk.nonce, ph))) return json({ error: 'ticket' }, 400);
    let sup = false; try { const rr = await db.prepare('SELECT xp FROM runs WHERE nonce = ?1').bind(tk.nonce).first(); sup = !!rr && rr.xp === 0; } catch (e) {}   // replaced by a newer ticket: no counts (S-10)
    let ach = [];
    if (!sup) { await bumpTries(db, pl.id, tk.song, tk.d, kind === 'fail' ? 1 : 0).run(); try { ach = (await achRecalc(db, pl.id, now, null, false)).fresh; } catch (e) {} }
    return json({ ok: true, ach, lv: await lvRun(db, ph, pl.id, now, tk, part) });
  }

  if (path === '/lb/board') {
    const { song, d, pk } = body; if (!songOk(song, d)) return json({ error: 'song' }, 400);
    const b = board(song, d), top = await topList(db, env, b);
    let me = null;
    if (isPk(pk)) { const pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(await sha(pk)).first(); if (pl) me = await myRank(db, b, pl.id); }
    return json({ top: top.rows, total: top.total, me });
  }

  if (path === '/lb/report') {   // registered players only; one report per network and per reporter; hidden after HIDE_AT
    const id = body.id, { pk } = body; if (!Number.isInteger(id) || id < 1 || !isPk(pk)) return json({ error: 'bad' }, 400);
    const rp = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(await sha(pk)).first();
    if (!rp) return json({ error: 'noname' }, 400);
    if (rp.id === id || !(await db.prepare('SELECT 1 FROM players WHERE id = ?1').bind(id).first())) return json({ ok: true });
    const by = await sha('rep:' + who + ':' + env.LB_SECRET);
    // a report that was marked done (the nickname was changed since) no longer blocks the same reporter or network: the old row goes and the new report is written (v67.1); a report that is still open is not counted twice.
    // Limit: a reporter (or network) may report the same player again once in 30 days after a done report. A report made again that way is stored with an odd ts (an ordinary one with an even ts; one millisecond, nothing else reads it);
    // while such a done report is younger than 30 days a further report is ignored without a word (the answer is the usual one)
    const done = 'pid = ?1 AND done = 1 AND (by = ?2 OR rp = ?3)';
    const prev = await db.prepare(`SELECT 1 AS x FROM reports WHERE ${done}`).bind(id, by, rp.id).first();
    if (prev && await db.prepare(`SELECT 1 AS x FROM reports WHERE ${done} AND ts % 2 = 1 AND ts > ?4`).bind(id, by, rp.id, now - REREPORT_MS).first()) return json({ ok: true });
    await db.batch([db.prepare(`DELETE FROM reports WHERE ${done}`).bind(id, by, rp.id),
      db.prepare('INSERT OR IGNORE INTO reports (pid, by, ts, rp) VALUES (?1, ?2, ?3, ?4)').bind(id, by, now - (now % 2) + (prev ? 1 : 0), rp.id)]);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM reports WHERE pid = ?1 AND done = 0').bind(id).first();
    if (n && n.n >= HIDE_AT) {   // tell the developer only when this very call hid the nickname (setHidden says whether it changed a row); the message never holds the answer back
      if (await setHidden(db, id, 1, HIDE_AT)) { const p = notifyDev(env, `PingPongLight：玩家 #${id} 的暱稱被 ${n.n} 人檢舉，已自動隱藏，請於 24 小時內處理（/lb/admin 的 reports 項目；確認不當請執行 delete，確認誤報請執行 unhide）。`); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
    }   // (hidden only if the open reports are still enough at that moment: a rename in between marks them done)
    return json({ ok: true });
  }

  if (path === '/lb/delete') {                        // the player removes everything kept about them
    const { pk } = body; if (!isPk(pk)) return json({ error: 'bad' }, 400);
    const ph = await sha(pk), pl = await db.prepare('SELECT id FROM players WHERE ph = ?1').bind(ph).first();
    if (pl) await wipe(db, pl.id); else await levelWipe(db, ph, now);   // a key without a nickname has progress too
    return json({ ok: true });
  }

  if (path === '/lb/admin') {                         // moderation, with the LB_ADMIN secret (curl, no page)
    if (!env.LB_ADMIN || !same(body.token, env.LB_ADMIN)) return json({ error: 'forbidden' }, 403);
    const id = body.id;
    const res = await (async () => {   // the operation first; it is written to the log only when it went through (R-6: a refused or failed call is no record of something done)
    if (body.op === 'adminlog') return json({ rows: (await db.prepare('SELECT id, ts, op, target, note FROM adminlog ORDER BY id DESC LIMIT 200').all()).results });
    if (body.op === 'delete' && body.confirm !== id) return json({ error: 'confirm', need: 'send confirm equal to id: delete cannot be undone' }, 400);   // a second, deliberate step (S-13)
    const bug = await bugAdmin(db, body, json); if (bug) return bug;   // bug reports: 'bugs', 'bugimg', 'bugdone'
    const dl = await duelAdmin(db, body, json, now); if (dl) return dl;   // duel results: 'duels', 'duel', 'duelvoid'
    const sa = await srcAdmin(db, body, json, twDay(now)); if (sa) return sa;   // where new web players come from: 'src' { days }
    if (body.op === 'flagged') { let held = []; try { held = (await db.prepare('SELECT u.id AS run, u.board, u.pid AS id, p.name, u.why, u.acc, u.err, u.score, u.pf, u.ts FROM susruns u LEFT JOIN players p ON p.id = u.pid ORDER BY u.ts DESC LIMIT 200').all()).results; } catch (e) {}
      return json({ rows: (await db.prepare(`SELECT s.board, s.pid AS id, p.name, s.acc, s.err, s.pf, s.ts
        FROM scores s JOIN players p ON p.id = s.pid WHERE s.sus = 1 ORDER BY s.ts DESC LIMIT 200`).all()).results, held }); }   // rows: older runs flagged before 1.1 (still on their boards); held: runs kept out (susruns)
    if (body.op === 'susrun') { if (!Number.isInteger(id)) return json({ error: 'bad' }, 400); return json({ run: await db.prepare('SELECT * FROM susruns WHERE id = ?1').bind(id).first() }); }
    if (body.op === 'susok') {   // id = susruns id: a person looked at it and it is genuine: it becomes the player's board result (when it beats the one there)
      if (!Number.isInteger(id)) return json({ error: 'bad' }, 400);
      const u = await db.prepare('SELECT * FROM susruns WHERE id = ?1').bind(id).first(); if (!u) return json({ error: 'none' }, 404);
      const [song, ds] = u.board.split('-'), d = +ds, lg = JSON.parse(u.log || 'null'), pl = await db.prepare('SELECT hidden FROM players WHERE id = ?1').bind(u.pid).first();
      if (!pl || !songOk(song, d) || !Array.isArray(lg)) return json({ error: 'gone' }, 409);
      const r = judge(song, d, lg, undefined, true, undefined); if (!r) return json({ error: 'log' }, 409);
      const prev = await db.prepare('SELECT key FROM scores WHERE board = ?1 AND pid = ?2').bind(u.board, u.pid).first();
      if (!prev || r.key > prev.key) { await db.prepare('INSERT OR REPLACE INTO scores (board, pid, key, acc, err, combo, ts, hid, log, pf, sus, score, ft, n, lh) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0, ?11, ?12, ?13, ?14)')
        .bind(u.board, u.pid, r.key, r.acc, r.err, r.maxCombo, u.ts, pl.hidden, u.log, u.pf, r.score, ftOf(logFeats(lg, CHARTS[song].n[d], d), r.acc), 0, await logHash(lg)).run(); await dropCache(u.board); }
      await db.prepare('DELETE FROM susruns WHERE id = ?1').bind(id).run(); return json({ ok: true });
    }
    if (body.op === 'lhfill') {   // fills scores.lh for rows written before migration 0017 (run it until left = 0)
      const rows = (await db.prepare('SELECT board, pid, log FROM scores WHERE lh IS NULL AND log IS NOT NULL LIMIT 200').all()).results; let k = 0;
      for (const x of rows) { let lg = null; try { lg = JSON.parse(x.log); } catch (e) {} await db.prepare('UPDATE scores SET lh = ?3 WHERE board = ?1 AND pid = ?2').bind(x.board, x.pid, Array.isArray(lg) ? await logHash(lg) : 'none').run(); k++; }
      return json({ done: k, left: ((await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE lh IS NULL AND log IS NOT NULL').first()) || { n: 0 }).n });
    }
    if (body.op === 'run') { if (!Number.isInteger(id)) return json({ error: 'bad' }, 400); const x = await db.prepare('SELECT acc, err, combo, score, pf, ts, log FROM scores WHERE board = ?1 AND pid = ?2').bind(String(body.board), id).first(); return json({ run: x }); }
    if (body.op === 'reports') return json({ rows: (await db.prepare(`SELECT p.id, p.name, p.hidden, COUNT(r.by) AS n, MAX(r.ts) AS last
      FROM reports r JOIN players p ON p.id = r.pid WHERE r.done = 0 GROUP BY p.id ORDER BY n DESC LIMIT 200`).all()).results });
    if (body.op === 'dmreports') return json({ rows: (await db.prepare(`SELECT r.id, r.rp, a.name AS rpname, r.target, p.name, r.mid, r.body, r.ts, r.status, r.verdict,
      m.strikes, m.until FROM freports r LEFT JOIN players p ON p.id = r.target LEFT JOIN players a ON a.id = r.rp LEFT JOIN fmutes m ON m.pid = r.target
      ${body.status ? 'WHERE r.status = ?1' : ''} ORDER BY r.ts DESC LIMIT 200`).bind(...(body.status ? [String(body.status)] : [])).all()).results });
    if (!Number.isInteger(id)) return json({ error: 'bad' }, 400);
    if (body.op === 'hide' || body.op === 'unhide') { await setHidden(db, id, body.op === 'hide' ? 1 : 0); if (body.op === 'unhide') await db.prepare('DELETE FROM reports WHERE pid = ?1').bind(id).run(); return json({ ok: true }); }
    if (body.op === 'delete') { await wipe(db, id); return json({ ok: true }); }
    if (body.op === 'unmute') { await db.prepare('UPDATE fmutes SET until = 0, strikes = MAX(strikes - pts, 0) WHERE pid = ?1').bind(id).run(); return json({ ok: true }); }   // id = player: overrule the AI's last decision (ts is kept, so more reports about the same messages do not mute again)
    if (body.op === 'mute') { const d = Number.isInteger(body.days) && body.days > 0 && body.days <= 3650 ? body.days : 7, now = Date.now();
      await db.prepare('INSERT INTO fmutes (pid, strikes, until, ts, pts) VALUES (?1, 1, ?2, ?3, 1) ON CONFLICT (pid) DO UPDATE SET strikes = strikes + 1, until = ?2, ts = ?3, pts = 1').bind(id, now + d * 86400e3, now).run(); return json({ ok: true }); }
    // report: relabel one report (id = report). 'new' sends it to the AI again; 'upheld'/'clear' only record a decision
    // (to act by hand use 'mute' / 'unmute'; the reported messages are kept in the report body)
    if (body.op === 'report') { const st =['clear', 'upheld', 'review', 'new'].includes(body.status) ? body.status : null; if (!st) return json({ error: 'bad' }, 400);   // id = report
      await db.prepare('UPDATE freports SET status = ?2, tries = 0, verdict = CASE WHEN verdict LIKE \'%(人工)\' THEN verdict ELSE COALESCE(verdict, \'\') || \' (人工)\' END WHERE id = ?1').bind(id, st).run(); return json({ ok: true }); }
    return json({ error: 'op' }, 400);
    })();
    if (ADMIN_LOG.includes(body.op) && res.status < 400) { try { await db.prepare('INSERT INTO adminlog (ts, op, target, note) VALUES (?1, ?2, ?3, ?4)').bind(now, body.op, Number.isInteger(id) ? id : null, String(body.status || body.days || body.board || '').slice(0, 40)).run(); } catch (e) {} }   // who did what to whom (S-13)
    return res;
  }
  return json({ error: 'not found' }, 404);
}

// A ticket: song.d.ts.nonce.sig (legacy) or song.d.ts.nonce.pid.sig. Returns null when it is malformed or the signature is wrong.
async function readTicket(env, run) {
  const parts = run.split('.'); if (parts.length !== 5 && parts.length !== 6) return null;
  const legacy = parts.length === 5, sig = parts.pop(), [song, ds, ts, nonce, ps] = parts, d = +ds, issued = +ts;
  if (!legacy && !(/^\d{1,15}$/.test(ps) && /^[0-9a-f]{16}$/.test(nonce))) return null;
  if (!same(sig, await hmac(env.LB_SECRET, parts.join('.'))) || !songOk(song, d)) return null;
  return { song, d, issued, nonce, legacy, pid: legacy ? null : +ps };
}
const useRun = async (db, nonce) => { const r = await db.prepare('UPDATE runs SET done = 1 WHERE nonce = ?1 AND done = 0').bind(nonce).run(); return !!(r && r.meta && r.meta.changes === 1); };   // false: used already (or never issued)
// a ticket with pid 0: taken once, and only by the key hash it was issued to
const useRunPh = async (db, nonce, ph) => { const r = await db.prepare('UPDATE runs SET done = 1 WHERE nonce = ?1 AND done = 0 AND pid = 0 AND ph = ?2').bind(nonce, ph).run(); return !!(r && r.meta && r.meta.changes === 1); };
// settle experience and light for a ticket that was just taken (its multiplier is in its runs row); null when the level tables are missing
async function lvRun(db, ph, pid, now, tk, part) {
  try {
    const row = await db.prepare('SELECT m, xp FROM runs WHERE nonce = ?1').bind(tk.nonce).first();
    // xp = 0: a newer ticket of this player replaced this one (no experience, no light; the board still takes the run); start: when the run began (a run that overlaps the last one earns nothing)
    return await settle(db, ph, pid, now, { song: tk.song, d: tk.d, m: row && row.m, start: tk.issued, noxp: !!row && row.xp === 0, ...part });
  } catch (e) { return null; }
}
const bumpTries = (db, pid, song, d, fail) => db.prepare('INSERT INTO tries (pid, song, d, ends, fails) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT(pid, song, d) DO UPDATE SET ends = ends + 1, fails = fails + ?4').bind(pid, song, d, fail);
const cacheKey = b => new Request('https://lb.cache/' + encodeURIComponent(b));
async function dropCache(b) { try { if (typeof caches !== 'undefined') await caches.default.delete(cacheKey(b)); } catch (e) {} }
async function wipe(db, id) {                         // a player and everything about them; their boards refresh at once
  const me = await db.prepare('SELECT ph FROM players WHERE id = ?1').bind(id).first(); if (me) await levelWipe(db, me.ph, Date.now());   // level, light and their log (src/level.js)
  const bs = (await db.prepare('SELECT board FROM scores WHERE pid = ?1').bind(id).all()).results;
  await db.batch([db.prepare('DELETE FROM scores WHERE pid = ?1').bind(id), db.prepare('DELETE FROM reports WHERE pid = ?1').bind(id),
    db.prepare("UPDATE reports SET rp = NULL, by = 'x' || hex(randomblob(16)) WHERE rp = ?1").bind(id),   // reports this player made about other nicknames stay (they count towards hiding that nickname), without the reporter and without the hashed network (S-08)
    ...friendWipe(db, id), ...bugWipe(db, id), ...shopWipe(db, id), db.prepare('DELETE FROM players WHERE id = ?1').bind(id)]);
  try { await db.prepare('UPDATE duels SET log1 = NULL WHERE id IN (SELECT did FROM duelp WHERE pid = ?1 AND place = 1)').bind(id).run(); } catch (e) {}   // the beat log kept of a round this player won goes with the account
  try { await db.prepare('UPDATE duels SET host = NULL WHERE host = ?1').bind(id).run(); } catch (e) {}   // rounds this player hosted keep no trace of the account
  try { await db.batch(pushWipe(db, id)); } catch (e) {}   // device tokens and the notification log, both directions (a database without migration 0016 must still delete the account)
  try { await db.batch(inviteWipe(db, id)); } catch (e) {}   // invitation code and invitations (a database without migration 0013 must still delete the account)
  for (const t of ['runs', 'tries', 'duelp', 'aivs', 'duelxp', 'susruns']) { try { await db.prepare('DELETE FROM ' + t + ' WHERE pid = ?1').bind(id).run(); } catch (e) {} }   // (each on its own: a database without migrations 0010 / 0011 must still delete the account)
  for (const r of bs) await dropCache(r.board);
}
export async function reportSweep(env) {              // hourly (cron): nickname reports older than a year, except those of a hidden nickname (a moderator settles those: op 'unhide')
  if (!env.LB) return;
  try { await env.LB.prepare('DELETE FROM reports WHERE ts < ?1 AND pid NOT IN (SELECT id FROM players WHERE hidden = 1)').bind(Date.now() - 365 * 86400e3).run(); } catch (e) {}   // the next hour tries again; the other hourly jobs go on
  try { await env.LB.prepare('DELETE FROM susruns WHERE ts < ?1').bind(Date.now() - 90 * 86400e3).run(); } catch (e) {}
  try { await env.LB.prepare('DELETE FROM adminlog WHERE ts < ?1').bind(Date.now() - 2 * 365 * 86400e3).run(); } catch (e) {}
}
async function setHidden(db, id, v, need) {   // need: hide only while at least that many open reports exist (decided in SQL). -> true when this call changed the player from shown to hidden
  const br = await db.batch(need ? [db.prepare('UPDATE players SET hidden = 1 WHERE id = ?1 AND hidden = 0 AND (SELECT COUNT(*) FROM reports WHERE pid = ?1 AND done = 0) >= ?2').bind(id, need),
      db.prepare('UPDATE scores SET hid = 1 WHERE pid = ?1 AND EXISTS (SELECT 1 FROM players WHERE id = ?1 AND hidden = 1)').bind(id)]
    : [db.prepare('UPDATE players SET hidden = ?2 WHERE id = ?1').bind(id, v), db.prepare('UPDATE scores SET hid = ?2 WHERE pid = ?1').bind(id, v)]);
  const bs = (await db.prepare('SELECT board FROM scores WHERE pid = ?1').bind(id).all()).results;
  for (const r of bs) await dropCache(r.board);
  return !!need && !!(br[0] && br[0].meta && br[0].meta.changes === 1);
}
const logHash = log => sha('lh:' + log.map(x => Array.isArray(x) ? x[0] : x === 0 ? 0 : 'm').join(','));   // only the timing errors: the same hits with other base points are the same performance (S-03)
// R-5: a copy of a starshade's log with the times nudged. The only logs a player can get from others are the stored best runs of players who share them (shade = 1, not hidden; src/shade.js),
// on the same board. So the submitted log is compared with those whose score is nearly the same (the index scores_board_score, migration 0018; two index range reads, the NEAR_PICK nearest at or above and the NEAR_PICK nearest below the score, inside the window; never the board):
// the same length and a mean absolute difference of the timing errors under NEAR_MS is a copy (people's own runs differ by tens of ms). A beat that is a hit in one and a miss / shield in the other counts as 100 ms.
export const NEAR_MS = 3, NEAR_PICK = 4, NEAR_WIN = .03;
export function logGap(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return Infinity;
  let sum = 0; for (let i = 0; i < a.length; i++) { const x = a[i], y = b[i]; if (Array.isArray(x) && Array.isArray(y)) sum += Math.abs(x[0] - y[0]); else if (x !== y) sum += 100; }
  return sum / a.length;
}
async function nearCopy(db, b, pid, score, log) {
  try {
    const w = Math.max(50, Math.ceil(score * NEAR_WIN));
    const q = (cmp, ord) => db.prepare(`SELECT s.log FROM scores s JOIN players p ON p.id = s.pid WHERE s.board = ?1 AND s.score ${cmp} ?3 AND s.score BETWEEN ?4 AND ?5 AND s.pid <> ?2 AND s.hid = 0 AND p.shade = 1 AND s.log IS NOT NULL ORDER BY s.score ${ord} LIMIT ${NEAR_PICK}`).bind(b, pid, score, score - w, score + w).all();
    const rows = [...((await q('>=', 'ASC')).results || []), ...((await q('<', 'DESC')).results || [])];   // the nearest above and the nearest below, each straight off the index
    for (const x of rows) { let l = null; try { l = JSON.parse(x.log); } catch (e) {} if (logGap(log, l) < NEAR_MS) return true; }
  } catch (e) {}   // a database without migration 0018 still takes the run (the exact copy check above stays)
  return false;
}
const total = async (db, b) => ((await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE board = ?1 AND hid = 0').bind(b).first()) || { n: 0 }).n;
async function myRank(db, b, pid) {
  const s = await db.prepare('SELECT key, acc, err, combo, score, ts, hid FROM scores WHERE board = ?1 AND pid = ?2').bind(b, pid).first();
  if (!s) return null;
  if (s.hid) return { hidden: true, acc: s.acc, err: s.err, score: s.score };
  const ahead = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE board = ?1 AND hid = 0 AND (key > ?2 OR (key = ?2 AND ts < ?3))').bind(b, s.key, s.ts).first();
  return { r: ahead.n + 1, id: pid, acc: s.acc, err: s.err, combo: s.combo, score: s.score };
}
async function topList(db, env, b) {                       // shared by every viewer: cached for a short while
  const cache = typeof caches !== 'undefined' ? caches.default : null, ck = cacheKey(b);
  if (cache) { const hit = await cache.match(ck); if (hit) return hit.json(); }
  const rows = (await db.prepare(`SELECT s.pid AS id, p.name, s.acc, s.err, s.combo, s.score FROM scores s JOIN players p ON p.id = s.pid
    WHERE s.board = ?1 AND s.hid = 0 ORDER BY s.key DESC, s.ts ASC LIMIT ${TOP}`).bind(b).all()).results.map((x, i) => ({ r: i + 1, ...x }));
  const out = { rows: await withCos(db, env, rows), total: await total(db, b) };
  if (cache) await cache.put(ck, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + BOARD_CACHE_S } }));
  return out;
}
