// No double charge between single cosmetics and theme sets (src/sets.js, 1.1.6), and full experience for runs that use paid light: node test/sets.mjs   (npm run test:sets)
// No server needed: an in-memory SQLite (node:sqlite) wrapped like D1, every migration applied. Purchases are signed by test/pki.mjs.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { CATALOG } from '../src/catalog.js';
import { SET_AT, SINGLE_PRICE, isSingle, tally, setSync } from '../src/sets.js';
import { handleLb } from '../src/lb.js';
import { handleShop, handleIapNotify } from '../src/shop.js';
import { CHARTS } from '../src/charts.js';
import * as L from '../src/level.js';
import { chain, jws, tx } from './pki.mjs';

const SRV = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const sql = new DatabaseSync(':memory:');
for (const f of readdirSync(join(SRV, 'migrations')).filter(f => f.endsWith('.sql')).sort()) sql.exec(readFileSync(join(SRV, 'migrations', f), 'utf8'));
let BOOM = null;   // (query) -> true: that query fails, as D1 sometimes does
class Stmt {
  constructor(q, a = []) { this.q = q; this.a = a; }
  bind(...a) { return new Stmt(this.q, a); }
  chk() { if (BOOM && BOOM(this.q)) throw new Error('D1_ERROR (test)'); }
  async first() { this.chk(); return sql.prepare(this.q).get(...this.a) ?? null; }
  async all() { this.chk(); return { results: sql.prepare(this.q).all(...this.a) }; }
  async run() { this.chk(); const r = sql.prepare(this.q).run(...this.a); return { success: true, meta: { changes: Number(r.changes) } }; }
}
const DB = { prepare: q => new Stmt(q), async batch(list) { const out = []; sql.exec('BEGIN'); try { for (const s of list) out.push(await s.run()); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } return out; } };
const PKI = chain(), env = { LB: DB, LB_SECRET: 'sets-test-secret', IAP_ON: '1', ALLOW_LOCAL: '1', IAP_TEST_ROOT_B64: PKI.rootB64 };
const raw = (path, body) => new Request('http://t' + path, { method: 'POST', body: JSON.stringify(body) }), free = async () => false;
const shop = async (path, body) => { const r = await handleShop(raw(path, body), env, path, '203.0.113.9', {}, free); return { s: r.status, j: await r.json() }; };
let pn = 0;
async function player() { const pk = crypto.randomBytes(16).toString('hex'), r = await handleLb(raw('/lb/name', { pk, name: 'S' + (++pn) + crypto.randomBytes(3).toString('hex') }), env, '/lb/name', '203.0.113.7', null, {}, free); return { pk, id: (await r.json()).id, ph: crypto.createHash('sha256').update(pk).digest('hex') }; }
const T = id => tx({ productId: CATALOG[id].pid, transactionId: String(7e15 + Math.floor(Math.random() * 1e14)) });
const buy = async (P, t) => (await shop('/iap/verify', { pk: P.pk, jws: jws(PKI, t) })).j;
const state = async P => (await shop('/shop/state', { pk: P.pk })).j;
const pick = (P, item) => shop('/shop/pick', { pk: P.pk, item });
const has = (s, ...ids) => ids.every(id => s.owned.includes(id));

// ---- the rules on their own ----
const GAL = CATALOG['theme.galaxy'].parts, SEA = CATALOG['theme.sea'].parts, AUR = CATALOG['theme.aurora'].parts;
for (const id in CATALOG) if (CATALOG[id].cat === 'theme' && CATALOG[id].how === 'buy') {
  ok(CATALOG[id].price === SET_AT * SINGLE_PRICE, id + ': costs as much as ' + SET_AT + ' singles');
  ok(CATALOG[id].parts.every(isSingle), id + ': every part is sold on its own at the single price');
}
ok(!isSingle('full') && !isSingle('theme.sea') && !isSingle('sponsor.30') && !isSingle('nope') && isSingle(SEA[0]), 'what can be chosen for free');
{ let t = tally([]); ok(t.credits === 0 && !t.sets.length, 'nothing bought');
  t = tally(GAL.slice(0, 2)); ok(t.credits === 0 && !t.sets.length, 'two singles: nothing yet');
  t = tally(GAL.slice(0, 3)); ok(t.credits === 0 && t.sets.join() === 'theme.galaxy', 'three singles: the theme');
  t = tally([GAL[0], GAL[1], 'theme.galaxy']); ok(t.credits === 2 && !t.sets.length, 'two singles, then the theme: two free choices');
  t = tally(['theme.sea', 'theme.aurora']); ok(t.credits === SEA.filter(x => AUR.includes(x)).length && t.credits > 0, 'two themes that share a part: one free choice for each');
  t = tally([GAL[0], GAL[0], 'theme.galaxy', 'theme.galaxy']); ok(t.credits === 1, 'the same product twice counts once');
  t = tally([GAL[0], 'theme.galaxy'], [SEA[0]]); ok(t.credits === 1 && t.singles.includes(SEA[0]), 'a chosen single counts as a single'); }

// ---- through the API ----
{ const A = await player(), t = GAL.slice(0, 3).map(T);
  await buy(A, t[0]); let r = await buy(A, t[1]); ok(!has(r.state, 'theme.galaxy') && r.state.pick.s.length === 2 && r.state.pick.n === 0, 'two singles bought');
  r = await buy(A, t[2]); ok(has(r.state, 'theme.galaxy', ...GAL), 'the third single completes the theme');
  r = await buy(A, { ...t[2], revocationDate: Date.now() }); ok(!has(r.state, 'theme.galaxy') && !has(r.state, GAL[2]) && !has(r.state, GAL[4]) && has(r.state, GAL[0], GAL[1]), 'a refund takes the theme back, the other two singles stay'); }
{ const A = await player(), one = T(GAL[0]), th = T('theme.galaxy');
  await buy(A, one); let r = await buy(A, th); ok(r.state.pick.n === 1, 'single, then theme: one free choice');
  ok((await pick(A, 'theme.sea')).j.error === 'item' && (await pick(A, 'full')).j.error === 'item' && (await pick(A, 'nope')).j.error === 'item', 'only singles');
  ok((await pick(A, GAL[1])).j.error === 'owned', 'not something the player has');
  let p = await pick(A, SEA[0]); ok(p.j.ok && has(p.j.state, SEA[0]) && p.j.state.pick.n === 0, 'chosen');
  p = await pick(A, SEA[1]); ok(p.s === 409 && p.j.error === 'none', 'no second one');
  ok(sql.prepare("SELECT COUNT(*) n FROM ents WHERE pid = ? AND ref LIKE 'pick:%'").get(A.id).n === 1, 'one row');
  await buy(A, { ...one, revocationDate: Date.now() }); const s = await state(A); ok(!has(s, SEA[0]) && has(s, 'theme.galaxy', ...GAL) && s.pick.n === 0, 'the single is refunded: the free choice goes, the theme stays'); }
{ const A = await player(); await buy(A, T(GAL[0])); await buy(A, T(GAL[1])); await buy(A, T('theme.galaxy'));   // two choices, asked for at the same time three times
  const r = await Promise.all(SEA.slice(0, 3).map(x => pick(A, x))); ok(r.filter(x => x.j.ok).length === 2, 'three requests at once, two choices'); }
{ const A = await player(); await buy(A, T(SEA[0])); await buy(A, T(SEA[1])); await buy(A, T(GAL[0])); await buy(A, T('theme.galaxy'));
  const p = await pick(A, SEA[2]); ok(p.j.ok && has(p.j.state, 'theme.sea', ...SEA), 'a chosen single can be the third of a theme'); }
{ const A = await player(), B = await player(), t = GAL.slice(0, 3).map(T); for (const x of t) await buy(A, x);   // the phone changes hands: everything follows the purchases
  for (const x of t) await buy(B, x); const a = await state(A), b = await state(B); ok(!has(a, 'theme.galaxy') && has(b, 'theme.galaxy', ...GAL), 'purchases moved to another player: so is the theme'); }
{ const A = await player(), now = Date.now(); for (const id of GAL.slice(0, 3)) { const t = T(id); await buy(A, t); }   // bought before 1.1.6: no rows yet
  sql.prepare("DELETE FROM ents WHERE pid = ? AND ref LIKE 'set:%'").run(A.id); ok(has(await state(A), 'theme.galaxy'), 'opening the shop gives what older purchases have earned');
  const n = sql.prepare('SELECT COUNT(*) n FROM ents WHERE pid = ?').get(A.id).n; await setSync(DB, A.id, now); ok(sql.prepare('SELECT COUNT(*) n FROM ents WHERE pid = ?').get(A.id).n === n, 'counting again changes nothing'); }
{ const A = await player(); ok(!('pick' in await state(A)), 'nothing bought: the answer has no pick'); }

// ---- the database fails in the middle ----
{ const left = P => sql.prepare("SELECT COUNT(*) n FROM ents WHERE pid = ? AND ref LIKE 'pick:%'").get(P.id).n, setUp = async () => { const A = await player(), one = T(GAL[0]); await buy(A, one); await buy(A, T('theme.galaxy')); await pick(A, SEA[0]); return [A, one]; };
  { const [A, one] = await setUp(); ok(left(A) === 1, 'one chosen'); let n = 0; BOOM = q => q.startsWith('SELECT pid, revoked, mvts FROM iaptx') && ++n === 2;
    try { await shop('/iap/verify', { pk: A.pk, jws: [jws(PKI, { ...one, revocationDate: Date.now() }), jws(PKI, T(SEA[1]))] }); } catch (e) { /* the request fails, as it should */ } BOOM = null;
    ok(left(A) === 0, 'a refund, then a failure in the same request: the free choice is gone all the same'); }
  { const [A, one] = await setUp(), uuid = crypto.randomUUID(), note = jws(PKI, { notificationType: 'REFUND', notificationUUID: uuid, version: '2.0', signedDate: Date.now(), data: { bundleId: one.bundleId, environment: one.environment, signedTransactionInfo: jws(PKI, { ...one, revocationDate: Date.now() }) } });
    const notify = async p => { const r = await handleIapNotify(raw('/iap/notify', { signedPayload: p }), env, '203.0.113.9', free); return { s: r.status, j: await r.json() }; }, seen = () => sql.prepare('SELECT COUNT(*) n FROM iapnote WHERE uuid = ?').get(uuid).n;
    BOOM = q => q.startsWith('SELECT DISTINCT product, env FROM iaptx'); let r = await notify(note); BOOM = null;
    ok(r.s === 503 && seen() === 0 && left(A) === 1, 'the recount after a refund notification fails: 503, so Apple sends it again');
    r = await notify(note); ok(r.s === 200 && seen() === 1 && left(A) === 0, 'sent again: the free choice is taken back'); } }

// ---- paid light is never halved ----
{ const song = Object.keys(CHARTS)[0], long = L.HALF_AFTER_S + 60, run = async (set, m) => {
    const A = await player(), now = Date.now(); await L.settle(DB, A.ph, A.id, now - 3600e3, { song, d: 1, kind: 'clear', acc: 9000, m: 1, start: now - 3700e3 });
    sql.prepare('UPDATE prog SET day = ?, dsec = ?, dspend = 0, nat = ?, nts = ?, sub = ?, paid = ?, len = 0, xp = 100000 WHERE ph = ?').run(L.dayOf(now), set.dsec, set.nat || 0, now, set.sub || 0, set.paid || 0, A.ph);
    return L.settle(DB, A.ph, A.id, now, { song, d: 1, kind: 'clear', acc: 9000, m, start: now - 200e3 }); };
  const x2 = await run({ dsec: 0, nat: 60 }, 2), half = await run({ dsec: long, nat: 60 }, 2), paid = await run({ dsec: long, paid: 60 }, 2), sub = await run({ dsec: long, sub: 60 }, 2), one = await run({ dsec: long, paid: 60 }, 1);
  ok(x2.cost > 0 && !x2.whole && half.gain < x2.gain && !half.whole, 'natural light after an hour: halved, as before');
  ok(paid.whole === true && paid.gain === x2.gain && paid.base === x2.base, 'bought light after an hour: not halved');
  ok(sub.whole === true && sub.gain === x2.gain, 'light from the pass after an hour: not halved');
  ok(!one.whole && one.cost === 0 && one.gain < x2.base, 'x1 takes no light: halved'); }

console.log(fail ? 'FAILED' : 'sets tests passed', pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
