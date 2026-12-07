// Offline friend-invite notifications (src/push.js, spec docs/design/push-invite-spec.md).
//   node test/push.mjs        (npm run test:push)
// Starts everything itself: a mock APNs server, three local Workers (wrangler dev, each with its own throw-away local database) and checks the database
// files directly (node:sqlite). Needs wrangler (from ../node_modules, or WRANGLER_JS=path/to/wrangler.js) and `ws` (../node_modules/ws, or WS_DIR=dir that holds ws).
//   A  everything on                  (secrets, migration 0016)
//   B  secrets set, but migration 0016 never applied  (the tables are dropped)
//   C  migration 0016 applied, secrets missing
// Nothing here talks to Apple: APNS_URL points the Worker at the mock (only a loopback address is accepted by src/push.js).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtempSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import * as P from '../src/push.js';

const HERE = dirname(fileURLToPath(import.meta.url)), SRV = join(HERE, '..');
const req = createRequire(import.meta.url);
const findMod = (rel, envName) => { for (const d of [process.env[envName], join(SRV, 'node_modules')].filter(Boolean)) { const p = join(d, rel); if (existsSync(p)) return p; } throw new Error('cannot find ' + rel + ' (set ' + envName + ')'); };
const WS = req(findMod('ws', 'WS_DIR'));
const WRANGLER = process.env.WRANGLER_JS || join(SRV, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const ORIGIN = 'https://pingponglight.vercel.app';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const hex = n => crypto.randomBytes(n).toString('hex');
const pk = () => hex(16);
const ip = () => '198.51.100.' + (1 + (ip.n = (ip.n || 0) + 1) % 250);
const tok = (prefix = '1') => (prefix + hex(32)).slice(0, 64);       // a 64-hex device token; the prefix tells the mock what to answer ('1' = fine; a random start could hit one of the mock's error prefixes)
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const PEM = ec.privateKey.export({ type: 'pkcs8', format: 'pem' });
const KID = 'ABC123DEFG', TEAM = 'TEAM123456';

// ---------- mock APNs ----------
const hits = [];                                          // { path, headers, body }
const MOCK_PORT = 8861;
const mock = createServer((rq, rs) => {
  let b = ''; rq.on('data', c => b += c); rq.on('end', () => {
    const token = rq.url.replace('/3/device/', ''); let body = null; try { body = JSON.parse(b); } catch (e) {}
    hits.push({ path: rq.url, token, method: rq.method, headers: rq.headers, body });
    const send = (s, reason) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(reason ? JSON.stringify({ reason }) : ''); };
    const k = token.slice(0, 2);
    if (k === 'a0') return send(410, 'Unregistered');
    if (k === 'a1') { rs.writeHead(410, { 'content-type': 'application/json' }); return void rs.end(JSON.stringify({ reason: 'Unregistered', timestamp: Date.now() + 3600e3 })); }   // Apple found it dead AFTER we stored it: delete
    if (k === 'a2') { rs.writeHead(410, { 'content-type': 'application/json' }); return void rs.end(JSON.stringify({ reason: 'Unregistered', timestamp: 1000 })); }   // dead long before the app registered it again: keep
    if (k === 'e1') return send(403, 'ExpiredProviderToken');
    if (k === 'b0') return send(400, 'BadDeviceToken');
    if (k === 'c0') return send(400, 'DeviceTokenNotForTopic');
    if (k === 'd0') return send(500, 'InternalServerError');
    if (k === 'e0') return send(403, 'InvalidProviderToken');
    if (k === 'f0') return void setTimeout(() => send(200), 8000);       // never answers in time
    send(200);
  });
});
const hitsFor = t => hits.filter(h => h.token === t);

// ---------- Workers ----------
const procs = [], logs = {};
function startWorker(name, port, insp, dbDir, vars) {
  const args = [WRANGLER, 'dev', '--port', String(port), '--inspector-port', String(insp), '--persist-to', dbDir, '--test-scheduled', ...Object.entries(vars).flatMap(([k, v]) => ['--var', k + ':' + v])];
  const p = spawn(process.execPath, args, { cwd: SRV, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  logs[name] = ''; p.stdout.on('data', d => logs[name] += d); p.stderr.on('data', d => logs[name] += d);
  procs.push(p); return p;
}
const wrangler = (args) => spawnSync(process.execPath, [WRANGLER, ...args], { cwd: SRV, encoding: 'utf8' });
async function ready(port) { const end = Date.now() + 120000; while (Date.now() < end) { try { const r = await fetch('http://127.0.0.1:' + port + '/health', { signal: AbortSignal.timeout(2000) }); if (r.ok) return true; } catch (e) {} await sleep(500); } return false; }
function dbFile(dir) { const d = join(dir, 'v3', 'd1', 'miniflare-D1DatabaseObject'); const f = readdirSync(d).find(x => x.endsWith('.sqlite') && x !== 'metadata.sqlite'); return join(d, f); }
const sql = (dir) => { const db = new DatabaseSync(dbFile(dir)); db.exec('PRAGMA busy_timeout = 5000'); return { all: (q, ...a) => db.prepare(q).all(...a), get: (q, ...a) => db.prepare(q).get(...a), run: (q, ...a) => db.prepare(q).run(...a), exec: q => db.exec(q), close: () => db.close() }; };

// ---------- client helpers ----------
const mk = BASE => {
  const post = async (p, body, h = {}) => {
    const r = await fetch(BASE + p, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { Origin: ORIGIN, 'CF-Connecting-IP': ip(), ...h }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (e) {}
    return { s: r.status, j };
  };
  const conn = () => new Promise(res => {
    const ws = new WS(BASE.replace(/^http/, 'ws') + '/fr/ws', { headers: { Origin: ORIGIN, 'CF-Connecting-IP': ip() } });
    ws.msgs = []; ws.on('message', m => ws.msgs.push(JSON.parse(m))); ws.on('open', () => res(ws)); ws.on('error', () => res(ws));
  });
  const waitFor = async (f, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await sleep(50); } return !!f(); };
  const player = async name => { const k = pk(); const r = await post('/lb/name', { pk: k, name: name + hex(3) }); const me = await post('/fr/me', { pk: k }); return { pk: k, id: r.j.id, name: r.j.name, code: me.j.code }; };
  const befriend = async (a, b) => { await post('/fr/add', { pk: a.pk, code: b.code }); await post('/fr/respond', { pk: b.pk, id: a.id, accept: true }); };
  const list = async p => (await post('/fr/list', { pk: p.pk })).j;
  const reg = (p, token, lang = 'zh', env = 'prod') => post('/fr/push/reg', { pk: p.pk, token, lang, env });
  // S-16: the server only takes an invite from somebody who sits in that room. So the inviter first opens a real room (GET /m/new) and a seat in it (socket + hello + auth); the sockets stay open until the end.
  const seats = [];
  const seat = async p => {
    if (p.room) return p.room;
    const r = await fetch(BASE + '/m/new?v=67&max=8', { signal: AbortSignal.timeout(20000), headers: { Origin: ORIGIN, 'CF-Connecting-IP': ip() } }); const code = (await r.json()).code;
    const ws = await new Promise(res => { const w = new WS(BASE.replace(/^http/, 'ws') + '/m/ws/' + code + '?v=67', { headers: { Origin: ORIGIN, 'CF-Connecting-IP': ip() } }); w.msgs = []; w.on('message', m => w.msgs.push(JSON.parse(m))); w.on('open', () => res(w)); w.on('error', () => res(w)); });
    ws.send(JSON.stringify({ t: 'hello', v: 67 })); ws.send(JSON.stringify({ t: 'auth', pk: p.pk }));
    await waitFor(() => ws.msgs.some(m => m.t === 'room'), 4000); await sleep(700);
    seats.push(ws); p.room = code; return code;
  };
  const inv = async (a, b, o = {}) => post('/fr/invite', { pk: a.pk, id: b.id, room: o.room || await seat(a), song: 'minuetg', d: 2, push: true, ...o });
  const online = async p => { const ws = await conn(); ws.send(JSON.stringify({ t: 'auth', pk: p.pk })); await waitFor(() => ws.msgs.some(m => m.t === 'hi')); return ws; };
  return { post, list, player, befriend, reg, inv, online, waitFor, seat, seats };
};

let root = null;
(async () => {
  // ================= pure functions (no server) =================
  ok(P.pushOn({ APNS_KEY: 'k', APNS_KEY_ID: 'i', APNS_TEAM_ID: 't' }), 'pushOn: all three set');
  for (const miss of ['APNS_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID']) { const e = { APNS_KEY: 'k', APNS_KEY_ID: 'i', APNS_TEAM_ID: 't' }; delete e[miss]; ok(!P.pushOn(e), 'pushOn: missing ' + miss + ' = off'); }
  ok(!P.pushOn({ APNS_KEY: 'k', APNS_KEY_ID: '', APNS_TEAM_ID: 't' }) && !P.pushOn({}) && !P.pushOn(null), 'pushOn: empty value / nothing = off');
  ok(P.apnsBase({}, 'prod') === 'https://api.push.apple.com' && P.apnsBase({}, 'dev') === 'https://api.sandbox.push.apple.com', 'APNs hosts: prod and sandbox');
  ok(P.apnsBase({ ALLOW_LOCAL: '1', APNS_URL: 'https://evil.example' }, 'prod') === 'https://api.push.apple.com', 'APNS_URL other than loopback is ignored');
  ok(P.apnsBase({ ALLOW_LOCAL: '1', APNS_URL: 'http://127.0.0.1.evil.example' }, 'prod') === 'https://api.push.apple.com' && P.apnsBase({ ALLOW_LOCAL: '1', APNS_URL: 'http://127.0.0.1@evil.example' }, 'dev') === 'https://api.sandbox.push.apple.com', 'APNS_URL look-alike hosts ignored');
  ok(P.apnsBase({ ALLOW_LOCAL: '1', APNS_URL: 'http://127.0.0.1:9' }, 'prod') === 'http://127.0.0.1:9' && P.apnsBase({ ALLOW_LOCAL: '1', APNS_URL: 'http://localhost:9' }, 'dev') === 'http://localhost:9', 'APNS_URL loopback accepted with ALLOW_LOCAL=1 (tests)');
  ok(P.apnsBase({ APNS_URL: 'http://127.0.0.1:9' }, 'prod') === 'https://api.push.apple.com' && P.apnsBase({ ALLOW_LOCAL: '0', APNS_URL: 'http://127.0.0.1:9' }, 'dev') === 'https://api.sandbox.push.apple.com' && P.apnsBase({ ALLOW_LOCAL: 1, APNS_URL: 'http://127.0.0.1:9' }, 'prod') === 'https://api.push.apple.com', 'APNS_URL loopback WITHOUT ALLOW_LOCAL=1 is ignored');
  ok(P.pushText('zh', '小明', 'minuetg').startsWith('小明 邀請您對戰《') && P.pushText('zh', '小明', 'minuetg').endsWith('》'), 'text zh: ' + P.pushText('zh', '小明', 'minuetg'));
  ok(/^Amy invited you to play “.+”$/.test(P.pushText('en', 'Amy', 'minuetg')), 'text en: ' + P.pushText('en', 'Amy', 'minuetg'));
  ok(/^Amyさんが《.+》で対戦に招待しています$/.test(P.pushText('ja', 'Amy', 'minuetg')), 'text ja: ' + P.pushText('ja', 'Amy', 'minuetg'));
  ok(P.pushText('zh', 'X', 'nosuchsong') === 'X 邀請您對戰' && P.pushText('en', 'X', 'nosuchsong') === 'X invited you to play' && P.pushText('ja', 'X', 'nosuchsong') === 'Xさんが対戦に招待しています', 'unknown song: the name is left out (zh/en/ja)');
  ok(!P.pushText('en', 'X', 'minuetg').includes('undefined') && !P.pushText('ja', 'X', 'twinkle').includes('undefined'), 'no "undefined" in texts');
  { const j = await P.apnsJwt({ APNS_KEY: PEM, APNS_KEY_ID: KID + String.fromCharCode(13, 10), APNS_TEAM_ID: ' ' + TEAM + String.fromCharCode(10) }, 9e12), [h, p] = j.split('.');
    ok(JSON.parse(Buffer.from(h, 'base64url')).kid === KID && JSON.parse(Buffer.from(p, 'base64url')).iss === TEAM, 'key id / team id with a trailing newline or spaces are trimmed'); }
  // JWT: ES256, header kid, claims iss + iat, cached ~40 minutes, a new one after; works with real newlines and with "\n" typed as two characters
  const verify = jwt => { const [h, p, s] = jwt.split('.'); return crypto.verify('sha256', Buffer.from(h + '.' + p), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')); };
  const dec = s => JSON.parse(Buffer.from(s, 'base64url').toString());
  const E = { APNS_KEY: PEM, APNS_KEY_ID: KID, APNS_TEAM_ID: TEAM };
  const t0 = 1_800_000_000_000, j1 = await P.apnsJwt(E, t0);
  ok(verify(j1), 'JWT signature verifies with the public key (ES256, raw r||s)');
  ok(dec(j1.split('.')[0]).alg === 'ES256' && dec(j1.split('.')[0]).kid === KID && dec(j1.split('.')[1]).iss === TEAM && dec(j1.split('.')[1]).iat === t0 / 1000, 'JWT header alg/kid and claims iss/iat');
  ok((await P.apnsJwt(E, t0 + 39 * 60e3)) === j1, 'JWT cached for 39 minutes');
  const j2 = await P.apnsJwt(E, t0 + 41 * 60e3);
  ok(j2 !== j1 && verify(j2) && dec(j2.split('.')[1]).iat === (t0 + 41 * 60e3) / 1000, 'JWT renewed after 40 minutes');
  const j3 = await P.apnsJwt({ ...E, APNS_KEY: PEM.replace(/\n/g, '\\n') }, t0 + 42 * 60e3);
  ok(verify(j3), 'key with literal \\n (secret typed through a shell) works');
  const j4 = await P.apnsJwt({ ...E, APNS_KEY_ID: 'OTHERKEYID' }, t0 + 43 * 60e3);
  ok(dec(j4.split('.')[0]).kid === 'OTHERKEYID', 'a changed key id is not served from the cache');
  let threw = false; try { await P.apnsJwt({ ...E, APNS_KEY: 'not a key' }, t0 + 44 * 60e3); } catch (e) { threw = true; }
  ok(threw, 'a broken key throws (the caller turns it into "fail")');
  { // concurrent requests share ONE signing; a failure is not cached
    const E2 = { ...E, APNS_KEY_ID: 'CONCURRENT1' }, s0 = P.pushStats.signs, tt = t0 + 3600e3 * 5;
    const all = await Promise.all(Array.from({ length: 20 }, () => P.apnsJwt(E2, tt)));
    ok(P.pushStats.signs - s0 === 1 && new Set(all).size === 1 && verify(all[0]), 'JWT: 20 concurrent requests sign exactly once (' + (P.pushStats.signs - s0) + ')');
    ok((await P.apnsJwt(E2, tt + 1000)) === all[0] && P.pushStats.signs - s0 === 1, 'JWT: the shared one is then served from the cache');
    const Eb = { ...E, APNS_KEY: 'not a key', APNS_KEY_ID: 'BROKEN1' }, s1 = P.pushStats.signs;
    const rs = await Promise.allSettled(Array.from({ length: 5 }, () => P.apnsJwt(Eb, tt + 5000)));
    ok(rs.every(x => x.status === 'rejected') && P.pushStats.signs - s1 === 1, 'JWT: 5 concurrent requests with a broken key share one failed signing');
    const rs2 = await Promise.allSettled([P.apnsJwt(Eb, tt + 6000)]);
    ok(rs2[0].status === 'rejected' && P.pushStats.signs - s1 === 2, 'JWT: a failure is NOT cached (the next request signs again)');
    const Ef = { ...E, APNS_KEY_ID: 'FIXED1' }; let bad = true; const rr = await P.apnsJwt({ ...Ef, APNS_KEY: 'x' }, tt + 7000).catch(() => null);
    ok(rr === null && verify(await P.apnsJwt(Ef, tt + 8000)), 'JWT: after a failed signing a good key works at once'); }

  // ================= servers =================
  await new Promise(r => mock.listen(MOCK_PORT, '127.0.0.1', r));
  root = mkdtempSync(join(tmpdir(), 'pplpush-')); const dbA = join(root, 'A'), dbB = join(root, 'B'), dbC = join(root, 'C');
  const dbD = join(root, 'D');
  for (const d of [dbA, dbB, dbC, dbD]) { const r = wrangler(['d1', 'migrations', 'apply', 'LB', '--local', '--persist-to', d]); if (r.status !== 0) { console.log(r.stdout, r.stderr); throw new Error('migrations failed'); } }
  const dB = sql(dbB); dB.exec('DROP TABLE push_tokens; DROP TABLE push_log'); dB.close();
  const common = { LB_ADMIN: 'testadmin', LB_SECRET: 'test-secret-' + hex(8) }, secrets = { APNS_KEY: PEM.replace(/\n/g, '\\n'), APNS_KEY_ID: KID, APNS_TEAM_ID: TEAM, APNS_URL: 'http://127.0.0.1:' + MOCK_PORT, ALLOW_LOCAL: '1' };
  startWorker('A', 8851, 9251, dbA, { ...common, ...secrets });
  startWorker('B', 8852, 9252, dbB, { ...common, ...secrets });
  startWorker('C', 8853, 9253, dbC, { ...common });
  startWorker('D', 8854, 9254, dbD, { ...common, ...secrets, HUB_FREE: '1' });   // D: the hub's own 5 s / 20 per minute gaps are off, so the D1 rules are the only limit
  ok((await Promise.all([ready(8851), ready(8852), ready(8853), ready(8854)])).every(Boolean), 'four local Workers are up');

  const A = mk('http://127.0.0.1:8851'), db = sql(dbA);
  const admin = body => A.post('/lb/admin', { token: 'testadmin', ...body });

  // ----- registration: validation -----
  const ann = await A.player('Ann'), bob = await A.player('Bob'), cy = await A.player('Cy'), di = await A.player('Di');
  await A.befriend(ann, bob); await A.befriend(ann, cy);
  let r = await A.post('/fr/push/reg', { pk: pk(), token: tok(), lang: 'zh', env: 'prod' });
  ok(r.j.error === 'noname', 'reg: unregistered key -> noname');
  ok((await A.post('/fr/push/reg', { pk: 'abc', token: tok(), lang: 'zh', env: 'prod' })).s === 400, 'reg: bad pk refused');
  for (const [label, body] of [['short token', { token: 'ab'.repeat(31) }], ['non-hex token', { token: 'zz'.repeat(32) }], ['token too long', { token: 'ab'.repeat(101) }], ['number token', { token: 12345 }], ['no token', { token: undefined }],
    ['lang fr', { token: tok(), lang: 'fr' }], ['lang missing', { token: tok(), lang: undefined }], ['env staging', { token: tok(), env: 'staging' }], ['env missing', { token: tok(), env: undefined }]]) {
    const res = await A.post('/fr/push/reg', { pk: bob.pk, token: tok(), lang: 'zh', env: 'prod', ...body });
    ok(res.s === 400, 'reg refuses ' + label + ' (got ' + res.s + ')');
  }
  ok((await A.post('/fr/push/reg', { pk: bob.pk, token: 'ab'.repeat(32), lang: 'zh', env: 'prod' }, { Origin: 'https://evil.example' })).s === 403, 'reg: foreign origin refused');
  ok((await fetch('http://127.0.0.1:8851/fr/push/reg', { headers: { Origin: ORIGIN } })).status === 405, 'reg: GET refused');
  ok(db.get('SELECT COUNT(*) n FROM push_tokens').n === 0, 'nothing stored by the refused calls');
  // lengths: 64 and 200 are the limits
  { const x1 = await A.reg(bob, 'ab'.repeat(32)), x2 = await A.reg(bob, 'cd'.repeat(100)); ok(x1.j && x1.j.ok && x2.j && x2.j.ok, 'reg accepts 64 and 200 hex characters ' + JSON.stringify([x1, x2]) + logs.A.slice(-1500)); }
  ok((await A.reg(bob, 'AB'.repeat(32))).j.ok && db.get("SELECT COUNT(*) n FROM push_tokens WHERE token = ?", 'ab'.repeat(32)).n === 1, 'upper-case hex is stored once, lower-cased');
  await A.post('/fr/push/unreg', { pk: bob.pk, token: 'ab'.repeat(32) }); await A.post('/fr/push/unreg', { pk: bob.pk, token: 'cd'.repeat(100) });
  ok(db.get('SELECT COUNT(*) n FROM push_tokens').n === 0, 'unreg removes them again');

  // ----- list flag, unreg only own, takeover -----
  ok((await A.list(ann)).friends.every(f => f.push === 0), 'list: push:0 while nobody registered');
  const tb = tok(), tb2 = tok();
  ok((await A.reg(bob, tb, 'en', 'dev')).j.ok, 'reg ok');
  ok(!JSON.stringify((await A.reg(bob, tb, 'en', 'dev')).j).includes(tb), 'reg answer holds no token');
  let l = await A.list(ann);
  ok(l.friends.find(f => f.id === bob.id).push === 1 && l.friends.find(f => f.id === cy.id).push === 0, 'list: push:1 only for the friend with a token');
  ok((await A.list(bob)).friends.find(f => f.id === ann.id).push === 0, 'list: flag is per friend');
  ok(!JSON.stringify(l).includes(tb), 'list holds no token');
  let row = db.get('SELECT * FROM push_tokens WHERE token = ?', tb);
  ok(row && row.pid === bob.id && row.lang === 'en' && row.env === 'dev' && Math.abs(row.ts - Date.now()) < 60000, 'row: pid, lang, env, ts');
  await A.reg(bob, tb, 'ja', 'prod'); row = db.get('SELECT * FROM push_tokens WHERE token = ?', tb);
  ok(row.lang === 'ja' && row.env === 'prod' && db.get('SELECT COUNT(*) n FROM push_tokens WHERE token = ?', tb).n === 1, 're-registering updates lang and env, no duplicate');
  ok((await A.post('/fr/push/unreg', { pk: cy.pk, token: tb })).j.ok && db.get('SELECT COUNT(*) n FROM push_tokens WHERE token = ?', tb).n === 1, 'unreg: another player cannot delete my token');
  ok((await A.post('/fr/push/unreg', { pk: bob.pk, token: 'zz' })).s === 400, 'unreg: bad token refused');
  ok((await A.post('/fr/push/unreg', { pk: bob.pk, token: tok() })).j.ok, 'unreg of an unknown token is harmless');
  // another player registers the same token: it changes owner
  await A.reg(cy, tb, 'zh', 'prod');
  row = db.get('SELECT pid FROM push_tokens WHERE token = ?', tb);
  l = await A.list(ann);
  ok(row.pid === cy.id && l.friends.find(f => f.id === cy.id).push === 1 && l.friends.find(f => f.id === bob.id).push === 0, 'token takeover: it now belongs to the new player only');
  ok((await A.post('/fr/push/unreg', { pk: bob.pk, token: tb })).j.ok && db.get('SELECT pid FROM push_tokens WHERE token = ?', tb).pid === cy.id, 'former owner cannot delete the taken-over token');
  ok((await A.post('/fr/push/unreg', { pk: cy.pk, token: tb })).j.ok && !db.get('SELECT 1 FROM push_tokens WHERE token = ?', tb), 'owner unregisters');
  // at most 5 per player: the newest five stay
  const six = []; for (let i = 0; i < 6; i++) { const t = tok(); six.push(t); await A.reg(di, t); await sleep(5); }
  const kept = db.all('SELECT token FROM push_tokens WHERE pid = ?', di.id).map(x => x.token);
  ok(kept.length === 5 && !kept.includes(six[0]) && six.slice(1).every(t => kept.includes(t)), 'at most 5 tokens per player, the oldest goes (' + kept.length + ')');
  await A.reg(di, six[1]); await A.reg(di, tok());
  const kept2 = db.all('SELECT token FROM push_tokens WHERE pid = ?', di.id).map(x => x.token);
  ok(kept2.length === 5 && kept2.includes(six[1]), 'a refreshed token stays when a new one pushes the oldest out');
  // concurrent registrations do not exceed 5
  const eve = await A.player('Eve'); await Promise.all(Array.from({ length: 12 }, () => A.reg(eve, tok())));
  ok(db.get('SELECT COUNT(*) n FROM push_tokens WHERE pid = ?', eve.id).n <= 5, 'concurrent registrations stay within 5 (' + db.get('SELECT COUNT(*) n FROM push_tokens WHERE pid = ?', eve.id).n + ')');
  db.exec('DELETE FROM push_tokens');

  // ----- old behaviour is unchanged without push:true -----
  const tBob = tok(), tCy = tok();
  await A.reg(bob, tBob, 'zh', 'prod'); hits.length = 0;
  r = await A.inv(ann, bob, { push: undefined });
  ok(r.j.ok === true && r.j.delivered === false && !('push' in r.j) && Object.keys(r.j).length === 2, 'invite without push: answer exactly as before ' + JSON.stringify(r.j));
  r = await A.inv(ann, bob, { room: 'K7P2' }); ok(r.s === 400 && r.j.error === 'noroom' && hits.length === 0, 'S-16: an invite to a room the inviter does not sit in: 400 noroom, nothing sent');
  r = await A.inv(ann, bob, { push: false }); ok(!('push' in r.j) && hits.length === 0, 'push:false: no push key, nothing sent');
  r = await A.inv(ann, bob, { push: 'yes' }); ok(!('push' in r.j) && hits.length === 0, "push:'yes' (not true) is not a request");
  r = await A.inv(ann, bob, { push: 1 }); ok(!('push' in r.j) && hits.length === 0, 'push:1 is not a request');
  ok(db.get('SELECT COUNT(*) n FROM push_log').n === 0, 'those calls logged nothing');
  r = await A.inv(ann, { id: bob.id + 99999 }); ok(r.j.error === 'notfriend' && hits.length === 0, 'push to a non-friend: notfriend, nothing sent');
  await sleep(5200);     // the hub's own gap between two invitations to the same player is 5 s

  // ----- a normal notification -----
  r = await A.inv(ann, bob);
  ok(r.s === 200 && r.j.ok && r.j.delivered === false && r.j.push === 'sent', "offline friend with a token: push:'sent' " + JSON.stringify(r.j));
  const h = hitsFor(tBob)[0];
  ok(hits.length === 1 && h && h.method === 'POST' && h.path === '/3/device/' + tBob, 'one request to /3/device/{token}');
  const hd = h.headers, now = Date.now();
  ok(hd['apns-topic'] === 'com.nocticat.pingponglight' && hd['apns-push-type'] === 'alert' && hd['apns-priority'] === '10', 'topic, push-type alert, priority 10');
  ok(Math.abs(+hd['apns-expiration'] - (Math.floor(now / 1000) + 600)) <= 15, 'expiration = about 10 minutes from now');
  ok(hd['apns-collapse-id'] === 'inv' + ann.id, 'collapse-id is the sender: ' + hd['apns-collapse-id']);
  ok(/^bearer /.test(hd.authorization) && verify(hd.authorization.slice(7)) && dec(hd.authorization.slice(7).split('.')[0]).kid === KID && dec(hd.authorization.slice(7).split('.')[1]).iss === TEAM, 'authorization: valid ES256 provider token');
  ok(!('title' in h.body.aps.alert) && h.body.aps.alert.body === P.pushText('zh', ann.name, 'minuetg') && h.body.aps.sound === 'default', 'alert: title and zh text ' + h.body.aps.alert.body);
  ok(h.body.room === ann.room && h.body.from === ann.id && h.body.song === 'minuetg' && h.body.d === 2 && Math.abs(h.body.ts - now) < 20000 && Object.keys(h.body).sort().join() === 'aps,d,from,room,song,ts', 'payload: room, from, song, d, ts only');
  ok(!JSON.stringify(r.j).includes(tBob) && !JSON.stringify(r.j).includes(PEM.slice(30, 60)), 'invite answer holds no token or key');
  const lg = db.all('SELECT * FROM push_log');
  ok(lg.length === 1 && lg[0].frm === ann.id && lg[0].to === bob.id, 'one push_log row');
  // same pair again: 10 minutes
  await sleep(5200);
  r = await A.inv(ann, bob);
  ok(r.j.push === 'limited' && hits.length === 1, "second invite to the same friend within 10 minutes: 'limited', nothing sent");
  db.run('UPDATE push_log SET ts = ts - 601000'); await sleep(5200);
  r = await A.inv(ann, bob); ok(r.j.push === 'sent' && hits.length === 2, 'after 10 minutes it is allowed again');
  // the JWT is reused between sends
  ok(new Set(hits.map(x => x.headers.authorization)).size === 1, 'the provider token is cached between sends');

  // ----- languages and song names -----
  // (a fresh sender for each case: the hub itself lets one player send only 20 invitations a minute and one per friend every 5 s)
  const sender = async p => { const s = await A.player('Sn'); await A.befriend(s, p); return s; };
  const lang = {};
  for (const lg2 of ['en', 'ja']) { const p = await A.player('L' + lg2); const t = tok(); await A.reg(p, t, lg2, 'prod'); lang[lg2] = { p, t, s: await sender(p) }; }
  for (const lg2 of ['en', 'ja']) {
    const { p, t, s } = lang[lg2]; r = await A.inv(s, p); const hh = hitsFor(t)[0];
    ok(r.j.push === 'sent' && hh.body.aps.alert.body === P.pushText(lg2, s.name, 'minuetg') && hh.body.aps.alert.body.includes(lg2 === 'en' ? 'invited you to play' : 'で対戦に招待'), lg2 + ' text: ' + (hh && hh.body.aps.alert.body));
  }
  { const p = await A.player('NoSong'), s = await sender(p), t = tok(); await A.reg(p, t, 'zh', 'prod');
    r = await A.inv(s, p, { song: 'zzunknownsong' });
    ok(r.j.push === 'sent' && hitsFor(t)[0].body.aps.alert.body === s.name + ' 邀請您對戰' && hitsFor(t)[0].body.song === 'zzunknownsong', 'unknown song: name left out of the text');
    r = await A.inv(s, p, { song: 'Bad Song!' }); ok(r.s === 400, 'invalid song still refused (400)'); }

  // ----- several tokens, dead ones, errors -----
  { const mt = await A.player('Multi'), s = await sender(mt), okTok = tok(), deadTok = tok('a0'); await A.reg(mt, okTok); await A.reg(mt, deadTok);
    r = await A.inv(s, mt);
    ok(r.j.push === 'sent' && hitsFor(okTok).length === 1 && hitsFor(deadTok).length === 1, 'every token of the friend gets the notification');
    ok(!db.get('SELECT 1 FROM push_tokens WHERE token = ?', deadTok) && db.get('SELECT 1 FROM push_tokens WHERE token = ?', okTok), '410 deletes that token, the good one stays'); }
  for (const [pre, st] of [['a0', 410], ['b0', 400], ['c0', 400]]) {
    const p = await A.player('E' + pre), s = await sender(p), t = tok(pre); await A.reg(p, t);
    r = await A.inv(s, p);
    ok(r.j.push === 'none' && !db.get('SELECT 1 FROM push_tokens WHERE token = ?', t), pre + ' (' + st + '): token deleted, answer "none" (' + r.j.push + ')');
    ok(!db.get('SELECT 1 FROM push_log WHERE "to" = ?', p.id), pre + ': the quota is given back');
    ok((await A.list(s)).friends.find(f => f.id === p.id).push === 0, pre + ': the friend no longer shows push:1');
  }
  for (const [pre, label] of [['d0', '500'], ['e0', '403 InvalidProviderToken']]) {
    const p = await A.player('F' + pre), s = await sender(p), t = tok(pre); await A.reg(p, t);
    r = await A.inv(s, p);
    ok(r.j.push === 'fail' && db.get('SELECT 1 FROM push_tokens WHERE token = ?', t), label + ": 'fail', token NOT deleted");
    ok(!db.get('SELECT 1 FROM push_log WHERE "to" = ?', p.id), label + ': the quota is given back so the player can try again');
  }
  // 410 carries Apple's timestamp: a token registered again after it is alive
  { const p = await A.player('Gone'), s = await sender(p), t = tok('a1'); await A.reg(p, t); r = await A.inv(s, p);
    ok(r.j.push === 'none' && !db.get('SELECT 1 FROM push_tokens WHERE token = ?', t), '410 with a timestamp newer than the stored token: deleted'); }
  { const p = await A.player('Back'), s = await sender(p), t = tok('a2'); await A.reg(p, t); r = await A.inv(s, p);
    ok(r.j.push === 'fail' && db.get('SELECT 1 FROM push_tokens WHERE token = ?', t) && !db.get('SELECT 1 FROM push_log WHERE "to" = ?', p.id), '410 with a timestamp older than the stored token (registered again since): token kept, no quota used'); }
  // 403 ExpiredProviderToken: the cached provider token is dropped, the next send signs a new one
  { const p = await A.player('Exp'), s = await sender(p), t = tok('e1'); await A.reg(p, t); r = await A.inv(s, p);
    ok(r.j.push === 'fail' && db.get('SELECT 1 FROM push_tokens WHERE token = ?', t), '403 ExpiredProviderToken: fail, token kept');
    const p2 = await A.player('Exp2'), s2 = await sender(p2), t2 = tok(); await A.reg(p2, t2); r = await A.inv(s2, p2);
    ok(r.j.push === 'sent' && hitsFor(t)[0].headers.authorization !== hitsFor(t2)[0].headers.authorization, 'after 403 ExpiredProviderToken the next send uses a freshly signed provider token'); }
  // the language follows the game
  { const p = await A.player('Lang'), s = await sender(p), t = tok(); await A.reg(p, t, 'zh');
    ok((await A.post('/fr/push/lang', { pk: p.pk, lang: 'fr' })).s === 400, 'lang: unknown language refused');
    ok((await A.post('/fr/push/lang', { pk: p.pk, lang: 'en' })).j.ok && db.get('SELECT lang FROM push_tokens WHERE token = ?', t).lang === 'en', 'lang: every token of the player switches to the new language');
    r = await A.inv(s, p); ok(r.j.push === 'sent' && hitsFor(t)[0].body.aps.alert.body.includes('invited you'), 'lang: the next notification is in the new language');
    ok((await A.post('/fr/push/lang', { pk: pk(), lang: 'en' })).j.error === 'noname', 'lang: unregistered key -> noname'); }
  { const p = await A.player('Slow'), s = await sender(p), t = tok('f0'); await A.reg(p, t);
    const s0 = Date.now(); r = await A.inv(s, p); const dt = Date.now() - s0;
    ok(db.get('SELECT COUNT(*) n FROM push_log WHERE "to" = ?', p.id).n === 1, 'a timeout does NOT give the quota back (Apple may still deliver it)');
    ok(r.j.push === 'fail' && dt >= 4500 && dt < 7800 && db.get('SELECT 1 FROM push_tokens WHERE token = ?', t), 'APNs that does not answer: gives up after about 5 s (' + dt + ' ms), \'fail\', token kept'); }
  { const p = await A.player('Mix'), s = await sender(p), t1 = tok('d0'), t2 = tok(); await A.reg(p, t1); await A.reg(p, t2);
    r = await A.inv(s, p); ok(r.j.push === 'sent' && db.get('SELECT 1 FROM push_tokens WHERE token = ?', t1), 'one token fails, another succeeds: sent, the failing one is kept'); }

  // ----- online friend: nothing pushed -----
  { const on = await A.player('Online'), s = await sender(on), to = tok(); await A.reg(on, to); const wsOn = await A.online(on); hits.length = 0;
    r = await A.inv(s, on);
    ok(r.j.delivered === true && !('push' in r.j) && hits.length === 0 && !db.get('SELECT 1 FROM push_log WHERE "to" = ?', on.id), 'friend is online (WebSocket): delivered live, no push, no log');
    ok((await A.list(s)).friends.find(f => f.id === on.id).on === 1, 'list shows them online');
    wsOn.close(); }

  // ----- friend without token / hidden / block / remove -----
  { const nt = await A.player('NoTok'), s = await sender(nt); hits.length = 0;
    r = await A.inv(s, nt); ok(r.j.push === 'none' && hits.length === 0, "friend without a token: push:'none'");
    const hid = await A.player('Hid'), bb = await A.player('Hb'); await A.befriend(hid, bb); await A.reg(bb, tok()); hits.length = 0;
    ok((await admin({ op: 'hide', id: hid.id })).j.ok, 'moderator hides a nickname');
    r = await A.inv(hid, bb); ok(r.j.push === 'none' && hits.length === 0, "hidden nickname: no push ('none')");
    ok((await admin({ op: 'unhide', id: hid.id })).j.ok, 'unhide');
    await sleep(5200); r = await A.inv(hid, bb); ok(r.j.push === 'sent' && hits.length === 1, 'after unhide the push goes out'); }
  { // block in either direction while the friendship row still exists (cannot happen through /fr/block, so the row is written directly)
    const bk = await A.player('Blk'), bk2 = await A.player('Blk2'); await A.befriend(bk, bk2); await A.reg(bk2, tok()); hits.length = 0;
    db.run('INSERT INTO fblocks (pid, target, ts) VALUES (?, ?, ?)', bk2.id, bk.id, Date.now());
    r = await A.inv(bk, bk2); ok(r.j.push === 'none' && hits.length === 0, 'recipient has blocked the sender (friendship row left behind): no push');
    db.run('DELETE FROM fblocks'); db.run('INSERT INTO fblocks (pid, target, ts) VALUES (?, ?, ?)', bk.id, bk2.id, Date.now()); await sleep(5200);
    r = await A.inv(bk, bk2); ok(r.j.push === 'none' && hits.length === 0, 'sender has blocked the recipient: no push');
    db.run('DELETE FROM fblocks'); await sleep(5200);
    r = await A.inv(bk, bk2); ok(r.j.push === 'sent' && hits.length === 1, 'control: without the block rows the same invitation goes out'); }
  { // real remove / block through the API
    const rm = await A.player('Rm'), s = await sender(rm); await A.reg(rm, tok());
    ok((await A.post('/fr/remove', { pk: rm.pk, id: s.id })).j.ok, 'friend removed'); hits.length = 0;
    r = await A.inv(s, rm); ok(r.j.error === 'notfriend' && hits.length === 0, 'removed friend: refused at once, nothing sent');
    await A.befriend(s, rm);
    ok((await A.post('/fr/block', { pk: rm.pk, id: s.id })).j.ok, 'friend blocks me');
    r = await A.inv(s, rm); ok(r.j.error === 'notfriend' && hits.length === 0, 'blocked: refused at once, nothing sent'); }

  // ----- limits in D1 -----
  { // per sender per day: 30
    const s = await A.player('Day'); const rcv = []; for (let i = 0; i < 8; i++) { const p = await A.player('Dr' + i); await A.befriend(s, p); await A.reg(p, tok()); rcv.push(p); }
    const base = Date.now() - 3600e3;
    for (let i = 0; i < 25; i++) db.run('INSERT INTO push_log (frm, "to", ts) VALUES (?, ?, ?)', s.id, 9000000 + i, base + i);   // 25 sent earlier today (not to these friends)
    hits.length = 0;
    const res = await Promise.all(rcv.map(p => A.inv(s, p)));
    const sent = res.filter(x => x.j.push === 'sent').length, lim = res.filter(x => x.j.push === 'limited').length;
    ok(sent === 5 && lim === 3 && hits.length === 5, 'sender day limit 30, 8 invitations at once with 25 already used: exactly 5 sent, 3 limited (sent ' + sent + ', limited ' + lim + ', apns ' + hits.length + ')');
    ok(db.get('SELECT COUNT(*) n FROM push_log WHERE frm = ?', s.id).n === 30, 'log holds exactly 30 for the sender');
    const li = res.findIndex(x => x.j.push === 'limited'), si = res.findIndex(x => x.j.push === 'sent');
    db.run('UPDATE push_log SET ts = ts - 86400000 WHERE frm = ? AND "to" >= 9000000', s.id); await sleep(5200);
    r = await A.inv(s, rcv[si]); ok(r.j.push === 'limited', 'a friend just notified is still limited by the pair rule');
    r = await A.inv(s, rcv[li]); ok(r.j.push === 'sent', 'entries older than a day no longer count: the friend that was over the limit is notified now');
  }
  { // per recipient per hour: 6, ten different senders at the same moment
    const rc = await A.player('Hr'); await A.reg(rc, tok()); const senders = [];
    for (let i = 0; i < 10; i++) { const p = await A.player('Hs' + i); await A.befriend(p, rc); senders.push(p); }
    hits.length = 0;
    const res = await Promise.all(senders.map(p => A.inv(p, rc)));
    const sent = res.filter(x => x.j.push === 'sent').length, lim = res.filter(x => x.j.push === 'limited').length;
    ok(sent === 6 && lim === 4 && hits.length === 6, 'recipient hour limit 6, 10 senders at once: exactly 6 sent, 4 limited (sent ' + sent + ', limited ' + lim + ', apns ' + hits.length + ')');
    ok(db.get('SELECT COUNT(*) n FROM push_log WHERE "to" = ?', rc.id).n === 6, 'log holds exactly 6 for the recipient');
    db.run('UPDATE push_log SET ts = ts - 3601000 WHERE "to" = ?', rc.id); await sleep(5200);
    r = await A.inv(senders[0], rc); ok(r.j.push === 'sent', 'after an hour the recipient can be notified again');
  }
  { // pair limit under pressure: parallel requests for the same pair
    const s = await A.player('Pa'), p = await A.player('Pb'); await A.befriend(s, p); await A.reg(p, tok()); hits.length = 0;
    const res = await Promise.all(Array.from({ length: 6 }, () => A.inv(s, p)));
    const sent = res.filter(x => x.j && x.j.push === 'sent').length;
    ok(sent === 1 && hits.length === 1 && res.every(x => x.s === 200 || x.s === 429), 'same pair, 6 requests at once: exactly one notification (sent ' + sent + ', statuses ' + res.map(x => x.s).join(',') + ')');
  }

  // ----- delete account -----
  { const w = await A.player('Wipe'), v = await A.player('Wv'); await A.befriend(w, v); await A.reg(w, tok()); await A.reg(w, tok()); await A.reg(v, tok());
    r = await A.inv(w, v); ok(r.j.push === 'sent', 'setup for the wipe test');
    await sleep(100); db.run('INSERT INTO push_log (frm, "to", ts) VALUES (?, ?, ?)', v.id, w.id, Date.now());   // and one the other way
    ok(db.get('SELECT COUNT(*) n FROM push_log WHERE frm = ? OR "to" = ?', w.id, w.id).n === 2, 'log rows in both directions exist');
    ok((await A.post('/lb/delete', { pk: w.pk })).j.ok, 'account deleted');
    ok(db.get('SELECT COUNT(*) n FROM push_tokens WHERE pid = ?', w.id).n === 0 && db.get('SELECT COUNT(*) n FROM push_log WHERE frm = ? OR "to" = ?', w.id, w.id).n === 0, 'wipe: tokens and the log (both directions) gone');
    ok(db.get('SELECT COUNT(*) n FROM push_tokens WHERE pid = ?', v.id).n === 1, 'the other player keeps their token');
    // moderator delete too
    const w2 = await A.player('Wipe2'); await A.reg(w2, tok()); db.run('INSERT INTO push_log (frm, "to", ts) VALUES (?, ?, ?)', 1, w2.id, Date.now());
    ok((await admin({ op: 'delete', id: w2.id, confirm: w2.id })).j.ok && db.get('SELECT COUNT(*) n FROM push_tokens WHERE pid = ?', w2.id).n === 0 && db.get('SELECT COUNT(*) n FROM push_log WHERE "to" = ?', w2.id).n === 0, 'moderator delete wipes them too');
  }

  // ----- cron sweep -----
  { db.exec('DELETE FROM push_log; DELETE FROM push_tokens');
    const nowT = Date.now(), D = 86400e3;
    db.run('INSERT INTO push_log (frm, "to", ts) VALUES (1, 2, ?), (1, 3, ?), (1, 4, ?)', nowT - 8 * D, nowT - 6 * D, nowT);
    db.run(`INSERT INTO push_tokens (token, pid, lang, env, ts) VALUES (?, 1, 'zh', 'prod', ?), (?, 1, 'zh', 'prod', ?), (?, 1, 'zh', 'prod', ?)`, 'a1'.repeat(32), nowT - 181 * D, 'a2'.repeat(32), nowT - 179 * D, 'a3'.repeat(32), nowT);
    const res = await fetch('http://127.0.0.1:8851/cdn-cgi/handler/scheduled?cron=17+*+*+*+*', { signal: AbortSignal.timeout(30000) });
    await sleep(1500);
    ok(res.ok && db.get('SELECT COUNT(*) n FROM push_log').n === 2 && !db.get('SELECT 1 FROM push_log WHERE ts < ?', nowT - 7 * D), 'cron: push_log older than 7 days deleted, newer kept');
    ok(db.all('SELECT token FROM push_tokens').map(x => x.token).sort().join() === ['a2'.repeat(32), 'a3'.repeat(32)].join(), 'cron: tokens not refreshed for 180 days deleted, newer kept');
  }

  // ----- D: the hub's own gaps are off, so the same pair really reaches the D1 rules -----
  { const D = mk('http://127.0.0.1:8854'), dd = sql(dbD), s = await D.player('Da'), p = await D.player('Db'); await D.befriend(s, p); await D.reg(p, tok()); hits.length = 0;
    const res = await Promise.all(Array.from({ length: 8 }, () => D.inv(s, p)));
    ok(res.every(x => x.s === 200 && x.j && x.j.ok), 'D: no request was stopped by the hub (all 200, none "slow") ' + res.map(x => x.s + ':' + (x.j && (x.j.push || x.j.error))).join(','));
    ok(res.filter(x => x.j.push === 'sent').length === 1 && res.filter(x => x.j.push === 'limited').length === 7 && hits.length === 1 && dd.get('SELECT COUNT(*) n FROM push_log WHERE frm = ? AND "to" = ?', s.id, p.id).n === 1, 'D: same pair, 8 at once through D1 only: exactly 1 sent, 7 limited, 1 APNs call, 1 log row (' + res.map(x => x.j.push).join(',') + ')');
    // the hub is off here, so an immediate second invitation to a *different* friend is not stopped by a 5 s gap either
    const p2 = await D.player('Dc'); await D.befriend(s, p2); await D.reg(p2, tok()); const r2 = await D.inv(s, p2); ok(r2.j.push === 'sent', 'D: another friend straight after: sent');
    // 8 senders at once to one recipient (hour rule) with the hub out of the way
    const rc = await D.player('Dr'); await D.reg(rc, tok()); const ss = []; for (let i = 0; i < 9; i++) { const x = await D.player('Ds' + i); await D.befriend(x, rc); ss.push(x); } hits.length = 0;
    const r3 = await Promise.all(ss.map(x => D.inv(x, rc)));
    ok(r3.filter(x => x.j.push === 'sent').length === 6 && r3.filter(x => x.j.push === 'limited').length === 3 && hits.length === 6, 'D: recipient hour rule 6 of 9 (' + r3.map(x => x.j.push).join(',') + ')');
    dd.close(); }

  // ----- each secret missing on its own (pushInvite / pushReg / pushFlags called directly over node:sqlite; nothing may reach APNs) -----
  { const raw = sql(dbA), shim = { prepare: q => ({ bind: (...a) => ({ first: async () => raw.get(q, ...a) || null, all: async () => ({ results: raw.all(q, ...a) }), run: async () => raw.run(q, ...a) }) }), batch: async l => { for (const x of l) await x.run(); } };
    const full = { APNS_KEY: PEM, APNS_KEY_ID: KID, APNS_TEAM_ID: TEAM, APNS_URL: 'http://127.0.0.1:' + MOCK_PORT, ALLOW_LOCAL: '1' };
    const a = await A.player('Sx'), b = await A.player('Sy'); await A.befriend(a, b); const tkn = tok(); await A.reg(b, tkn); hits.length = 0;
    for (const miss of ['APNS_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID']) {
      const e = { ...full }; delete e[miss]; const logs0 = raw.get('SELECT COUNT(*) n FROM push_log').n;
      const got = await P.pushInvite(shim, e, { id: a.id, name: a.name }, b.id, 'K7P2', 'minuetg', 1, Date.now());
      ok(got === 'none' && hits.length === 0 && raw.get('SELECT COUNT(*) n FROM push_log').n === logs0, 'secret ' + miss + ' missing: pushInvite -> none, nothing sent, nothing logged');
      ok((await P.pushFlags(shim, e, a.id)).size === 0, 'secret ' + miss + ' missing: pushFlags empty (the list says push:0)');
      const rg = await P.pushReg(shim, e, { id: b.id }, { token: tok(), lang: 'zh', env: 'prod' }, Date.now()); ok(rg.s === 503 && rg.j.error === 'off', 'secret ' + miss + ' missing: pushReg 503 off');
    }
    for (const empty of ['APNS_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID']) { const e = { ...full, [empty]: '' }; ok(await P.pushInvite(shim, e, { id: a.id, name: a.name }, b.id, 'K7P2', 'minuetg', 1, Date.now()) === 'none' && hits.length === 0, 'secret ' + empty + ' empty: none'); }
    const e2 = { ...full }; delete e2.ALLOW_LOCAL; hits.length = 0;   // no ALLOW_LOCAL: the mock address is not used, the real one would be (so the request cannot reach the mock)
    ok(P.apnsBase(e2, 'prod') === 'https://api.push.apple.com' && hits.length === 0, 'ALLOW_LOCAL missing: APNs address stays the real one, the mock is not reached');
    raw.close(); }

  // ----- secrets in no log -----
  const seenTokens = hits.map(x => x.token), logA = logs.A;
  ok(!seenTokens.some(t => logA.includes(t)) && !logA.includes(PEM.slice(40, 80).replace(/\n/g, '\\n')) && !logA.includes(PEM.split('\n')[1]), 'Worker log holds no device token and no key');
  ok(!logA.includes('eyJhbGciOiJFUzI1NiI'), 'Worker log holds no provider token (JWT)');

  // ================= B: migration 0016 never applied =================
  { const B = mk('http://127.0.0.1:8852'); const a = await B.player('Ba'), b = await B.player('Bb'), c = await B.player('Bc'); await B.befriend(a, b); await B.befriend(a, c);
    r = await B.reg(b, tok()); ok(r.s === 503 && r.j.error === 'off', 'no tables: reg answers 503 off');
    r = await B.post('/fr/push/unreg', { pk: b.pk, token: tok() }); ok(r.s === 503, 'no tables: unreg answers 503 off');
    const li = await B.list(a); ok(li.friends.length === 2 && li.friends.every(f => f.push === 0), 'no tables: the list still works, push:0');
    r = await B.inv(a, b); ok(r.s === 200 && r.j.ok && r.j.delivered === false && r.j.push === 'none', "no tables: invite with push:true answers push:'none' (not an error)");
    r = await B.inv(a, b, { push: undefined }); ok(r.s === 200 && !('push' in r.j) || r.s === 429, 'no tables: invite without push as before');
    ok((await B.post('/fr/say', { pk: a.pk, id: b.id, k: 1 })).j.ok, 'no tables: other friend features work (say)');
    ok((await B.post('/fr/msg', { pk: a.pk, id: b.id, text: 'hello' })).j.ok, 'no tables: friend messages work');
    ok((await B.post('/lb/delete', { pk: b.pk })).j.ok && !(await B.list(a)).friends.some(f => f.id === b.id), 'no tables: deleting an account still works');
    const res = await fetch('http://127.0.0.1:8852/cdn-cgi/handler/scheduled?cron=17+*+*+*+*'); await sleep(500);
    ok(res.ok, 'no tables: the hourly job does not fail');
    ok(hits.every(x => !logs.B.includes(x.token)), 'no tables: nothing sent to APNs from B (hits unchanged)');
  }
  // ================= C: secrets missing =================
  { const hitsBefore = hits.length; const C = mk('http://127.0.0.1:8853'); const a = await C.player('Ca'), b = await C.player('Cb'); await C.befriend(a, b);
    const t = tok(); r = await C.reg(b, t); ok(r.s === 503 && r.j.error === 'off', 'no secrets: reg answers 503 off');
    // a token that is already stored (secrets removed later) must not make the list say push:1 or send anything
    const dC = sql(dbC); dC.run(`INSERT INTO push_tokens (token, pid, lang, env, ts) VALUES (?, ?, 'zh', 'prod', ?)`, t, b.id, Date.now()); dC.close();
    ok((await C.list(a)).friends[0].push === 0, 'no secrets: list says push:0 even with a stored token');
    r = await C.inv(a, b); ok(r.s === 200 && r.j.delivered === false && r.j.push === 'none' && hits.length === hitsBefore, "no secrets: push:true -> 'none', nothing sent");
    ok((await C.post('/fr/say', { pk: a.pk, id: b.id, k: 2 })).j.ok, 'no secrets: other friend features work');
    ok((await C.post('/lb/delete', { pk: b.pk })).j.ok, 'no secrets: delete works');
    const dC2 = sql(dbC); ok(dC2.get('SELECT COUNT(*) n FROM push_tokens').n === 0, 'no secrets: delete still removes the stored token'); dC2.close();
  }
})().catch(e => { fail++; console.log('CRASH', e && e.stack || e); }).finally(async () => {
  console.log(`${pass} passed, ${fail} failed`);
  for (const p of procs) { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {} try { p.kill(); } catch (e) {} }
  try { mock.close(); mock.closeAllConnections && mock.closeAllConnections(); } catch (e) {}
  await sleep(1500);
  try { if (root) rmSync(root, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
});
