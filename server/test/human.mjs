// Test helper: a beat log that looks like a person hit every beat in the perfect window (a log of all [0, 300] is a script and the server refuses it, lb.js suspect).
// Every call gives a different log (a copied log is refused too). Accuracy is still 100 %, rank SSS.
import { RULES } from '../src/charts.js';
let seed = 20261207; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
export const human = (n, d) => { const L = RULES[d].tm[0], sd = L / 3.6; return Array.from({ length: n }, () => [Math.max(-(L - 1), Math.min(L - 1, Math.round(gauss() * sd))), 300 + Math.floor(rnd() * 150)]); };
// a copy of a log with a few small timing changes (never across a tier limit), different on every call: tests that reuse one log for several players use this so the copy rule (lb.js S-03) does not fire
let fc = 0;
export const fresh = log => { const c = ++fc; let k = 0; return log.map(x => (Array.isArray(x) && Math.abs(x[0]) <= 10 && k < 20 && ((c >> k++) & 1)) ? [x[0] + 1, x[1]] : x); };
// a person's ordinary run at difficulty 1: every hit a "great" (46..85 ms off, nothing in the perfect window), spread about 8 ms
export const okay = n => Array.from({ length: n }, () => [Math.max(48, Math.min(85, Math.round(65 + gauss() * 9))), 200 + Math.floor(rnd() * 60)]);
