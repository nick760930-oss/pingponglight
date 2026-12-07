// 1.1 security pass on the leaderboard (no server needed): node test/security.mjs
// S-01 machine-made runs (kept out, nothing earned, kept for a person), S-02 legacy tickets, S-03 copied logs, S-08 hashed networks, S-10 parallel tickets, S-13 admin log and delete confirmation,
// and the report notification (ctx.waitUntil, only when the call hid the nickname).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { handleLb, reportSweep, logGap } from '../src/lb.js';
import { bugSweep } from '../src/bugs.js';
import { CHARTS } from '../src/charts.js';
import { human } from './human.mjs';

const SRV = join(dirname(fileURLToPath(import.meta.url)), '..'), SECRET = 'security-test-secret', DAY = 86400e3;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const sql = new DatabaseSync(':memory:');
for (const f of readdirSync(join(SRV, 'migrations')).filter(f => f.endsWith('.sql')).sort()) sql.exec(readFileSync(join(SRV, 'migrations', f), 'utf8'));
class Stmt {
  constructor(q, a = []) { this.q = q; this.a = a; }
  bind(...a) { return new Stmt(this.q, a); }
  async first() { return sql.prepare(this.q).get(...this.a) ?? null; }
  async all() { return { results: sql.prepare(this.q).all(...this.a) }; }
  async run() { const r = sql.prepare(this.q).run(...this.a); return { success: true, meta: { changes: Number(r.changes) } }; }
}
const DB = { prepare: q => new Stmt(q), async batch(list) { const out = []; sql.exec('BEGIN'); try { for (const s of list) out.push(await s.run()); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } return out; } };
const env = { LB: DB, LB_SECRET: SECRET, LB_ADMIN: 'admin-test-token' };
let net = 0;
async function post(path, body, e = env, ctx) { const r = await handleLb(new Request('http://t' + path, { method: 'POST', body: JSON.stringify(body) }), e, path, '203.0.113.' + (++net % 250 + 1), null, {}, async () => false, ctx); return { s: r.status, j: await r.json() }; }
const admin = (o, e = env) => post('/lb/admin', { token: 'admin-test-token', ...o }, e);
const q1 = (s, ...a) => sql.prepare(s).get(...a), qa = (s, ...a) => sql.prepare(s).all(...a);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const sign = p => p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
const N = (s, d) => CHARTS[s].n[d], S = 'minuetg';
let pn = 0;
const nick = n => 'Ss' + n.toString(2).padStart(7, '0').replace(/0/g, 'r').replace(/1/g, 'l');
async function player() { const pk = crypto.randomBytes(16).toString('hex'), r = await post('/lb/name', { pk, name: nick(++pn) }); if (!r.j.id) throw new Error('nickname refused'); return { pk, id: r.j.id, ph: sha(pk) }; }
function ticket(P, song, d, ageMs = 600e3) { const nonce = crypto.randomBytes(8).toString('hex'), ts = Date.now() - ageMs; sql.prepare('UPDATE prog SET len = 0 WHERE ph = ?').run(P.ph);
  sql.prepare('INSERT INTO runs (nonce, pid, song, d, ts, done, m, ph) VALUES (?, ?, ?, ?, ?, 0, 1, ?)').run(nonce, P.id, song, d, ts, P.ph); return sign([song, d, ts, nonce, P.id].join('.')); }
const submit = (P, log, song = S, d = 1, run = ticket(P, song, d)) => post('/lb/submit', { run, pk: P.pk, log });
const scoreOf = (P, board = S + '-1') => q1('SELECT * FROM scores WHERE pid = ? AND board = ?', P.id, board);
const xp = P => (q1('SELECT xp FROM prog WHERE ph = ?', P.ph) || { xp: 0 }).xp;

// ---- S-02: a legacy ticket is refused ----
{
  const P = await player(), old = sign([S, 1, Date.now() - 600e3, crypto.randomBytes(8).toString('hex')].join('.'));
  const r = await post('/lb/submit', { run: old, pk: P.pk, log: human(N(S, 1), 1) }); ok(r.s === 400 && r.j.error === 'ticket' && !scoreOf(P), 'S-02: a legacy ticket gets nothing on a board');
}
// ---- S-01: a machine-made run is kept out ----
{
  const P = await player(), x0 = xp(P), script = Array.from({ length: N(S, 1) }, (_, i) => [i % 2 ? 20 : -20, 300]);
  let r = await submit(P, script);
  ok(r.s === 200 && r.j.ok && r.j.sus === 1 && r.j.improved === false && !scoreOf(P) && !r.j.lv && (r.j.ach || []).length === 0 && xp(P) === x0, 'S-01: the scripted run is answered but not on the board, no experience, no achievement');
  const u = q1('SELECT * FROM susruns WHERE pid = ?', P.id); ok(u && u.why === 'few' && u.board === S + '-1' && JSON.parse(u.log).length === N(S, 1), 'S-01: it is kept in susruns with the reason');
  ok(!q1('SELECT 1 FROM tries WHERE pid = ?', P.id) && !q1('SELECT 1 FROM pstats WHERE pid = ?', P.id), 'S-01: no run counts either');
  // a person's run afterwards goes on the board
  r = await submit(P, human(N(S, 1), 1)); ok(r.j.ok && r.j.improved && !r.j.sus && !!scoreOf(P), 'S-01: a person\'s run after it is a normal result');
  const fl = await admin({ op: 'flagged' }); ok(fl.j.held.length === 1 && fl.j.held[0].why === 'few' && fl.j.held[0].id === P.id, 'S-01: /lb/admin flagged lists the held run');
  // an admin accepts a held run
  const Q = await player(); r = await submit(Q, script); const run = q1('SELECT id FROM susruns WHERE pid = ?', Q.id).id;
  const bad = await admin({ op: 'susok', id: run }); ok(bad.j.ok && !!scoreOf(Q) && !q1('SELECT 1 FROM susruns WHERE id = ?', run), 'S-01: op susok puts a held run on the board');
  ok(q1('SELECT COUNT(*) AS n FROM adminlog WHERE op = ?', 'susok').n === 1, 'S-13: susok was logged');
}
// ---- S-03: another player's log cannot be sent again ----
{
  const A = await player(), B = await player(), C = await player(), log = human(N(S, 1), 1);
  let r = await submit(A, log); ok(r.j.ok && r.j.improved && scoreOf(A).lh && scoreOf(A).lh.length === 64, 'S-03: A\'s run is stored with its hash');
  r = await submit(B, log); ok(r.j.sus === 1 && !scoreOf(B) && q1('SELECT why FROM susruns WHERE pid = ?', B.id).why === 'dup', 'S-03: B sending A\'s log exactly: kept out (dup)');
  r = await submit(C, log.map(x => Array.isArray(x) ? [x[0], x[1] + 7] : x)); ok(r.j.sus === 1 && !scoreOf(C), 'S-03: the same timing with other base points is a copy too');
  r = await submit(A, log); ok(r.j.ok && !r.j.sus, 'S-03: the owner sending it again is not a copy (it is simply not better)');
  const D = await player(); r = await submit(D, human(N(S, 1), 1)); ok(r.j.ok && !r.j.sus && !!scoreOf(D), 'S-03: an own run of a different player is fine');
  // rows from before the migration have no hash: lhfill gives them one
  sql.prepare('UPDATE scores SET lh = NULL WHERE pid = ?').run(A.id); const f = await admin({ op: 'lhfill' }); ok(f.j.done >= 1 && scoreOf(A).lh && f.j.left === 0, 'S-03: op lhfill fills the hash of older rows');
}
// ---- R-5: a starshade's log with the times nudged is a copy too ----
{
  const A = await player(), log = human(N(S, 1), 1); let r = await submit(A, log); ok(r.j.ok && r.j.improved && !!scoreOf(A), 'R-5: the source run is on the board');
  const nudge = (l, every, by) => l.map((x, i) => Array.isArray(x) && i % every === 0 ? [x[0] + by, x[1]] : x);
  const one = log.slice(); const k = one.findIndex(x => Array.isArray(x) && Math.abs(x[0]) <= 10); one[k] = [one[k][0] + 1, one[k][1]];
  const B = await player(); r = await submit(B, one); ok(r.j.sus === 1 && !scoreOf(B) && q1('SELECT why FROM susruns WHERE pid = ?', B.id).why === 'dup', 'R-5: one beat changed by 1 ms: kept out (dup)');
  const C = await player(); r = await submit(C, nudge(log, 1, 2)); ok(r.j.sus === 1 && !scoreOf(C), 'R-5: every beat moved by 2 ms: kept out (dup)');
  const D = await player(); r = await submit(D, nudge(log, 3, 5)); ok(r.j.sus === 1 && !scoreOf(D), 'R-5: a third of the beats moved by 5 ms (mean 1.7 ms): kept out (dup)');
  const E = await player(); r = await submit(E, human(N(S, 1), 1)); ok(r.j.ok && !r.j.sus && !!scoreOf(E), 'R-5: an independent run of the same accuracy is not blocked');
  const F = await player(); r = await submit(F, nudge(log, 1, 9)); ok(r.j.ok && !r.j.sus && !!scoreOf(F), 'R-5: a log 9 ms away on every beat is a different performance (above the 3 ms limit)');
  // only what a starshade could hand out counts: a player who turned the starshade off cannot be copied from
  sql.prepare('UPDATE players SET shade = 0 WHERE id = ?').run(A.id); const G = await player(); r = await submit(G, nudge(log, 1, 2)); ok(r.j.ok && !r.j.sus && !!scoreOf(G), 'R-5: the source with the starshade off is not a source');
  sql.prepare('UPDATE players SET shade = 1 WHERE id = ?').run(A.id);
  // the lookup is bounded: it reads rows near the score only, by index, at most NEAR_PICK of them
  for (const [cmp, ord] of [['>=', 'ASC'], ['<', 'DESC']]) {
    const plan = qa(`EXPLAIN QUERY PLAN SELECT s.log FROM scores s JOIN players p ON p.id = s.pid WHERE s.board = ? AND s.score ${cmp} ? AND s.score BETWEEN ? AND ? AND s.pid <> ? AND s.hid = 0 AND p.shade = 1 AND s.log IS NOT NULL ORDER BY s.score ${ord} LIMIT 4`, S + '-1', 1, 0, 9, 4).map(x => x.detail).join(' | ');
    ok(/scores_board_score/.test(plan) && !/SCAN s/.test(plan) && !/TEMP B-TREE/.test(plan), 'R-5: the ' + cmp + ' lookup uses the index (board, score), no scan, no sort: ' + plan);
  }
  ok(logGap([[1, 1], null, 0], [[2, 1], null, 0]) === 1 / 3 && logGap([[1, 1]], [[1, 1], null]) === Infinity && logGap([null], [[0, 5]]) === 100, 'R-5: logGap: mean difference, length, hit against miss');
}
// ---- S-10: a replaced ticket adds no counts ----
{
  const P = await player(), t1 = ticket(P, S, 1, 700e3), nonce1 = t1.split('.')[3];
  sql.prepare('UPDATE runs SET xp = 0 WHERE nonce = ?').run(nonce1);   // what a newer /lb/start does to this player's older unsettled tickets
  let r = await submit(P, human(N(S, 1), 1), S, 1, t1); ok(r.j.ok && r.j.improved && scoreOf(P).n === 0 && !q1('SELECT 1 FROM tries WHERE pid = ?', P.id), 'S-10: a replaced ticket still updates the board but adds no run count or tries');
  r = await submit(P, human(N(S, 1), 1)); ok(r.j.ok && !!q1('SELECT 1 FROM tries WHERE pid = ?', P.id), 'S-10: a current ticket counts');
  const t2 = ticket(P, S, 2, 700e3); sql.prepare('UPDATE runs SET xp = 0 WHERE nonce = ?').run(t2.split('.')[3]);
  r = await post('/lb/end', { run: t2, pk: P.pk, kind: 'quit' }); ok(r.j.ok && !q1('SELECT ends FROM tries WHERE pid = ? AND d = 2', P.id), 'S-10: a replaced ticket ended with /lb/end adds no tries either');
}
// ---- S-13: admin log and the delete confirmation ----
{
  const P = await player();
  let r = await admin({ op: 'delete', id: P.id }); ok(r.s === 400 && r.j.error === 'confirm' && !!q1('SELECT 1 FROM players WHERE id = ?', P.id), 'S-13: delete without confirm does nothing');
  r = await admin({ op: 'delete', id: P.id, confirm: P.id + 1 }); ok(r.s === 400 && !!q1('SELECT 1 FROM players WHERE id = ?', P.id), 'S-13: a wrong confirm does nothing');
  const Q = await player(); await admin({ op: 'hide', id: Q.id }); await admin({ op: 'unhide', id: Q.id }); await admin({ op: 'mute', id: Q.id, days: 3 }); await admin({ op: 'flagged' });
  r = await admin({ op: 'delete', id: P.id, confirm: P.id }); ok(r.j.ok && !q1('SELECT 1 FROM players WHERE id = ?', P.id), 'S-13: delete with the matching confirm works');
  const log = (await admin({ op: 'adminlog' })).j.rows.map(x => x.op + ':' + x.target);
  ok(log.includes('hide:' + Q.id) && log.includes('unhide:' + Q.id) && log.includes('mute:' + Q.id) && log.includes('delete:' + P.id) && !log.some(x => x.startsWith('flagged')), 'S-13: every changing operation is logged with its target, reads are not: ' + log.join());
  ok((await post('/lb/admin', { token: 'wrong', op: 'hide', id: Q.id })).s === 403 && !(await admin({ op: 'adminlog' })).j.rows.some(x => x.ts > Date.now() + 1), 'S-13: a wrong token is refused');
  sql.prepare('UPDATE adminlog SET ts = ?').run(Date.now() - 3 * 365 * DAY); await reportSweep(env); ok(q1('SELECT COUNT(*) AS n FROM adminlog').n === 0, 'S-13: the log is swept after 2 years');
}
// ---- R-6: the admin log only holds what went through ----
{
  const P = await player(), n0 = () => q1('SELECT COUNT(*) AS n FROM adminlog').n, c0 = n0();
  let r = await admin({ op: 'delete', id: P.id }); ok(r.s === 400 && n0() === c0, 'R-6: a delete refused for the missing confirm is not logged');
  r = await admin({ op: 'hide', id: 'x' }); ok(r.s === 400 && n0() === c0, 'R-6: an operation refused for a bad id is not logged');
  r = await admin({ op: 'report', id: 1, status: 'nonsense' }); ok(r.s === 400 && n0() === c0, 'R-6: a refused report relabel is not logged');
  r = await post('/lb/admin', { token: 'wrong', op: 'hide', id: P.id }); ok(r.s === 403 && n0() === c0, 'R-6: a wrong token is not logged');
  r = await admin({ op: 'hide', id: P.id }); ok(r.j.ok && n0() === c0 + 1 && q1('SELECT op, target FROM adminlog ORDER BY id DESC').op === 'hide', 'R-6: an operation that went through is logged');
  r = await admin({ op: 'delete', id: P.id, confirm: P.id }); ok(r.j.ok && n0() === c0 + 2, 'R-6: a confirmed delete is logged after it was done');
}
// ---- S-08: the hashed network of a reporter goes with their account; anonymous bug reports lose theirs after 2 days ----
{
  const A = await player(), T = await player(); await post('/lb/report', { pk: A.pk, id: T.id });
  const before = q1('SELECT by FROM reports WHERE pid = ?', T.id).by; await post('/lb/delete', { pk: A.pk });
  const after = q1('SELECT by, rp FROM reports WHERE pid = ?', T.id); ok(after.rp === null && after.by !== before, 'S-08: deleting the reporter replaces the hashed network of their report');
  sql.prepare("INSERT INTO bugs (pid, by, kind, body, meta, n, sz, ts) VALUES (NULL, 'aaaa', 'bug', 'x', '{}', 0, 0, ?), (NULL, 'bbbb', 'bug', 'y', '{}', 0, 0, ?)").run(Date.now() - 3 * DAY, Date.now() - 1000);
  await bugSweep(env); ok(qa("SELECT by FROM bugs WHERE body = 'x'")[0].by === '' && qa("SELECT by FROM bugs WHERE body = 'y'")[0].by === 'bbbb', 'S-08: bug reports older than 2 days lose their hashed network, new ones keep it (daily cap)');
}
// ---- the nickname report: the developer is told once, through ctx.waitUntil, and only when the call hid the nickname ----
{
  const sent = [], realFetch = globalThis.fetch; globalThis.fetch = async (u, o) => { sent.push(u); return new Response('ok'); };
  const e2 = { ...env, REPORT_WEBHOOK: 'https://hooks.example.test/x' }, waited = [], ctx = { waitUntil: p => waited.push(p) };
  try {
    const T = await player(), A = await player(), B = await player(), C = await player(), D = await player();
    await post('/lb/report', { pk: A.pk, id: T.id }, e2, ctx); await post('/lb/report', { pk: B.pk, id: T.id }, e2, ctx); ok(sent.length === 0 && waited.length === 0, 'two reports: nothing sent');
    await post('/lb/report', { pk: C.pk, id: T.id }, e2, ctx); ok(waited.length === 1, 'the third report hides the nickname and hands the message to ctx.waitUntil'); await Promise.all(waited); ok(sent.length === 1, 'the message goes out');
    await post('/lb/report', { pk: D.pk, id: T.id }, e2, ctx); await Promise.all(waited); ok(waited.length === 1 && sent.length === 1 && q1('SELECT hidden FROM players WHERE id = ?', T.id).hidden === 1, 'a fourth report (>= the limit, already hidden) does not send it again');
    const U = await player(), E = await player(), F = await player(), G = await player(); const w0 = waited.length;
    await post('/lb/report', { pk: E.pk, id: U.id }, e2); await post('/lb/report', { pk: F.pk, id: U.id }, e2); const rr = await post('/lb/report', { pk: G.pk, id: U.id }, e2);
    ok(rr.j.ok && waited.length === w0 && sent.length === 2, 'without a ctx the message is awaited inline: ' + sent.length);
  } finally { globalThis.fetch = realFetch; }
}
console.log(fail ? 'FAILED' : 'security tests passed', pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
