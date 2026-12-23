// No double charge between single cosmetics and theme sets (1.1.6). Two rules, both worked out from the purchases themselves:
//   1. SET_AT singles of one theme bought -> the whole theme (its price is SET_AT singles) is given: ents rows with ref 'set:<theme>'.
//   2. every time a purchase covers a part that another purchase already covers (a single, then its theme; or two themes that share a part), the player may choose one
//      single for free: ents rows with ref 'pick:<item>'. A chosen single counts like a bought one in both rules.
// Nothing about this is stored apart from those ents rows: setSync() counts again from iaptx (unrevoked purchases) and adds or takes back rows, so refunds, refunds taken back, restores on
// another account and purchases made before 1.1.6 all end up right. The rows carry the source of the purchases they rest on ('iap', or 'sbx' for the Sandbox: see cos.js); their ref is never a
// transaction id, so iap.js (which moves and deletes rows by transaction id) does not touch them.
import { CATALOG } from './catalog.js';

export const SET_AT = 3, SINGLE_PRICE = 30;
const isTheme = id => !!CATALOG[id] && CATALOG[id].cat === 'theme';
// what a free choice can be: anything sold on its own at the single price
export const isSingle = id => { const it = CATALOG[id]; return !!it && it.how === 'buy' && it.price === SINGLE_PRICE && it.cat !== 'theme' && it.cat !== 'sponsor' && it.cat !== 'full'; };
const THEMES = Object.keys(CATALOG).filter(id => isTheme(id) && CATALOG[id].how === 'buy');

// products: catalog ids of the purchases of one source; picks: the singles already chosen for free -> { credits, sets, singles, covered }
export function tally(products, picks = []) {
  const bought = new Set(products), singles = new Set([...bought].filter(isSingle).concat(picks)), cover = new Map();   // a set: the same product bought with two Apple IDs counts once
  const add = id => cover.set(id, (cover.get(id) || 0) + 1);
  for (const id of singles) add(id);
  for (const id of bought) if (isTheme(id)) for (const p of CATALOG[id].parts) add(p);
  let credits = 0; for (const n of cover.values()) credits += n - 1;
  const sets = THEMES.filter(t => !bought.has(t) && CATALOG[t].parts.filter(p => singles.has(p)).length >= SET_AT);
  return { credits, sets, singles: [...singles], covered: [...cover.keys()] };
}

const SRCS = [['iap', 'Production'], ['sbx', 'Sandbox']];
// brings the given rows in line with the purchases -> { left: free choices still open, by: { iap, sbx }, singles, covered }
export async function setSync(db, pid, now) {
  const out = { left: 0, by: { iap: 0, sbx: 0 }, total: { iap: 0, sbx: 0 }, singles: [], covered: [] };
  if (!(pid > 0)) return out;
  const [tx, en] = await Promise.all([
    db.prepare('SELECT DISTINCT product, env FROM iaptx WHERE pid = ?1 AND revoked = 0').bind(pid).all(),
    db.prepare(`SELECT item, src, ref, ts FROM ents WHERE pid = ?1 AND src IN ('iap', 'sbx') AND (ref LIKE 'pick:%' OR ref LIKE 'set:%') ORDER BY ts`).bind(pid).all(),
  ]);
  const st = [], S = new Set(), V = new Set();
  for (const [src, env] of SRCS) {
    const products = tx.results.filter(r => r.env === env).map(r => r.product).filter(id => CATALOG[id]), rows = en.results.filter(r => r.src === src);
    const picks = rows.filter(r => r.ref.startsWith('pick:')).map(r => r.item);
    let t = tally(products, picks);
    while (picks.length > t.credits) {                       // a refund took a choice back: the newest one goes
      const gone = picks.pop(); st.push(db.prepare('DELETE FROM ents WHERE pid = ?1 AND item = ?2 AND src = ?3 AND ref = ?4').bind(pid, gone, src, 'pick:' + gone));
      t = tally(products, picks);
    }
    const want = new Map(); for (const th of t.sets) for (const x of [th, ...CATALOG[th].parts]) want.set(x + '|set:' + th, [x, 'set:' + th]);
    for (const r of rows) if (r.ref.startsWith('set:') && !want.delete(r.item + '|' + r.ref)) st.push(db.prepare('DELETE FROM ents WHERE pid = ?1 AND item = ?2 AND src = ?3 AND ref = ?4').bind(pid, r.item, src, r.ref));
    for (const [item, ref] of want.values()) st.push(db.prepare('INSERT OR IGNORE INTO ents (pid, item, src, ref, ts) VALUES (?1, ?2, ?3, ?4, ?5)').bind(pid, item, src, ref, now));
    out.total[src] = t.credits; out.by[src] = t.credits - picks.length; out.left += out.by[src];
    t.singles.forEach(x => S.add(x)); t.covered.forEach(x => V.add(x));
  }
  if (st.length) await db.batch(st);
  out.singles = [...S]; out.covered = [...V];
  return out;
}

// the player chooses one single for free -> 'ok' | 'item' (cannot be chosen) | 'owned' | 'none' (no choice left)
export async function pickOne(db, pid, item, now, owned) {
  if (!isSingle(item)) return 'item';
  if (owned) return 'owned';
  const s = await setSync(db, pid, now);
  for (const [src] of SRCS) {
    if (!(s.by[src] > 0)) continue;
    // one statement, so two requests at once cannot take more than there is
    const r = await db.prepare(`INSERT OR IGNORE INTO ents (pid, item, src, ref, ts) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM ents WHERE pid = ?1 AND src = ?3 AND ref LIKE 'pick:%') < ?6`)
      .bind(pid, item, src, 'pick:' + item, now, s.total[src]).run();
    if (r.meta && r.meta.changes === 1) { await setSync(db, pid, now); return 'ok'; }   // (the choice may complete a theme)
  }
  return 'none';
}
