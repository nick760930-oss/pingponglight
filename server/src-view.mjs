// Where new web players come from: node src-view.mjs [days] [--daily]   (default 30 days; --daily adds one line per day and source)
// Reads the per-day counters of /lb/src with the admin token (.prod-admin, never printed) and prints one table per source and a total.
// Tag a shared link with ?src=<name> (lower-case letters, digits, - and _; at most 20), e.g. https://pingponglight.vercel.app/?src=tiktok
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRV = process.env.PPL_SRV || 'https://pingponglight-duel.nick760930.workers.dev';
const tokenLine = fs.readFileSync(path.join(DIR, '.prod-admin'), 'utf8').split(/\r?\n/).find(l => l.trim()) || '';
const TOKEN = tokenLine.includes('=') ? tokenLine.slice(tokenLine.indexOf('=') + 1).trim() : tokenLine.trim();
const days = Math.max(1, Math.min(400, parseInt(process.argv[2] || '30', 10) || 30));
const res = await (await fetch(SRV + '/lb/admin', { method: 'POST', body: JSON.stringify({ token: TOKEN, op: 'src', days }) })).json();
if (res.error) { console.log('伺服器回覆錯誤：' + res.error); process.exit(1); }
const date = d => new Date(d * 86400000).toISOString().slice(0, 10);   // a Taiwan day number -> its date
const by = new Map();
for (const r of res.rows) { const t = by.get(r.src) || { nv: 0, bk: 0, pl: 0, days: new Map() }; t.nv += r.nv; t.bk += r.bk; t.pl += r.pl; t.days.set(r.day, r); by.set(r.src, t); }
const rate = (a, b) => b ? Math.round(a * 100 / b) + '%' : '-';
console.log(`玩家來源（最近 ${days} 天，台灣日期，到 ${date(res.today)} 為止）`);
if (!by.size) { console.log('還沒有任何來源紀錄。'); process.exit(0); }
const list = [...by.entries()].sort((a, b) => b[1].nv - a[1].nv);
const pad = (s, n) => { s = String(s); let w = 0; for (const c of s) w += /[\u2e80-\uffff]/.test(c) ? 2 : 1; return s + ' '.repeat(Math.max(0, n - w)); };
console.log('新玩家：以前沒玩過、帶這個來源標記進來的瀏覽器；玩了第一局：其中之後真的玩完一局的（新手教學、對戰都算；記在玩完那天，所以單日比例可能超過 100%）；回鍋玩家：以前玩過、這次從這個來源回來的。');
console.log(pad('來源', 22) + pad('新玩家', 10) + pad('玩了第一局', 12) + pad('比例', 8) + '回鍋玩家');
for (const [s, t] of list) console.log(pad(s, 22) + pad(t.nv, 10) + pad(t.pl, 12) + pad(rate(t.pl, t.nv), 8) + t.bk);
const T = list.reduce((a, [, t]) => ({ nv: a.nv + t.nv, pl: a.pl + t.pl, bk: a.bk + t.bk }), { nv: 0, pl: 0, bk: 0 });
console.log(pad('合計', 22) + pad(T.nv, 10) + pad(T.pl, 12) + pad(rate(T.pl, T.nv), 8) + T.bk);
if (process.argv.includes('--daily')) {
  console.log('\n每日明細');
  for (const r of res.rows) console.log(date(r.day) + '  ' + pad(r.src, 22) + '新 ' + r.nv + '　首局 ' + r.pl + '　回鍋 ' + r.bk);
}
