// Rename card rules (v67): a player may rename for free during FREE_MS after first setting a nickname (and for FREE_MS after v67 went live, for players who already had one:
// migrations/0014 sets players.nfree for them). After that every rename costs one rename card (players.rncard, sold as the consumable com.nocticat.pingponglight.rename).
export const FREE_MS = 7 * 86400000;
export const RENAME_PRODUCT = 'com.nocticat.pingponglight.rename';
// { nfree: end of the free period (ms, 0 = none), free: ms left of it (0 = over), rncard }. A row with no nfree yet (made between migration 0014 and this Worker) starts its 7 days now.
export async function renameInfo(db, id, now) {
  try {
    const r = await db.prepare('SELECT nfree, rncard FROM players WHERE id = ?1').bind(id).first(); if (!r) return null;
    let nf = r.nfree;
    if (nf === null || nf === undefined) { nf = now + FREE_MS; await db.prepare('UPDATE players SET nfree = ?2 WHERE id = ?1 AND nfree IS NULL').bind(id, nf).run(); }
    return { nfree: nf, free: Math.max(0, nf - now), rncard: r.rncard | 0 };
  } catch (e) { return null; }   // a database without migration 0014
}
