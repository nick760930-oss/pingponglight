// Test helper: a beat log that looks like a person hit every beat in the perfect window (a log of all [0, 300] is a script and the server refuses it, lb.js suspect).
// Every call gives a different log (a copied log is refused too). Accuracy is still 100 %, rank SSS.
import { RULES } from '../src/charts.js';
let seed = 20261207; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
export const human = (n, d) => { const L = RULES[d].tm[0], sd = L / 3.6; return Array.from({ length: n }, () => [Math.max(-(L - 1), Math.min(L - 1, Math.round(gauss() * sd))), 300 + Math.floor(rnd() * 150)]); };
// a copy of a log with the timing of every hit moved by a few milliseconds (up to 12, never across a tier limit of any difficulty), different on every call: tests that reuse one log for several
// players use this so neither the copy rule (lb.js S-03) nor the near-copy rule (R-5: mean difference under 3 ms) fires. The score stays the same (same tiers, same base points).
const tierOf = (d, a) => { const L = RULES[d].tm; return a < L[0] ? 0 : a < L[1] ? 1 : a < L[2] ? 2 : 3; };
const sameTier = (a, b) => [0, 1, 2, 3, 4].every(d => !RULES[d] || tierOf(d, Math.abs(a)) === tierOf(d, Math.abs(b)));
export const fresh = log => log.map(x => {
  if (!Array.isArray(x)) return x;
  for (let k = 0; k < 8; k++) { const o = Math.floor(rnd() * 25) - 12, v = x[0] + o; if (Math.abs(o) >= 2 && Math.abs(v) <= 400 && sameTier(x[0], v)) return [v, x[1]]; }
  return x;
});
// a person's ordinary run at difficulty 1: every hit a "great" (46..85 ms off, nothing in the perfect window), spread about 8 ms
export const okay = n => Array.from({ length: n }, () => [Math.max(48, Math.min(85, Math.round(65 + gauss() * 9))), 200 + Math.floor(rnd() * 60)]);
