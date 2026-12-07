// Offline friend-invite notifications for the iOS app (spec: docs/design/push-invite-spec.md).
//
// A player's phones register an APNs device token (/fr/push/reg); when a friend invites them while they are offline (/fr/invite with push:true)
// the Worker sends one alert through APNs. All limits are counted in D1 (push_log, migrations/0016_push.sql) so several requests at once cannot get
// past them. Everything here is optional: without the three secrets APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, or without migration 0016, push is simply
// "off" (nothing is sent, /fr/list says push:0) and every other friends feature works as before.
// A token, the key and the JWT are never written to a log or a response.
import { SNAMES } from './charts.js';

export const PUSH_PAIR_MS = 600e3, PUSH_DAY_MAX = 30, PUSH_HOUR_MAX = 6, MAX_TOKENS = 5;
const TOPIC = 'com.nocticat.pingponglight', TTL_S = 600, JWT_MS = 40 * 60e3, APNS_TIMEOUT = 5000;
const TOKEN = /^[0-9a-fA-F]{64,200}$/, LANGS = ['zh', 'en', 'ja'], ENVS = ['prod', 'dev'];
const enc = new TextEncoder();

export const pushOn = env => !!(env && env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);

// ---- ES256 provider token (cached for JWT_MS; Apple wants a new one at least every hour, and not more often than every 20 minutes) ----
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pemBytes = pem => {                              // a .p8 file; a secret put through a shell may carry "\n" as two characters
  const body = String(pem).replace(/\\n/g, '\n').replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), c => c.charCodeAt(0));
};
// The cache holds the Promise, so requests that arrive together share one signing; a failed one is dropped at once (the next request tries again).
let jwtMemo = null;                                    // { sig: what it was made from, at, p: Promise of the jwt }
export const pushStats = { signs: 0 };                 // how many tokens were really signed (tests)
export const dropJwt = () => { jwtMemo = null; };       // APNs said the provider token is no good: the next send signs a new one
export function apnsJwt(env, now) {
  const sig = env.APNS_KEY_ID + '|' + env.APNS_TEAM_ID + '|' + env.APNS_KEY;
  if (jwtMemo && jwtMemo.sig === sig && now - jwtMemo.at < JWT_MS && now >= jwtMemo.at) return jwtMemo.p;
  const m = { sig, at: now, p: null };
  m.p = signJwt(env, now).catch(e => { if (jwtMemo === m) jwtMemo = null; throw e; });
  jwtMemo = m;
  return m.p;
}
async function signJwt(env, now) {   // the ids are trimmed: a secret put through a pipe may end with a newline
  pushStats.signs++;
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(env.APNS_KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'ES256', kid: String(env.APNS_KEY_ID).trim() }))), pay = b64u(enc.encode(JSON.stringify({ iss: String(env.APNS_TEAM_ID).trim(), iat: Math.floor(now / 1000) })));
  const jwt = head + '.' + pay + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + pay)));   // WebCrypto gives r||s, which is what a JWT wants
  return jwt;
}

// The APNs address comes from the token's env, never from a request. A test can point it at a local server with the variable APNS_URL; it needs
// ALLOW_LOCAL=1 as well and only a loopback address is accepted, so a wrong value can never send the key's token anywhere else.
export const apnsBase = (env, tokenEnv) => {
  const o = env.APNS_URL;
  if (env.ALLOW_LOCAL === '1' && typeof o === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(o)) return o;
  return tokenEnv === 'dev' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
};

// ---- text ----
export const pushText = (lang, name, songKey) => {
  const sn = SNAMES[songKey], li = lang === 'en' ? 1 : lang === 'ja' ? 2 : 0, s = sn && (sn[li] || '');   // no translation of the name: left out, like an unknown song
  if (lang === 'en') return s ? `${name} invited you to play “${s}”` : `${name} invited you to play`;
  if (lang === 'ja') return s ? `${name}さんが《${s}》で対戦に招待しています` : `${name}さんが対戦に招待しています`;
  return s ? `${name} 邀請您對戰《${s}》` : `${name} 邀請您對戰`;
};

// ---- registration ----
// body: { token, lang, env } (already past the pk check); me: { id }. Answers { ok } or { error }.
export async function pushReg(db, env, me, body, now) {
  const { token, lang } = body, e = body.env;
  if (typeof token !== 'string' || !TOKEN.test(token) || !LANGS.includes(lang) || !ENVS.includes(e)) return { s: 400, j: { error: 'bad' } };
  if (!pushOn(env)) return { s: 503, j: { error: 'off' } };
  const t = token.toLowerCase();
  try {
    await db.batch([
      db.prepare('INSERT INTO push_tokens (token, pid, lang, env, ts) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(token) DO UPDATE SET pid = ?2, lang = ?3, env = ?4, ts = ?5').bind(t, me.id, lang, e, now),
      // at most MAX_TOKENS per player: the newest stay (the one just written is always the newest)
      db.prepare(`DELETE FROM push_tokens WHERE pid = ?1 AND token NOT IN (SELECT token FROM push_tokens WHERE pid = ?1 ORDER BY ts DESC, rowid DESC LIMIT ${MAX_TOKENS})`).bind(me.id),
    ]);
  } catch (err) { return { s: 503, j: { error: 'off' } }; }   // no table yet (migration 0016 not applied)
  return { s: 200, j: { ok: true } };
}
// The player changed the game's language: every token of theirs now gets notifications in it (no token needed: the page does not have to ask the phone again). body: { lang }
export async function pushLang(db, me, body) {
  if (!LANGS.includes(body.lang)) return { s: 400, j: { error: 'bad' } };
  try { await db.prepare('UPDATE push_tokens SET lang = ?2 WHERE pid = ?1').bind(me.id, body.lang).run(); } catch (err) { return { s: 503, j: { error: 'off' } }; }
  return { s: 200, j: { ok: true } };
}
export async function pushUnreg(db, me, body) {          // only the caller's own token can be removed
  const { token } = body;
  if (typeof token !== 'string' || !TOKEN.test(token)) return { s: 400, j: { error: 'bad' } };
  try { await db.prepare('DELETE FROM push_tokens WHERE token = ?1 AND pid = ?2').bind(token.toLowerCase(), me.id).run(); } catch (err) { return { s: 503, j: { error: 'off' } }; }
  return { s: 200, j: { ok: true } };
}

// which of my friends have a token (the list shows "通知邀請" for the offline ones); never throws, no table / no secrets = nobody
export async function pushFlags(db, env, id) {
  if (!pushOn(env)) return new Set();
  try {
    return new Set((await db.prepare(`SELECT DISTINCT pid FROM push_tokens WHERE pid IN (SELECT b FROM fships WHERE a = ?1 UNION SELECT a FROM fships WHERE b = ?1)`).bind(id).all()).results.map(r => r.pid));
  } catch (err) { return new Set(); }
}

export const pushWipe = (db, id) => [                   // a player's tokens, and the log in both directions (see lb.js wipe)
  db.prepare('DELETE FROM push_tokens WHERE pid = ?1').bind(id),
  db.prepare('DELETE FROM push_log WHERE frm = ?1').bind(id), db.prepare('DELETE FROM push_log WHERE "to" = ?1').bind(id),
];
export async function pushSweep(env, now) {              // hourly (friendSweep): the log older than 7 days, tokens not refreshed for 180 days
  try { await env.LB.batch([env.LB.prepare('DELETE FROM push_log WHERE ts < ?1').bind(now - 7 * 86400e3), env.LB.prepare('DELETE FROM push_tokens WHERE ts < ?1').bind(now - 180 * 86400e3)]); } catch (e) {}
}

// ---- sending ----
async function sendOne(env, t, from, to, room, song, d, now) {   // 'ok' | 'dead' (token refused for good: deleted) | 'timeout' (Apple may still deliver it) | 'err'
  try {
    const name = from.name, body = { aps: { alert: { body: pushText(t.lang, name, song) }, sound: 'default' }, room, from: from.id, song, d, ts: now };
    const r = await fetch(apnsBase(env, t.env) + '/3/device/' + t.token, {
      method: 'POST', signal: AbortSignal.timeout(APNS_TIMEOUT), body: JSON.stringify(body),
      headers: { authorization: 'bearer ' + await apnsJwt(env, now), 'apns-topic': TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10',
        'apns-expiration': String(Math.floor(now / 1000) + TTL_S), 'apns-collapse-id': 'inv' + from.id, 'content-type': 'application/json' },
    });
    if (r.status === 200) return 'ok';
    let reason = '', j = null; try { j = await r.json(); reason = (j && j.reason) || ''; } catch (e) {}
    // 403 ExpiredProviderToken / InvalidProviderToken: our cached provider token is no good (a clock step, a key change): drop it so the next send signs a new one.
    // (429 TooManyProviderTokenUpdates is the opposite problem: signing again would make it worse, so the cache stays.)
    if (r.status === 403 && (reason === 'ExpiredProviderToken' || reason === 'InvalidProviderToken')) dropJwt();
    if (r.status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') {
      // 410 Unregistered carries "timestamp": when Apple found the token dead. A token the app registered AGAIN after that moment (every launch registers) is alive: keep it.
      let gone = 0; if (r.status === 410) { try { gone = Number(j && j.timestamp) || 0; } catch (e) {} }
      if (r.status === 410 && gone > 0 && t.ts > gone) return 'err';
      try { await env.LB.prepare('DELETE FROM push_tokens WHERE token = ?1').bind(t.token).run(); } catch (e) {}
      return 'dead';
    }
    console.error('apns', r.status, reason);        // no token, no key
    return 'err';
  } catch (e) { console.error('apns failed', e && e.name); return e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'err'; }
}

// x invites friend `to` (the caller has checked the friendship and that nobody was reached live). Answers 'sent' | 'limited' | 'none' | 'fail'.
// me: { id, name }; song is the song key the caller already validated.
export async function pushInvite(db, env, me, to, room, song, d, now) {
  if (!pushOn(env)) return 'none';
  let toks;
  try {
    const p = await db.prepare('SELECT hidden FROM players WHERE id = ?1').bind(me.id).first();
    if (!p || p.hidden) return 'none';                  // a hidden nickname never reaches a lock screen
    if (await db.prepare('SELECT 1 FROM fblocks WHERE (pid = ?1 AND target = ?2) OR (pid = ?2 AND target = ?1)').bind(me.id, to).first()) return 'none';
    toks = (await db.prepare(`SELECT token, lang, env, ts FROM push_tokens WHERE pid = ?1 ORDER BY ts DESC LIMIT ${MAX_TOKENS}`).bind(to).all()).results;
  } catch (e) { return 'none'; }                        // no table
  if (!toks.length) return 'none';
  let row;
  try {
    // the three limits and the claim in ONE statement: D1 runs it alone, so requests at the same moment cannot all pass
    row = await db.prepare(`INSERT INTO push_log (frm, "to", ts) SELECT ?1, ?2, ?3 WHERE
      (SELECT COUNT(*) FROM push_log WHERE frm = ?1 AND "to" = ?2 AND ts > ?3 - ${PUSH_PAIR_MS}) < 1
      AND (SELECT COUNT(*) FROM push_log WHERE frm = ?1 AND ts > ?3 - 86400000) < ${PUSH_DAY_MAX}
      AND (SELECT COUNT(*) FROM push_log WHERE "to" = ?2 AND ts > ?3 - 3600000) < ${PUSH_HOUR_MAX} RETURNING rowid AS r`).bind(me.id, to, now).first();
  } catch (e) { return 'fail'; }
  if (!row) return 'limited';
  const res = await Promise.all(toks.map(t => sendOne(env, t, me, to, room, song, d, now)));
  if (res.includes('ok')) return 'sent';
  if (res.includes('timeout')) return 'fail';           // no answer in time: it may have gone out, so the quota is NOT given back
  try { await db.prepare('DELETE FROM push_log WHERE rowid = ?1').bind(row.r).run(); } catch (e) {}   // nothing went out: the quota is given back
  return res.every(x => x === 'dead') ? 'none' : 'fail';
}
