// Telling the developer that something needs a person (App Store guideline 1.2: reports of user content are looked at within 24 hours).
// REPORT_WEBHOOK (a secret: `wrangler secret put REPORT_WEBHOOK`) is an https address that takes a POST of JSON { content, text }
// (a Discord or Slack incoming webhook, or any small relay that forwards to e-mail). Not set: nothing is sent and nothing else changes.
// Messages hold ids and counts only: no nickname text, no message text, no key. The address itself is never logged.
export async function notifyDev(env, text) {
  const url = env && env.REPORT_WEBHOOK;
  if (typeof url !== 'string' || !/^https:\/\/[^\s]+$/.test(url) || !text) return false;
  const s = String(text).slice(0, 1800);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: s, text: s }), signal: AbortSignal.timeout(4000) });
    return !!r.ok;
  } catch (e) { return false; }
}

// Once a day (the hourly cron; 01:xx UTC = 09:xx Taiwan) a summary of what is still waiting for a person, when there is anything:
// nickname reports not settled (players with open reports, how many of them are hidden), chat reports the AI could not decide ('review'),
// chat reports still unjudged (no AI binding, or it keeps failing), and how old the oldest of those is. force: send now (tests).
export async function reportDigest(env, now = Date.now(), force = false) {
  if (!env || !env.LB || !env.REPORT_WEBHOOK) return false;
  if (!force && new Date(now).getUTCHours() !== 1) return false;
  const db = env.LB;
  let nick = 0, hid = 0, rev = 0, pend = 0, oldest = 0;
  try {
    const a = await db.prepare('SELECT COUNT(DISTINCT r.pid) AS n, COUNT(DISTINCT CASE WHEN p.hidden = 1 THEN r.pid END) AS h, MIN(r.ts) AS t FROM reports r JOIN players p ON p.id = r.pid WHERE r.done = 0').first();
    nick = (a && a.n) || 0; hid = (a && a.h) || 0; oldest = (a && a.t) || 0;
  } catch (e) {}
  try {
    const b = await db.prepare(`SELECT COALESCE(SUM(status = 'review'), 0) AS rv, COALESCE(SUM(status IN ('new', 'busy')), 0) AS pn, MIN(ts) AS t FROM freports WHERE status IN ('review', 'new', 'busy')`).first();
    rev = (b && b.rv) || 0; pend = (b && b.pn) || 0; if (b && b.t && (!oldest || b.t < oldest)) oldest = b.t;
  } catch (e) {}
  if (!nick && !rev && !pend) return false;
  const hrs = oldest ? Math.max(0, Math.round((now - oldest) / 3600e3)) : 0;
  return notifyDev(env, `PingPongLight 待處理檢舉：暱稱檢舉 ${nick} 人（其中已隱藏 ${hid}）、私訊檢舉待人工 ${rev} 件、AI 尚未判定 ${pend} 件；最舊的已等待 ${hrs} 小時。請使用 /lb/admin 的 reports 與 dmreports 項目查看並處理。`);
}
