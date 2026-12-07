// Nickname reports: what "delete my online data" leaves of them, and the yearly sweep (no server needed): node test/reports.mjs
// handleLb runs in this process against an in-memory SQLite (node:sqlite) wrapped like D1; every migration is applied to it.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { handleLb, reportSweep } from '../src/lb.js';
import { notifyDev, reportDigest } from '../src/notify.js';

const SRV = join(dirname(fileURLToPath(import.meta.url)), '..'), DAY = 86400e3;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// ---- a D1-like wrapper over node:sqlite (like runs.mjs) ----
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
const env = { LB: DB, LB_SECRET: 'reports-test-secret' };
let net = 0;
async function post(path, body, who = '203.0.113.' + (++net)) {      // a new network per request, unless one is given
  const r = await handleLb(new Request('http://t' + path, { method: 'POST', body: JSON.stringify(body) }), env, path, who, null, {}, async () => false);
  return { s: r.status, j: await r.json() };
}
const q1 = (s, ...a) => sql.prepare(s).get(...a), qa = (s, ...a) => sql.prepare(s).all(...a);
let pn = 0;
const nick = n => 'Nn' + n.toString(2).padStart(7, '0').replace(/0/g, 'r').replace(/1/g, 'l');   // fixed names, two letters only: a random one is refused by the word filter now and then
async function player() { const pk = crypto.randomBytes(16).toString('hex'), name = nick(++pn), r = await post('/lb/name', { pk, name }); if (!r.j.id) throw new Error('nickname refused: ' + name); return { pk, id: r.j.id }; }
const report = (by, target, who) => post('/lb/report', { pk: by.pk, id: target.id }, who);
const rows = t => qa('SELECT pid, by, ts, rp FROM reports WHERE pid = ? ORDER BY ts, by', t.id);
const hidden = t => q1('SELECT hidden FROM players WHERE id = ?', t.id).hidden;
const age = (t, days) => sql.prepare('UPDATE reports SET ts = ? WHERE pid = ?').run(Date.now() - days * DAY, t.id);

// ---- a reporter deletes their data: the report stays, without the reporter ----
{
  const T = await player(), A = await player(), B = await player();
  ok(T.id > 0 && A.id > 0 && B.id > 0, 'players registered');
  await report(A, T); await report(B, A);                 // A reported T; B reported A
  const before = rows(T);
  ok(before.length === 1 && before[0].rp === A.id && before[0].by.length === 64, 'the report names its reporter and a hashed network');
  ok(rows(A).length === 1, 'a report against A');
  const del = await post('/lb/delete', { pk: A.pk });
  ok(del.j.ok && !q1('SELECT 1 AS x FROM players WHERE id = ?', A.id), 'A is deleted');
  const after = rows(T);
  ok(after.length === 1, 'the report A made about T is still there');
  ok(after[0].rp === null, 'without the reporter');
  ok(after[0].by !== before[0].by && /^x[0-9A-F]{32}$/.test(after[0].by) && after[0].ts === before[0].ts && after[0].pid === T.id, 'the reported player and the time are unchanged; the hashed network is replaced by a random value (S-08)');
  ok(rows(A).length === 0, 'reports against A went with A');
  ok(!q1('SELECT 1 AS x FROM reports WHERE rp = ?', A.id), 'no report names A any more');
  ok(q1('SELECT COUNT(*) AS n FROM reports WHERE rp = ?', B.id).n === 0 && !q1('SELECT 1 AS x FROM reports WHERE pid = ?', A.id), 'B\'s report about A is gone with A, not kept under B');
}

// ---- reports without a reporter still count towards hiding, and several can sit on one nickname ----
{
  const T = await player(), A = await player(), B = await player(), C = await player();
  await report(A, T); await report(B, T);
  await post('/lb/delete', { pk: A.pk }); await post('/lb/delete', { pk: B.pk });
  const r = rows(T);
  ok(r.length === 2 && r[0].rp === null && r[1].rp === null, 'two reports without a reporter on the same nickname');
  ok(hidden(T) === 0, 'two reports do not hide');
  await report(C, T);
  ok(rows(T).length === 3 && hidden(T) === 1, 'the third report hides the nickname (reports of deleted reporters count)');
}


// ---- the developer is told (REPORT_WEBHOOK; without it nothing is sent) ----
{
  const sent = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent.push({ u, body: JSON.parse(o.body) }); return { ok: true }; };
  try {
    const T = await player(), A = await player(), B = await player(), C = await player();
    await report(A, T); await report(B, T); await report(C, T);
    ok(hidden(T) === 1 && sent.length === 0, 'no REPORT_WEBHOOK: the third report hides the nickname and nothing is sent');
    env.REPORT_WEBHOOK = 'https://hooks.example.test/x';
    const T2 = await player(); await report(A, T2); await report(B, T2);
    ok(sent.length === 0, 'with a webhook, reports below the hiding limit send nothing at once (the daily summary has them)');
    await report(C, T2);
    ok(hidden(T2) === 1 && sent.length === 1 && sent[0].u === env.REPORT_WEBHOOK && sent[0].body.content.includes('#' + T2.id) && sent[0].body.text === sent[0].body.content && !sent[0].body.content.includes(T2.pk || 'zz'), 'the report that hides a nickname sends one message (id and count only)');
    const D = await player(); await report(D, T2);
    ok(sent.length === 1, 'a fourth report does not send again');
    ok(await reportDigest(env, Date.UTC(2026, 11, 7, 5, 0)) === false && sent.length === 1, 'the daily summary only goes out in its hour (01:xx UTC)');
    ok(await reportDigest(env, Date.UTC(2026, 11, 7, 1, 17)) === true && sent.length === 2 && /暱稱檢舉 \d+ 人/.test(sent[1].body.content) && sent[1].body.content.includes('已隱藏'), 'the daily summary counts the open nickname reports');
    sql.exec("INSERT INTO freports (rp, target, mid, body, fts, mts, ts, status) VALUES (1, 2, 0, 'x', 0, 0, " + (Date.now() - 5 * 3600e3) + ", 'review')");
    ok(await reportDigest(env, 0, true) === true && /私訊檢舉待人工 1 件/.test(sent[2].body.content), 'the summary counts chat reports waiting for a person');
    sql.exec('DELETE FROM freports'); sql.exec('UPDATE reports SET done = 1');
    ok(await reportDigest(env, 0, true) === false && sent.length === 3, 'nothing waiting: no message');
    env.REPORT_WEBHOOK = 'http://insecure.example.test/x'; ok(await notifyDev(env, 'x') === false && sent.length === 3, 'a webhook that is not https is ignored');
    env.REPORT_WEBHOOK = 'https://hooks.example.test/x'; globalThis.fetch = async () => { throw new Error('down'); }; ok(await notifyDev(env, 'x') === false, 'a webhook that is down is not an error');
  } finally { globalThis.fetch = realFetch; delete env.REPORT_WEBHOOK; }
}
// ---- one report per network and per reporter (unchanged) ----
{
  const T = await player(), A = await player(), B = await player();
  await report(A, T, '198.51.100.1'); await report(A, T, '198.51.100.2');     // the same reporter from another network
  ok(rows(T).length === 1, 'one report per reporter');
  await report(B, T, '198.51.100.1');                                          // another reporter on the first network
  ok(rows(T).length === 1, 'one report per network');
  await report(A, A);
  ok(rows(A).length === 0, 'nobody reports themselves');
}

// ---- the sweep: older than a year goes, unless the nickname is hidden ----
{
  const Old = await player(), New = await player(), Hid = await player(), Edge = await player();
  const R = [await player(), await player(), await player()];
  await report(R[0], Old); await report(R[1], Old); age(Old, 366);
  await report(R[0], New); age(New, 364);
  await report(R[0], Edge); age(Edge, 365.5);
  for (const r of R) await report(r, Hid);
  ok(hidden(Hid) === 1, 'three reports hide');
  age(Hid, 800);
  await reportSweep(env);
  ok(rows(Old).length === 0, 'reports older than a year are deleted');
  ok(rows(New).length === 1, 'a report 364 days old stays');
  ok(rows(Edge).length === 0, 'a report just over a year old is deleted');
  ok(rows(Hid).length === 3 && hidden(Hid) === 1, 'the reports of a hidden nickname stay, however old');
  await reportSweep(env);
  ok(rows(New).length === 1 && rows(Hid).length === 3, 'a second sweep changes nothing');
  // a moderator un-hides (lb.js op 'unhide' also deletes the reports itself); if only the flag were cleared, the sweep takes the old ones
  sql.prepare('UPDATE players SET hidden = 0 WHERE id = ?').run(Hid.id);
  await reportSweep(env);
  ok(rows(Hid).length === 0, 'once the nickname is no longer hidden, its old reports go');
  // old reports no longer count towards hiding
  const T = await player();
  await report(R[0], T); await report(R[1], T); age(T, 400);
  await reportSweep(env);
  await report(R[2], T);
  ok(rows(T).length === 1 && hidden(T) === 0, 'two reports from over a year ago and one new one do not hide');
  // the player the reports are about deletes their data: everything about them goes (unchanged)
  await post('/lb/delete', { pk: T.pk });
  ok(rows(T).length === 0, 'reports against a deleted player are deleted');
  // no database: nothing to do, no error
  let threw = false; try { await reportSweep({}); } catch (e) { threw = true; }
  ok(!threw, 'no database, no error');
  // a database that fails: the sweep gives up quietly, so the other hourly jobs are not cut short
  threw = false; try { await reportSweep({ LB: { prepare() { throw new Error('down'); } } }); } catch (e) { threw = true; }
  ok(!threw, 'a failing database does not throw');
}

// ---- the admin's un-hide deletes the reports (unchanged) ----
{
  env.LB_ADMIN = 'reports-test-admin';
  const T = await player(), R = [await player(), await player(), await player()];
  for (const r of R) await report(r, T);
  ok(hidden(T) === 1, 'hidden after three');
  const list = await post('/lb/admin', { token: env.LB_ADMIN, op: 'reports' });
  ok(list.j.rows && list.j.rows.some(x => x.id === T.id && x.n === 3 && x.hidden === 1), 'the admin list shows the nickname with 3 reports');
  const un = await post('/lb/admin', { token: env.LB_ADMIN, op: 'unhide', id: T.id });
  ok(un.j.ok && hidden(T) === 0 && rows(T).length === 0, 'un-hide clears the flag and the reports');
}


// ---- v67.1: a report marked done (the nickname was changed) does not block the same reporter or network from reporting the new nickname ----
{
  const T = await player(), A = await player(), B = await player(), C = await player();
  await report(A, T, '192.0.2.1'); await report(B, T, '192.0.2.2'); await report(C, T, '192.0.2.3');
  ok(hidden(T) === 1 && q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 0', T.id).n === 3, 'three open reports hide');
  const nn = nick(++pn);
  const rn = await post('/lb/name', { pk: T.pk, name: nn });
  ok(rn.s === 200 && hidden(T) === 0 && q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 0', T.id).n === 0 && q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 1', T.id).n === 3, 'the rename lifts the hiding and marks the 3 reports done');
  await report(A, T, '192.0.2.1');   // the same reporter, the same network
  ok(q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 0', T.id).n === 1, 'the same reporter and network can report the new nickname');
  ok(q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 1', T.id).n === 2, 'the old done row of that reporter was replaced, the others stay');
  await report(A, T, '192.0.2.1');   // a duplicate while the report is open
  await report(A, T, '192.0.2.9');   // the same reporter from another network
  ok(q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 0', T.id).n === 1, 'an open report is not counted twice');
  await report(B, T, '192.0.2.4');   // another reporter, a network that has not reported before
  ok(hidden(T) === 0, 'two open reports do not hide');
  await report(C, T, '192.0.2.2');   // C reports from the network B used before: the done row of that network is replaced
  ok(hidden(T) === 1 && q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 0', T.id).n === 3, 'the third open report hides the new nickname again');
  const list = await post('/lb/admin', { token: (env.LB_ADMIN = 'reports-test-admin'), op: 'reports' });
  ok(list.j.rows.some(x => x.id === T.id && x.n === 3), 'the admin list counts only open reports (done ones are not listed)');
  ok(!q1('SELECT 1 x FROM reports WHERE pid = ? AND done = 1 AND rp IN (?, ?, ?)', T.id, A.id, B.id, C.id), 'no done row is left for the reporters who reported again');
}


// ---- v67.1: the same reporter may report the same player again once in 30 days after a done report ----
{
  const T = await player(), A = await player(), B = await player();
  const open = x => q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 0', x.id).n;
  await report(A, T, '192.0.2.31');
  ok(open(T) === 1 && rows(T)[0].ts % 2 === 0, 'an ordinary report has an even ts');
  await post('/lb/name', { pk: T.pk, name: nick(++pn) });
  ok(open(T) === 0, 'rename: the report is done');
  const r1 = await report(A, T, '192.0.2.31');
  ok(r1.s === 200 && r1.j.ok && open(T) === 1 && rows(T)[0].ts % 2 === 1, 'first report again: accepted (odd ts)');
  await post('/lb/name', { pk: T.pk, name: nick(++pn) });
  ok(open(T) === 0 && q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND done = 1', T.id).n === 1, 'second rename: done again');
  const r2 = await report(A, T, '192.0.2.31');
  ok(r2.s === 200 && r2.j.ok === true && Object.keys(r2.j).join() === 'ok' && open(T) === 0, 'a second report within 30 days is ignored, the answer is the usual one');
  const r2b = await report(A, T, '192.0.2.99');
  ok(r2b.j.ok === true && open(T) === 0, 'the same reporter from another network is ignored too');
  const rb = await report(B, T, '192.0.2.32');
  ok(open(T) === 1, 'another reporter is not held back by it');
  sql.prepare('UPDATE reports SET done = 1 WHERE pid = ?').run(T.id);
  sql.prepare('UPDATE reports SET ts = ? WHERE pid = ? AND rp = ?').run(Date.now() - 31 * DAY - ((Date.now() - 31 * DAY) % 2) + 1, T.id, A.id);
  await report(A, T, '192.0.2.31');
  ok(q1('SELECT COUNT(*) n FROM reports WHERE pid = ? AND rp = ? AND done = 0', T.id, A.id).n === 1, 'after 30 days a report again is accepted');
}

console.log(fail ? 'FAILED ' + fail + ' of ' + (pass + fail) : 'reports: ' + pass + ' checks passed');
process.exit(fail ? 1 : 0);
