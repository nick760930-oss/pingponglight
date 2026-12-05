// Where new web players come from (/lb/src, admin op 'src', srcSweep). No server needed: node test/src.mjs
// handleLb runs in this process against an in-memory SQLite (node:sqlite) wrapped like D1; every migration is applied to it.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleLb } from '../src/lb.js';
import { srcSweep, SRC_MAX_DAY, SRC_KEEP_DAYS } from '../src/visits.js';
import { dayOf } from '../src/ai.js';

const SRV = join(dirname(fileURLToPath(import.meta.url)), '..');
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
const DB = { prepare: q => new Stmt(q), async batch(list) { for (const s of list) await s.run(); } };
const env = { LB: DB, LB_SECRET: 'src-test-secret', LB_ADMIN: 'src-admin' };
let net = 0;
async function post(path, body) {
  const r = await handleLb(new Request('http://t' + path, { method: 'POST', body: JSON.stringify(body) }), env, path, '203.0.113.' + (++net % 250 + 1), null, {}, async () => false);
  return { s: r.status, j: await r.json() };
}
const today = dayOf(Date.now());
const row = src => sql.prepare('SELECT nv, bk, pl FROM srcstat WHERE day = ? AND src = ?').get(today, src);

// counting
ok((await post('/lb/src', { src: 'tiktok', ev: 'new' })).j.ok === true, 'new counted');
await post('/lb/src', { src: 'tiktok', ev: 'new' });
await post('/lb/src', { src: 'tiktok', ev: 'back' });
await post('/lb/src', { src: 'tiktok', ev: 'play' });
{ const r = row('tiktok'); ok(r && r.nv === 2 && r.bk === 1 && r.pl === 1, 'tiktok counters ' + JSON.stringify(r)); }

// cleaning: case, odd characters, length
await post('/lb/src', { src: 'ReDDit!!<script>', ev: 'new' });
ok(row('redditscript') && row('redditscript').nv === 1, 'cleaned to lower-case letters and digits');
await post('/lb/src', { src: 'a'.repeat(60), ev: 'new' });
ok(row('a'.repeat(20)), 'cut to 20 characters');

// refused: bad event, empty or non-string source, prototype keys
for (const b of [{ src: 'x', ev: 'nv' }, { src: 'x', ev: '__proto__' }, { src: 'x', ev: 'constructor' }, { src: '', ev: 'new' }, { src: '!!!', ev: 'new' }, { src: 5, ev: 'new' }, { src: ['x'], ev: 'new' }, { ev: 'new' }]) {
  const r = await post('/lb/src', b); ok(r.s === 200 && r.j.ok === false, 'refused ' + JSON.stringify(b));
}
ok(!row('x'), 'nothing stored for refused bodies');

// the per-day cap: further new sources count as 'other'
const before = sql.prepare('SELECT COUNT(*) AS n FROM srcstat WHERE day = ?').get(today).n;
for (let i = 0; i < SRC_MAX_DAY + 10; i++) await post('/lb/src', { src: 'spam' + i, ev: 'new' });
const after = sql.prepare('SELECT COUNT(*) AS n FROM srcstat WHERE day = ?').get(today).n;
ok(after === SRC_MAX_DAY + 1, 'at most ' + SRC_MAX_DAY + ' sources plus other: ' + after + ' (was ' + before + ')');
ok(row('other') && row('other').nv > 0, 'overflow counted as other');
await post('/lb/src', { src: 'tiktok', ev: 'new' });
ok(row('tiktok').nv === 3, 'a known source still counts after the cap');

// the table never stores who sent it
ok(sql.prepare('PRAGMA table_info(srcstat)').all().map(c => c.name).join(',') === 'day,src,nv,bk,pl', 'only day, source and counters');

// admin
ok((await post('/lb/admin', { token: 'wrong', op: 'src' })).s === 403, 'admin needs the token');
{ const r = await post('/lb/admin', { token: 'src-admin', op: 'src', days: 7 }); ok(r.s === 200 && r.j.today === today && r.j.rows.some(x => x.src === 'tiktok' && x.nv === 3), 'admin reads counters'); }

// sweep: rows older than SRC_KEEP_DAYS go
sql.prepare('INSERT INTO srcstat (day, src, nv) VALUES (?, ?, 1)').run(today - SRC_KEEP_DAYS, 'old');
sql.prepare('INSERT INTO srcstat (day, src, nv) VALUES (?, ?, 1)').run(today - SRC_KEEP_DAYS + 1, 'kept');
await srcSweep(env, today);
ok(!sql.prepare('SELECT 1 FROM srcstat WHERE src = ?').get('old'), 'old row swept');
ok(!!sql.prepare('SELECT 1 FROM srcstat WHERE src = ?').get('kept'), 'recent row kept');

// a database without the table: no error, just not counted
sql.exec('DROP TABLE srcstat');
{ const r = await post('/lb/src', { src: 'tiktok', ev: 'new' }); ok(r.s === 200 && r.j.ok === false, 'no table: not counted, no error'); }
{ const r = await post('/lb/admin', { token: 'src-admin', op: 'src' }); ok(r.s === 200 && Array.isArray(r.j.rows) && r.j.rows.length === 0, 'no table: admin gets an empty list'); }

console.log(`src: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
