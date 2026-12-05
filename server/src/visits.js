// v70: where new web players come from (POST /lb/src, from a shared link with ?src=...). Counters per Taiwan day and source only (migration 0015):
// nothing here knows who sent it, so nothing here can be tied to a player or a network.
export const SRC_MAX_DAY = 40;          // distinct sources per day; any further new one counts as 'other' (a flood of made-up names cannot grow the table)
export const SRC_KEEP_DAYS = 400;
const COL = { new: 'nv', back: 'bk', play: 'pl' };
export const srcClean = s => typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) : '';
export async function srcHit(db, day, body) {   // true when counted
  const col = Object.prototype.hasOwnProperty.call(COL, body.ev) ? COL[body.ev] : null; let src = srcClean(body.src);
  if (!col || !src) return false;
  try {
    const known = await db.prepare('SELECT 1 AS k FROM srcstat WHERE day = ?1 AND src = ?2').bind(day, src).first();
    if (!known) { const c = await db.prepare('SELECT COUNT(*) AS n FROM srcstat WHERE day = ?1').bind(day).first(); if (c && c.n >= SRC_MAX_DAY) src = 'other'; }
    await db.prepare(`INSERT INTO srcstat (day, src, ${col}) VALUES (?1, ?2, 1) ON CONFLICT(day, src) DO UPDATE SET ${col} = ${col} + 1`).bind(day, src).run();
    return true;
  } catch (e) { return false; }   // a database without migration 0015: nothing to count
}
// admin op 'src' { days }: the counters of the last days (default 30, at most SRC_KEEP_DAYS), newest day first
export async function srcAdmin(db, body, json, today) {
  if (body.op !== 'src') return null;
  const days = Number.isInteger(body.days) && body.days > 0 && body.days <= SRC_KEEP_DAYS ? body.days : 30;
  try { return json({ today, rows: (await db.prepare('SELECT day, src, nv, bk, pl FROM srcstat WHERE day > ?1 ORDER BY day DESC, nv DESC, src').bind(today - days).all()).results }); }
  catch (e) { return json({ today, rows: [] }); }
}
export async function srcSweep(env, today) {    // hourly (cron)
  if (!env.LB) return;
  try { await env.LB.prepare('DELETE FROM srcstat WHERE day <= ?1').bind(today - SRC_KEEP_DAYS).run(); } catch (e) {}
}
